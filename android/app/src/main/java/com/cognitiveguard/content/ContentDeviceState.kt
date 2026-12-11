package com.cognitiveguard.content

import android.app.KeyguardManager
import android.content.Context
import android.os.PowerManager

/**
 * Determines whether the device is in a suitable
 * state for metadata-only event processing.
 *
 * Does not collect or store personal information.
 */
class ContentDeviceState(context: Context) {

    private val applicationContext =
        context.applicationContext

    private val powerManager =
        applicationContext.getSystemService(
            Context.POWER_SERVICE
        ) as? PowerManager

    private val keyguardManager =
        applicationContext.getSystemService(
            Context.KEYGUARD_SERVICE
        ) as? KeyguardManager

    /**
     * Allow processing only when the device
     * is interactive and not locked.
     *
     * Fail closed when device state cannot
     * be determined.
     */
    fun isProcessingAllowed(): Boolean {

        val power =
            powerManager ?: return false

        val keyguard =
            keyguardManager ?: return false

        return try {

            power.isInteractive &&
                !keyguard.isKeyguardLocked &&
                !keyguard.isDeviceLocked

        } catch (_: Exception) {

            false
        }
    }
}