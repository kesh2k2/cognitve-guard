package com.cognitiveguard

internal enum class UsageEventType {
    RESUMED, PAUSED, STOPPED, SCREEN_ON, SCREEN_OFF, LOCKED, UNLOCKED, SHUTDOWN, STARTUP
}

internal data class UsageEvent(
    val time: Long,
    val type: UsageEventType,
    val packageName: String? = null,
    val activity: String? = null
)

internal data class UsageInterval(val packageName: String, val start: Long, val end: Long)
internal data class UsageGap(val start: Long, val end: Long)

internal enum class UsageCoverage(val value: String) {
    OBSERVED("observed"), PARTIAL("partial"), UNAVAILABLE("unavailable")
}

internal data class UsageScan(
    val completed: List<UsageInterval>,
    val provisional: UsageInterval?,
    val gaps: List<UsageGap>
) {
    fun coverage(start: Long, end: Long): UsageCoverage {
        if (start >= end) return UsageCoverage.UNAVAILABLE
        var knownFrom = start
        var hasGap = false
        for (gap in gaps) {
            if (gap.start >= end) break
            if (gap.end <= start) continue
            hasGap = true
            if (gap.start > knownFrom) return UsageCoverage.PARTIAL
            knownFrom = maxOf(knownFrom, gap.end)
        }
        return when {
            knownFrom >= end -> UsageCoverage.UNAVAILABLE
            hasGap -> UsageCoverage.PARTIAL
            else -> UsageCoverage.OBSERVED
        }
    }
}

/** Reduces metadata in timestamp order, without treating missing device state as active use. */
internal object UsageEventReducer {
    // Keep the existing one-second grace for a pause followed by a same-package resume.
    private const val ACTIVITY_TRANSITION_MS = 1_000L

    fun reduce(events: Sequence<UsageEvent>, start: Long, end: Long): UsageScan {
        require(start >= 0 && start < end)
        val completed = mutableListOf<UsageInterval>()
        val gaps = mutableListOf<UsageGap>()
        val eventsAtTimestamp = hashSetOf<UsageEvent>()
        var lastTime = start
        var screenOn: Boolean? = null
        var locked: Boolean? = null
        var packageName: String? = null
        var activity: String? = null
        var resumedAt = 0L
        var pausedAt: Long? = null
        var foregroundKnown = false
        var resumeAtStateBoundary: UsageEvent? = null

        fun recordGap(from: Long, to: Long) {
            if (to <= from) return
            val previous = gaps.lastOrNull()
            if (previous != null && from in previous.start..previous.end) {
                gaps[gaps.lastIndex] = previous.copy(end = maxOf(previous.end, to))
            } else {
                gaps.add(UsageGap(from, to))
            }
        }

        fun currentInterval(time: Long): UsageInterval? {
            val active = packageName ?: return null
            return if (time > resumedAt) UsageInterval(active, resumedAt, time) else null
        }

        fun close(time: Long) {
            currentInterval(pausedAt ?: time)?.let(completed::add)
            packageName = null
            activity = null
            pausedAt = null
        }

        fun resetDeviceState(time: Long) {
            // A restart does not provide a trustworthy end for an open activity.
            val pause = pausedAt
            if (pause != null) {
                close(pause)
            } else {
                if (packageName != null) recordGap(resumedAt, time)
                packageName = null
                activity = null
            }
            screenOn = null
            locked = null
            foregroundKnown = false
        }

        fun isBlocked() = screenOn == false || locked == true
        fun canAttributeUsage() = screenOn == true && locked == false
        fun stateKnown() = isBlocked() || (canAttributeUsage() && foregroundKnown)

        fun resume(event: UsageEvent) {
            val resumedPackage = event.packageName?.takeIf { it.isNotBlank() } ?: return
            if (!canAttributeUsage()) {
                resumeAtStateBoundary = event
                return
            }
            if (packageName != resumedPackage) {
                close(event.time)
                packageName = resumedPackage
                resumedAt = event.time
            }
            activity = event.activity
            pausedAt = null
            foregroundKnown = true
            resumeAtStateBoundary = null
        }

        for (event in events) {
            val time = event.time
            if (time < start || time >= end) continue
            if (time < lastTime) {
                resumeAtStateBoundary = null
                resetDeviceState(lastTime)
                var unknownFrom = time
                while ((completed.lastOrNull()?.end ?: 0L) > time) {
                    unknownFrom = minOf(unknownFrom, completed.removeAt(completed.lastIndex).start)
                }
                recordGap(unknownFrom, lastTime)
                continue
            }
            if (time != lastTime) {
                eventsAtTimestamp.clear()
                resumeAtStateBoundary = null
            }
            if (!eventsAtTimestamp.add(event)) continue
            if (!stateKnown()) recordGap(lastTime, time)
            lastTime = time
            val pause = pausedAt
            if (pause != null && (time - pause > ACTIVITY_TRANSITION_MS ||
                    (event.type == UsageEventType.RESUMED && event.packageName != packageName))) {
                close(pause)
            }
            when (event.type) {
                UsageEventType.SCREEN_OFF, UsageEventType.LOCKED -> {
                    if (event.type == UsageEventType.SCREEN_OFF) screenOn = false else locked = true
                    close(time)
                    foregroundKnown = false
                    resumeAtStateBoundary = null
                }
                UsageEventType.SCREEN_ON, UsageEventType.UNLOCKED -> {
                    if (event.type == UsageEventType.SCREEN_ON) screenOn = true else locked = false
                    // Equal timestamps confirm the boundary without backdating an earlier resume.
                    resumeAtStateBoundary?.let(::resume)
                }
                UsageEventType.STARTUP, UsageEventType.SHUTDOWN -> {
                    resumeAtStateBoundary = null
                    resetDeviceState(time)
                }
                UsageEventType.RESUMED -> resume(event)
                UsageEventType.PAUSED, UsageEventType.STOPPED -> {
                    if (resumeAtStateBoundary?.packageName == event.packageName) resumeAtStateBoundary = null
                    if (packageName != null && packageName == event.packageName &&
                        (activity == null || event.activity == null || activity == event.activity)) {
                        if (pausedAt == null) {
                            if (event.type == UsageEventType.STOPPED) close(time) else pausedAt = time
                        }
                    }
                }
            }
        }

        if (!stateKnown()) recordGap(lastTime, end)
        pausedAt?.let { if (end - it > ACTIVITY_TRANSITION_MS) close(it) }
        return UsageScan(completed, currentInterval(pausedAt ?: end), gaps.sortedBy { it.start })
    }
}
