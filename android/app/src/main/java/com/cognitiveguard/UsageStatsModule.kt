package com.cognitiveguard
import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Build
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import java.io.ByteArrayOutputStream
import android.provider.Settings
import com.cognitiveguard.database.AppUsageSession
import com.cognitiveguard.database.DailyAppUsage
import com.cognitiveguard.database.UsageRepository
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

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
    private val accessGuard = UsageAccessGuard(::usageAccessGranted)
    private val sessionRepository by lazy {
        com.cognitiveguard.database.SessionRepository(reactApplicationContext)
    }
    private val sessionEngine = SessionTrackingEngine()
    // The worker serializes scans and local writes.
    private var lastSaveAttempt = -1L
    private var lastRecoveryDate: Pair<String, String>? = null
    private var snapshotCache: SnapshotCache? = null

    private val appOps by lazy { reactApplicationContext.getSystemService(AppOpsManager::class.java) }
    private val usageAccessListener = AppOpsManager.OnOpChangedListener { _, _ ->
        accessGuard.invalidate()
        notifyUsageAccessChanged()
    }

    override fun initialize() {
        super.initialize()
        try {
            appOps.startWatchingMode(AppOpsManager.OPSTR_GET_USAGE_STATS,
                reactApplicationContext.packageName, usageAccessListener)
        } catch (_: SecurityException) {
            // Fresh checks at the request and transaction boundaries still enforce access.
        }
    }

    override fun invalidate() {
        appOps.stopWatchingMode(usageAccessListener)
        accessGuard.invalidate()
        historyExecutor.shutdown()
        super.invalidate()
    }

    private fun notifyUsageAccessChanged() {
        if (reactApplicationContext.hasActiveReactInstance()) {
            reactApplicationContext.emitDeviceEvent("CognitiveGuardUsageAccessChanged")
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
        val uid = android.os.Process.myUid()
        val pkg = reactApplicationContext.packageName
        @Suppress("DEPRECATION")
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, pkg)
        else appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, uid, pkg)
        return mode == AppOpsManager.MODE_ALLOWED
    }

    private data class UsageRead(
        val scan: UsageScan,
        val today: Long,
        val now: Long,
        val calendar: UsageCalendar,
        val excluded: Set<String>
    ) {
        val coverage get() = scan.coverage(today, now)
    }

    private data class SnapshotCache(
        val value: UsageRead,
        val zoneId: String,
        val cachedAt: Long,
        val accessGeneration: Long
    )

    private fun currentUsage(request: UsageAccessGuard.Request): UsageRead {
        request.recheck()
        val now = System.currentTimeMillis()
        val elapsed = SystemClock.elapsedRealtime()
        val zone = TimeZone.getDefault()
        val calendar = UsageCalendar(zone)
        val today = calendar.midnight(now)
        snapshotCache?.let { cached ->
            if (cached.accessGeneration == request.generationAtStart && cached.zoneId == zone.id &&
                cached.value.today == today && cached.value.now <= now && elapsed - cached.cachedAt < 1_500L) {
                return cached.value
            }
        }
        val save = lastSaveAttempt < 0 || elapsed - lastSaveAttempt >= 15_000L
        val recoveryDate = calendar.date(today) to zone.id
        val recover = save && lastRecoveryDate != recoveryDate
        val cutoff = calendar.midnight(today, if (recover) -7 else -1)
        val start = if (recover) calendar.midnight(cutoff, -1) else cutoff
        val excluded = getExcludedSystemPackages() + historyExcludedPackages
        val manager = reactApplicationContext.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        request.recheck()
        val scan = sessionEngine.scan(manager, start, now)
        request.recheck()
        if (save) {
            lastSaveAttempt = elapsed
            try {
                val sessions = scan.completed.asSequence()
                    .filter { it.end > cutoff && it.packageName !in excluded }
                    .map { AppUsageSession(it.packageName, it.start, it.end, calendar.date(it.start)) }
                    .toList()
                val conflicts = sessionRepository.saveSessions(sessions, request::recheck)
                saveDailySnapshots(scan, calendar, cutoff, today, now, excluded, conflicts, request)
                if (recover && scan.coverage(cutoff, now) != UsageCoverage.UNAVAILABLE) {
                    lastRecoveryDate = recoveryDate
                }
            } catch (error: UsageAccessException) {
                throw error
            } catch (_: Exception) {
                // A legacy store failure must not hide a successfully observed live snapshot.
                if (BuildConfig.DEBUG) Log.w("UsageDiagnostics", "Usage history could not be saved")
            }
        }
        request.recheck()
        return UsageRead(scan, today, now, calendar, excluded).also {
            snapshotCache = SnapshotCache(it, zone.id, SystemClock.elapsedRealtime(), request.generationAtStart)
        }
    }

    private fun completedSessions(
        read: UsageRead,
        from: Long,
        until: Long,
        packageName: String? = null
    ): List<AppUsageSession> {
        if (from >= until) return emptyList()
        val observed = read.scan.completed.filter { it.packageName !in read.excluded && it.end > read.today }
        val archiveUntil = minOf(read.today, until)
        val saved = if (from < archiveUntil) sessionRepository.getSessionsOverlapping(from, archiveUntil, packageName)
        else emptyList()
        return selectCompletedSessions(saved, observed, read.today, read.calendar).filter {
            it.startTimestamp < until && it.endTimestamp > from &&
                (packageName == null || it.packageName == packageName)
        }
    }

    private fun saveDailySnapshots(
        scan: UsageScan,
        calendar: UsageCalendar,
        cutoff: Long,
        today: Long,
        now: Long,
        excluded: Set<String>,
        conflicts: List<AppUsageSession>,
        request: UsageAccessGuard.Request
    ) {
        if (scan.completed.isEmpty()) return
        request.recheck()
        val existing = usageRepository.getUsageHistory(calendar.date(cutoff), calendar.date(today))
            .associateBy { it.usageDate to it.packageName }
        val labels = mutableMapOf<String, String?>()
        val records = mutableListOf<DailyAppUsage>()
        var day = cutoff
        while (day < now) {
            val nextDay = calendar.midnight(day, 1)
            val end = minOf(now, nextDay)
            val date = calendar.date(day)
            val projection = scan.project(day, end, excluded)
            if (!projection.hasOverlap &&
                conflicts.none { it.startTimestamp < end && it.endTimestamp > day }) {
                for (app in projection.apps) {
                    val live = scan.provisional
                    // Wait for a session crossing midnight before making its first archived row.
                    if (day < today && live != null && live.packageName == app.packageName &&
                        live.start < end && live.end > day) continue
                    val previous = existing[date to app.packageName]
                    // Keep archived rows intact. Today's row can grow if the scan reproduces
                    // the duration over the saved bounds using completed intervals.
                    if (previous != null && (day < today || !scan.canExtendDailyTotal(previous, app))) continue
                    val name = previous?.appName ?: labels.getOrPut(app.packageName) {
                        val pm = reactApplicationContext.packageManager
                        try {
                            @Suppress("DEPRECATION")
                            pm.getApplicationLabel(pm.getApplicationInfo(app.packageName, 0)).toString()
                        } catch (error: Exception) { null }
                    }
                    records.add(DailyAppUsage(date, app.packageName, name, app.completedMs, app.first, app.last))
                }
            }
            day = nextDay
        }
        request.recheck()
        usageRepository.saveDailyUsage(records, request::recheck)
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
            promise.resolve(usageAccessGranted())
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

    /** Keep the existing array bridge method for callers that only need app totals. */
    @ReactMethod
    fun getTodayUsage(promise: Promise) = readToday(promise, includeCoverage = false)

    @ReactMethod
    fun getTodayUsageSnapshot(promise: Promise) = readToday(promise, includeCoverage = true)

    private fun readToday(promise: Promise, includeCoverage: Boolean) {
        readUsage(promise, "USAGE_DATA_ERROR", "Failed to calculate today's app usage.") { request ->
            val read = currentUsage(request)
            val (scan, today, now, calendar, excluded) = read
            val projection = scan.project(today, now, excluded, includeProvisional = true)
            val apps = Arguments.createArray()
            for (app in projection.apps) {
                val row = Arguments.createMap()
                row.putString("packageName", app.packageName)
                row.putDouble("totalTimeInForeground", app.totalMs.toDouble())
                row.putDouble("firstTimeStamp", app.first.toDouble())
                row.putDouble("lastTimeStamp", app.last.toDouble())
                if (includeCoverage) {
                    row.putDouble("completedMs", app.completedMs.toDouble())
                    row.putDouble("provisionalMs", app.provisionalMs.toDouble())
                }
                val metadata = getAppMetadata(app.packageName)
                row.putString("appName", metadata.name)
                row.putString("appIcon", metadata.icon)
                apps.pushMap(row)
            }
            if (!includeCoverage) return@readUsage apps
            Arguments.createMap().apply {
                val coverage = if (projection.hasOverlap) UsageCoverage.PARTIAL else scan.coverage(today, now)
                putString("coverage", coverage.value)
                putString("localDate", calendar.date(today))
                putDouble("snapshotAtMs", now.toDouble())
                if (BuildConfig.DEBUG) {
                    val coverageGaps = scan.gaps.count { it.end > today && it.start < now }
                    Log.d("UsageDiagnostics", "source=usage-events snapshotMs=$now coverage=${coverage.value} " +
                        "attributedMs=${projection.attributedMs} elapsedMs=${projection.elapsedMs} " +
                        "completedMs=${projection.apps.sumOf { it.completedMs }} " +
                        "provisionalMs=${projection.apps.sumOf { it.provisionalMs }} " +
                        "completedCount=${scan.completed.count { it.end > today && it.packageName !in excluded }} " +
                        "coverageGaps=$coverageGaps")
                }
                putDouble("appAttributedMs", projection.attributedMs.toDouble())
                putDouble("elapsedActiveMs", projection.elapsedMs.toDouble())
                putBoolean("hasOverlap", projection.hasOverlap)
                putArray("apps", apps)
            }
        }
    }

    private fun readUsage(
        promise: Promise,
        errorCode: String,
        message: String,
        action: (UsageAccessGuard.Request) -> Any
    ) {
        fun reject(error: Exception) {
            when (error) {
                is UsageAccessException -> {
                    if (runCatching { !usageAccessGranted() }.getOrDefault(false)) notifyUsageAccessChanged()
                    promise.reject(error.code, error.message)
                }
                is IllegalArgumentException -> {
                    if (errorCode == "HISTORY_READ_ERROR") {
                        promise.reject("INVALID_DATE_RANGE", "Use valid yyyy-MM-dd dates in ascending order.")
                    } else promise.reject(errorCode, message)
                }
                else -> promise.reject(errorCode, message)
            }
        }
        try {
            val request = accessGuard.begin()
            historyExecutor.execute {
                try {
                    promise.resolve(request.read { action(request) })
                } catch (error: Exception) {
                    reject(error)
                }
            }
        } catch (error: Exception) {
            reject(error)
        }
    }

    private fun readHistory(promise: Promise, action: (UsageAccessGuard.Request) -> Any) =
        readUsage(promise, "HISTORY_READ_ERROR", "Failed to read local usage history.", action)

    private fun validateHistoryRange(start: String, end: String) {
        val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
            isLenient = false
            timeZone = TimeZone.getTimeZone("UTC")
        }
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
            row.putString("coverage", "unverified")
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
            row.putString("coverage", "unverified")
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
            row.putString("source", record.source)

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

    private fun sessionRange(
        startDate: String,
        endDate: String,
        request: UsageAccessGuard.Request,
        packageName: String?
    ): Pair<UsageRead, List<AppUsageSession>> {
        validateHistoryRange(startDate, endDate)
        require(packageName == null || packageName.isNotBlank())
        val read = currentUsage(request)
        val from = read.calendar.parseDate(startDate)
        val until = minOf(read.now, read.calendar.midnight(read.calendar.parseDate(endDate), 1))
        val sessions = completedSessions(read, from, until, packageName)
        if (BuildConfig.DEBUG) {
            val duration = sessions.sumOf {
                maxOf(0L, minOf(it.endTimestamp, until) - maxOf(it.startTimestamp, from))
            }
            val scope = if (packageName == null) "all-apps" else "app"
            Log.d("UsageDiagnostics", "source=completed-sessions scope=$scope snapshotMs=${read.now} " +
                "todayCoverage=${read.coverage.value} completedMs=$duration intervals=${sessions.size}")
        }
        return read to sessions
    }

    @ReactMethod
    fun getDailySessions(date: String, promise: Promise) = getUsageSessions(date, date, promise)

    @ReactMethod
    fun getUsageSessions(startDate: String, endDate: String, promise: Promise) = readHistory(promise) { request ->
        sessionRows(sessionRange(startDate, endDate, request, null).second)
    }

    @ReactMethod
    fun getAppSessions(packageName: String, startDate: String, endDate: String, promise: Promise) =
        readHistory(promise) { request ->
            sessionRows(sessionRange(startDate, endDate, request, packageName).second)
        }

    @ReactMethod
    fun getCompletedUsageSnapshot(startDate: String, endDate: String, packageName: String?, promise: Promise) =
        readHistory(promise) { request ->
            val (read, sessions) = sessionRange(startDate, endDate, request, packageName)
            Arguments.createMap().apply {
                putDouble("snapshotAtMs", read.now.toDouble())
                putString("localDate", read.calendar.date(read.today))
                putString("todayCoverage", read.coverage.value)
                putArray("sessions", sessionRows(sessions))
            }
        }

    @ReactMethod
    fun getUsageDayTotalsSnapshot(startDate: String, endDate: String, promise: Promise) =
        readHistory(promise) { request ->
            val (read, sessions) = sessionRange(startDate, endDate, request, null)
            val from = read.calendar.parseDate(startDate)
            val until = minOf(read.now, read.calendar.midnight(read.calendar.parseDate(endDate), 1))
            val date = read.calendar.date(read.today)
            val legacy = usageRepository.getUsageHistory(startDate, endDate)
            val days = completedUsageDays(sessions, legacy, from, until, date, read.calendar)
            val rows = Arguments.createArray()
            for ((record, source) in days) {
                rows.pushMap(Arguments.createMap().apply {
                    putString("usageDate", record.usageDate)
                    putString("source", source)
                    putString("coverage", if (record.usageDate == date) read.coverage.value else "unverified")
                    putString("packageName", record.packageName)
                    putString("appName", record.appName)
                    putDouble("totalTimeInForeground", record.durationMs.toDouble())
                    putDouble("firstTimeStamp", record.firstTimestamp.toDouble())
                    putDouble("lastTimeStamp", record.lastTimestamp.toDouble())
                })
            }
            if (BuildConfig.DEBUG) {
                Log.d("UsageDiagnostics", "source=day-totals snapshotMs=${read.now} todayCoverage=${read.coverage.value} " +
                    "completedMs=${days.filter { it.source != LEGACY_AGGREGATE }.sumOf { it.record.durationMs }} " +
                    "legacyMs=${days.filter { it.source == LEGACY_AGGREGATE }.sumOf { it.record.durationMs }}")
            }
            Arguments.createMap().apply {
                putArray("records", rows)
                putString("localDate", date)
                putString("todayCoverage", read.coverage.value)
                putDouble("snapshotAtMs", read.now.toDouble())
            }
        }

    // Calculate application-specific session statistics.
    @ReactMethod
    fun getAppSessionSummary(
        packageName: String,
        startDate: String,
        endDate: String,
        promise: Promise
    ) = readHistory(promise) { request ->
        val (read, records) = sessionRange(startDate, endDate, request, packageName)
        val from = read.calendar.parseDate(startDate)
        val until = minOf(read.now, read.calendar.midnight(read.calendar.parseDate(endDate), 1))
        val sessions = records.map { session ->
            session.copy(startTimestamp = maxOf(from, session.startTimestamp),
                endTimestamp = minOf(until, session.endTimestamp))
        }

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
