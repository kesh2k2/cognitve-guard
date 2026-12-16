package com.cognitiveguard

import com.cognitiveguard.database.AppUsageSession

internal data class UsageTimeRange(val start: Long, val end: Long) {
    fun clip(from: Long, until: Long): UsageTimeRange? {
        val first = maxOf(start, from)
        val last = minOf(end, until)
        return if (first < last) UsageTimeRange(first, last) else null
    }
}

internal fun mergeUsageRanges(ranges: List<UsageTimeRange>): List<UsageTimeRange> {
    val merged = mutableListOf<UsageTimeRange>()
    for (range in ranges.sortedBy { it.start }) {
        if (range.start >= range.end) continue
        val last = merged.lastOrNull()
        if (last != null && range.start <= last.end) {
            merged[merged.lastIndex] = last.copy(end = maxOf(last.end, range.end))
        } else {
            merged.add(range)
        }
    }
    return merged
}

internal fun subtractUsageRanges(
    windows: List<UsageTimeRange>,
    exclusions: List<UsageTimeRange>
): List<UsageTimeRange> {
    val blocked = mergeUsageRanges(exclusions)
    val result = mutableListOf<UsageTimeRange>()
    var index = 0
    for (window in mergeUsageRanges(windows)) {
        var cursor = window.start
        while (index < blocked.size && blocked[index].end <= cursor) index++
        while (index < blocked.size && blocked[index].start < window.end) {
            val gap = blocked[index]
            if (gap.start > cursor) result.add(UsageTimeRange(cursor, gap.start))
            cursor = maxOf(cursor, gap.end)
            if (gap.end >= window.end) break
            index++
        }
        if (cursor < window.end) result.add(UsageTimeRange(cursor, window.end))
    }
    return result
}

internal fun UsageScan.observedRanges(from: Long, until: Long): List<UsageTimeRange> =
    subtractUsageRanges(listOf(UsageTimeRange(from, until)), gaps.map { UsageTimeRange(it.start, it.end) })

/** The historic part of an open visit cannot certify completed usage or inactivity. */
internal fun snapshotObservedRanges(
    archived: List<UsageTimeRange>,
    live: List<UsageTimeRange>,
    provisional: UsageInterval?,
    localMidnight: Long
): List<UsageTimeRange> {
    val unsettled = provisional?.let { UsageTimeRange(it.start, minOf(it.end, localMidnight)) }
    return subtractUsageRanges(archived + live, listOfNotNull(unsettled))
}

/** Certify only periods where the saved rows can reproduce the observed completed intervals. */
internal fun verifiedUsageRanges(
    observed: List<UsageTimeRange>,
    candidates: List<AppUsageSession>,
    saved: List<AppUsageSession>,
    conflicts: List<AppUsageSession>,
): List<UsageTimeRange> {
    val current = candidates.map { Triple(it.packageName, it.startTimestamp, it.endTimestamp) }.toSet()
    val mismatches = saved.filter { Triple(it.packageName, it.startTimestamp, it.endTimestamp) !in current }
    return subtractUsageRanges(observed, (mismatches + conflicts).map {
        UsageTimeRange(it.startTimestamp, it.endTimestamp)
    })
}
