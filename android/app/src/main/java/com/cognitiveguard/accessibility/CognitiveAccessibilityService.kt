package com.cognitiveguard.accessibility

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent

class CognitiveAccessibilityService : AccessibilityService() {

    override fun onAccessibilityEvent(
        event: AccessibilityEvent?
    ) {
        if (event == null) {
            return
        }

        // Accessibility events will be used later
        // to detect relevant interaction patterns.
        //
        // We intentionally do not read or store:
        // - passwords
        // - messages
        // - keyboard input
        // - photos
        // - contacts
    }

    override fun onInterrupt() {
        // Called when the accessibility service is interrupted.
    }
}