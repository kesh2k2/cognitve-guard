package com.cognitiveguard

internal data class UsageHistoryPolicy(val importChoice: String, val collectionStartMs: Long) {
    fun afterDeletion(now: Long) = copy(collectionStartMs = maxOf(collectionStartMs, now))

    companion object {
        val existing = UsageHistoryPolicy("existing", 0)

        fun onboarding(choice: String, now: Long, importStart: Long): UsageHistoryPolicy {
            require(importStart in 0..now)
            return when (choice) {
                "import" -> UsageHistoryPolicy(choice, importStart)
                "from-now" -> UsageHistoryPolicy(choice, now)
                else -> throw IllegalArgumentException("Select a usage history preference.")
            }
        }
    }
}

/** Pre-cutoff device events supply state context only. They never become recorded time. */
internal fun UsageScan.afterCutoff(windowStart: Long, cutoff: Long, asOf: Long): UsageScan {
    if (cutoff <= windowStart) return this
    fun clip(interval: UsageInterval): UsageInterval? =
        if (interval.end <= cutoff) null else interval.copy(start = maxOf(interval.start, cutoff))

    val boundary = minOf(cutoff, asOf)
    return UsageScan(
        completed.mapNotNull(::clip),
        provisional?.let(::clip),
        listOf(UsageGap(windowStart, boundary)) +
            gaps.filter { it.end > boundary }.map { it.copy(start = maxOf(it.start, boundary)) }
    )
}
