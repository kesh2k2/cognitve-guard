package com.cognitiveguard.content

import android.content.Context

/**
 * Central privacy and consent gate for
 * Short-Form Content Intelligence.
 *
 * All privacy operations use the shared
 * process-local synchronization coordinator.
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

        /**
         * Metadata-only prototype consent version.
         *
         * Screen content inspection requires a
         * separate disclosure and consent version.
         */
        const val CONSENT_VERSION = "2.0"
    }

    /**
     * Check whether current explicit consent exists.
     */
    fun hasConsent(): Boolean =
        ContentPrivacyState.withLock {

            val granted = preferences.getBoolean(
                KEY_CONSENT_GRANTED,
                false
            )

            val version = preferences.getString(
                KEY_CONSENT_VERSION,
                null
            )

            granted && version == CONSENT_VERSION
        }

    /**
     * Return the previously granted consent version.
     *
     * This may be an outdated version.
     */
    fun getGrantedConsentVersion(): String? =
        ContentPrivacyState.withLock {

            val granted = preferences.getBoolean(
                KEY_CONSENT_GRANTED,
                false
            )

            if (!granted) {
                return@withLock null
            }

            preferences.getString(
                KEY_CONSENT_VERSION,
                null
            )
        }

    /**
     * Grant consent only for the current disclosure.
     *
     * Granting consent resets previous selections
     * and does not enable tracking.
     */
    fun grantConsent(
        consentVersion: String
    ): Boolean =
        ContentPrivacyState.withLock {

            if (consentVersion != CONSENT_VERSION) {
                return@withLock false
            }

            preferences.edit()
                .putBoolean(
                    KEY_CONSENT_GRANTED,
                    true
                )
                .putString(
                    KEY_CONSENT_VERSION,
                    CONSENT_VERSION
                )
                .putBoolean(
                    KEY_TRACKING_ENABLED,
                    false
                )
                .remove(KEY_SELECTED_PACKAGES)
                .apply()

            ContentPrivacyState.invalidate()

            true
        }

    /**
     * Revoke consent, disable tracking and
     * clear temporary processing state.
     */
    fun revokeConsent() {

        ContentPrivacyState.withLock {

            preferences.edit()
                .putBoolean(
                    KEY_CONSENT_GRANTED,
                    false
                )
                .putBoolean(
                    KEY_TRACKING_ENABLED,
                    false
                )
                .remove(KEY_CONSENT_VERSION)
                .remove(KEY_SELECTED_PACKAGES)
                .apply()

            ContentPrivacyState.invalidate()
        }
    }

    /**
     * Return supported applications explicitly
     * selected by the user.
     */
    fun getSelectedPackages(): Set<String> =
        ContentPrivacyState.withLock {

            if (!hasConsent()) {
                return@withLock emptySet<String>()
            }

            val selected =
                preferences.getStringSet(
                    KEY_SELECTED_PACKAGES,
                    emptySet<String>()
                ) ?: emptySet()

            selected
                .filter {
                    ContentConfig.isSupportedPackage(it)
                }
                .toSet()
        }

    /**
     * Update selected applications and invalidate
     * temporary processing state.
     */
    fun setSelectedPackages(
        packageNames: Set<String>
    ): Boolean =
        ContentPrivacyState.withLock {

            if (!hasConsent()) {
                return@withLock false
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

            ContentPrivacyState.invalidate()

            true
        }

    /**
     * Check whether the user has configured
     * and enabled content tracking.
     *
     * This represents the saved preference,
     * not actual event processing activity.
     */
    fun isTrackingEnabled(): Boolean =
        ContentPrivacyState.withLock {

            hasConsent() &&
                preferences.getBoolean(
                    KEY_TRACKING_ENABLED,
                    ContentConfig.DEFAULT_TRACKING_ENABLED
                ) &&
                getSelectedPackages().isNotEmpty()
        }

    /**
     * Enable or pause tracking preferences.
     *
     * Both operations invalidate previous
     * temporary event state.
     */
    fun setTrackingEnabled(
        enabled: Boolean
    ): Boolean =
        ContentPrivacyState.withLock {

            if (enabled) {

                if (!hasConsent()) {
                    return@withLock false
                }

                if (getSelectedPackages().isEmpty()) {
                    return@withLock false
                }
            }

            preferences.edit()
                .putBoolean(
                    KEY_TRACKING_ENABLED,
                    enabled
                )
                .apply()

            ContentPrivacyState.invalidate()

            true
        }

    /**
     * Validate whether metadata processing
     * is permitted for the specified package.
     */
    fun canInspectPackage(
        packageName: String?
    ): Boolean =
        ContentPrivacyState.withLock {

            if (!ContentConfig.EVENT_PROCESSING_ENABLED) {
                return@withLock false
            }

            if (packageName == null) {
                return@withLock false
            }

            if (!isTrackingEnabled()) {
                return@withLock false
            }

            if (!ContentConfig.isSupportedPackage(
                    packageName
                )
            ) {
                return@withLock false
            }

            packageName in getSelectedPackages()
        }

    /**
     * Future content detection eligibility check.
     *
     * Metadata-only consent does not authorize
     * actual content classification or tracking.
     */
    @Suppress("UNUSED_PARAMETER")
    fun canTrackContent(
        result: ContentDetectionResult
    ): Boolean =
        ContentPrivacyState.withLock {

            // Requires a future implementation and
            // separate explicit content consent.
            false
        }
}