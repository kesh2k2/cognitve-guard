package com.cognitiveguard
import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.util.Base64
import java.io.ByteArrayOutputStream
import android.provider.Settings
import android.util.Log
import com.cognitiveguard.database.DailyAppUsage
import com.cognitiveguard.database.UsageRepository
import java.text.SimpleDateFormat
import java.util.Locale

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

    private val historyExecutor = java.util.concurrent.Executors.newSingleThreadExecutor()
    private val historyLock = Any()
    private var lastRecoveryDate: String? = null
    private var recoveryRunning = false

    private val sessionRepository by lazy {
        com.cognitiveguard.database.SessionRepository(reactApplicationContext)
    }
    private val sessionEngine = SessionTrackingEngine()
    private val sessionScanLock = Any()
    private var sessionScanRunning = false
    private var lastSessionScan = -1L
    // Accessed only on the single history executor.
    private var lastSessionRecoveryDate: String? = null

    private fun refreshSessionsOnWorker() {
        check(usageAccessGranted()) { "Usage Access required" }
        val now = android.os.SystemClock.elapsedRealtime()
        if (lastSessionScan >= 0L && now - lastSessionScan < 15000L) return
        val today = java.util.Calendar.getInstance()
        val end = today.timeInMillis
        val date = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
            timeZone = today.timeZone
        }.format(today.time)
        val recoverHistory = lastSessionRecoveryDate != date
        val start = (today.clone() as java.util.Calendar).apply {
            set(java.util.Calendar.HOUR_OF_DAY, 0)
            set(java.util.Calendar.MINUTE, 0)
            set(java.util.Calendar.SECOND, 0)
            set(java.util.Calendar.MILLISECOND, 0)
            // Extra day supplies context for sessions crossing midnight.
            add(java.util.Calendar.DAY_OF_YEAR, if (recoverHistory) -8 else -2)
        }
        val cutoff = (today.clone() as java.util.Calendar).apply {
            set(java.util.Calendar.HOUR_OF_DAY, 0)
            set(java.util.Calendar.MINUTE, 0)
            set(java.util.Calendar.SECOND, 0)
            set(java.util.Calendar.MILLISECOND, 0)
            add(java.util.Calendar.DAY_OF_YEAR, if (recoverHistory) -7 else -1)
        }.timeInMillis
        val manager = reactApplicationContext.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val sessions = sessionEngine.detect(manager, start.timeInMillis, end,
            getExcludedSystemPackages() + historyExcludedPackages, start.timeZone)
            .filter { it.endTimestamp > cutoff }
        if (usageAccessGranted()) {
            sessionRepository.saveSessions(sessions)
            if (recoverHistory) lastSessionRecoveryDate = date
        }
        check(usageAccessGranted()) { "Usage Access required" }
        lastSessionScan = android.os.SystemClock.elapsedRealtime()
    }

    private fun scheduleSessionScan() {
        synchronized(sessionScanLock) {
            if (sessionScanRunning) return
            sessionScanRunning = true
        }
        historyExecutor.execute {
            try { refreshSessionsOnWorker() }
            catch (error: Exception) { Log.w("CognitiveGuard", "Local session scan failed") }
            finally { synchronized(sessionScanLock) { sessionScanRunning = false } }
        }
    }

    private val usageRepository by lazy { UsageRepository(reactApplicationContext) }

    private val historyExcludedPackages = setOf(
        "com.android.systemui", "com.android.permissioncontroller",
        "com.google.android.permissioncontroller", "com.android.launcher",
        "com.android.launcher2", "com.android.launcher3",
        "com.google.android.apps.nexuslauncher", "com.sec.android.app.launcher",
        "com.android.dreams.basic", "com.android.dreams.phototable",
        "com.samsung.accessibility"
    )

    private data class AppMetadata(
        val name: String?,
        val icon: String?
    )

    // Bounded, in-memory cache; expires to pick up app updates.
    private val metadataCache = android.util.LruCache<String, Pair<Long, AppMetadata>>(128)
    private val metadataCacheTtl = 10 * 60 * 1000L

    private fun getAppMetadata(packageName: String): AppMetadata {
        val now = android.os.SystemClock.elapsedRealtime()
        metadataCache.get(packageName)?.let { cached ->
            if (now - cached.first < metadataCacheTtl) {
                return cached.second
            }
        }

        val packageManager = reactApplicationContext.packageManager
        val appInfo = try {
            @Suppress("DEPRECATION")
            packageManager.getApplicationInfo(packageName, 0)
        } catch (error: Exception) {
            return AppMetadata(null, null)
        }

        val appName = try {
            packageManager.getApplicationLabel(appInfo).toString()
                .takeIf { it.isNotBlank() }
        } catch (error: Exception) {
            null
        }

        val appIcon = try {
            val drawable = packageManager.getApplicationIcon(appInfo)
            val bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888)
            try {
                val canvas = Canvas(bitmap)
                drawable.setBounds(0, 0, bitmap.width, bitmap.height)
                drawable.draw(canvas)
                ByteArrayOutputStream().use { output ->
                    if (bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)) {
                        "data:image/png;base64," +
                            Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)
                    } else {
                        null
                    }
                }
            } finally {
                bitmap.recycle()
            }
        } catch (error: Exception) {
            null
        }

        val metadata = AppMetadata(appName, appIcon)
        metadataCache.put(packageName, now to metadata)
        return metadata
    }

    /** Identify home launchers and dedicated screensaver packages locally. */
    @Suppress("DEPRECATION")
    private fun getExcludedSystemPackages(): Set<String> {
        val pm = reactApplicationContext.packageManager
        val excluded = mutableSetOf<String>()

        try {
            val homeIntent = Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_HOME)
            pm.queryIntentActivities(homeIntent, 0).forEach { info ->
                info.activityInfo?.packageName?.let { excluded.add(it) }
            }
        } catch (error: Exception) {
            // Existing TypeScript exclusions remain available as a fallback.
        }

        try {
            val launcherIntent = Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
            val userFacingPackages = pm.queryIntentActivities(launcherIntent, 0)
                .mapNotNull { it.activityInfo?.packageName }.toSet()

            val dreamIntent = Intent("android.service.dreams.DreamService")
            pm.queryIntentServices(dreamIntent, 0).forEach { info ->
                val name = info.serviceInfo?.packageName
                if (name != null && name !in userFacingPackages) {
                    excluded.add(name)
                }
            }
        } catch (error: Exception) {
            // Do not discard usage records when discovery fails.
        }

        excluded.remove(reactApplicationContext.packageName)
        excluded.remove("com.android.settings")
        return excluded
    }

    private fun usageAccessGranted(): Boolean {
        val ops = reactApplicationContext.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val uid = android.os.Process.myUid()
        val pkg = reactApplicationContext.packageName
        @Suppress("DEPRECATION")
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, pkg)
        else ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, pkg)
        return mode == AppOpsManager.MODE_ALLOWED
    }

    private fun savePreservingUsage(records: List<DailyAppUsage>) = synchronized(historyLock) {
        for ((date, daily) in records.groupBy { it.usageDate }) {
            val existing = usageRepository.getDailyUsage(date).associateBy { it.packageName }
            usageRepository.saveDailyUsage(daily.map { record ->
                val previous = existing[record.packageName]
                if (previous != null && previous.durationMs > record.durationMs) previous
                else record.copy(appName = record.appName ?: previous?.appName)
            })
        }
    }

    private fun scheduleHistoricalRecovery(today: java.util.Calendar, date: String) {
        synchronized(historyLock) {
            if (recoveryRunning || lastRecoveryDate == date) return
            recoveryRunning = true
        }
        val boundary = today.clone() as java.util.Calendar
        historyExecutor.execute {
            try {
                if (usageAccessGranted()) {
                    recoverHistory(boundary)
                    synchronized(historyLock) { lastRecoveryDate = date }
                }
            } catch (error: Exception) {
                Log.w("CognitiveGuard", "Historical recovery failed")
            } finally {
                synchronized(historyLock) { recoveryRunning = false }
            }
        }
    }

    private fun recoverHistory(today: java.util.Calendar) {
        val manager = reactApplicationContext.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val start = (today.clone() as java.util.Calendar).apply { add(java.util.Calendar.DAY_OF_YEAR, -7) }
        val lookback = (start.clone() as java.util.Calendar).apply { add(java.util.Calendar.DAY_OF_YEAR, -1) }
        val formatter = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = today.timeZone }
        val excluded = getExcludedSystemPackages() + historyExcludedPackages
        val records = mutableMapOf<Pair<String, String>, DailyAppUsage>()
        val events = manager.queryEvents(lookback.timeInMillis, today.timeInMillis) ?: return
        var active: String? = null
        var activeSince = 0L
        fun closeSession(end: Long) {
            val pkg = active ?: return
            if (pkg in excluded) return
            var cursor = maxOf(activeSince, start.timeInMillis)
            val limit = minOf(end, today.timeInMillis)
            while (cursor < limit) {
                val day = (today.clone() as java.util.Calendar).apply {
                    timeInMillis = cursor
                    set(java.util.Calendar.HOUR_OF_DAY, 0)
                    set(java.util.Calendar.MINUTE, 0)
                    set(java.util.Calendar.SECOND, 0)
                    set(java.util.Calendar.MILLISECOND, 0)
                }
                val date = formatter.format(day.time)
                day.add(java.util.Calendar.DAY_OF_YEAR, 1)
                val segmentEnd = minOf(limit, day.timeInMillis)
                if (segmentEnd <= cursor) break
                val key = date to pkg
                val previous = records[key]
                records[key] = DailyAppUsage(date, pkg, previous?.appName,
                    (previous?.durationMs ?: 0L) + segmentEnd - cursor,
                    previous?.firstTimestamp ?: cursor, segmentEnd)
                cursor = segmentEnd
            }
        }
        val event = UsageEvents.Event()
        while (events.hasNextEvent()) {
            if (!events.getNextEvent(event)) break
            val time = event.timeStamp
            val type = event.eventType
            if (type == UsageEvents.Event.SCREEN_NON_INTERACTIVE ||
                type == UsageEvents.Event.DEVICE_SHUTDOWN || type == UsageEvents.Event.DEVICE_STARTUP) {
                closeSession(time)
                active = null
                continue
            }
            val pkg = event.packageName ?: continue
            @Suppress("DEPRECATION")
            when (type) {
                UsageEvents.Event.MOVE_TO_FOREGROUND -> {
                    if (active != pkg) {
                        closeSession(time)
                        active = pkg
                        activeSince = time
                    }
                }
                UsageEvents.Event.MOVE_TO_BACKGROUND -> if (active == pkg) {
                    closeSession(time)
                    active = null
                }
            }
        }
        // Do not extrapolate an unclosed session to midnight: events may be missing.
        if (!usageAccessGranted()) return
        val pm = reactApplicationContext.packageManager
        val names = mutableMapOf<String, String?>()
        val named = records.values.map { record ->
            val name = names.getOrPut(record.packageName) {
                try {
                    @Suppress("DEPRECATION")
                    pm.getApplicationLabel(pm.getApplicationInfo(record.packageName, 0)).toString()
                } catch (error: Exception) { null }
            }
            record.copy(appName = name)
        }
        savePreservingUsage(named)
    }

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
            if (!usageAccessGranted()) {
                promise.reject("USAGE_ACCESS_REQUIRED", "Usage Access permission is required.")
                return
            }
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
            val excludedSystemPackages = getExcludedSystemPackages()

            val usageDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
                timeZone = calendar.timeZone
            }.format(calendar.time)
            val dailyRecords = mutableListOf<DailyAppUsage>()

            val result: WritableArray =
                Arguments.createArray()

            for (
                (packageName, totalTime) in usageByPackage
            ) {

                /*
                 * Ignore invalid / zero-duration records.
                 */
                if (totalTime <= 0L || packageName in excludedSystemPackages) {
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

                val metadata = getAppMetadata(packageName)
                appData.putString("appName", metadata.name)
                appData.putString("appIcon", metadata.icon)

                if (packageName !in historyExcludedPackages) {
                    dailyRecords.add(DailyAppUsage(
                        usageDate = usageDate,
                        packageName = packageName,
                        appName = metadata.name,
                        durationMs = totalTime,
                        firstTimestamp = firstTimestampByPackage[packageName] ?: 0L,
                        lastTimestamp = lastTimestampByPackage[packageName] ?: 0L
                    ))
                }

                result.pushMap(appData)
            }

            // Preserve previously stored durations if the OS returns a shorter snapshot.
            // This is a conservative safeguard, not proof of complete event history.
            try {
                if (dailyRecords.isNotEmpty()) {
                    savePreservingUsage(dailyRecords)
                }
            } catch (error: Exception) {
                // Do not expose app names or usage records in logs.
                Log.w("CognitiveGuard", "Local usage save failed")
            }

            scheduleHistoricalRecovery(calendar, usageDate)
            scheduleSessionScan()
            promise.resolve(result)

        } catch (error: Exception) {

            promise.reject(
                "USAGE_DATA_ERROR",
                "Failed to calculate today's app usage.",
                error
            )
        }
    }

    // Read saved snapshots on the same worker used for historical recovery.
    private fun readHistory(promise: Promise, action: () -> Any) {
        historyExecutor.execute {
            try {
                if (!usageAccessGranted()) {
                    promise.reject("USAGE_ACCESS_REQUIRED", "Usage Access permission is required.")
                } else {
                    promise.resolve(action())
                }
            } catch (error: IllegalArgumentException) {
                promise.reject("INVALID_DATE_RANGE", "Use valid yyyy-MM-dd dates in ascending order.")
            } catch (error: Exception) {
                promise.reject("HISTORY_READ_ERROR", "Failed to read local usage history.")
            }
        }
    }

    private fun validateHistoryRange(start: String, end: String) {
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }
        for (date in listOf(start, end)) {
            require(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}").matches(date))
            val parsed = try { format.parse(date) } catch (error: java.text.ParseException) { null }
                ?: throw IllegalArgumentException("Invalid date")
            require(format.format(parsed) == date)
        }
        require(start <= end)
    }

    private fun historyRows(start: String, end: String): WritableArray {
        validateHistoryRange(start, end)
        val result = Arguments.createArray()
        for (record in usageRepository.getUsageHistory(start, end)) {
            val row = Arguments.createMap()
            row.putString("usageDate", record.usageDate)
            row.putString("packageName", record.packageName)
            row.putString("appName", record.appName)
            row.putDouble("totalTimeInForeground", record.durationMs.toDouble())
            row.putDouble("firstTimeStamp", record.firstTimestamp.toDouble())
            row.putDouble("lastTimeStamp", record.lastTimestamp.toDouble())
            result.pushMap(row)
        }
        return result
    }

    @ReactMethod
    fun getDailyUsage(date: String, promise: Promise) = readHistory(promise) {
        historyRows(date, date)
    }

    @ReactMethod
    fun getUsageHistory(startDate: String, endDate: String, promise: Promise) = readHistory(promise) {
        historyRows(startDate, endDate)
    }

    private fun recentHistory(days: Int): WritableArray {
        val calendar = java.util.Calendar.getInstance()
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = calendar.timeZone }
        val end = format.format(calendar.time)
        calendar.add(java.util.Calendar.DAY_OF_YEAR, -(days - 1))
        return historyRows(format.format(calendar.time), end)
    }

    @ReactMethod
    fun getWeeklyUsage(promise: Promise) = readHistory(promise) { recentHistory(7) }

    @ReactMethod
    fun getMonthlyUsage(promise: Promise) = readHistory(promise) { recentHistory(30) }

    @ReactMethod
    fun getDailyUsageSummary(startDate: String, endDate: String, promise: Promise) = readHistory(promise) {
        validateHistoryRange(startDate, endDate)
        val result = Arguments.createArray()
        val records = usageRepository.getUsageHistory(startDate, endDate)
        for ((date, daily) in records.groupBy { it.usageDate }.toSortedMap()) {
            val row = Arguments.createMap()
            row.putString("usageDate", date)
            row.putDouble("totalUsageMs", daily.sumOf { it.durationMs }.toDouble())
            row.putInt("appCount", daily.size)
            result.pushMap(row)
        }
        result
    }

    // Convert local session records into React Native data.
    private fun sessionRows(
        records: List<com.cognitiveguard.database.AppUsageSession>
    ): WritableArray {

        val result = Arguments.createArray()

        for (record in records) {
            val row = Arguments.createMap()

            row.putString(
                "packageName",
                record.packageName
            )

            row.putString(
                "usageDate",
                record.usageDate
            )

            row.putDouble(
                "startTimestamp",
                record.startTimestamp.toDouble()
            )

            row.putDouble(
                "endTimestamp",
                record.endTimestamp.toDouble()
            )

            row.putDouble(
                "durationMs",
                record.durationMs.toDouble()
            )

            result.pushMap(row)
        }

        return result
    }

    // Retrieve sessions for a selected date.
    @ReactMethod
    fun getDailySessions(
        date: String,
        promise: Promise
    ) = readHistory(promise) {

        validateHistoryRange(date, date)
        refreshSessionsOnWorker()

        sessionRows(
            sessionRepository.getDailySessions(date)
        )
    }

    // Retrieve sessions within a date range.
    @ReactMethod
    fun getUsageSessions(
        startDate: String,
        endDate: String,
        promise: Promise
    ) = readHistory(promise) {

        validateHistoryRange(startDate, endDate)
        refreshSessionsOnWorker()

        sessionRows(
            sessionRepository.getSessions(
                startDate,
                endDate
            )
        )
    }

    // Retrieve sessions for an individual application.
    @ReactMethod
    fun getAppSessions(
        packageName: String,
        startDate: String,
        endDate: String,
        promise: Promise
    ) = readHistory(promise) {

        require(packageName.isNotBlank())

        validateHistoryRange(startDate, endDate)
        refreshSessionsOnWorker()

        sessionRows(
            sessionRepository.getAppSessions(
                packageName,
                startDate,
                endDate
            )
        )
    }

    // Calculate application-specific session statistics.
    @ReactMethod
    fun getAppSessionSummary(
        packageName: String,
        startDate: String,
        endDate: String,
        promise: Promise
    ) = readHistory(promise) {

        require(packageName.isNotBlank())

        validateHistoryRange(startDate, endDate)
        refreshSessionsOnWorker()

        val sessions = sessionRepository.getAppSessions(
            packageName,
            startDate,
            endDate
        )

        val count = sessions.size

        val totalDuration = sessions.sumOf {
            it.durationMs
        }

        val averageDuration = if (count > 0) {
            totalDuration.toDouble() / count
        } else {
            0.0
        }

        val longestDuration = sessions.maxOfOrNull {
            it.durationMs
        } ?: 0L

        val result = Arguments.createMap()

        result.putString("packageName", packageName)
        result.putString("startDate", startDate)
        result.putString("endDate", endDate)

        result.putInt("sessionCount", count)

        result.putDouble(
            "totalDurationMs",
            totalDuration.toDouble()
        )

        result.putDouble(
            "averageDurationMs",
            averageDuration
        )

        result.putDouble(
            "longestDurationMs",
            longestDuration.toDouble()
        )

        result.putBoolean(
            "hasRecordedSessions",
            count > 0
        )

        result
    }

}
