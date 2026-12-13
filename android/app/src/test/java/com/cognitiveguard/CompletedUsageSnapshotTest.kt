package com.cognitiveguard

import com.cognitiveguard.database.AppUsageSession
import com.cognitiveguard.database.DailyAppUsage
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CompletedUsageSnapshotTest {
    private val calendar = UsageCalendar(TimeZone.getTimeZone("UTC"))
    private val today = calendar.parseDate("2026-03-08")
    private val yesterday = calendar.date(today - 1)
    private val date = calendar.date(today)

    @Test
    fun liveCompletedTimeAndAnalyticsUseTheSameIntervalsAcrossMidnight() {
        val completed = listOf(
            UsageInterval("a", today - 200, today + 100),
            UsageInterval("b", today + 100, today + 200),
            UsageInterval("a", today + 200, today + 500)
        )
        val live = UsageInterval("a", today + 750, today + 1_000)
        val scan = UsageScan(completed, live, emptyList())
        val saved = listOf(
            AppUsageSession("a", today - 300, today + 350, yesterday),
            AppUsageSession("a", today + 400, today + 850, date)
        )
        val selected = selectCompletedSessions(saved, completed, today, calendar)
        val days = completedUsageDays(selected, emptyList(), today - 500, today + 1_000, date, calendar)
        val appToday = days.single { it.record.packageName == "a" && it.record.usageDate == date }
        val appLive = scan.project(today, today + 1_000, includeProvisional = true).apps.single { it.packageName == "a" }
        assertEquals(400L, appToday.record.durationMs)
        assertEquals(USAGE_EVENTS, appToday.source)
        assertEquals(300L, days.single { it.record.usageDate == yesterday }.record.durationMs)
        assertEquals(appToday.record.durationMs, appLive.completedMs)
        assertEquals(250L, appLive.provisionalMs)
        assertEquals(650L, appLive.totalMs)
        assertEquals(today + 850, saved.last().endTimestamp)
        assertTrue(selected.none { it.startTimestamp == today + 400 })
    }

    @Test
    fun legacyAggregatesRemainSeparateAndCannotFillUnknownToday() {
        val older = DailyAppUsage(yesterday, "a", "Example", 950, today - 1_000, today - 50)
        val legacyOnly = older.copy(packageName = "b")
        val staleToday = older.copy(usageDate = date, firstTimestamp = today, lastTimestamp = today + 950)
        val original = listOf(older, legacyOnly, staleToday)
        val sessions = selectCompletedSessions(
            listOf(AppUsageSession("a", today - 750, today - 500, yesterday)),
            emptyList(), today, calendar
        )
        val days = completedUsageDays(sessions, original, today - 2_000, today + 1_000, date, calendar)
        assertEquals(listOf(
            UsageDayRow(older.copy(durationMs = 250, firstTimestamp = today - 750, lastTimestamp = today - 500), SAVED_SESSIONS),
            UsageDayRow(legacyOnly, LEGACY_AGGREGATE)
        ), days)
        assertEquals(listOf(950L, 950L, 950L), original.map { it.durationMs })
    }
}
