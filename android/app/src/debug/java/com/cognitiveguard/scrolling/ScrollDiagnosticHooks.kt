package com.cognitiveguard.scrolling

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.database.ContentObserver
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import com.cognitiveguard.content.ContentDeviceState
import java.io.PrintWriter
import java.util.UUID
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit

/** All service callbacks and diagnostic controls run on the Android main thread. */
internal object ScrollDiagnosticHooks {

    private const val SCROLL_EVENT: Int =
        AccessibilityEvent.TYPE_VIEW_SCROLLED

    private const val WINDOW_EVENT: Int =
        AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED

    private val main = Handler(Looper.getMainLooper())
    internal val control = ScrollDiagnosticControl()
    private var service: AccessibilityService? = null
    private var device: ContentDeviceState? = null
    private var observesDeviceState = false
    private var observingPermission = false
    private val timeout = Runnable { stop("time-limit") }

    private val permissionObserver = object : ContentObserver(main) {
        override fun onChange(selfChange: Boolean) {
            refreshPermission()
            updateSubscription()
        }
    }

    fun connected(service: AccessibilityService, observesDeviceState: Boolean) {
        disconnected()
        this.service = service
        this.device = ContentDeviceState(service)
        this.observesDeviceState = observesDeviceState
        observingPermission = try {
            val resolver = service.contentResolver
            resolver.registerContentObserver(Settings.Secure.getUriFor(Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES),
                false, permissionObserver)
            resolver.registerContentObserver(Settings.Secure.getUriFor(Settings.Secure.ACCESSIBILITY_ENABLED),
                false, permissionObserver)
            true
        } catch (_: Exception) {
            runCatching { service.contentResolver.unregisterContentObserver(permissionObserver) }
            false
        }
        refreshPermission()
        updateSubscription()
    }

    fun refreshPermission() {
        val bound = service
        val enabled = if (bound == null || !observesDeviceState || !observingPermission) false else runCatching {
            val manager = bound.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
            val expected = ComponentName(bound, bound.javaClass)
            manager?.isEnabled == true &&
                manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK).any {
                    val info = it.resolveInfo.serviceInfo
                    ComponentName(info.packageName, info.name) == expected
                }
        }.getOrDefault(false)
        control.permission(enabled)
        if (!enabled) main.removeCallbacks(timeout)
    }

    private fun updateSubscription(): Boolean {
        val bound = service ?: return false
        return try {
            val info = bound.serviceInfo ?: return false
            val active = control.active != null && control.permitted
            info.eventTypes = if (active) SCROLL_EVENT or WINDOW_EVENT else 0
            info.notificationTimeout = 0
            bound.serviceInfo = info
            true
        } catch (_: Exception) {
            false
        }
    }

    fun enable(value: Boolean) {
        control.enable(value)
        if (!value) main.removeCallbacks(timeout)
        refreshPermission()
        updateSubscription()
    }

    fun grant(packages: Set<String>, installed: Set<String>): Boolean {
        refreshPermission()
        return control.grant(packages, installed)
    }

    fun start(schedule: ScrollSchedule): Boolean {
        refreshPermission()
        if (device?.isProcessingAllowed() != true) return false
        if (!control.start(UUID.randomUUID().toString(), SystemClock.uptimeMillis(), schedule)) return false
        if (!updateSubscription()) {
            control.revoke()
            updateSubscription()
            return false
        }
        main.postAtTime(timeout, control.active!!.deadline)
        return true
    }

    fun stop(reason: String) {
        control.stop(SystemClock.uptimeMillis(), reason)
        main.removeCallbacks(timeout)
        updateSubscription()
    }

    fun revoke() {
        control.revoke()
        main.removeCallbacks(timeout)
        updateSubscription()
    }

    fun summary(): ScrollSummary? {
        refreshPermission()
        if (control.active == null) updateSubscription()
        return (control.active ?: control.completed)?.summary(SystemClock.uptimeMillis())
    }

    fun dump(writer: PrintWriter, args: Array<out String>): Boolean {
        if (!args.contains("scroll-feasibility")) return false
        val result = if (Looper.myLooper() == main.looper) summary()?.format() else {
            val read = FutureTask { summary()?.format() }
            main.post(read)
            try {
                read.get(1, TimeUnit.SECONDS)
            } catch (_: Exception) {
                read.cancel(false)
                null
            }
        }
        writer.println("CG_SCROLL_AGGREGATES_BEGIN")
        writer.print(result ?: "No authorised test summary.\n")
        writer.println("CG_SCROLL_AGGREGATES_END")
        return true
    }

    fun event(event: AccessibilityEvent?) {
        val active = control.active ?: return
        if (event == null || !control.permitted) return
        val started = System.nanoTime()
        val now = SystemClock.uptimeMillis()
        val eligibility = device?.eligibility() ?: ContentDeviceState.Eligibility.UNKNOWN
        val type = event.eventType
        // Only event metadata is read. Unexpected package strings are neither retained nor printed.
        val source = if (eligibility == ContentDeviceState.Eligibility.ELIGIBLE &&
            (type == SCROLL_EVENT || type == WINDOW_EVENT)) event.packageName?.toString() else null
        active.onEvent(type, source, event.eventTime, now, eligibility)
        active.recordCallbackTime(System.nanoTime() - started)
        if (eligibility != ContentDeviceState.Eligibility.ELIGIBLE || now >= active.deadline) {
            stop(if (now >= active.deadline) "time-limit" else eligibility.name)
        }
    }

    fun deviceChanged(action: String?) {
        if (control.active == null) return
        val reason = when (action) {
            Intent.ACTION_SCREEN_OFF -> "screen-off"
            Intent.ACTION_SCREEN_ON -> "screen-on-boundary"
            Intent.ACTION_USER_PRESENT -> "unlock-boundary"
            else -> return
        }
        stop(reason)
    }

    fun interrupted() {
        revoke()
    }

    fun disconnected() {
        if (observingPermission) runCatching { service?.contentResolver?.unregisterContentObserver(permissionObserver) }
        control.permission(false)
        updateSubscription()
        main.removeCallbacks(timeout)
        service = null
        device = null
        observesDeviceState = false
        observingPermission = false
    }
}
