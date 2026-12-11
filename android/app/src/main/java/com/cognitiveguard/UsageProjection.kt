package com.cognitiveguard

import com.cognitiveguard.database.DailyAppUsage
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

internal class UsageCalendar(timeZone: TimeZone) {
    private val calendar = Calendar.getInstance(timeZone)
    private val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        this.timeZone = timeZone
        isLenient = false
    }
    private val atNoon = SimpleDateFormat("yyyy-MM-dd HH", Locale.US).apply {
        this.timeZone = timeZone
        isLenient = false
    }

    fun date(time: Long): String = format.format(Date(time))

    fun parseDate(date: String): Long = midnight(requireNotNull(atNoon.parse("$date 12")).time)

    fun midnight(time: Long, daysFromDate: Int = 0): Long = calendar.apply {
        timeInMillis = time
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
        add(Calendar.DAY_OF_YEAR, daysFromDate)
        // A DST jump at midnight may have moved the original hour forward.
        set(Calendar.HOUR_OF_DAY, 0)
    }.timeInMillis
}

internal data class AppUsageTotals(
    val packageName: String,
    val completedMs: Long,
    val provisionalMs: Long,
    val first: Long,
    val last: Long
) {
    val totalMs: Long get() = completedMs + provisionalMs
}

internal data class UsageProjection(
    val apps: List<AppUsageTotals>,
    val elapsedMs: Long,
    val hasOverlap: Boolean
) {
    val attributedMs: Long get() = apps.sumOf { it.totalMs }
}

/** Clips to a half-open window and counts overlaps only once in elapsed time. */
internal fun UsageScan.project(
    start: Long,
    end: Long,
    excluded: Set<String> = emptySet(),
    includeProvisional: Boolean = false
): UsageProjection {
    fun clip(interval: UsageInterval): UsageInterval? {
        val first = maxOf(start, interval.start)
        val last = minOf(end, interval.end)
        if (interval.start < 0 || interval.packageName.isBlank() || interval.packageName in excluded ||
            first >= last) return null
        return interval.copy(start = first, end = last)
    }

    val closed = completed.distinct().mapNotNull(::clip)
    val live = if (includeProvisional) provisional?.let(::clip) else null
    val all = if (live == null) closed else closed + live
    val completedByApp = closed.groupBy { it.packageName }
    val apps = all.groupBy { it.packageName }.map { (pkg, intervals) ->
        val completedMs = intervalUnion(completedByApp[pkg].orEmpty()).duration
        val provisionalMs = if (live?.packageName == pkg) intervalUnion(intervals).duration - completedMs else 0L
        AppUsageTotals(pkg, completedMs, provisionalMs,
            intervals.minOf { it.start }, intervals.maxOf { it.end })
    }
    val elapsed = intervalUnion(all)
    return UsageProjection(apps, elapsed.duration, elapsed.overlaps)
}

/** Extend a current-day row only when the new scan can reproduce its saved duration. */
internal fun UsageScan.canExtendDailyTotal(previous: DailyAppUsage, app: AppUsageTotals): Boolean {
    if (app.packageName != previous.packageName || app.completedMs <= previous.durationMs ||
        app.first > previous.firstTimestamp || app.last < previous.lastTimestamp ||
        previous.firstTimestamp >= previous.lastTimestamp) return false

    val savedWindow = completed.asSequence()
        .filter { it.packageName == previous.packageName }
        .map { it.copy(start = maxOf(it.start, previous.firstTimestamp), end = minOf(it.end, previous.lastTimestamp)) }
        .filter { it.start < it.end }
        .toList()
    return intervalUnion(savedWindow).duration == previous.durationMs
}

private data class IntervalUnion(val duration: Long, val overlaps: Boolean)

private fun intervalUnion(intervals: List<UsageInterval>): IntervalUnion {
    var duration = 0L
    var end = 0L
    var overlaps = false
    for (interval in intervals.sortedBy { it.start }) {
        if (interval.start < end) overlaps = true
        duration += maxOf(0, interval.end - maxOf(end, interval.start))
        end = maxOf(end, interval.end)
    }
    return IntervalUnion(duration, overlaps)
}
