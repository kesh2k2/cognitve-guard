package com.cognitiveguard

import com.cognitiveguard.UsageEventType.*
import com.cognitiveguard.database.DailyAppUsage
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import org.junit.Assert.*
import org.junit.Test

class UsageEventReducerTest {
    private fun event(time: Long, type: UsageEventType, pkg: String? = null, activity: String? = null) =
        UsageEvent(time, type, pkg, activity)

    private fun reduce(vararg events: UsageEvent, end: Long = 10_000) =
        UsageEventReducer.reduce(events.asSequence(), 0, end)

    @Test
    fun screenAndKeyguardAreIndependentAndBothMustAllowUsage() {
        val scan = reduce(
            event(0, SCREEN_OFF),
            event(100, LOCKED),
            event(200, SCREEN_ON),
            event(300, RESUMED, "lock-screen"),
            event(400, UNLOCKED),
            event(500, RESUMED, "a"),
            event(1_500, LOCKED),
            event(1_600, SCREEN_OFF),
            event(1_700, UNLOCKED),
            event(1_800, RESUMED, "screen-off"),
            event(1_900, SCREEN_ON),
            event(2_000, RESUMED, "b"),
            event(3_000, SCREEN_OFF)
        )
        assertEquals(listOf(UsageInterval("a", 500, 1_500), UsageInterval("b", 2_000, 3_000)), scan.completed)
        assertNull(scan.provisional)
        assertEquals(UsageCoverage.OBSERVED, scan.coverage(3_000, 10_000))
        assertEquals(UsageCoverage.PARTIAL, scan.coverage(0, 10_000))
    }

    @Test
    fun missingInitialStateAndUnlockAloneDoNotStartUsage() {
        val scan = reduce(
            event(100, RESUMED, "a"),
            event(200, UNLOCKED),
            event(300, RESUMED, "a"),
            event(400, SCREEN_ON),
            event(600, RESUMED, "b")
        )
        assertEquals(emptyList<UsageInterval>(), scan.completed)
        assertEquals(UsageInterval("b", 600, 10_000), scan.provisional)
        assertEquals(UsageCoverage.UNAVAILABLE, scan.coverage(0, 600))
        assertEquals(UsageCoverage.PARTIAL, scan.coverage(0, 10_000))
        assertEquals(UsageCoverage.OBSERVED, scan.coverage(600, 10_000))
    }

    @Test
    fun foregroundAtTheUnlockBoundaryDoesNotDependOnEqualTimestampOrdering() {
        val resumed = event(500, RESUMED, "a")
        val unlock = event(500, UNLOCKED)
        val off = event(1_500, SCREEN_OFF)
        val screen = event(0, SCREEN_ON)
        val lock = event(0, LOCKED)
        val beforeUnlock = reduce(screen, lock, resumed, unlock, off)
        val afterUnlock = reduce(screen, lock, unlock, resumed, off)
        assertEquals(listOf(UsageInterval("a", 500, 1_500)), beforeUnlock.completed)
        assertEquals(afterUnlock.completed, beforeUnlock.completed)
        assertTrue(reduce(screen, lock, resumed.copy(time = 499), unlock, off).completed.isEmpty())
        assertTrue(reduce(screen, lock, resumed, event(500, PAUSED, "a"), unlock, off).completed.isEmpty())
    }

    @Test
    fun sameAppActivityTransitionMergesAndStaleActivityPauseDoesNotCloseNewActivity() {
        val scan = reduce(
            event(0, SCREEN_ON),
            event(0, UNLOCKED),
            event(100, RESUMED, "a", "First"),
            event(1_000, PAUSED, "a", "First"),
            event(1_300, RESUMED, "a", "Second"),
            event(1_400, PAUSED, "a", "First"),
            event(1_500, STOPPED, "a", "First"),
            event(2_000, RESUMED, "b", "Other"),
            event(2_100, PAUSED, "a", "Second"),
            event(3_000, PAUSED, "b", "Other"),
            event(3_100, RESUMED, "c")
        )
        assertEquals(listOf(UsageInterval("a", 100, 2_000), UsageInterval("b", 2_000, 3_000)), scan.completed)
        assertEquals(UsageInterval("c", 3_100, 10_000), scan.provisional)
    }

