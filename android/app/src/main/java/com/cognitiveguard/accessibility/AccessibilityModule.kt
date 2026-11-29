package com.cognitiveguard.accessibility

import android.content.ComponentName
import android.content.Context
import android.provider.Settings

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class AccessibilityModule(
    reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String {
        return "AccessibilityModule"
    }

    /**
     * Check whether CognitiveGuard's Accessibility Service
     * is currently enabled by the user.
     */
    @ReactMethod
    fun hasAccessibilityPermission(promise: Promise) {
        try {
            val context: Context = reactApplicationContext

            val enabledServices =
                Settings.Secure.getString(
                    context.contentResolver,
                    Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
                )

            if (enabledServices.isNullOrEmpty()) {
                promise.resolve(false)
                return
            }

            val expectedComponent = ComponentName(
                context,
                CognitiveAccessibilityService::class.java
            )

            val expectedComponentName =
                expectedComponent.flattenToString()

            val isEnabled = enabledServices
                .split(":")
                .any { service ->
                    service.equals(
                        expectedComponentName,
                        ignoreCase = true
                    )
                }

            promise.resolve(isEnabled)

        } catch (error: Exception) {
            promise.reject(
                "ACCESSIBILITY_CHECK_ERROR",
                "Failed to check Accessibility Service status.",
                error
            )
        }
    }
}