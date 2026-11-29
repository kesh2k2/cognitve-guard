package com.cognitiveguard

import android.provider.Settings

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class OverlayModule(
    reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String {
        return "OverlayModule"
    }

    /**
     * Check whether CognitiveGuard is allowed
     * to display content over other apps.
     */
    @ReactMethod
    fun hasOverlayPermission(promise: Promise) {
        try {
            val granted =
                Settings.canDrawOverlays(
                    reactApplicationContext
                )

            promise.resolve(granted)

        } catch (error: Exception) {
            promise.reject(
                "OVERLAY_CHECK_ERROR",
                "Failed to check Display Over Other Apps permission.",
                error
            )
        }
    }
}