    @Test
    fun activeAndPendingPauseNeverAppearAsCompletedUntilObservedEndSettles() {
        val events = arrayOf(
            event(0, SCREEN_ON), event(0, UNLOCKED), event(100, RESUMED, "a"),
            event(1_000, PAUSED, "a")
        )
        val live = reduce(*events, end = 1_500)
        assertTrue(live.completed.isEmpty())
        assertEquals(AppUsageTotals("a", 0, 900, 100, 1_000), live.project(0, 1_500, includeProvisional = true).apps.single())
        assertTrue(live.project(0, 1_500).apps.isEmpty())
        val settled = reduce(*events, end = 2_001)
        assertNull(settled.provisional)
        assertEquals(AppUsageTotals("a", 900, 0, 100, 1_000), settled.project(0, 2_001).apps.single())
        assertEquals(settled.completed, reduce(*events, end = 10_000).completed)
    }

    @Test
    fun shutdownAndRuntimeRestartDiscardOpenIntervalsAndRequireNewState() {
        val scan = reduce(
            event(0, SCREEN_ON), event(0, UNLOCKED),
            event(200, RESUMED, "a"), event(300, PAUSED, "a"),
            event(400, SHUTDOWN), event(500, STARTUP),
            event(600, RESUMED, "a"),
            event(700, UNLOCKED), event(800, SCREEN_ON),
            event(900, RESUMED, "b"), event(1_000, STARTUP),
            event(1_100, SCREEN_ON), event(1_200, RESUMED, "b"),
            event(1_300, UNLOCKED), event(1_400, RESUMED, "c"),
            event(1_500, STOPPED, "c")
        )
        assertEquals(listOf(UsageInterval("a", 200, 300), UsageInterval("c", 1_400, 1_500)), scan.completed)
        assertNull(scan.provisional)
        assertEquals(UsageCoverage.PARTIAL, scan.coverage(300, 1_400))
        assertEquals(UsageCoverage.UNAVAILABLE, scan.coverage(400, 1_400))
    }

    @Test
    fun emptyEventHistoryIsDifferentFromObservedZero() {
        val missing = reduce()
        val blocked = reduce(event(0, SCREEN_OFF))
        assertEquals(UsageCoverage.UNAVAILABLE, missing.coverage(0, 10_000))
        assertEquals(UsageCoverage.OBSERVED, blocked.coverage(0, 10_000))
        assertEquals(0L, blocked.project(0, 10_000, includeProvisional = true).elapsedMs)
    }

    @Test
    fun screenOffBeforeArchiveBoundaryCertifiesInactivityThroughTheNextDay() {
        val scan = reduce(event(900, SCREEN_OFF), event(8_000, SCREEN_ON))
        assertEquals(listOf(UsageTimeRange(1_000, 8_000)), scan.observedRanges(1_000, 10_000))
        assertEquals(UsageCoverage.OBSERVED, scan.coverage(1_000, 8_000))
        assertEquals(UsageCoverage.UNAVAILABLE, scan.coverage(8_000, 10_000))
        assertTrue(scan.completed.isEmpty())
    }

    @Test
    fun duplicateEventsAndOutOfOrderScreenEventsCannotInflateCompletedUsage() {
        val screenOn = event(0, SCREEN_ON)
        val resumed = event(100, RESUMED, "a")
        val stopped = event(2_000, STOPPED, "a")
        val stable = reduce(screenOn, screenOn, event(0, UNLOCKED), resumed, resumed, stopped, stopped)
        assertEquals(listOf(UsageInterval("a", 100, 2_000)), stable.completed)
        assertNull(stable.provisional)
        val lateScreenOff = reduce(screenOn, event(0, UNLOCKED), resumed, stopped, event(1_000, SCREEN_OFF))
        assertTrue(lateScreenOff.completed.isEmpty())
        assertEquals(UsageCoverage.UNAVAILABLE, lateScreenOff.coverage(100, 10_000))
    }

