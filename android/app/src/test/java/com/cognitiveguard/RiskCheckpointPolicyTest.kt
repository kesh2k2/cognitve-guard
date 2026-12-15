package com.cognitiveguard

import java.util.concurrent.CancellationException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RiskCheckpointPolicyTest {
    @Test
    fun sameTargetKeepsRevisionWhileChangeAndClearAdvanceIt() {
        val first = RiskTargetPreference(null, 0)
        val configured = first.next(86_400_000.0)
        assertEquals(1L, configured.revision)
        assertEquals(configured, configured.next(86_400_000.0))
        val cleared = configured.next(null)
        assertEquals(2L, cleared.revision)
        assertNull(cleared.durationMs)
        assertEquals(cleared, cleared.next(null))
    }

    @Test
    fun targetRejectsFractionalOutOfRangeAndNonFiniteValues() {
        for (value in listOf(0.0, -1.0, 1.5, 86_400_001.0, Double.NaN, Double.POSITIVE_INFINITY)) {
            try {
                RiskTargetPreference(null, 0).next(value)
                throw AssertionError("Accepted invalid target")
            } catch (_: IllegalArgumentException) {
                // Expected.
            }
        }
    }

    @Test(expected = CancellationException::class)
    fun aQueuedWriteCannotReuseThePreviousRequestGeneration() {
        val requests = RiskCheckpointRequests()
        val first = requests.advance()
        requests.recheck(first)
        val second = requests.advance()
        requests.recheck(second)
        requests.recheck(first)
    }
}
