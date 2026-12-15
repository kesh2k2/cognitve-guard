package com.cognitiveguard

import android.app.NotificationManager
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.provider.MediaStore
import android.os.ext.SdkExtensions
import androidx.core.view.WindowCompat
import android.graphics.Color
import com.cognitiveguard.database.UsageHistoryControlRepository
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.UiThreadUtil
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

class AppSettingsModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val preferences = appSettings(context)
    private val worker = Executors.newSingleThreadExecutor()
    private val photos = ProfilePhotoStore(context)
    private val pendingPicker = AtomicReference<Promise?>()
    private val onboardingSteps = setOf("Welcome", "HowItWorks", "PrivacyFirst", "PermissionIntro")
    private val feedbackKey = "recommendation_feedback"
    private val feedbackId = Regex("^[a-z][a-z0-9-]{0,79}$")
    private val feedbackChoices = setOf("helpful", "not-relevant", "dismissed")
    private val pickerRequest = 1151
    private val picker = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != pickerRequest) return
            val promise = pendingPicker.getAndSet(null) ?: return
            if (resultCode != Activity.RESULT_OK || data?.data == null) {
                promise.resolve(null)
            } else {
                val uri = data.data!!
                runLocal(promise) { photos.prepare(uri) }
            }
        }
    }

    init {
        context.addActivityEventListener(picker)
        worker.execute { photos.cleanOrphans(preferences.all["profile_photo"] as? String) }
    }

    override fun invalidate() {
        reactApplicationContext.removeActivityEventListener(picker)
        pendingPicker.getAndSet(null)?.resolve(null)
        worker.shutdown()
        super.invalidate()
    }

    override fun getName(): String = "AppSettingsModule"

    override fun getConstants(): MutableMap<String, Any> {
        val settings = preferences.all
        return mutableMapOf(
            "initialAppearanceMode" to (settings["appearance_mode"] as? String ?: "light"),
            "initialDashboardTheme" to (settings["dashboard_theme"] as? String ?: "emerald"),
            "initialUsageTheme" to (settings["usage_theme"] as? String ?: "pastel"),
        )
    }

    private fun localPreferences(): com.facebook.react.bridge.WritableMap {
        val settings = preferences.all
        return Arguments.createMap().apply {
            putString("displayName", settings["profile_name"] as? String ?: "")
            putString("occupation", settings["profile_occupation"] as? String ?: "")
            putString("avatar", settings["profile_avatar"] as? String ?: "leaf")
            putString("photoUri", photos.url(settings["profile_photo"] as? String))
            putString("durationStyle", settings["duration_style"] as? String ?: "compact")
            putBoolean("showSeconds", settings["duration_seconds"] as? Boolean ?: true)
            putString("version", BuildConfig.VERSION_NAME)
            putString("appearanceMode", settings["appearance_mode"] as? String ?: "light")
            putString("dashboardTheme", settings["dashboard_theme"] as? String ?: "emerald")
            putString("usageTheme", settings["usage_theme"] as? String ?: "pastel")
            putMap("recommendationFeedback", feedbackResult(readFeedback()))
        }
    }

    private fun runLocal(promise: Promise, action: () -> Any?) {
        try {
            worker.execute {
                try {
                    promise.resolve(action())
                } catch (error: ProfilePhotoException) {
                    promise.reject("LOCAL_PREFERENCE_ERROR", error.message)
                } catch (_: OutOfMemoryError) {
                    promise.reject("LOCAL_PREFERENCE_ERROR", "This image is too large to process safely.")
                } catch (_: Exception) {
                    promise.reject("LOCAL_PREFERENCE_ERROR", "The local operation could not be completed. Please try again.")
                }
            }
        } catch (_: java.util.concurrent.RejectedExecutionException) {
            promise.reject("LOCAL_PREFERENCE_ERROR", "Local settings are temporarily unavailable.")
        }
    }

    @ReactMethod
    fun getLocalPreferences(promise: Promise) = runLocal(promise) { localPreferences() }

    @ReactMethod
    fun getRiskDailyTarget(promise: Promise) = runLocal(promise) {
        RiskTargetPreferences.read(preferences).toBridge()
    }

    @ReactMethod
    fun setRiskDailyTarget(durationMs: Double, promise: Promise) = runLocal(promise) {
        RiskTargetPreferences.set(preferences, durationMs).toBridge()
    }

    @ReactMethod
    fun clearRiskDailyTarget(promise: Promise) = runLocal(promise) {
        RiskTargetPreferences.set(preferences, null).toBridge()
    }

    private fun readFeedback(): JSONObject {
        val saved = preferences.all[feedbackKey] as? String ?: return JSONObject()
        return try {
            JSONObject(saved)
        } catch (_: org.json.JSONException) {
            JSONObject()
        }
    }

    private fun feedbackResult(feedback: JSONObject) = Arguments.createMap().apply {
        feedback.keys().asSequence().take(96).forEach { id ->
            val choice = feedback.optString(id)
            if (feedbackId.matches(id) && choice in feedbackChoices) putString(id, choice)
        }
    }

    @ReactMethod
    fun saveRecommendationFeedback(id: String, choice: String, promise: Promise) = runLocal(promise) {
        check(feedbackId.matches(id) && (choice in feedbackChoices || choice == "clear"))
        val feedback = readFeedback()
        if (choice == "clear") {
            feedback.remove(id)
        } else {
            check(feedback.has(id) || feedback.length() < 96)
            feedback.put(id, choice)
        }
        commitStrings(mapOf(feedbackKey to feedback.takeIf { it.length() > 0 }?.toString()))
        feedbackResult(feedback)
    }

    @ReactMethod
    fun resetRecommendationFeedback(promise: Promise) = runLocal(promise) {
        commitStrings(mapOf(feedbackKey to null))
        feedbackResult(JSONObject())
    }

    @ReactMethod
    fun saveLocalProfile(displayName: String, occupation: String, avatar: String, promise: Promise) {
        runLocal(promise) { saveProfile(displayName, occupation, avatar, "keep", null); true }
    }

    @ReactMethod
    fun saveProfileWithPhoto(displayName: String, occupation: String, avatar: String, operation: String, id: String?, promise: Promise) {
        runLocal(promise) {
            saveProfile(displayName, occupation, avatar, operation, id)
            localPreferences()
        }
    }

    private fun saveProfile(displayName: String, occupation: String, avatar: String, operation: String, id: String?) {
        if (!validLocalProfile(displayName, occupation, avatar)) {
            throw ProfilePhotoException("Check the profile fields and character limits.")
        }
        val oldPhoto = preferences.all["profile_photo"] as? String
        val next = when (operation) {
            "keep" -> oldPhoto
            "remove" -> null
            "replace" -> photos.publishDraft(id ?: throw ProfilePhotoException("Select a profile picture again."))
            else -> throw ProfilePhotoException("Select a valid profile picture.")
        }
        try {
            commitStrings(mapOf("profile_name" to displayName.trim(), "profile_occupation" to occupation.trim(),
                "profile_avatar" to avatar, "profile_photo" to next))
        } catch (error: Exception) {
            if (next != oldPhoto) photos.removeAvatar(next)
            throw error
        }
        if (oldPhoto != next) photos.removeAvatar(oldPhoto)
        if (operation == "replace" && id != null) photos.discard(id)
    }

    private fun commitStrings(values: Map<String, String?>) {
        val stored = preferences.all
        val previous = values.keys.associateWith { key -> stored[key] as? String }
        fun update(map: Map<String, String?>): Boolean = preferences.edit().apply {
            map.forEach { (key, value) -> if (value == null) remove(key) else putString(key, value) }
        }.commit()
        if (!update(values)) {
            update(previous)
            throw ProfilePhotoException("Your changes could not be saved. Check available storage and try again.")
        }
    }

    @ReactMethod
    fun saveAppearance(mode: String, dashboard: String, usage: String, promise: Promise) = runLocal(promise) {
        val themes = setOf("emerald", "ocean", "lavender", "coral", "amber", "slate", "pastel")
        if (mode !in setOf("light", "dark", "system") || dashboard !in themes || usage !in themes) {
            throw ProfilePhotoException("Choose a supported appearance and theme.")
        }
        commitStrings(mapOf("appearance_mode" to mode, "dashboard_theme" to dashboard, "usage_theme" to usage))
        true
    }

    @ReactMethod
    fun pickProfilePhoto(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val activity = reactApplicationContext.currentActivity
            if (activity == null || !pendingPicker.compareAndSet(null, promise)) {
                promise.reject("PROFILE_PICKER_BUSY", "The photo picker is unavailable. Please try again.")
                return@runOnUiThread
            }
            try {
                val hasPicker = Build.VERSION.SDK_INT >= 33 ||
                    (Build.VERSION.SDK_INT >= 30 && SdkExtensions.getExtensionVersion(Build.VERSION_CODES.R) >= 2)
                val fallback = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
                if (hasPicker) {
                    try {
                        activity.startActivityForResult(Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*"), pickerRequest)
                    } catch (_: ActivityNotFoundException) {
                        activity.startActivityForResult(fallback, pickerRequest)
                    }
                } else {
                    activity.startActivityForResult(fallback, pickerRequest)
                }
            } catch (_: Exception) {
                pendingPicker.compareAndSet(promise, null)
                promise.reject("PROFILE_PICKER_UNAVAILABLE", "Could not open your photo picker.")
            }
        }
    }

    @ReactMethod
    fun cropProfilePhoto(id: String, x: Double, y: Double, zoom: Double, promise: Promise) =
        runLocal(promise) { photos.crop(id, x, y, zoom) }

    @ReactMethod
    fun discardProfilePhoto(id: String, promise: Promise) = runLocal(promise) { photos.discard(id); true }

    @ReactMethod
    fun setSystemBarAppearance(dark: Boolean, background: String) {
        UiThreadUtil.runOnUiThread {
            val window = reactApplicationContext.currentActivity?.window ?: return@runOnUiThread
            applyCognitiveGuardBars(window, dark, runCatching { Color.parseColor(background) }.getOrDefault(Color.TRANSPARENT))
        }
    }

    @ReactMethod
    fun saveDurationPreferences(style: String, showSeconds: Boolean, promise: Promise) {
        if (style != "compact" && style != "words") {
            promise.reject("INVALID_DISPLAY_PREFERENCES", "Choose a supported duration format.")
            return
        }
        promise.resolve(preferences.edit()
            .putString("duration_style", style)
            .putBoolean("duration_seconds", showSeconds)
            .commit())
    }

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

@Suppress("DEPRECATION")
internal fun applyCognitiveGuardBars(window: android.view.Window, dark: Boolean, background: Int) {
    WindowCompat.getInsetsController(window, window.decorView).apply {
        isAppearanceLightStatusBars = !dark
        isAppearanceLightNavigationBars = !dark
    }
    if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
    window.statusBarColor = Color.TRANSPARENT
    window.navigationBarColor = background
}

internal fun appSettings(context: Context) =
    context.getSharedPreferences("cognitiveguard_app_settings", Context.MODE_PRIVATE)

internal fun validLocalProfile(displayName: String, occupation: String, avatar: String): Boolean {
    val name = displayName.trim()
    val role = occupation.trim()
    return name.length <= 36 && role.length <= 48 &&
        name.none { it == '\n' || it == '\r' } && role.none { it == '\n' || it == '\r' } &&
        avatar in setOf("leaf", "sun", "moon", "shield")
}
