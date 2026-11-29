package com.cognitiveguard

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import android.provider.Settings

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap

class UsageStatsModule(
    reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String {
        return "UsageStatsModule"
    }

    /**
     * Check whether CognitiveGuard has Usage Access permission.
     *
     * Android does not treat PACKAGE_USAGE_STATS like a normal
     * runtime permission. The user must enable it manually
     * from Android Settings.
     */
    @ReactMethod
    fun hasUsageAccess(promise: Promise) {
        try {
            val appOpsManager =
                reactApplicationContext.getSystemService(
                    Context.APP_OPS_SERVICE
                ) as AppOpsManager

            val packageName =
                reactApplicationContext.packageName

            val mode =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    appOpsManager.unsafeCheckOpNoThrow(
                        AppOpsManager.OPSTR_GET_USAGE_STATS,
                        android.os.Process.myUid(),
                        packageName
                    )
                } else {
                    @Suppress("DEPRECATION")
                    appOpsManager.checkOpNoThrow(
                        AppOpsManager.OPSTR_GET_USAGE_STATS,
                        android.os.Process.myUid(),
                        packageName
                    )
                }

            val granted =
                mode == AppOpsManager.MODE_ALLOWED

            promise.resolve(granted)

        } catch (error: Exception) {
            promise.reject(
                "USAGE_ACCESS_CHECK_ERROR",
                "Failed to check Usage Access permission.",
                error
            )
        }
    }

    /**
     * Open Android Usage Access settings.
     */
    @ReactMethod
    fun openUsageAccessSettings(promise: Promise) {
        try {
            val intent =
                android.content.Intent(
                    Settings.ACTION_USAGE_ACCESS_SETTINGS
                )

            intent.addFlags(
                android.content.Intent.FLAG_ACTIVITY_NEW_TASK
            )

            reactApplicationContext.startActivity(intent)

            promise.resolve(true)

        } catch (error: Exception) {
            promise.reject(
                "USAGE_ACCESS_SETTINGS_ERROR",
                "Failed to open Usage Access settings.",
                error
            )
        }
    }

    /**
     * Get today's application usage.
     *
     * Instead of relying on UsageStats.totalTimeInForeground,
     * this method reads Android UsageEvents and calculates
     * foreground sessions manually.
     *
     * Returned values:
     * - packageName
     * - totalTimeInForeground
     * - firstTimeStamp
     * - lastTimeStamp
     */
    @ReactMethod
    fun getTodayUsage(promise: Promise) {
        try {
            val usageStatsManager =
                reactApplicationContext.getSystemService(
                    Context.USAGE_STATS_SERVICE
                ) as UsageStatsManager

            /*
             * Calculate today's start time:
             * 00:00:00.000
             */
            val calendar =
                java.util.Calendar.getInstance()

            calendar.set(
                java.util.Calendar.HOUR_OF_DAY,
                0
            )

            calendar.set(
                java.util.Calendar.MINUTE,
                0
            )

            calendar.set(
                java.util.Calendar.SECOND,
                0
            )

            calendar.set(
                java.util.Calendar.MILLISECOND,
                0
            )

            val startTime =
                calendar.timeInMillis

            val endTime =
                System.currentTimeMillis()

            /*
             * Read detailed usage events.
             *
             * UsageEvents gives us individual foreground/background
             * activity changes instead of only aggregated statistics.
             */
            val usageEvents =
                usageStatsManager.queryEvents(
                    startTime,
                    endTime
                )

            /*
             * packageName -> accumulated foreground time
             */
            val usageByPackage =
                mutableMapOf<String, Long>()

            /*
             * packageName -> first observed timestamp
             */
            val firstTimestampByPackage =
                mutableMapOf<String, Long>()

            /*
             * packageName -> last observed timestamp
             */
            val lastTimestampByPackage =
                mutableMapOf<String, Long>()

            /*
             * Currently active foreground application.
             */
            var activePackage: String? = null
            var activeStartTime: Long = 0L

            val event =
                UsageEvents.Event()

            while (usageEvents.hasNextEvent()) {

                usageEvents.getNextEvent(event)

                val packageName =
                    event.packageName ?: continue

                val eventTime =
                    event.timeStamp.coerceIn(
                        startTime,
                        endTime
                    )

                /*
                 * Android 10+ uses ACTIVITY_RESUMED /
                 * ACTIVITY_PAUSED for foreground transitions.
                 *
                 * Older Android versions use
                 * MOVE_TO_FOREGROUND / MOVE_TO_BACKGROUND.
                 */
                val isForegroundEvent =
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        event.eventType ==
                            UsageEvents.Event.ACTIVITY_RESUMED
                    } else {
                        @Suppress("DEPRECATION")
                        event.eventType ==
                            UsageEvents.Event.MOVE_TO_FOREGROUND
                    }

                val isBackgroundEvent =
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        event.eventType ==
                            UsageEvents.Event.ACTIVITY_PAUSED
                    } else {
                        @Suppress("DEPRECATION")
                        event.eventType ==
                            UsageEvents.Event.MOVE_TO_BACKGROUND
                    }

                /*
                 * App comes to foreground.
                 */
                if (isForegroundEvent) {

                    /*
                     * If another application was already active,
                     * close its current session first.
                     */
                    if (
                        activePackage != null &&
                        activePackage != packageName &&
                        activeStartTime > 0L
                    ) {
                        val duration =
                            eventTime - activeStartTime

                        if (duration > 0L) {
                            usageByPackage[
                                activePackage!!
                            ] =
                                (
                                    usageByPackage[
                                        activePackage!!
                                    ] ?: 0L
                                ) + duration
                        }
                    }

                    /*
                     * Start a new session only when the package
                     * changes or there is currently no active app.
                     */
                    if (activePackage != packageName) {
                        activePackage = packageName
                        activeStartTime = eventTime
                    }

                    /*
                     * Record first observed timestamp.
                     */
                    val currentFirst =
                        firstTimestampByPackage[packageName]

                    if (
                        currentFirst == null ||
                        eventTime < currentFirst
                    ) {
                        firstTimestampByPackage[
                            packageName
                        ] = eventTime
                    }

                    /*
                     * Record latest observed timestamp.
                     */
                    lastTimestampByPackage[
                        packageName
                    ] = eventTime
                }

                /*
                 * App goes to background / pauses.
                 */
                if (
                    isBackgroundEvent &&
                    activePackage == packageName &&
                    activeStartTime > 0L
                ) {

                    val duration =
                        eventTime - activeStartTime

                    if (duration > 0L) {
                        usageByPackage[
                            packageName
                        ] =
                            (
                                usageByPackage[
                                    packageName
                                ] ?: 0L
                            ) + duration
                    }

                    /*
                     * Close the current foreground session.
                     */
                    activePackage = null
                    activeStartTime = 0L

                    /*
                     * Save last observed timestamp.
                     */
                    lastTimestampByPackage[
                        packageName
                    ] = eventTime
                }
            }

            /*
             * If an application is still in the foreground
             * when we reach "now", close its session using
             * the current time.
             */
            if (
                activePackage != null &&
                activeStartTime > 0L
            ) {

                val duration =
                    endTime - activeStartTime

                if (duration > 0L) {
                    usageByPackage[
                        activePackage!!
                    ] =
                        (
                            usageByPackage[
                                activePackage!!
                            ] ?: 0L
                        ) + duration
                }

                lastTimestampByPackage[
                    activePackage!!
                ] = endTime
            }

            /*
             * Convert calculated usage into React Native array.
             */
            val result: WritableArray =
                Arguments.createArray()

            for (
                (packageName, totalTime) in usageByPackage
            ) {

                /*
                 * Ignore invalid / zero-duration records.
                 */
                if (totalTime <= 0L) {
                    continue
                }

                val appData: WritableMap =
                    Arguments.createMap()

                appData.putString(
                    "packageName",
                    packageName
                )

                appData.putDouble(
                    "totalTimeInForeground",
                    totalTime.toDouble()
                )

                appData.putDouble(
                    "firstTimeStamp",
                    (
                        firstTimestampByPackage[
                            packageName
                        ] ?: 0L
                    ).toDouble()
                )

                appData.putDouble(
                    "lastTimeStamp",
                    (
                        lastTimestampByPackage[
                            packageName
                        ] ?: 0L
                    ).toDouble()
                )

                result.pushMap(appData)
            }

            promise.resolve(result)

        } catch (error: Exception) {

            promise.reject(
                "USAGE_DATA_ERROR",
                "Failed to calculate today's app usage.",
                error
            )
        }
    }
}