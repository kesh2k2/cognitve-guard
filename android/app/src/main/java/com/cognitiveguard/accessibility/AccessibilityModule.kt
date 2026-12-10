package com.cognitiveguard.accessibility

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Settings

import com.cognitiveguard.content.ContentConfig
import com.cognitiveguard.content.ContentPrivacyGate

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableType
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class AccessibilityModule(
    reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    private val privacyGate =
        ContentPrivacyGate(reactContext)

    override fun getName(): String {
        return "AccessibilityModule"
    }

    /**
     * Check the Android Accessibility Service status.
     */
    private fun isAccessibilityEnabled(): Boolean {

        val context: Context =
            reactApplicationContext

        val enabledServices =
            Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            )

        if (enabledServices.isNullOrEmpty()) {
            return false
        }

        val expectedComponent = ComponentName(
            context,
            CognitiveAccessibilityService::class.java
        )

        return enabledServices
            .split(":")
            .any { service ->
                ComponentName.unflattenFromString(
                    service
                ) == expectedComponent
            }
    }

    /**
     * Existing Accessibility permission API.
     */
    @ReactMethod
    fun hasAccessibilityPermission(
        promise: Promise
    ) {
        try {
            promise.resolve(
                isAccessibilityEnabled()
            )

        } catch (error: Exception) {
            promise.reject(
                "ACCESSIBILITY_CHECK_ERROR",
                "Failed to check Accessibility Service status.",
                error
            )
        }
    }

    /**
     * Execute a privacy operation and return
     * a consistent native error when it fails.
     */
    private fun executePrivacyOperation(
        promise: Promise,
        operation: () -> Unit
    ) {
        try {
            operation()

        } catch (error: Exception) {
            promise.reject(
                "CONTENT_PRIVACY_ERROR",
                "Failed to complete content privacy operation.",
                error
            )
        }
    }

    /**
     * Return the current content privacy settings.
     */
    @ReactMethod
    fun getContentPrivacyStatus(
        promise: Promise
    ) {
        executePrivacyOperation(promise) {

            val result = Arguments.createMap()

            val hasConsent =
                privacyGate.hasConsent()

            val trackingEnabled =
                privacyGate.isTrackingEnabled()

            val accessibilityEnabled =
                isAccessibilityEnabled()

            val selectedPackages =
                Arguments.createArray()

            privacyGate.getSelectedPackages()
                .sorted()
                .forEach { packageName ->
                    selectedPackages.pushString(
                        packageName
                    )
                }

            result.putBoolean(
                "hasConsent",
                hasConsent
            )

            result.putBoolean(
                "trackingEnabled",
                trackingEnabled
            )

            result.putBoolean(
                "accessibilityEnabled",
                accessibilityEnabled
            )

            result.putBoolean(
                "trackingAllowed",
                trackingEnabled &&
                    accessibilityEnabled
            )

            result.putArray(
                "selectedPackages",
                selectedPackages
            )

            result.putString(
                "featureVersion",
                ContentConfig.FEATURE_VERSION
            )

            promise.resolve(result)
        }
    }

    /**
     * Return the platform associated with a
     * supported application package.
     */
    private fun getPlatform(
        packageName: String
    ): String {

        return when (packageName) {

            in ContentConfig.YOUTUBE_PACKAGES ->
                "YOUTUBE"

            in ContentConfig.FACEBOOK_PACKAGES ->
                "FACEBOOK"

            in ContentConfig.INSTAGRAM_PACKAGES ->
                "INSTAGRAM"

            in ContentConfig.TIKTOK_PACKAGES ->
                "TIKTOK"

            else -> "UNKNOWN"
        }
    }

    /**
     * Return supported applications that are
     * installed and visible on the device.
     */
    @Suppress("DEPRECATION")
    @ReactMethod
    fun getSupportedContentApps(
        promise: Promise
    ) {
        executePrivacyOperation(promise) {

            val packageManager =
                reactApplicationContext.packageManager

            val applications =
                Arguments.createArray()

            val selectedPackages =
                privacyGate.getSelectedPackages()

            ContentConfig.SUPPORTED_PACKAGES
                .sorted()
                .forEach { packageName ->

                    try {

                        val appInfo =
                            packageManager.getApplicationInfo(
                                packageName,
                                0
                            )

                        if (appInfo.enabled) {

                            val application =
                                Arguments.createMap()

                            val appName =
                                packageManager
                                    .getApplicationLabel(appInfo)
                                    .toString()

                            application.putString(
                                "packageName",
                                packageName
                            )

                            application.putString(
                                "appName",
                                appName
                            )

                            application.putString(
                                "platform",
                                getPlatform(packageName)
                            )

                            application.putBoolean(
                                "isInstalled",
                                true
                            )

                            application.putBoolean(
                                "isSelected",
                                packageName in selectedPackages
                            )

                            applications.pushMap(
                                application
                            )
                        }

                    } catch (
                        _: PackageManager.NameNotFoundException
                    ) {
                        // Package is not installed or visible.
                    }
                }

            promise.resolve(applications)
        }
    }

    /**
     * Record affirmative user consent.
     *
     * Must only be called after the user
     * explicitly accepts the consent disclosure.
     */
    @ReactMethod
    fun grantContentConsent(
        promise: Promise
    ) {
        executePrivacyOperation(promise) {

            privacyGate.grantConsent()

            promise.resolve(true)
        }
    }

    /**
     * Revoke consent and disable tracking.
     */
    @ReactMethod
    fun revokeContentConsent(
        promise: Promise
    ) {
        executePrivacyOperation(promise) {

            privacyGate.revokeConsent()

            promise.resolve(true)
        }
    }

    /**
     * Save applications explicitly selected
     * by the user.
     */
    @ReactMethod
    fun setContentSelectedPackages(
        packages: ReadableArray,
        promise: Promise
    ) {
        executePrivacyOperation(promise) {

            if (!privacyGate.hasConsent()) {

                promise.reject(
                    "CONTENT_CONSENT_REQUIRED",
                    "Explicit content consent is required."
                )

                return@executePrivacyOperation
            }

            val selectedPackages =
                mutableSetOf<String>()

            for (index in 0 until packages.size()) {

                if (
                    packages.getType(index) !=
                    ReadableType.String
                ) {

                    promise.reject(
                        "INVALID_CONTENT_PACKAGE",
                        "Application package must be a string."
                    )

                    return@executePrivacyOperation
                }

                val packageName =
                    packages.getString(index)

                if (
                    packageName == null ||
                    !ContentConfig.isSupportedPackage(
                        packageName
                    )
                ) {

                    promise.reject(
                        "UNSUPPORTED_CONTENT_PACKAGE",
                        "An unsupported application was selected."
                    )

                    return@executePrivacyOperation
                }

                selectedPackages.add(packageName)
            }

            val success =
                privacyGate.setSelectedPackages(
                    selectedPackages
                )

            promise.resolve(success)
        }
    }

    /**
     * Enable or pause content tracking.
     *
     * Enabling requires Accessibility permission,
     * explicit consent and selected applications.
     */
    @ReactMethod
    fun setContentTrackingEnabled(
        enabled: Boolean,
        promise: Promise
    ) {
        executePrivacyOperation(promise) {

            if (
                enabled &&
                !isAccessibilityEnabled()
            ) {

                promise.reject(
                    "ACCESSIBILITY_PERMISSION_REQUIRED",
                    "Accessibility permission is required."
                )

                return@executePrivacyOperation
            }

            val success =
                privacyGate.setTrackingEnabled(
                    enabled
                )

            promise.resolve(success)
        }
    }
}