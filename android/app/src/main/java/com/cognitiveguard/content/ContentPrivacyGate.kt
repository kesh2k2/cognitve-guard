package com.cognitiveguard.content

import android.content.Context

/**
 * Central privacy and consent gate for
 * Short-Form Content Intelligence.
 *
 * Tracking is disabled by default.
 */
class ContentPrivacyGate(context: Context) {

    private val preferences =
        context.applicationContext.getSharedPreferences(
            PREFERENCES_NAME,
            Context.MODE_PRIVATE
        )

    companion object {

        private const val PREFERENCES_NAME =
            "cognitiveguard_content_privacy"

        private const val KEY_CONSENT_GRANTED =
            "consent_granted"

        private const val KEY_CONSENT_VERSION =
            "consent_version"

        private const val KEY_TRACKING_ENABLED =
            "tracking_enabled"

        private const val KEY_SELECTED_PACKAGES =
            "selected_packages"

        private const val CONSENT_VERSION = "1.0"
    }

    /**
     * Check whether valid explicit consent exists.
     */
    fun hasConsent(): Boolean {

        val granted = preferences.getBoolean(
            KEY_CONSENT_GRANTED,
            false
        )

        val version = preferences.getString(
            KEY_CONSENT_VERSION,
            null
        )

        return granted && version == CONSENT_VERSION
    }

    /**
     * Record explicit consent.
     *
     * Must only be called following an affirmative
     * user action in the consent interface.
     *
     * Granting consent does not enable tracking.
     */
    fun grantConsent() {

        preferences.edit()
            .putBoolean(KEY_CONSENT_GRANTED, true)
            .putString(
                KEY_CONSENT_VERSION,
                CONSENT_VERSION
            )
            .putBoolean(KEY_TRACKING_ENABLED, false)
            .apply()
    }

    /**
     * Revoke consent and disable future tracking.
     */
    fun revokeConsent() {

        preferences.edit()
            .putBoolean(KEY_CONSENT_GRANTED, false)
            .putBoolean(KEY_TRACKING_ENABLED, false)
            .remove(KEY_CONSENT_VERSION)
            .remove(KEY_SELECTED_PACKAGES)
            .apply()
    }

    /**
     * Return applications explicitly selected
     * by the user.
     */
    fun getSelectedPackages(): Set<String> {

        val selected = preferences.getStringSet(
            KEY_SELECTED_PACKAGES,
            emptySet<String>()
        ) ?: emptySet()

        return selected
            .filter {
                ContentConfig.isSupportedPackage(it)
            }
            .toSet()
    }

    /**
     * Save supported applications selected
     * by the user.
     */
    fun setSelectedPackages(
        packageNames: Set<String>
    ): Boolean {

        if (!hasConsent()) {
            return false
        }

        val supportedPackages = packageNames
            .filter {
                ContentConfig.isSupportedPackage(it)
            }
            .toSet()

        val editor = preferences.edit()
            .putStringSet(
                KEY_SELECTED_PACKAGES,
                supportedPackages
            )

        if (supportedPackages.isEmpty()) {
            editor.putBoolean(
                KEY_TRACKING_ENABLED,
                false
            )
        }

        editor.apply()

        return true
    }

    /**
     * Check whether content tracking is active.
     */
    fun isTrackingEnabled(): Boolean {

        return hasConsent() &&
            preferences.getBoolean(
                KEY_TRACKING_ENABLED,
                ContentConfig.DEFAULT_TRACKING_ENABLED
            ) &&
            getSelectedPackages().isNotEmpty()
    }

    /**
     * Enable or pause content tracking.
     */
    fun setTrackingEnabled(
        enabled: Boolean
    ): Boolean {

        if (enabled) {

            if (!hasConsent()) {
                return false
            }

            if (getSelectedPackages().isEmpty()) {
                return false
            }
        }

        preferences.edit()
            .putBoolean(
                KEY_TRACKING_ENABLED,
                enabled
            )
            .apply()

        return true
    }

    /**
     * First privacy check.
     *
     * Must be performed before inspecting
     * any application content.
     */
    fun canInspectPackage(
        packageName: String?
    ): Boolean {

        if (packageName == null) {
            return false
        }

        if (!isTrackingEnabled()) {
            return false
        }

        if (!ContentConfig.isSupportedPackage(
                packageName
            )
        ) {
            return false
        }

        return packageName in getSelectedPackages()
    }

    /**
     * Final eligibility check before accepting
     * a content detection result.
     */
    fun canTrackContent(
        result: ContentDetectionResult
    ): Boolean {

        return canInspectPackage(
            result.packageName
        ) && result.isEligibleForTracking
    }
}