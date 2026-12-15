package com.cognitiveguard.scrolling

/** One accepted-event chain. The caller closes it on any observation boundary. */
internal class ScrollEpisode(private val gapLimitMs: Long, private val crossingLimitMs: Long? = null) {
    init {
        require(gapLimitMs >= 0 && (crossingLimitMs == null || crossingLimitMs > 0))
    }

    private var first = -1L
    private var last = -1L
    private var signalled = false
    var episodes = 0
        private set
    var singleEventEpisodes = 0
        private set
    var longestSpanMs = 0L
        private set
    var totalSpanMs = 0L
        private set
    var currentSpanMs = 0L
        private set

    fun observe(timestamp: Long): Boolean {
        require(timestamp >= 0 && timestamp >= last)
        if (last < 0 || timestamp - last > gapLimitMs) {
            close()
            first = timestamp
            episodes++
            singleEventEpisodes++
        } else {
            // A repeat timestamp still means a multi-event episode.
            if (eventCount == 1) singleEventEpisodes--
        }
        last = timestamp
        eventCount++
        val span = last - first
        totalSpanMs += span - currentSpanMs
        currentSpanMs = span
        longestSpanMs = maxOf(longestSpanMs, span)
        if (!signalled && crossingLimitMs != null && span >= crossingLimitMs) {
            signalled = true
            return true
        }
        return false
    }

    private var eventCount = 0

    fun close() {
        last = -1
        currentSpanMs = 0
        eventCount = 0
        signalled = false
    }
}
