package com.cognitiveguard

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import com.cognitiveguard.database.AppUsageSession
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** Extract observed, completed foreground sessions. No synthetic end at now. */
internal class SessionTrackingEngine {
    @Suppress("DEPRECATION")
    fun detect(
        manager: UsageStatsManager,
        queryStart: Long,
        queryEnd: Long,
        excluded: Set<String>,
        timeZone: TimeZone
    ): List<AppUsageSession> {
        require(queryStart < queryEnd)
        val events = manager.queryEvents(queryStart, queryEnd)
            ?: return emptyList()
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
            this.timeZone = timeZone
        }
        val result = mutableListOf<AppUsageSession>()
        var active: String? = null
        var activity: String? = null
        var start = 0L
        var interactive = true
        var pendingPause: Long? = null
        var lastTime = queryStart

        fun close(end: Long) {
            val pkg = active
            if (pkg != null && pkg !in excluded && end > start) {
                result.add(AppUsageSession(pkg, start, end, format.format(Date(start))))
            }
            active = null
            activity = null
            pendingPause = null
        }

        val event = UsageEvents.Event()
        while (events.hasNextEvent()) {
            if (!events.getNextEvent(event)) break
            val time = event.timeStamp
            if (time < lastTime || time >= queryEnd) continue
            lastTime = time
            val type = event.eventType
            val pkg = event.packageName
            val pause = pendingPause
            // A short same-package activity transition is treated as one session.
            if (pause != null && (time - pause > 1000L ||
                    (type == UsageEvents.Event.MOVE_TO_FOREGROUND && pkg != active))) {
                close(pause)
            }
            when (type) {
                UsageEvents.Event.SCREEN_NON_INTERACTIVE,
                UsageEvents.Event.KEYGUARD_SHOWN,
                UsageEvents.Event.DEVICE_SHUTDOWN,
                UsageEvents.Event.DEVICE_STARTUP -> {
                    close(pendingPause ?: time)
                    interactive = false
                }
                UsageEvents.Event.SCREEN_INTERACTIVE,
                UsageEvents.Event.KEYGUARD_HIDDEN -> interactive = true
                UsageEvents.Event.MOVE_TO_FOREGROUND -> {
                    if (!interactive || pkg.isNullOrBlank()) continue
                    if (active != pkg) {
                        close(pendingPause ?: time)
                        active = pkg
                        start = time
                    }
                    activity = event.className
                    pendingPause = null
                }
                UsageEvents.Event.MOVE_TO_BACKGROUND -> {
                    if (active == pkg && active != null &&
                        (activity == null || event.className == null || activity == event.className)) {
                        if (pendingPause == null) pendingPause = time
                    }
                }
            }
        }
        // Allow the transition window to settle before persisting a pause.
        pendingPause?.let { if (queryEnd - it > 1000L) close(it) }
        return result
    }
}
