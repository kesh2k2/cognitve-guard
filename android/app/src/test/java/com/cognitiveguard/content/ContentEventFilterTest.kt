package com.cognitiveguard.content

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ContentEventFilterTest {
    private val filter = ContentEventFilter()
    private val scroll = ContentEvent(
        packageName = "com.google.android.youtube",
        platform = ContentPlatform.YOUTUBE,
        eventType = ContentEventType.VIEW_SCROLLED,
        eventUptimeMs = 1_000L
    )
    private val window = scroll.copy(eventType = ContentEventType.WINDOW_STATE_CHANGED)
    private val otherApp = scroll.copy(packageName = "com.instagram.android", platform = ContentPlatform.INSTAGRAM)

    @Test
    fun `invalid metadata is rejected without advancing the filter`() {
        val invalidEvents = listOf(
            scroll.copy(eventUptimeMs = 0L),
            scroll.copy(eventUptimeMs = -1L),
            scroll.copy(packageName = "example.unsupported"),
            scroll.copy(platform = ContentPlatform.FACEBOOK, eventUptimeMs = 2_000L)
        )
        for (event in invalidEvents) {
            assertFalse(event.toString(), event.isValid)
            assertFalse(event.toString(), filter.shouldAccept(event))
        }
        assertTrue(scroll.isValid)
        assertTrue(filter.shouldAccept(scroll))
    }

    @Test
    fun `duplicate and out-of-order timestamps are rejected after acceptance`() {
        assertTrue(filter.shouldAccept(scroll))
        assertFalse(filter.shouldAccept(scroll.copy()))
        assertFalse(filter.shouldAccept(scroll.copy(eventUptimeMs = 999L)))
        assertTrue(filter.shouldAccept(scroll.copy(eventUptimeMs = 1_300L)))
        assertFalse(filter.shouldAccept(scroll))
    }

    @Test
    fun `scroll interval rejects 299 ms and accepts 300 ms after the last accepted event`() {
        assertTrue(filter.shouldAccept(scroll))
        assertFalse(filter.shouldAccept(scroll.copy(eventUptimeMs = 1_299L)))
        assertTrue(filter.shouldAccept(scroll.copy(eventUptimeMs = 1_300L)))
    }

    @Test
    fun `window interval rejects 499 ms and accepts 500 ms after the last accepted event`() {
        assertTrue(filter.shouldAccept(window))
        assertFalse(filter.shouldAccept(window.copy(eventUptimeMs = 1_499L)))
        assertTrue(filter.shouldAccept(window.copy(eventUptimeMs = 1_500L)))
    }

    @Test
    fun `applications and event types are filtered independently`() {
        assertTrue(filter.shouldAccept(scroll))
        assertTrue(filter.shouldAccept(window))
        assertTrue(filter.shouldAccept(otherApp))
        assertFalse(filter.shouldAccept(scroll))
        assertFalse(filter.shouldAccept(window))
        assertFalse(filter.shouldAccept(otherApp))
    }

    @Test
    fun `reset clears accepted timestamps across applications and event types`() {
        val events = listOf(scroll, window, otherApp)
        events.forEach { assertTrue(filter.shouldAccept(it)) }
        events.forEach { assertFalse(filter.shouldAccept(it)) }

        filter.reset()

        events.forEach { assertTrue(filter.shouldAccept(it.copy(eventUptimeMs = 1L))) }
    }
}
