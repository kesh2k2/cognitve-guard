package com.cognitiveguard

import java.util.concurrent.CancellationException
import java.util.concurrent.atomic.AtomicLong

internal class RiskCheckpointRequests {
    private val generation = AtomicLong()

    fun advance(): String = generation.incrementAndGet().toString()

    fun recheck(expected: String) {
        if (generation.get().toString() != expected) throw CancellationException()
    }
}
