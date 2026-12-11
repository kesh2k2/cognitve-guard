package com.cognitiveguard

import com.cognitiveguard.database.AppUsageSession
import com.cognitiveguard.database.DailyAppUsage

internal const val USAGE_EVENTS = "usage-events"
internal const val SAVED_SESSIONS = "saved-sessions"
internal const val LEGACY_AGGREGATE = "legacy-aggregate"

/**
 * Today's event snapshot owns its completed intervals, including observed carry-in.
 * Older saved sessions are projected up to that boundary without changing SQLite.
 */
internal fun selectCompletedSessions(
    saved: List<AppUsageSession>,
    observed: List<UsageInterval>,
    today: Long,
    calendar: UsageCalendar
): List<AppUsageSession> {
    val current = observed.filter { it.end > today }
    val archiveEnd = minOf(today, current.minOfOrNull { it.start } ?: today)
    val lastEnd = mutableMapOf<String, Long>()
    val archived = saved.mapNotNull { row ->
        if (row.packageName.isBlank() || row.startTimestamp < 0) return@mapNotNull null
        val start = maxOf(row.startTimestamp, lastEnd[row.packageName] ?: 0L)
        val end = minOf(row.endTimestamp, archiveEnd)
        if (start >= end) return@mapNotNull null
        lastEnd[row.packageName] = end
        row.copy(startTimestamp = start, endTimestamp = end, usageDate = calendar.date(start), source = SAVED_SESSIONS)
    }
    return archived + current.map {
        AppUsageSession(it.packageName, it.start, it.end, calendar.date(it.start), USAGE_EVENTS)
    }
}

internal data class UsageDayRow(val record: DailyAppUsage, val source: String)

/** The same completed intervals drive session metrics and per-app totals on every calendar day. */
internal fun completedUsageDays(
    sessions: List<AppUsageSession>,
    legacy: List<DailyAppUsage>,
    from: Long,
    until: Long,
    today: String,
    calendar: UsageCalendar
): List<UsageDayRow> {
    val legacyByAppDay = legacy.associateBy { it.usageDate to it.packageName }
    val rows = mutableMapOf<Pair<String, String>, UsageDayRow>()
    for (session in sessions) {
        var cursor = maxOf(from, session.startTimestamp)
        val end = minOf(until, session.endTimestamp)
        while (cursor < end) {
            val date = calendar.date(cursor)
            val segmentEnd = minOf(end, calendar.midnight(cursor, 1))
            val key = date to session.packageName
            val previous = rows[key]
            val record = DailyAppUsage(date, session.packageName, legacyByAppDay[key]?.appName,
                (previous?.record?.durationMs ?: 0L) + segmentEnd - cursor,
                minOf(previous?.record?.firstTimestamp ?: cursor, cursor),
                maxOf(previous?.record?.lastTimestamp ?: segmentEnd, segmentEnd))
            val source = if (date == today) USAGE_EVENTS else SAVED_SESSIONS
            rows[key] = UsageDayRow(record, source)
            cursor = segmentEnd
        }
    }
    for ((key, row) in legacyByAppDay) {
        if (row.usageDate < today && row.durationMs > 0 && key !in rows) {
            rows[key] = UsageDayRow(row, LEGACY_AGGREGATE)
        }
    }
    return rows.values.toList()
}
