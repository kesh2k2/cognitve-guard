package com.cognitiveguard

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager

/** Adapts Android event metadata to the shared reducer without copying the event stream. */
internal class SessionTrackingEngine {
    fun scan(manager: UsageStatsManager, start: Long, end: Long): UsageScan {
        val events = manager.queryEvents(start, end)
        val input = sequence {
            val event = UsageEvents.Event()
            while (events != null && events.hasNextEvent() && events.getNextEvent(event)) {
                val type = eventType(event.eventType) ?: continue
                yield(UsageEvent(event.timeStamp, type, event.packageName, event.className))
            }
        }
        return UsageEventReducer.reduce(input, start, end)
    }

    private fun eventType(type: Int): UsageEventType? = when (type) {
        UsageEvents.Event.ACTIVITY_RESUMED -> UsageEventType.RESUMED
        UsageEvents.Event.ACTIVITY_PAUSED -> UsageEventType.PAUSED
        UsageEvents.Event.ACTIVITY_STOPPED -> UsageEventType.STOPPED
        UsageEvents.Event.SCREEN_INTERACTIVE -> UsageEventType.SCREEN_ON
        UsageEvents.Event.SCREEN_NON_INTERACTIVE -> UsageEventType.SCREEN_OFF
        UsageEvents.Event.KEYGUARD_SHOWN -> UsageEventType.LOCKED
        UsageEvents.Event.KEYGUARD_HIDDEN -> UsageEventType.UNLOCKED
        UsageEvents.Event.DEVICE_SHUTDOWN -> UsageEventType.SHUTDOWN
        UsageEvents.Event.DEVICE_STARTUP -> UsageEventType.STARTUP
        else -> null
    }
}
