package com.cognitiveguard.content

object ContentConfig {

    const val FEATURE_VERSION = "1.0.0"

    const val DEFAULT_TRACKING_ENABLED = false

    val YOUTUBE_PACKAGES = setOf(
        "com.google.android.youtube"
    )

    val FACEBOOK_PACKAGES = setOf(
        "com.facebook.katana",
        "com.facebook.lite"
    )

    val INSTAGRAM_PACKAGES = setOf(
        "com.instagram.android",
        "com.instagram.lite"
    )

    val TIKTOK_PACKAGES = setOf(
        "com.zhiliaoapp.musically",
        "com.zhiliaoapp.musically.go",
        "com.ss.android.ugc.trill"
    )

    val SUPPORTED_PACKAGES: Set<String> =
        YOUTUBE_PACKAGES +
        FACEBOOK_PACKAGES +
        INSTAGRAM_PACKAGES +
        TIKTOK_PACKAGES

    fun isSupportedPackage(
        packageName: String?
    ): Boolean {

        return packageName != null &&
            packageName in SUPPORTED_PACKAGES
    }
}