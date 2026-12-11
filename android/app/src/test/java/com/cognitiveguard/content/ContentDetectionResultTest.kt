package com.cognitiveguard.content

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ContentDetectionResultTest {
    private val confirmedShortVideo = ContentDetectionResult(
        platform = ContentPlatform.YOUTUBE,
        packageName = "com.google.android.youtube",
        format = ContentFormat.SHORT_FORM_VIDEO,
        formatConfidence = DetectionConfidence.HIGH,
        eventTimestampMs = 1L,
        isConfirmedPublicSurface = true
    )

    private val supportedApps = listOf(
        "com.google.android.youtube" to ContentPlatform.YOUTUBE,
        "com.facebook.katana" to ContentPlatform.FACEBOOK,
        "com.facebook.lite" to ContentPlatform.FACEBOOK,
        "com.instagram.android" to ContentPlatform.INSTAGRAM,
        "com.instagram.lite" to ContentPlatform.INSTAGRAM,
        "com.zhiliaoapp.musically" to ContentPlatform.TIKTOK,
        "com.zhiliaoapp.musically.go" to ContentPlatform.TIKTOK,
        "com.ss.android.ugc.trill" to ContentPlatform.TIKTOK
    )

    @Test
    fun `each supported package is consistent only with its platform`() {
        for ((packageName, expectedPlatform) in supportedApps) {
            for (platform in ContentPlatform.entries) {
                val result = confirmedShortVideo.copy(platform = platform, packageName = packageName)
                val description = "$packageName on $platform"
                if (platform == expectedPlatform) {
                    assertTrue(description, result.isPlatformConsistent)
                    assertTrue(description, result.isValid)
                    assertTrue(description, result.isEligibleForTracking)
                } else {
                    assertFalse(description, result.isPlatformConsistent)
                    assertFalse(description, result.isValid)
                    assertFalse(description, result.isEligibleForTracking)
                }
            }
        }
    }

    @Test
    fun `unrecognized packages are invalid on every platform`() {
        for (platform in ContentPlatform.entries) {
            val result = confirmedShortVideo.copy(platform = platform, packageName = "example.unsupported")
            assertFalse(platform.name, result.isPlatformConsistent)
            assertFalse(platform.name, result.isValid)
            assertFalse(platform.name, result.isEligibleForTracking)
        }
    }

    @Test
    fun `zero and negative timestamps invalidate an otherwise eligible result`() {
        for (timestamp in listOf(0L, -1L)) {
            val result = confirmedShortVideo.copy(eventTimestampMs = timestamp)
            assertTrue(result.isPlatformConsistent)
            assertFalse("timestamp $timestamp", result.isValid)
            assertFalse("timestamp $timestamp", result.isEligibleForTracking)
        }
    }

    @Test
    fun `only confirmed public short videos with high format confidence are eligible`() {
        for (format in ContentFormat.entries) {
            for (confidence in DetectionConfidence.entries) {
                for (confirmedPublic in listOf(false, true)) {
                    val result = confirmedShortVideo.copy(
                        format = format,
                        formatConfidence = confidence,
                        isConfirmedPublicSurface = confirmedPublic
                    )
                    val description = "$format with $confidence confidence, confirmed public=$confirmedPublic"
                    assertTrue(description, result.isValid)
                    if (format == ContentFormat.SHORT_FORM_VIDEO &&
                        confidence == DetectionConfidence.HIGH && confirmedPublic
                    ) {
                        assertTrue(description, result.isEligibleForTracking)
                    } else {
                        assertFalse(description, result.isEligibleForTracking)
                    }
                }
            }
        }
    }
}
