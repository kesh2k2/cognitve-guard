package com.cognitiveguard.content

/**
 * Central configuration for Short-Form
 * Content Intelligence.
 */
object ContentConfig {

    const val FEATURE_VERSION = "1.0.0"

    /**
     * Content tracking is disabled by default.
     */
    const val DEFAULT_TRACKING_ENABLED = false

    /**
     * Development safety switch.
     *
     * Keep disabled until the privacy disclosure
     * and explicit consent flow are finalized.
     */
    const val EVENT_PROCESSING_ENABLED = false

    const val SCROLL_EVENT_INTERVAL_MS = 300L

    const val WINDOW_EVENT_INTERVAL_MS = 500L

    /**
     * Supported YouTube applications.
     */
    val YOUTUBE_PACKAGES = setOf(
        "com.google.android.youtube"
    )

    /**
     * Supported Facebook applications.
     */
    val FACEBOOK_PACKAGES = setOf(
        "com.facebook.katana",
        "com.facebook.lite"
    )

    /**
     * Supported Instagram applications.
     */
    val INSTAGRAM_PACKAGES = setOf(
        "com.instagram.android",
        "com.instagram.lite"
    )

    /**
     * Supported TikTok applications.
     */
    val TIKTOK_PACKAGES = setOf(
        "com.zhiliaoapp.musically",
        "com.zhiliaoapp.musically.go",
        "com.ss.android.ugc.trill"
    )

    /**
     * Combined set of all supported applications.
     */
    val SUPPORTED_PACKAGES: Set<String> =
        YOUTUBE_PACKAGES +
        FACEBOOK_PACKAGES +
        INSTAGRAM_PACKAGES +
        TIKTOK_PACKAGES

    /**
     * Check whether an application is supported
     * by Content Intelligence.
     */
    fun isSupportedPackage(
        packageName: String?
    ): Boolean {

        return packageName != null &&
            packageName in SUPPORTED_PACKAGES
    }
}
