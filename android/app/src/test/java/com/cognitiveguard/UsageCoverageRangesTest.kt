package com.cognitiveguard

import com.cognitiveguard.database.AppUsageSession
import org.junit.Assert.assertEquals
import org.junit.Test

class UsageCoverageRangesTest {
    @Test
    fun unsettledCarryInCannotCertifyYesterdayButDoesNotHideLiveObservation() {
        val archived = listOf(UsageTimeRange(0, 100))
        val live = listOf(UsageTimeRange(100, 140), UsageTimeRange(145, 180))
        assertEquals(
            listOf(UsageTimeRange(0, 80), UsageTimeRange(100, 140), UsageTimeRange(145, 180)),
            snapshotObservedRanges(archived, live, UsageInterval("a", 80, 180), 100)
        )
        val settled = listOf(UsageTimeRange(0, 140), UsageTimeRange(145, 180))
        assertEquals(settled, snapshotObservedRanges(archived, live, null, 100))
        assertEquals(settled, snapshotObservedRanges(archived, live, UsageInterval("a", 150, 180), 100))
    }

    @Test
    fun unknownAndOverlappingGapsCannotBecomeObservedZero() {
        val scan = UsageScan(emptyList(), null, listOf(UsageGap(10, 30), UsageGap(20, 40), UsageGap(45, 90)))
        assertEquals(listOf(UsageTimeRange(40, 45), UsageTimeRange(90, 100)), scan.observedRanges(25, 100))
        assertEquals(emptyList<UsageTimeRange>(), scan.observedRanges(30, 30))
    }

    @Test
    fun legacyMismatchLeavesCoverageUnverifiedWhileExactRowsAreSafe() {
        val date = "2026-03-08"
        val exact = AppUsageSession("a", 20, 30, date)
        val conflict = AppUsageSession("b", 45, 90, date)
        val old = AppUsageSession("c", 40, 80, date)
        assertEquals(
            listOf(UsageTimeRange(10, 40), UsageTimeRange(90, 100)),
            verifiedUsageRanges(listOf(UsageTimeRange(10, 100)), listOf(exact, conflict),
                listOf(exact, old), listOf(conflict))
        )
        assertEquals(listOf(UsageTimeRange(10, 40)),
            mergeUsageRanges(listOf(UsageTimeRange(25, 40), UsageTimeRange(10, 25))))
    }
}
