package com.cognitiveguard

import org.junit.Assert.*
import org.junit.Test

class UsageHistoryPolicyTest {
    @Test
    fun explicitImportAndExistingUsersKeepTheirHistoryAndStartNowExcludesIt() {
        assertEquals(50L, UsageHistoryPolicy.onboarding("import", 200, 50).collectionStartMs)
        assertEquals(0L, UsageHistoryPolicy.existing.collectionStartMs)
        assertEquals(200L, UsageHistoryPolicy.onboarding("from-now", 200, 50).collectionStartMs)
        assertThrows(IllegalArgumentException::class.java) { UsageHistoryPolicy.onboarding("existing", 200, 50) }
    }

    @Test
    fun deletionAndClockRollbackCannotReopenExcludedHistory() {
        val deleted = UsageHistoryPolicy.onboarding("import", 200, 50).afterDeletion(300)
        assertEquals(UsageHistoryPolicy("import", 300), deleted)
        assertEquals(deleted, deleted.afterDeletion(250))
        assertEquals(400L, deleted.afterDeletion(400).collectionStartMs)
    }

    @Test
    fun recoveryClipsCompletedAndLiveIntervalsAndMarksExcludedTimeUnavailable() {
        val scan = UsageScan(
            listOf(UsageInterval("a", 10, 20), UsageInterval("b", 30, 80)),
            UsageInterval("a", 90, 150),
            emptyList()
        )
        val recovered = scan.afterCutoff(0, 50, 150)
        assertEquals(listOf(UsageInterval("b", 50, 80)), recovered.completed)
        assertEquals(UsageCoverage.UNAVAILABLE, recovered.coverage(0, 50))
        assertEquals(UsageCoverage.PARTIAL, recovered.coverage(0, 100))
        assertEquals(UsageInterval("a", 100, 150), scan.afterCutoff(0, 100, 150).provisional)
        assertEquals(0L, scan.afterCutoff(0, 150, 150).project(0, 150, includeProvisional = true).elapsedMs)
    }
}
