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
 * Content formats used by the detection engine.
 *
 * Only confirmed short-form videos are eligible
 * for content classification.
 */
enum class ContentFormat {
    SHORT_FORM_VIDEO,
    LONG_FORM_VIDEO,
    NON_VIDEO_CONTENT,
    LIVE_STREAM,
    UNKNOWN
}

/**
 * Supported short-form video content categories.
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
 * Rule-based detection confidence levels.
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
 * Privacy-safe content detection result.
 *
 * Raw captions, titles, messages, screenshots
 * and other personal content must not be stored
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

    val isEligibleForTracking: Boolean
        get() =
            ContentConfig.isSupportedPackage(packageName) &&
            isConfirmedPublicSurface &&
            format == ContentFormat.SHORT_FORM_VIDEO &&
            formatConfidence == DetectionConfidence.HIGH
}