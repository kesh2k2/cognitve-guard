package com.cognitiveguard.accessibility

import android.accessibilityservice.AccessibilityService
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import java.io.FileDescriptor
import java.io.PrintWriter

import com.cognitiveguard.content.ContentConfig
import com.cognitiveguard.content.ContentDeviceState
import com.cognitiveguard.content.ContentEventProcessor
import com.cognitiveguard.content.ContentEventFilter
import com.cognitiveguard.content.ContentForegroundTracker
import com.cognitiveguard.content.ContentPrivacyGate
import com.cognitiveguard.content.ContentPrivacyState
import com.cognitiveguard.scrolling.ScrollDiagnosticHooks

/**
 * Privacy-first Accessibility Service.
 *
 * Processes minimal interaction metadata only
 * when all required safeguards permit it.
 */
class CognitiveAccessibilityService :
    AccessibilityService() {

    private var contentEventProcessor:
        ContentEventProcessor? = null

    private var contentDeviceState:
        ContentDeviceState? = null

    private var contentPrivacyGate:
        ContentPrivacyGate? = null

    private val contentEventFilter =
        ContentEventFilter()

    private val contentForegroundTracker =
        ContentForegroundTracker()

    private var minimumEventUptimeMs = 0L

    private var lastObservedWindowUptimeMs = 0L

    private var isReceiverRegistered = false

    /**
     * Reset all temporary event processing state.
     *
     * Must execute under the shared privacy lock.
     */
    private val privacyResetListener: () -> Unit = {

        contentEventFilter.reset()

        contentForegroundTracker.reset()

        minimumEventUptimeMs =
            SystemClock.uptimeMillis()

        lastObservedWindowUptimeMs =
            minimumEventUptimeMs
    }

    /**
     * Observe screen and unlock transitions.
     */
    private val deviceStateReceiver =
        object : BroadcastReceiver() {

            override fun onReceive(
                context: Context?,
                intent: Intent?
            ) {

                when (intent?.action) {

                    Intent.ACTION_SCREEN_OFF,
                    Intent.ACTION_SCREEN_ON,
                    Intent.ACTION_USER_PRESENT -> {

                        ScrollDiagnosticHooks.deviceChanged(intent.action)

                        ContentPrivacyState.withLock {

                            privacyResetListener.invoke()
                        }
                    }
                }
            }
        }

    /**
     * Register screen state observation.
     */
    private fun registerDeviceStateReceiver(): Boolean {

        if (isReceiverRegistered) {
            return true
        }

        val filter = IntentFilter().apply {

            addAction(Intent.ACTION_SCREEN_OFF)

            addAction(Intent.ACTION_SCREEN_ON)

            addAction(Intent.ACTION_USER_PRESENT)
        }

        return try {

            if (
                Build.VERSION.SDK_INT >=
                    Build.VERSION_CODES.TIRAMISU
            ) {

                registerReceiver(
                    deviceStateReceiver,
                    filter,
                    Context.RECEIVER_NOT_EXPORTED
                )

            } else {

                @Suppress("DEPRECATION")
                registerReceiver(
                    deviceStateReceiver,
                    filter
                )
            }

            isReceiverRegistered = true

            true

        } catch (_: Exception) {

            isReceiverRegistered = false

            false
        }
    }

    /**
     * Unregister screen state observation.
     */
    private fun unregisterDeviceStateReceiver() {

        if (!isReceiverRegistered) {
            return
        }

        try {

            unregisterReceiver(
                deviceStateReceiver
            )

        } catch (_: IllegalArgumentException) {

            // Receiver is already unregistered.

        } finally {

            isReceiverRegistered = false
        }
    }

    /**
     * Initialize native service components.
     */
    override fun onServiceConnected() {

        super.onServiceConnected()

        ContentPrivacyState.withLock {

            contentEventProcessor =
                ContentEventProcessor(
                    applicationContext
                )

            contentDeviceState =
                ContentDeviceState(
                    applicationContext
                )

            contentPrivacyGate =
                ContentPrivacyGate(
                    applicationContext
                )

            ContentPrivacyState.registerResetListener(
                privacyResetListener
            )

            registerDeviceStateReceiver()
        }
        ScrollDiagnosticHooks.connected(this, isReceiverRegistered)
    }

    /**
     * Validate incoming interaction metadata.
     */
    override fun onAccessibilityEvent(
        event: AccessibilityEvent?
    ) {

        ScrollDiagnosticHooks.event(event)

        // Step 1: Development safety switch.
        if (!ContentConfig.EVENT_PROCESSING_ENABLED) {
            return
        }

        if (event == null) {
            return
        }

        ContentPrivacyState.withLock {

            // Step 2: Validate service components.
            val processor =
                contentEventProcessor
                    ?: return@withLock

            val deviceState =
                contentDeviceState
                    ?: return@withLock

            val privacyGate =
                contentPrivacyGate
                    ?: return@withLock

            // Step 3: Validate screen observation
            // and current device state.
            if (
                !isReceiverRegistered ||
                !deviceState.isProcessingAllowed()
            ) {

                privacyResetListener.invoke()

                return@withLock
            }

            // Step 4: Validate consent and tracking
            // before reading application identifiers.
            if (
                !privacyGate.hasConsent() ||
                !privacyGate.isTrackingEnabled()
            ) {

                privacyResetListener.invoke()

                return@withLock
            }

            // Step 5: Accept supported event types.
            val eventType = event.eventType

            if (
                eventType !=
                    AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
                eventType !=
                    AccessibilityEvent.TYPE_VIEW_SCROLLED
            ) {

                return@withLock
            }

            // Step 6: Validate timestamps before
            // modifying temporary event state.
            val eventUptimeMs = event.eventTime

            val currentUptimeMs =
                SystemClock.uptimeMillis()

            if (
                eventUptimeMs <= 0L ||
                eventUptimeMs > currentUptimeMs ||
                eventUptimeMs <= minimumEventUptimeMs
            ) {

                return@withLock
            }

            // Step 7: Reject events older than the
            // latest observed window event.
            if (
                eventUptimeMs <=
                    lastObservedWindowUptimeMs
            ) {

                return@withLock
            }

            // Step 8: Identify and authorize
            // the source application.
            val packageName =
                event.packageName?.toString()

            val isAuthorizedPackage =
                privacyGate.canInspectPackage(
                    packageName
                )

            // Step 9: Handle observed window changes.
            if (
                eventType ==
                    AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
            ) {

                lastObservedWindowUptimeMs =
                    eventUptimeMs

                // Never retain unsupported or
                // unselected application identifiers.
                val authorizedPackage =
                    if (isAuthorizedPackage) {

                        packageName

                    } else {

                        null
                    }

                val applicationChanged =
                    contentForegroundTracker
                        .hasApplicationChanged(
                            authorizedPackage
                        )

                if (applicationChanged) {

                    contentEventFilter.reset()

                    minimumEventUptimeMs = maxOf(
                        minimumEventUptimeMs,
                        eventUptimeMs
                    )
                }

                // Window events establish observation
                // state only. Do not count them as
                // content interactions.
                return@withLock
            }

            // Step 10: Reject unauthorized packages.
            if (!isAuthorizedPackage) {

                privacyResetListener.invoke()

                return@withLock
            }

            // Step 11: Require a matching observed
            // application before processing scrolls.
            if (
                !contentForegroundTracker
                    .isObservedPackage(packageName)
            ) {

                privacyResetListener.invoke()

                return@withLock
            }

            // Step 12: Construct minimal metadata.
            val contentEvent =
                processor.process(event)
                    ?: return@withLock

            if (!contentEvent.isValid) {

                return@withLock
            }

            // Step 13: Revalidate device state.
            if (!deviceState.isProcessingAllowed()) {

                privacyResetListener.invoke()

                return@withLock
            }

            // Step 14: Apply temporary event filtering.
            if (
                !contentEventFilter.shouldAccept(
                    contentEvent
                )
            ) {

                return@withLock
            }

            // Future metadata processing pipeline.
            //
            // No raw screen content inspection.
            // No video classification.
            // No database writes.
            // No network requests.
            // No event logging.
            //
            // Accepted metadata is currently discarded.
        }
    }

    /**
     * Clear state when interrupted.
     */
    override fun onInterrupt() {

        ScrollDiagnosticHooks.interrupted()

        ContentPrivacyState.withLock {

            privacyResetListener.invoke()
        }
    }

    /**
     * Release native processing resources.
     */
    private fun releaseProcessingState() {

        ScrollDiagnosticHooks.disconnected()

        ContentPrivacyState.withLock {

            unregisterDeviceStateReceiver()

            ContentPrivacyState.unregisterResetListener(
                privacyResetListener
            )

            privacyResetListener.invoke()

            contentEventProcessor = null

            contentDeviceState = null

            contentPrivacyGate = null
        }
    }

    override fun onUnbind(
        intent: Intent?
    ): Boolean {

        releaseProcessingState()

        return super.onUnbind(intent)
    }

    override fun dump(fd: FileDescriptor, writer: PrintWriter, args: Array<out String>) {
        if (!ScrollDiagnosticHooks.dump(writer, args)) super.dump(fd, writer, args)
    }

    override fun onDestroy() {

        releaseProcessingState()

        super.onDestroy()
    }
}
