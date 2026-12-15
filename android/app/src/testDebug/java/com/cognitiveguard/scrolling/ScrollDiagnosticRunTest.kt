package com.cognitiveguard.scrolling

import com.cognitiveguard.content.ContentDeviceState.Eligibility
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScrollDiagnosticRunTest {
    private val schedule = ScrollSchedule(1_000, 10_000, 30_000)
    private val packages = setOf("selected", "also-selected")

    private fun run(capacity: Int = SCROLL_BUFFER_CAPACITY, selected: Set<String> = packages) =
        ScrollDiagnosticRun("test", selected, 1_000, schedule, capacity)

    private fun ScrollDiagnosticRun.window(at: Long, app: String? = "selected") =
        onEvent(WINDOW_EVENT, app, at, at, Eligibility.ELIGIBLE)

    private fun ScrollDiagnosticRun.scroll(at: Long, app: String? = "selected", receivedAt: Long = at) =
        onEvent(SCROLL_EVENT, app, at, receivedAt, Eligibility.ELIGIBLE)

    @Test
    fun startsDisabledAndRequiresIndependentConsentForSupportedSelectedApps() {
        val control = ScrollDiagnosticControl()
        assertFalse(control.enabled)
        assertFalse(control.grant(packages, packages))
        control.permission(true)
        assertFalse(control.start("disabled", 1_000, schedule))
        control.enable(true)
        assertFalse(control.start("no-consent", 1_000, schedule))
        assertFalse(control.grant(emptySet(), packages))
        assertFalse(control.grant(setOf("unsupported"), packages))
        assertTrue(control.grant(setOf("selected"), packages))
        assertTrue(control.start("explicit", 1_000, schedule))
        assertFalse(control.start("duplicate", 1_001, schedule))
        control.enable(false)
        assertNull(control.active)
        assertTrue(control.selected.isEmpty())
    }

    @Test
    fun permissionAndConsentRevocationEraseRunningAndCompletedEvidence() {
        val control = ScrollDiagnosticControl()
        control.permission(true)
        control.enable(true)
        control.grant(packages, packages)
        control.start("first", 1_000, schedule)
        control.active!!.window(1_010)
        control.active!!.scroll(1_030)
        control.stop(1_050, "manual-stop")
        assertEquals(1L, control.completed!!.summary(1_060).accepted)
        control.permission(false)
        assertNull(control.completed)
        assertNull(control.active)
        control.permission(true)
        assertFalse(control.start("after-rebind", 1_100, schedule))
        control.grant(packages, packages)
        control.start("fresh-consent", 1_100, schedule)
        control.revoke()
        assertNull(control.active)
        assertNull(control.completed)
        assertFalse(control.start("revoked", 1_110, schedule))
    }

    @Test
    fun countsInvalidUnexpectedAndUnattributedEventsWithoutRetainingUnexpectedPackage() {
        val run = run(selected = setOf("selected"))
        run.onEvent(5, "selected", 1_000, 1_010, Eligibility.ELIGIBLE)
        run.scroll(1_020)
        run.window(1_050, "also-selected")
        run.scroll(1_100, "also-selected")
        run.window(1_120)
        run.scroll(0, receivedAt = 1_130)
        run.scroll(4_000, receivedAt = 1_130)
        run.scroll(1_130)
        run.scroll(1_129, receivedAt = 1_160)
        val summary = run.summary(2_000)
        assertEquals(6L, summary.received)
        assertEquals(1L, summary.accepted)
        assertEquals(1L, summary.rejected[Rejection.EVENT_TYPE])
        assertEquals(1L, summary.rejected[Rejection.NO_FOREGROUND_ATTRIBUTION])
        assertEquals(1L, summary.rejected[Rejection.UNEXPECTED_APP])
        assertEquals(2L, summary.rejected[Rejection.INVALID_TIMESTAMP])
        assertEquals(1L, summary.rejected[Rejection.OUT_OF_ORDER])
        assertEquals(setOf("selected"), summary.perPackage.keys)
    }

    @Test
    fun equalTimestampsAreCountedAndGapStatisticsUseOnlyEligibleWithinSegmentEvents() {
        val run = run()
        run.window(1_010)
        run.scroll(1_100)
        run.scroll(1_100)
        run.scroll(1_200)
        run.scroll(1_500)
        run.window(1_510, "also-selected")
        run.scroll(1_510, "also-selected")
        val summary = run.summary(2_000)
        assertEquals(5L, summary.accepted)
        assertEquals(1L, summary.repeatedTimestamp)
        assertEquals(0L, summary.minGapMs)
        assertEquals(300L, summary.maxGapMs)
        assertEquals(400.0 / 3, summary.meanGapMs!!, 1e-9)
        assertEquals(100.0, summary.medianRetainedGapMs!!, 1e-9)
        assertEquals(1L, summary.gapHistogram["0"])
        assertEquals(2, summary.episodes.first().episodes)
        assertEquals(1, summary.episodes.first().singles)
        assertEquals(400L, summary.episodes.first().longestSpanMs)
    }

    @Test
    fun unselectedAndLateWindowBoundariesPreventMerging() {
        val run = run()
        run.window(1_100)
        run.scroll(1_200)
        run.window(1_250, "launcher")
        run.window(1_300)
        run.scroll(1_400)
        run.onEvent(WINDOW_EVENT, "launcher", 1_350, 1_500, Eligibility.ELIGIBLE)
        run.scroll(1_600)
        run.window(1_650)
        run.scroll(1_700)
        val summary = run.summary(1_800)
        assertEquals(3L, summary.accepted)
        assertEquals(1L, summary.rejected[Rejection.NO_FOREGROUND_ATTRIBUTION])
        assertEquals(3, summary.episodes.last().episodes)
        assertEquals(0L, summary.episodes.last().longestSpanMs)
    }

    @Test
    fun screenOffLockAndUnknownStateStopRatherThanAccept() {
        for ((eligibility, reason) in listOf(
            Eligibility.SCREEN_OFF to Rejection.SCREEN_OFF,
            Eligibility.LOCKED to Rejection.LOCKED,
            Eligibility.UNKNOWN to Rejection.DEVICE_UNKNOWN,
        )) {
            val run = run()
            run.window(1_010)
            run.scroll(1_100)
            run.onEvent(SCROLL_EVENT, "selected", 1_200, 1_215, eligibility)
            run.scroll(1_300)
            val data = run.summary(5_000)
            assertEquals(reason.name, data.reason)
            assertEquals(2L, data.received)
            assertEquals(1L, data.accepted)
            assertEquals(1L, data.rejected[reason])
            assertEquals(215L, data.durationMs)
        }
    }

    @Test
    fun deadlineAndObservedPhaseCountsDoNotInventUnobservedTime() {
        val run = run()
        run.window(1_500)
        run.scroll(1_700)
        run.scroll(2_100)
        run.scroll(12_000)
        run.window(14_000, "launcher")
        run.scroll(run.deadline)
        val data = run.summary(run.deadline + 999)
        assertEquals(schedule.durationMs, data.durationMs)
        assertEquals(12_500L, data.observedMs)
        assertEquals(500L, data.observedPerPhaseMs[Phase.SETUP])
        assertEquals(10_000L, data.observedPerPhaseMs[Phase.SCRIPTED_ACTIVITY])
        assertEquals(2_000L, data.observedPerPhaseMs[Phase.POST_ACTIVITY])
        assertTrue(data.perPhase.values.all { it == 1L })
        assertEquals(14.4, data.eventsPerObservedMinute!!, 1e-9)
        assertEquals(1L, data.rejected[Rejection.OUTSIDE_SESSION])
        assertEquals("time-limit", data.reason)
    }

    @Test
    fun passiveControlHasNoScriptedPhase() {
        val run = ScrollDiagnosticRun("passive", packages, 100, ScrollSchedule(1_000, 0, 10_000))
        run.window(200)
        run.scroll(1_200)
        val report = run.summary(3_000)
        assertEquals(0L, report.perPhase[Phase.SCRIPTED_ACTIVITY])
        assertEquals(1L, report.perPhase[Phase.POST_ACTIVITY])
    }

    @Test
    fun timestampRingBoundDoesNotDiscardCountersAndMarksRetainedEpisodeResults() {
        val run = run(capacity = 3)
        run.window(1_010)
        for (at in listOf(1_100L, 1_110, 1_150, 1_170, 1_250)) run.scroll(at)
        val summary = run.summary(2_000)
        assertEquals(3, summary.bufferSize)
        assertEquals(2L, summary.droppedFromBuffer)
        assertEquals(5L, summary.accepted)
        assertEquals(4L, summary.allGapCount)
        assertEquals(2, summary.retainedGapCount)
        assertEquals(50.0, summary.medianRetainedGapMs!!, 1e-9)
        assertEquals(37.5, summary.meanGapMs!!, 1e-9)
        assertEquals(100L, summary.episodes.first().longestSpanMs)
    }

    @Test
    fun candidateGapEqualityMergesAndOneMillisecondOverSplits() {
        val run = run()
        run.window(1_100)
        run.scroll(1_100)
        run.scroll(3_100)
        run.scroll(5_101)
        val summaries = run.summary(5_102).episodes
        assertEquals(listOf(2_000L, 5_000, 10_000, 15_000, 30_000, 60_000), summaries.map { it.gapLimitMs })
        assertEquals(2, summaries.first().episodes)
        assertEquals(1, summaries.first().singles)
        assertEquals(2_000L, summaries.first().totalSpanMs)
        assertEquals(1, summaries[1].episodes)
        assertEquals(4_001L, summaries[1].longestSpanMs)
    }

    @Test
    fun thresholdCrossingRequiresAnEventAndSignalsOncePerEpisode() {
        val episode = ScrollEpisode(30_000, 20 * 60_000L)
        for (timestamp in 0L until 20 * 60_000L step 30_000) assertFalse(episode.observe(timestamp))
        assertEquals(1_170_000L, episode.currentSpanMs)
        assertTrue(episode.observe(20 * 60_000L))
        assertFalse(episode.observe(20 * 60_000L))
        assertFalse(episode.observe(20 * 60_000L + 1))
        episode.close()
        assertEquals(0L, episode.currentSpanMs)
        assertFalse(episode.observe(20 * 60_000L + 10))
        for (timestamp in 1_230_010L until 2_400_010L step 30_000) assertFalse(episode.observe(timestamp))
        assertTrue(episode.observe(2_400_010L))
    }
}
