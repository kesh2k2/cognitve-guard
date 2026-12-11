package com.cognitiveguard.content

import java.util.concurrent.CountDownLatch
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.locks.LockSupport
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ContentPrivacyStateTest {
    @Test
    fun `registration replacement and removal reset only the relevant listeners`() {
        val resets = mutableListOf<String>()
        val first: () -> Unit = { resets.add("first") }
        val second: () -> Unit = { resets.add("second") }
        ContentPrivacyState.registerResetListener(first)
        try {
            assertEquals(listOf("first"), resets)
            ContentPrivacyState.registerResetListener(second)
            assertEquals(listOf("first", "first", "second"), resets)

            ContentPrivacyState.unregisterResetListener(first)
            ContentPrivacyState.invalidate()
            assertEquals(listOf("first", "first", "second", "second"), resets)

            ContentPrivacyState.unregisterResetListener(second)
            ContentPrivacyState.invalidate()
            assertEquals(listOf("first", "first", "second", "second", "second"), resets)
        } finally {
            ContentPrivacyState.unregisterResetListener(first)
            ContentPrivacyState.unregisterResetListener(second)
        }
    }

    @Test
    fun `invalidation clears temporary state through the registered listener`() {
        val tracker = ContentForegroundTracker()
        val filter = ContentEventFilter()
        val event = ContentEvent(
            packageName = "com.google.android.youtube",
            platform = ContentPlatform.YOUTUBE,
            eventType = ContentEventType.VIEW_SCROLLED,
            eventUptimeMs = 1_000L
        )
        val reset = {
            tracker.reset()
            filter.reset()
        }
        ContentPrivacyState.registerResetListener(reset)
        try {
            assertTrue(tracker.hasApplicationChanged(event.packageName))
            assertTrue(filter.shouldAccept(event))
            assertFalse(filter.shouldAccept(event))

            ContentPrivacyState.invalidate()
            assertFalse(tracker.isObservedPackage(event.packageName))
            assertTrue(filter.shouldAccept(event))

            assertTrue(tracker.hasApplicationChanged(event.packageName))
            ContentPrivacyState.unregisterResetListener(reset)
            assertFalse(tracker.isObservedPackage(event.packageName))
            assertTrue(filter.shouldAccept(event))

            assertTrue(tracker.hasApplicationChanged(event.packageName))
            ContentPrivacyState.invalidate()
            assertTrue(tracker.isObservedPackage(event.packageName))
            assertFalse(filter.shouldAccept(event))
        } finally {
            ContentPrivacyState.unregisterResetListener(reset)
        }
    }

    @Test(timeout = 20_000L)
    fun `invalidation waits for the shared lock and its callback can reenter the lock`() {
        val snapshots = mutableListOf<Int>()
        val callbackEntries = AtomicInteger()
        var state = 0
        val listener: () -> Unit = {
            callbackEntries.incrementAndGet()
            ContentPrivacyState.withLock { snapshots.add(state) }
        }
        val attemptingInvalidation = CountDownLatch(1)
        val invalidate = FutureTask {
            attemptingInvalidation.countDown()
            ContentPrivacyState.invalidate()
        }
        val worker = Thread(invalidate, "privacy-invalidation-test").apply { isDaemon = true }

        ContentPrivacyState.registerResetListener(listener)
        try {
            ContentPrivacyState.withLock {
                worker.start()
                assertTrue("Worker did not start invalidation", attemptingInvalidation.await(5, TimeUnit.SECONDS))
                val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
                // Observe real lock contention before making assertions about callback ordering.
                while (!invalidate.isDone && System.nanoTime() < deadline &&
                    worker.state != Thread.State.BLOCKED
                ) {
                    LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(1))
                }
                assertEquals("Invalidation did not block on the shared monitor", Thread.State.BLOCKED, worker.state)
                assertEquals("Callback entered while the shared monitor was held", 1, callbackEntries.get())
                assertFalse(invalidate.isDone)
                assertEquals(listOf(0), snapshots)
                state = 1
            }
            invalidate.get(5, TimeUnit.SECONDS)
            assertEquals(listOf(0, 1), snapshots)
        } finally {
            ContentPrivacyState.unregisterResetListener(listener)
        }
    }
}
