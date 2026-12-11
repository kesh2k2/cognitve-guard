package com.cognitiveguard.content

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ContentForegroundTrackerTest {
    private val tracker = ContentForegroundTracker()
    private val youtube = "com.google.android.youtube"
    private val instagram = "com.instagram.android"
    private val unsupported = "example.unsupported"

    @Test
    fun `first observation and a package switch are changes but repeats are not`() {
        assertTrue(tracker.hasApplicationChanged(youtube))
        assertFalse(tracker.hasApplicationChanged(youtube))
        assertTrue(tracker.hasApplicationChanged(instagram))
        assertFalse(tracker.hasApplicationChanged(instagram))
        assertTrue(tracker.hasApplicationChanged(youtube))
    }

    @Test
    fun `unsupported and missing packages clear the observation and are never retained`() {
        assertFalse(tracker.hasApplicationChanged(unsupported))
        assertTrue(tracker.hasApplicationChanged(youtube))
        assertTrue(tracker.hasApplicationChanged(unsupported))
        assertFalse(tracker.isObservedPackage(youtube))
        assertFalse(tracker.isObservedPackage(unsupported))
        assertFalse(tracker.hasApplicationChanged(unsupported))
        assertTrue(tracker.hasApplicationChanged(youtube))
        assertTrue(tracker.hasApplicationChanged(null))
        assertFalse(tracker.hasApplicationChanged(null))
        assertFalse(tracker.isObservedPackage(null))
    }

    @Test
    fun `only the currently observed non-null package matches`() {
        assertFalse(tracker.isObservedPackage(youtube))
        tracker.hasApplicationChanged(youtube)
        assertTrue(tracker.isObservedPackage(youtube))
        assertFalse(tracker.isObservedPackage(instagram))
        assertFalse(tracker.isObservedPackage(null))

        tracker.hasApplicationChanged(instagram)
        assertFalse(tracker.isObservedPackage(youtube))
        assertTrue(tracker.isObservedPackage(instagram))
    }

    @Test
    fun `reset forgets the observed package and makes its next observation a change`() {
        assertTrue(tracker.hasApplicationChanged(youtube))
        assertTrue(tracker.isObservedPackage(youtube))

        tracker.reset()

        assertFalse(tracker.isObservedPackage(youtube))
        assertTrue(tracker.hasApplicationChanged(youtube))
    }
}
