package com.cognitiveguard.content

import android.content.Context
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent

/**
 * Converts supported Android Accessibility events
 * into minimal ContentEvent metadata.
 *
 * This processor does not inspect screen content,
 * classify videos or persist user information.
 */
class ContentEventProcessor(context: Context) {

    private val privacyGate =
        ContentPrivacyGate(context.applicationContext)

    /**
     * Process an incoming accessibility event.
     *
     * Returns null when the event is unsupported,
     * invalid or not permitted by the privacy gate.
     */
    fun process(
        event: AccessibilityEvent?
    ): ContentEvent? {

        // Step 1: Reject missing events.
        if (event == null) {
            return null
        }

        // Step 2: Identify the source application.
        val packageName =
            event.packageName?.toString()
                ?: return null

        // Step 3: Reject unsupported applications.
        if (!ContentConfig.isSupportedPackage(
                packageName
            )
        ) {
            return null
        }

        // Step 4: Validate privacy preferences.
        if (!privacyGate.canInspectPackage(
                packageName
            )
        ) {
            return null
        }

        // Step 5: Accept supported event types only.
        val eventType = when (event.eventType) {

            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED ->
                ContentEventType.WINDOW_STATE_CHANGED

            AccessibilityEvent.TYPE_VIEW_SCROLLED ->
                ContentEventType.VIEW_SCROLLED

            else -> return null
        }

        // Step 6: Identify the platform.
        val platform =
            identifyPlatform(packageName)
                ?: return null

        // Step 7: Validate the event timestamp.
        val eventUptimeMs = event.eventTime

        if (
            eventUptimeMs <= 0L ||
            eventUptimeMs > SystemClock.uptimeMillis()
        ) {
            return null
        }

        // Step 8: Construct minimal event metadata.
        val contentEvent = ContentEvent(

            packageName = packageName,

            platform = platform,

            eventType = eventType,

            eventUptimeMs = eventUptimeMs
        )

        // Step 9: Validate the constructed event.
        if (!contentEvent.isValid) {
            return null
        }

        // Step 10: Recheck privacy preferences.
        if (!privacyGate.canInspectPackage(
                packageName
            )
        ) {
            return null
        }

        return contentEvent
    }

    /**
     * Identify the platform using the supported
     * application package configuration.
     */
    private fun identifyPlatform(
        packageName: String
    ): ContentPlatform? {

        return when (packageName) {

            in ContentConfig.YOUTUBE_PACKAGES ->
                ContentPlatform.YOUTUBE

            in ContentConfig.FACEBOOK_PACKAGES ->
                ContentPlatform.FACEBOOK

            in ContentConfig.INSTAGRAM_PACKAGES ->
                ContentPlatform.INSTAGRAM

            in ContentConfig.TIKTOK_PACKAGES ->
                ContentPlatform.TIKTOK

            else -> null
        }
    }
}