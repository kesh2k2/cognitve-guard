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
    enum class Eligibility { ELIGIBLE, SCREEN_OFF, LOCKED, UNKNOWN }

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
    fun isProcessingAllowed(): Boolean = eligibility() == Eligibility.ELIGIBLE

    fun eligibility(): Eligibility {

        val power = powerManager ?: return Eligibility.UNKNOWN
        val keyguard = keyguardManager ?: return Eligibility.UNKNOWN

        return try {
            when {
                !power.isInteractive -> Eligibility.SCREEN_OFF
                keyguard.isKeyguardLocked || keyguard.isDeviceLocked -> Eligibility.LOCKED
                else -> Eligibility.ELIGIBLE
            }
        } catch (_: Exception) {
            Eligibility.UNKNOWN
        }
    }
}
