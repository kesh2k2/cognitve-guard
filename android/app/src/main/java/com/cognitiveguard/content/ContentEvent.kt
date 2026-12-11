package com.cognitiveguard.content

/**
 * Supported interaction event types.
 *
 * These events describe application interactions,
 * not confirmed video consumption.
 */
enum class ContentEventType {

    WINDOW_STATE_CHANGED,

    VIEW_SCROLLED
}

/**
 * Minimal metadata representation of an
 * Android Accessibility event.
 *
 * This model must not contain raw screen text,
 * captions, messages, passwords, screenshots,
 * accessibility nodes or other personal content.
 */
data class ContentEvent(

    val packageName: String,

    val platform: ContentPlatform,

    val eventType: ContentEventType,

    /**
     * Android event time based on system uptime.
     *
     * This is not a Unix timestamp and must not
     * be used directly for calendar-based analytics.
     */
    val eventUptimeMs: Long

) {

    /**
     * Validate the event metadata.
     *
     * This does not establish user consent,
     * public surface eligibility or video format.
     */
    val isValid: Boolean
        get() =
            eventUptimeMs > 0 &&
                when (platform) {

                    ContentPlatform.YOUTUBE ->
                        packageName in
                            ContentConfig.YOUTUBE_PACKAGES

                    ContentPlatform.FACEBOOK ->
                        packageName in
                            ContentConfig.FACEBOOK_PACKAGES

                    ContentPlatform.INSTAGRAM ->
                        packageName in
                            ContentConfig.INSTAGRAM_PACKAGES

                    ContentPlatform.TIKTOK ->
                        packageName in
                            ContentConfig.TIKTOK_PACKAGES
                }
}