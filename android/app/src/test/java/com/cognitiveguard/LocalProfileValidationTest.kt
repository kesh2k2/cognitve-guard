package com.cognitiveguard

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalProfileValidationTest {
    @Test
    fun permitsBlankFieldsAndTrimmedMaximumLengths() {
        assertTrue(validLocalProfile("", "", "leaf"))
        assertTrue(validLocalProfile(" ${"a".repeat(36)} ", " ${"b".repeat(48)} ", "moon"))
    }

    @Test
    fun rejectsOversizedMultilineAndUnsupportedValues() {
        assertFalse(validLocalProfile("a".repeat(37), "", "sun"))
        assertFalse(validLocalProfile("", "b".repeat(49), "shield"))
        assertFalse(validLocalProfile("Alex\nSmith", "", "leaf"))
        assertFalse(validLocalProfile("", "", "photo"))
    }
}
