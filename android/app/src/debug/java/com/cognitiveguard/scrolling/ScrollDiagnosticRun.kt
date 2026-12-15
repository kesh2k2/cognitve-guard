package com.cognitiveguard.scrolling

import com.cognitiveguard.content.ContentDeviceState.Eligibility

internal const val SCROLL_EVENT = 0x1000
internal const val WINDOW_EVENT = 0x20
internal const val SCROLL_BUFFER_CAPACITY = 4096
internal val SCROLL_GAP_THRESHOLDS_MS = longArrayOf(2_000, 5_000, 10_000, 15_000, 30_000, 60_000)
private val gapBoundsMs = longArrayOf(0, 100, 500, 1_000, 2_000, 5_000, 10_000, 15_000, 30_000, 60_000)

internal enum class Rejection {
    EVENT_TYPE, INVALID_TIMESTAMP, OUT_OF_ORDER, SCREEN_OFF, LOCKED, DEVICE_UNKNOWN,
    UNEXPECTED_APP, NO_FOREGROUND_ATTRIBUTION, OUTSIDE_SESSION,
}

internal enum class Phase { SETUP, SCRIPTED_ACTIVITY, POST_ACTIVITY }

internal data class ScrollSchedule(val setupMs: Long, val activityMs: Long, val observationMs: Long) {
    val durationMs = setupMs + activityMs + observationMs

    init {
        require(setupMs in 0..60_000 && activityMs in 0..240_000 && observationMs in 1_000..120_000)
        require(durationMs <= 300_000)
    }

    fun phaseAt(offset: Long): Phase = when {
        offset < setupMs -> Phase.SETUP
        offset < setupMs + activityMs -> Phase.SCRIPTED_ACTIVITY
        else -> Phase.POST_ACTIVITY
    }
}

internal data class EpisodeSummary(
    val gapLimitMs: Long, val episodes: Int, val singles: Int, val longestSpanMs: Long, val totalSpanMs: Long,
)

internal data class ScrollSummary(
    val id: String,
    val packages: List<String>,
    val schedule: ScrollSchedule,
    val reason: String,
    val durationMs: Long,
    val observedMs: Long,
    val received: Long,
    val accepted: Long,
    val rejected: Map<Rejection, Long>,
    val repeatedTimestamp: Long,
    val perPackage: Map<String, Long>,
    val perPhase: Map<Phase, Long>,
    val observedPerPhaseMs: Map<Phase, Long>,
    val minGapMs: Long?,
    val maxGapMs: Long?,
    val meanGapMs: Double?,
    val medianRetainedGapMs: Double?,
    val allGapCount: Long,
    val retainedGapCount: Int,
    val gapHistogram: Map<String, Long>,
    val eventsPerObservedMinute: Double?,
    val bufferCapacity: Int,
    val bufferSize: Int,
    val droppedFromBuffer: Long,
    val episodes: List<EpisodeSummary>,
    val timedCallbacks: Long,
    val meanCallbackMicros: Double?,
    val maxCallbackMicros: Double?,
)

