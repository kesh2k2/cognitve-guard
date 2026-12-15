package com.cognitiveguard.scrolling

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import java.io.PrintWriter

/** Release variant has no diagnostic state, commands, collector or activity. */
internal object ScrollDiagnosticHooks {
    @Suppress("UNUSED_PARAMETER")
    fun connected(service: AccessibilityService, observesDeviceState: Boolean) = Unit

    @Suppress("UNUSED_PARAMETER")
    fun event(event: AccessibilityEvent?) = Unit

    @Suppress("UNUSED_PARAMETER")
    fun deviceChanged(action: String?) = Unit

    fun interrupted() = Unit

    @Suppress("UNUSED_PARAMETER")
    fun dump(writer: PrintWriter, args: Array<out String>): Boolean = false

    fun disconnected() = Unit
}
