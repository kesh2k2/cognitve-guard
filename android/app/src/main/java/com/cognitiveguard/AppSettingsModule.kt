package com.cognitiveguard

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.cognitiveguard.database.UsageHistoryControlRepository
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class AppSettingsModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val preferences = appSettings(context)
    private val onboardingSteps = setOf("Welcome", "HowItWorks", "PrivacyFirst", "PermissionIntro")

    override fun getName(): String = "AppSettingsModule"

    @ReactMethod
    fun hasCompletedOnboarding(promise: Promise) {
        promise.resolve(preferences.getBoolean("onboarding_completed", false))
    }

    @ReactMethod
    fun getOnboardingStep(promise: Promise) {
        promise.resolve(preferences.getString("onboarding_step", "Welcome"))
    }

    @ReactMethod
    fun saveOnboardingStep(step: String) {
        if (step in onboardingSteps && !preferences.getBoolean("onboarding_completed", false) &&
            preferences.getString("onboarding_step", "Welcome") != step) {
            preferences.edit().putString("onboarding_step", step).commit()
        }
    }

    @ReactMethod
    fun completeOnboarding(promise: Promise) {
        try {
            if (preferences.getBoolean("onboarding_completed", false)) {
                promise.resolve(true)
            } else {
                val configured = UsageHistoryControlRepository(reactApplicationContext).use { it.get() != null }
                promise.resolve(configured && preferences.edit().putBoolean("onboarding_completed", true).commit())
            }
        } catch (_: Exception) {
            promise.reject("ONBOARDING_SAVE_ERROR", "Unable to save CognitiveGuard setup.")
        }
    }

    @ReactMethod
    fun hasNotificationPermission(promise: Promise) {
        val manager = reactApplicationContext.getSystemService(NotificationManager::class.java)
        promise.resolve(manager?.areNotificationsEnabled() == true)
    }

    @ReactMethod
    fun openNotificationSettings(promise: Promise) {
        try {
            val packageName = reactApplicationContext.packageName
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))
            }
            reactApplicationContext.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            promise.resolve(null)
        } catch (error: Exception) {
            promise.reject("NOTIFICATION_SETTINGS_ERROR", "Failed to open app notification settings.", error)
        }
    }
}

internal fun appSettings(context: Context) =
    context.getSharedPreferences("cognitiveguard_app_settings", Context.MODE_PRIVATE)
