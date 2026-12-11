package com.cognitiveguard

import org.junit.Assert.*
import org.junit.Test

class UsageAccessGuardTest {
    @Test
    fun denialSkipsTheOperation() {
        val guard = UsageAccessGuard { false }
        val error = assertThrows(UsageAccessException::class.java) {
            guard.begin().read { fail("Read without Usage Access") }
        }
        assertEquals("USAGE_ACCESS_REQUIRED", error.code)
    }

    @Test
    fun revocationAfterEventReadPreventsWriting() {
        var granted = true
        val guard = UsageAccessGuard { granted }
        val request = guard.begin()
        val error = assertThrows(UsageAccessException::class.java) {
            request.read {
                granted = false
                request.recheck()
                fail("Write after revocation")
            }
        }
        assertEquals("USAGE_ACCESS_REVOKED", error.code)
    }

    @Test
    fun revocationAfterProcessingSuppressesTheResult() {
        var granted = true
        val guard = UsageAccessGuard { granted }
        val error = assertThrows(UsageAccessException::class.java) {
            guard.begin().read {
                granted = false
                listOf("sensitive data")
            }
        }
        assertEquals("USAGE_ACCESS_REVOKED", error.code)
    }

    @Test
    fun nativeFailureWhileGrantedIsNotMisclassifiedAsRevocation() {
        val guard = UsageAccessGuard { true }
        val error = IllegalStateException("Native failure")
        assertSame(error, assertThrows(IllegalStateException::class.java) {
            guard.begin().read { throw error }
        })
        assertEquals(emptyList<String>(), guard.begin().read { emptyList<String>() })
    }

    @Test
    fun revokeThenRestoreCannotAuthorizeARequestFromAnOlderGeneration() {
        var granted = true
        val guard = UsageAccessGuard { granted }
        val queued = guard.begin()
        val running = guard.begin()
        val error = assertThrows(UsageAccessException::class.java) {
            running.read {
                granted = false
                guard.invalidate()
                granted = true
                guard.invalidate()
                running.recheck()
                fail("Old transaction continued after revocation")
            }
        }
        assertEquals("USAGE_ACCESS_REVOKED", error.code)
        assertThrows(UsageAccessException::class.java) {
            queued.read { fail("Old queued request ran after restoration") }
        }
        assertEquals(42, guard.begin().read { 42 })
    }
}