    @Test
    fun splitAtLocalMidnightAndUseTheSameCompletedIntervalsForLiveAndSavedUsage() {
        val zone = TimeZone.getTimeZone("America/New_York")
        val calendar = UsageCalendar(zone)
        val parser = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).apply { timeZone = zone }
        val start = parser.parse("2026-03-07 23:55")!!.time
        val finish = parser.parse("2026-03-08 00:10")!!.time
        val midnight = calendar.midnight(finish)
        val nextDay = calendar.midnight(midnight, 1)
        assertEquals(23 * 3_600_000L, nextDay - midnight)
        assertEquals("2026-03-08", calendar.date(midnight))
        val scan = UsageEventReducer.reduce(sequenceOf(
            event(start - 2, SCREEN_ON), event(start - 2, UNLOCKED), event(start, RESUMED, "a"),
            event(finish, RESUMED, "b"), event(finish + 1_000, SCREEN_OFF),
            event(finish + 2_000, SCREEN_ON), event(finish + 3_000, RESUMED, "a")
        ), start - 2, finish + 4_000)
        val savedPrevious = scan.project(start - 2, midnight)
        val savedToday = scan.project(midnight, finish + 4_000)
        val liveToday = scan.project(midnight, finish + 4_000, includeProvisional = true)
        assertEquals(300_000L, savedPrevious.elapsedMs)
        assertEquals(601_000L, savedToday.elapsedMs)
        assertEquals(602_000L, liveToday.elapsedMs)
        assertEquals(savedToday.apps.associate { it.packageName to it.completedMs },
            liveToday.apps.associate { it.packageName to it.completedMs })
        assertEquals(scan.completed.sumOf { it.end - it.start }, savedPrevious.elapsedMs + savedToday.elapsedMs)
    }

    @Test
    fun appTotalsAndElapsedUnionHandleDuplicatesInvalidIntervalsAndOverlap() {
        val a = UsageInterval("a", 100, 5_000)
        val scan = UsageScan(listOf(a, a, UsageInterval("a", 4_000, 6_000),
            UsageInterval("b", 3_000, 5_000), UsageInterval("invalid", 8_000, 7_000),
            UsageInterval("invalid", -1, 2_000)), UsageInterval("a", 5_500, 7_000), emptyList())
        val projection = scan.project(1_000, 8_000, includeProvisional = true)
        assertEquals(listOf(AppUsageTotals("a", 5_000, 1_000, 1_000, 7_000),
            AppUsageTotals("b", 2_000, 0, 3_000, 5_000)), projection.apps)
        assertEquals(8_000L, projection.attributedMs)
        assertEquals(6_000L, projection.elapsedMs)
        assertTrue(projection.hasOverlap)
        assertFalse(UsageScan(listOf(a, a), null, emptyList()).project(0, 10_000).hasOverlap)
    }

    @Test
    fun currentDailyRecordOnlyGrowsWhenTheSavedWindowCanBeReproduced() {
        val record = DailyAppUsage("2026-03-08", "a", null, 2_000, 1_000, 4_000)
        val first = UsageInterval("a", 1_000, 2_000)
        val second = UsageInterval("a", 3_000, 4_000)
        val third = UsageInterval("a", 5_000, 9_000)
        val partial = UsageScan(listOf(first, second, third), null, listOf(UsageGap(2_000, 3_000)))
        assertEquals(UsageCoverage.PARTIAL, partial.coverage(0, 10_000))
        assertTrue(partial.canExtendDailyTotal(record, partial.project(0, 10_000).apps.single()))

        val missingPrevious = partial.copy(completed = listOf(first, third))
        assertFalse(missingPrevious.canExtendDailyTotal(record, missingPrevious.project(0, 10_000).apps.single()))
        val legacy = record.copy(durationMs = 2_500)
        assertFalse(partial.canExtendDailyTotal(legacy, partial.project(0, 10_000).apps.single()))
        val repeated = partial.copy(completed = listOf(first, second))
        assertFalse(repeated.canExtendDailyTotal(record, repeated.project(0, 10_000).apps.single()))
    }
}
