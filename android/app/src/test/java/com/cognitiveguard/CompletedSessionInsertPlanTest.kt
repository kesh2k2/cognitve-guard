package com.cognitiveguard

import com.cognitiveguard.database.AppUsageSession
import com.cognitiveguard.database.planCompletedSessionInserts
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CompletedSessionInsertPlanTest {
    private fun session(pkg: String, start: Long, end: Long) =
        AppUsageSession(pkg, start, end, "2026-03-08")

    @Test
    fun repeatScanIgnoresExactDuplicateAndKeepsAdjacentSession() {
        val saved = session("a", 100, 300)
        val adjacent = session("b", 300, 400)
        val plan = planCompletedSessionInserts(
            listOf(saved, saved.copy(usageDate = "2026-03-07"), adjacent),
            listOf(saved)
        )
        assertEquals(listOf(adjacent), plan.inserts)
        assertTrue(plan.conflicts.isEmpty())
        val repeat = planCompletedSessionInserts(listOf(saved, adjacent), listOf(saved, adjacent))
        assertTrue(repeat.inserts.isEmpty())
        assertTrue(repeat.conflicts.isEmpty())
    }

    @Test
    fun reportsCrossAppLegacyOverlapAndConflictsWithinTheNewBatch() {
        val legacy = session("a", 100, 300)
        val crossApp = session("b", 200, 400)
        val insert = session("b", 300, 500)
        val overlapsInsert = session("b", 400, 600)
        val plan = planCompletedSessionInserts(listOf(crossApp, insert, overlapsInsert), listOf(legacy))
        assertEquals(listOf(insert), plan.inserts)
        assertEquals(listOf(crossApp, overlapsInsert), plan.conflicts)
    }
}