/** Callback path keeps counters and fixed-size primitive rings. Sorting is done only for a requested summary. */
internal class ScrollDiagnosticRun(
    private val id: String,
    selected: Set<String>,
    private val startedAt: Long,
    val schedule: ScrollSchedule,
    private val capacity: Int = SCROLL_BUFFER_CAPACITY,
) {
    private val selected = selected.toSet()
    val deadline = startedAt + schedule.durationMs
    private val timestamps = LongArray(capacity)
    private val gaps = LongArray(capacity)
    private val segments = IntArray(capacity)
    private val histogram = LongArray(gapBoundsMs.size + 1)
    private val rejected = LongArray(Rejection.entries.size)
    private val phaseCounts = LongArray(Phase.entries.size)
    private val observedPhases = LongArray(Phase.entries.size)
    private val packageCounts = selected.associateWith { 0L }.toMutableMap()
    private var received = 0L
    private var accepted = 0L
    private var repeats = 0L
    private var gapCount = 0L
    private var gapTotal = 0L
    private var minimumGap = Long.MAX_VALUE
    private var maximumGap = 0L
    private var observedTotal = 0L
    private var foreground: String? = null
    private var enteredAt = startedAt
    private var latestWindow = startedAt
    private var lastScroll = -1L
    private var lastAccepted = -1L
    private var segment = 0
    private var finishedAt: Long? = null
    private var finishedReason: String? = null
    private var timedCallbacks = 0L
    private var elapsedCallbackNs = 0.0
    private var maxCallbackNs = 0L

    init {
        require(startedAt >= 0 && selected.isNotEmpty() && capacity in 1..SCROLL_BUFFER_CAPACITY)
    }

    fun onEvent(type: Int, packageName: String?, timestamp: Long, receivedAt: Long, device: Eligibility) {
        if (finishedAt != null) return
        if (type == SCROLL_EVENT) received++
        if (receivedAt >= deadline) {
            if (type == SCROLL_EVENT) reject(Rejection.OUTSIDE_SESSION)
            finish(deadline, "time-limit")
            return
        }
        val deviceReason = when (device) {
            Eligibility.ELIGIBLE -> null
            Eligibility.SCREEN_OFF -> Rejection.SCREEN_OFF
            Eligibility.LOCKED -> Rejection.LOCKED
            Eligibility.UNKNOWN -> Rejection.DEVICE_UNKNOWN
        }
        if (deviceReason != null) {
            if (type == SCROLL_EVENT) reject(deviceReason)
            finish(receivedAt, deviceReason.name)
            return
        }
        if (type != SCROLL_EVENT && type != WINDOW_EVENT) {
            reject(Rejection.EVENT_TYPE)
            return
        }
        if (timestamp <= 0 || timestamp < startedAt || timestamp > receivedAt) {
            if (type == SCROLL_EVENT) reject(Rejection.INVALID_TIMESTAMP)
            if (type == WINDOW_EVENT && timestamp >= startedAt) breakObservation(receivedAt)
            return
        }
        if (type == WINDOW_EVENT) {
            if (timestamp < maxOf(latestWindow, lastScroll)) {
                // A late transition cannot retroactively prove the earlier foreground state.
                breakObservation(receivedAt)
            } else {
                val next = packageName?.takeIf { it in selected }
                if (next != foreground) {
                    breakObservation(timestamp)
                    foreground = next
                    enteredAt = timestamp
                }
                latestWindow = timestamp
            }
            return
        }
        if (packageName == null || packageName !in selected) {
            reject(Rejection.UNEXPECTED_APP)
            if (timestamp >= maxOf(latestWindow, lastScroll)) breakObservation(timestamp)
            return
        }
        if (timestamp < maxOf(latestWindow, lastScroll)) {
            reject(Rejection.OUT_OF_ORDER)
            return
        }
        if (packageName != foreground) {
            reject(Rejection.NO_FOREGROUND_ATTRIBUTION)
            breakObservation(timestamp)
            return
        }
        val gap = if (lastAccepted >= 0) timestamp - lastAccepted else -1L
        if (gap >= 0) {
            if (gap == 0L) repeats++
            gapCount++
            gapTotal += gap
            minimumGap = minOf(minimumGap, gap)
            maximumGap = maxOf(maximumGap, gap)
            var bucket = 0
            while (bucket < gapBoundsMs.size && gap > gapBoundsMs[bucket]) bucket++
            histogram[bucket]++
        }
        val slot = (accepted % capacity).toInt()
        timestamps[slot] = timestamp
        gaps[slot] = gap
        segments[slot] = segment
        accepted++
        packageCounts[packageName] = packageCounts.getValue(packageName) + 1
        phaseCounts[schedule.phaseAt(timestamp - startedAt).ordinal]++
        lastAccepted = timestamp
        lastScroll = timestamp
    }

    private fun reject(reason: Rejection) {
        rejected[reason.ordinal]++
    }

    private fun observationDurations(until: Long, phases: LongArray): Long {
        if (foreground == null) return 0
        val elapsed = maxOf(0, until - enteredAt)
        val setupEnd = startedAt + schedule.setupMs
        val activityEnd = setupEnd + schedule.activityMs
        phases[Phase.SETUP.ordinal] += maxOf(0, minOf(until, setupEnd) - enteredAt)
        phases[Phase.SCRIPTED_ACTIVITY.ordinal] += maxOf(0, minOf(until, activityEnd) - maxOf(enteredAt, setupEnd))
        phases[Phase.POST_ACTIVITY.ordinal] += maxOf(0, until - maxOf(enteredAt, activityEnd))
        return elapsed
    }

    private fun breakObservation(until: Long) {
        observedTotal += observationDurations(until, observedPhases)
        foreground = null
        lastAccepted = -1
        // A subsequent window cannot resurrect this ended observation segment.
        latestWindow = maxOf(latestWindow, until)
        segment++
    }

    fun finish(now: Long, reason: String) {
        if (finishedAt != null) return
        val end = now.coerceIn(startedAt, deadline)
        breakObservation(end)
        finishedAt = end
        finishedReason = reason
    }

    fun recordCallbackTime(nanos: Long) {
        timedCallbacks++
        elapsedCallbackNs += nanos
        maxCallbackNs = maxOf(maxCallbackNs, nanos)
    }

    fun summary(now: Long): ScrollSummary {
        val end = finishedAt ?: now.coerceIn(startedAt, deadline)
        val phases = observedPhases.copyOf()
        val observed = observedTotal + observationDurations(end, phases)
        val size = minOf(accepted, capacity.toLong()).toInt()
        val retainedGaps = ArrayList<Long>(size)
        val candidates = SCROLL_GAP_THRESHOLDS_MS.map { ScrollEpisode(it) }
        var previousSegment = -1
        for (index in accepted - size until accepted) {
            val slot = (index % capacity).toInt()
            if (index > accepted - size && gaps[slot] >= 0) retainedGaps.add(gaps[slot])
            if (segments[slot] != previousSegment) candidates.forEach { it.close() }
            candidates.forEach { it.observe(timestamps[slot]) }
            previousSegment = segments[slot]
        }
        retainedGaps.sort()
        val middle = retainedGaps.size / 2
        val median = when {
            retainedGaps.isEmpty() -> null
            retainedGaps.size % 2 == 1 -> retainedGaps[middle].toDouble()
            else -> (retainedGaps[middle - 1] + retainedGaps[middle]) / 2.0
        }
        val distribution = histogram.indices.associate { index ->
            val label = when (index) {
                0 -> "0"
                gapBoundsMs.size -> ">${gapBoundsMs.last()}"
                else -> ">${gapBoundsMs[index - 1]}–${gapBoundsMs[index]}"
            }
            label to histogram[index]
        }
        return ScrollSummary(
            id, selected.sorted(), schedule, finishedReason ?: "active", end - startedAt, observed,
            received, accepted, Rejection.entries.associateWith { rejected[it.ordinal] }, repeats,
            packageCounts.toMap(), Phase.entries.associateWith { phaseCounts[it.ordinal] },
            Phase.entries.associateWith { phases[it.ordinal] },
            minimumGap.takeIf { gapCount > 0 }, maximumGap.takeIf { gapCount > 0 },
            if (gapCount > 0) gapTotal.toDouble() / gapCount else null, median, gapCount,
            retainedGaps.size, distribution, if (observed > 0) accepted * 60_000.0 / observed else null,
            capacity, size, accepted - size,
            candidates.mapIndexed { index, episode -> EpisodeSummary(
                SCROLL_GAP_THRESHOLDS_MS[index], episode.episodes, episode.singleEventEpisodes,
                episode.longestSpanMs, episode.totalSpanMs,
            ) },
            timedCallbacks, if (timedCallbacks > 0) elapsedCallbackNs / timedCallbacks / 1_000 else null,
            if (timedCallbacks > 0) maxCallbackNs / 1_000.0 else null,
        )
    }
}
