package com.cognitiveguard.content

/**
 * Supported social media platforms.
 */
enum class ContentPlatform {
    YOUTUBE,
    FACEBOOK,
    INSTAGRAM,
    TIKTOK
}

/**
 * Supported content formats.
 */
enum class ContentFormat {
    SHORT_FORM_VIDEO,
    LONG_FORM_VIDEO,
    NON_VIDEO_CONTENT,
    LIVE_STREAM,
    UNKNOWN
}

/**
 * Supported short-form video categories.
 */
enum class ContentCategory {
    EDUCATION,
    ENTERTAINMENT,
    COMEDY_AND_MEMES,
    TECHNOLOGY,
    NEWS_AND_CURRENT_AFFAIRS,
    SPORTS,
    MUSIC_AND_DANCE,
    LIFESTYLE,
    BUSINESS_AND_FINANCE,
    OTHER,
    UNKNOWN
}

/**
 * Rule-based confidence levels.
 *
 * These are not statistically calibrated
 * probabilities.
 */
enum class DetectionConfidence {
    HIGH,
    MEDIUM,
    LOW,
    UNKNOWN
}

/**
 * Minimal content detection result.
 *
 * Raw screen content must never be stored
 * in this model.
 */
data class ContentDetectionResult(

    val platform: ContentPlatform,

    val packageName: String,

    val format: ContentFormat,

    val formatConfidence: DetectionConfidence,

    val category: ContentCategory =
        ContentCategory.UNKNOWN,

    val categoryConfidence: DetectionConfidence =
        DetectionConfidence.UNKNOWN,

    val eventTimestampMs: Long,

    val isConfirmedPublicSurface: Boolean = false

) {

    /**
     * Validate the platform and package association.
     */
    val isPlatformConsistent: Boolean
        get() = when (platform) {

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

    /**
     * Validate the basic detection result.
     */
    val isValid: Boolean
        get() =
            eventTimestampMs > 0L &&
                isPlatformConsistent

    /**
     * Only confirmed public short-form videos
     * with high format confidence are eligible.
     *
     * Eligibility does not establish user consent
     * or authorize actual content tracking.
     */
    val isEligibleForTracking: Boolean
        get() =
            isValid &&
                isConfirmedPublicSurface &&
                format == ContentFormat.SHORT_FORM_VIDEO &&
                formatConfidence == DetectionConfidence.HIGH
}