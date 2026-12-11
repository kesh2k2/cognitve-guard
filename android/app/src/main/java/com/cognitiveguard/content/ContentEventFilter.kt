package com.cognitiveguard.content

/**
 * Lightweight time-based event filter.
 *
 * Suppresses repeated events within a
 * configurable interval.
 *
 * Accepted events are interaction metadata,
 * not confirmed short-form video views.
 */
class ContentEventFilter {

    private data class EventKey(

        val packageName: String,

        val eventType: ContentEventType
    )

    /**
     * Stores only the last accepted timestamp
     * for each supported package and event type.
     */
    private val lastAcceptedEvents =
        mutableMapOf<EventKey, Long>()

    /**
     * Determine whether an event should be
     * accepted for further processing.
     */
    @Synchronized
    fun shouldAccept(
        event: ContentEvent
    ): Boolean {

        if (!event.isValid) {
            return false
        }

        val key = EventKey(

            packageName = event.packageName,

            eventType = event.eventType
        )

        val minimumInterval =
            when (event.eventType) {

                ContentEventType.VIEW_SCROLLED ->
                    ContentConfig
                        .SCROLL_EVENT_INTERVAL_MS

                ContentEventType.WINDOW_STATE_CHANGED ->
                    ContentConfig
                        .WINDOW_EVENT_INTERVAL_MS
            }

        val lastAcceptedTime =
            lastAcceptedEvents[key]

        if (lastAcceptedTime != null) {

            // Reject duplicate or out-of-order
            // timestamps.
            if (
                event.eventUptimeMs <=
                    lastAcceptedTime
            ) {
                return false
            }

            val elapsedTime =
                event.eventUptimeMs -
                    lastAcceptedTime

            // Suppress rapid repeated events.
            if (elapsedTime < minimumInterval) {
                return false
            }
        }

        // Update only after accepting the event.
        lastAcceptedEvents[key] =
            event.eventUptimeMs

        return true
    }

    /**
     * Clear event filter state.
     *
     * Must be called when monitoring stops
     * or the service is disconnected.
     */
    @Synchronized
    fun reset() {

        lastAcceptedEvents.clear()
    }
}
