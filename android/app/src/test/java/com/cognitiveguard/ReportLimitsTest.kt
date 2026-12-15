package com.cognitiveguard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ReportLimitsTest {
    @Test
    fun limitsKeepPagesAndPrivateShareLeasesBounded() {
        assertEquals(300, ReportLimits.checkedPage(300))
        assertTrue(runCatching { ReportLimits.checkedPage(301) }.isFailure)
        assertFalse(ReportLimits.expired(ReportLimits.shareLifetimeMs - 1, 0))
        assertTrue(ReportLimits.expired(ReportLimits.shareLifetimeMs, 0))
        assertFalse(ReportLimits.fileId.matches("../another-file.pdf"))
        assertTrue(ReportLimits.fileId.matches("79f522e0-b36a-49a2-8a34-ff7ceaffef28"))
    }

    @Test
    fun paletteTokensAndVisualScalesAreBounded() {
        assertEquals(8, ReportLimits.themeIds.size)
        assertTrue(ReportLimits.validColor("#145C38"))
        assertFalse(ReportLimits.validColor("#FFF"))
        assertFalse(ReportLimits.validColor("url(untrusted)"))
        assertEquals(0, ReportLimits.heatLevel(0, 100))
        assertEquals(4, ReportLimits.heatLevel(100, 100))
        assertTrue(ReportLimits.edgeStroke(2.0) < ReportLimits.edgeStroke(12.0))
    }

    @Test
    fun switchingArrowsFollowOnlyObservedDirections() {
        assertEquals(listOf(true), ReportLimits.edgeDirections(12, 12, 0))
        assertEquals(listOf(false), ReportLimits.edgeDirections(12, 0, 12))
        assertEquals(listOf(true, false), ReportLimits.edgeDirections(12, 7, 5))
        assertTrue(runCatching { ReportLimits.edgeDirections(12, 7, 4) }.isFailure)
        assertTrue(runCatching { ReportLimits.edgeDirections(12, -1, 13) }.isFailure)
    }

    @Test
    fun switchingIconsAcceptOnlyBoundedPngPayloadsAndDimensions() {
        assertEquals("iVBORw0KGgo=", ReportLimits.iconData("data:image/png;base64,iVBORw0KGgo="))
        assertEquals(null, ReportLimits.iconData("data:image/jpeg;base64,AAAA"))
        assertEquals(null, ReportLimits.iconData(ReportLimits.iconPrefix + "A".repeat(ReportLimits.maxIconChars)))
        assertTrue(ReportLimits.safeIconDimensions(96, 96))
        assertFalse(ReportLimits.safeIconDimensions(129, 96))
        assertFalse(ReportLimits.safeIconDimensions(-1, -1))
    }
}
