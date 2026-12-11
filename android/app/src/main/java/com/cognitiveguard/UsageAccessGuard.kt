package com.cognitiveguard

import java.util.concurrent.atomic.AtomicLong

internal class UsageAccessException(val code: String) :
    IllegalStateException("Usage Access permission is required.")

internal class UsageAccessGuard(private val isGranted: () -> Boolean) {
    private val generation = AtomicLong()

    fun invalidate() {
        generation.incrementAndGet()
    }

    inner class Request internal constructor(val generationAtStart: Long) {
        fun recheck() {
            if (generation.get() != generationAtStart || !isGranted() ||
                generation.get() != generationAtStart) {
                throw UsageAccessException("USAGE_ACCESS_REVOKED")
            }
        }

        fun <T> read(action: () -> T): T {
            recheck()
            val result = try {
                action()
            } catch (error: Exception) {
                recheck()
                throw error
            }
            recheck()
            return result
        }
    }

    fun begin(): Request {
        val atStart = generation.get()
        if (!isGranted()) throw UsageAccessException("USAGE_ACCESS_REQUIRED")
        return Request(atStart).also { it.recheck() }
    }

}
