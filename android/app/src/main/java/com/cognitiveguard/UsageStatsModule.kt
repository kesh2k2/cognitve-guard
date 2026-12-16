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
import com.cognitiveguard.database.UsageHistoryControlRepository
import com.cognitiveguard.database.UsageRepository
import com.cognitiveguard.database.RiskCheckpointRepository
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableType
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap

class UsageStatsModule(
    reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    private val historyExecutor = java.util.concurrent.Executors.newSingleThreadExecutor()
    private val accessGuard = UsageAccessGuard(::usageAccessGranted)
    private val riskRequests = RiskCheckpointRequests()
    private val sessionRepositoryDelegate = lazy {
        com.cognitiveguard.database.SessionRepository(reactApplicationContext)
    }
    private val sessionRepository by sessionRepositoryDelegate
    private val sessionEngine = SessionTrackingEngine()
    // The worker serializes scans and local writes.
    private var lastSaveAttempt = -1L
    private var lastRecoveryDate: Pair<String, String>? = null
    private var snapshotCache: SnapshotCache? = null
    private val settings by lazy { appSettings(reactApplicationContext) }
    private val historyControlDelegate = lazy { UsageHistoryControlRepository(reactApplicationContext) }
    private val historyControl by historyControlDelegate
    private val riskHistoryDelegate = lazy { RiskCheckpointRepository(reactApplicationContext) }
    private val riskHistory by riskHistoryDelegate
    private var historyPolicy: UsageHistoryPolicy? = null

    // All reads, recovery and mutations share the existing usage worker.
    private fun collectionPolicy(): UsageHistoryPolicy =
        historyPolicy ?: (historyControl.get() ?: UsageHistoryPolicy.existing).also { historyPolicy = it }

    private fun updateHistoryPolicy(policy: UsageHistoryPolicy) {
        ReportAuthorization.invalidate()
        historyPolicy = policy
        snapshotCache = null
        lastSaveAttempt = -1L
        lastRecoveryDate = null
        if (reactApplicationContext.hasActiveReactInstance()) {
            reactApplicationContext.emitDeviceEvent("CognitiveGuardUsageHistoryChanged")
        }
    }

    private fun historyControlOperation(promise: Promise, action: () -> UsageHistoryPolicy?) {
        try {
            historyExecutor.execute {
                try {
                    val policy = action()
                    promise.resolve(policy?.let {
                        Arguments.createMap().apply {
                            putString("importChoice", it.importChoice)
                            putDouble("collectionStartMs", it.collectionStartMs.toDouble())
                        }
                    })
                } catch (_: Exception) {
                    promise.reject("USAGE_HISTORY_CONTROL_ERROR", "Unable to update local usage history settings.")
                }
            }
        } catch (_: java.util.concurrent.RejectedExecutionException) {
            promise.reject("USAGE_HISTORY_CONTROL_ERROR", "Local usage history settings are unavailable.")
        }
    }

    @ReactMethod
    fun configureUsageHistory(choice: String, promise: Promise) = historyControlOperation(promise) {
        check(!settings.getBoolean("onboarding_completed", false))
        val now = System.currentTimeMillis()
        val importStart = maxOf(0, UsageCalendar(TimeZone.getDefault()).midnight(now, -7))
        UsageHistoryPolicy.onboarding(choice, now, importStart).also {
            historyControl.save(it)
            updateHistoryPolicy(it)
        }
    }

    @ReactMethod
    fun getUsageHistoryControl(promise: Promise) = historyControlOperation(promise) {
        if (settings.getBoolean("onboarding_completed", false)) collectionPolicy() else historyControl.get()
    }

    @ReactMethod
    fun deleteLocalUsageHistory(promise: Promise) = historyControlOperation(promise) {
        check(settings.getBoolean("onboarding_completed", false))
        ReportAuthorization.invalidate()
        historyControl.deleteThrough(System.currentTimeMillis()).also(::updateHistoryPolicy)
    }


    private val appOps by lazy { reactApplicationContext.getSystemService(AppOpsManager::class.java) }
    private val usageAccessListener = AppOpsManager.OnOpChangedListener { _, _ ->
        accessGuard.invalidate()
        ReportAuthorization.invalidate()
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
        if (!historyExecutor.isShutdown) historyExecutor.execute {
            snapshotCache = null
            metadataCache.evictAll()
            if (sessionRepositoryDelegate.isInitialized()) sessionRepository.close()
            if (usageRepositoryDelegate.isInitialized()) usageRepository.close()
            if (historyControlDelegate.isInitialized()) historyControl.close()
            if (riskHistoryDelegate.isInitialized()) riskHistory.close()
        }
        historyExecutor.shutdown()
        super.invalidate()
    }

    private fun notifyUsageAccessChanged() {
        if (reactApplicationContext.hasActiveReactInstance()) {
            reactApplicationContext.emitDeviceEvent("CognitiveGuardUsageAccessChanged")
        }
    }

    private val usageRepositoryDelegate = lazy { UsageRepository(reactApplicationContext) }
    private val usageRepository by usageRepositoryDelegate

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
        val icon: String?,
        val iconLoaded: Boolean = false
    )

    // Bounded, in-memory cache; expires to pick up app updates.
    private val metadataCache = android.util.LruCache<String, Pair<Long, AppMetadata>>(128)
    private val metadataCacheTtl = 10 * 60 * 1000L

    private fun getAppMetadata(packageName: String, needIcon: Boolean): AppMetadata {
        val now = SystemClock.elapsedRealtime()
        metadataCache.get(packageName)?.let { cached ->
            if (now - cached.first < metadataCacheTtl && (!needIcon || cached.second.iconLoaded)) {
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

        val appIcon = if (!needIcon) null else try {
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

        val metadata = AppMetadata(appName, appIcon, needIcon)
        metadataCache.put(packageName, now to metadata)
        return metadata
    }

    // Launcher and screensaver discovery uses the same short-lived result across polls.
    private var exclusionsCache: Pair<Long, Set<String>>? = null

    /** Identify home launchers and dedicated screensaver packages locally. */
    @Suppress("DEPRECATION")
    private fun getExcludedSystemPackages(): Set<String> {
        val now = SystemClock.elapsedRealtime()
        exclusionsCache?.let { (at, result) -> if (now - at < 60_000L) return result }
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
        return excluded.also { exclusionsCache = now to it }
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
        val excluded: Set<String>,
        val collectionStart: Long,
        val timeZoneId: String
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
        // Read one context date before the first date we can save, including on
        // ordinary reads. A screen-off or lock event can precede that midnight.
        val ordinaryStart = calendar.midnight(cutoff, -1)
        val collectionStart = collectionPolicy().collectionStartMs
        // After reset, the previous local day supplies state context. Earlier excluded days
        // cannot contribute to this scan's completed or provisional totals.
        val start = if (collectionStart in (ordinaryStart + 1)..now) {
            maxOf(ordinaryStart, calendar.midnight(collectionStart, -1))
        } else ordinaryStart
        val excluded = getExcludedSystemPackages() + historyExcludedPackages
        val manager = reactApplicationContext.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        request.recheck()
        val scan = sessionEngine.scan(manager, start, now).afterCutoff(start, collectionStart, now)
        request.recheck()
        if (save) {
            lastSaveAttempt = elapsed
            try {
                val sessions = scan.completed.asSequence()
                    .filter { it.end > cutoff && it.packageName !in excluded }
                    .map { AppUsageSession(it.packageName, it.start, it.end, calendar.date(it.start)) }
                    .toList()
                val observed = scan.observedRanges(maxOf(cutoff, collectionStart), scan.provisional?.start ?: now)
                val conflicts = sessionRepository.saveSessions(sessions, observed, request::recheck)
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
        return UsageRead(scan, today, now, calendar, excluded, collectionStart, zone.id).also {
            snapshotCache = SnapshotCache(it, zone.id, SystemClock.elapsedRealtime(), request.generationAtStart)
        }
    }

    private fun completedSessions(
        read: UsageRead,
        from: Long,
        until: Long,
        packageName: String? = null
    ): List<AppUsageSession> {
        val scopedStart = maxOf(from, read.collectionStart)
        if (scopedStart >= until) return emptyList()
        val observed = read.scan.completed.filter { it.packageName !in read.excluded && it.end > read.today }
        val archiveUntil = minOf(read.today, until)
        val saved = if (scopedStart < archiveUntil) sessionRepository.getSessionsOverlapping(scopedStart, archiveUntil, packageName)
        else emptyList()
        return selectCompletedSessions(saved, observed, read.today, read.calendar).filter {
            it.startTimestamp < until && it.endTimestamp > scopedStart &&
                (packageName == null || it.packageName == packageName)
        }.map { row ->
            if (row.startTimestamp >= read.collectionStart) row else row.copy(
                startTimestamp = read.collectionStart, usageDate = read.calendar.date(read.collectionStart)
            )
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

    @ReactMethod
    fun getUsageAppMetadata(packages: ReadableArray, promise: Promise) =
        readUsage(promise, "USAGE_METADATA_ERROR", "Failed to read local app metadata.") { request ->
            Arguments.createArray().apply {
                for (index in 0 until minOf(32, packages.size())) {
                    if (packages.getType(index) != ReadableType.String) continue
                    val packageName = packages.getString(index)?.takeIf { it.isNotBlank() } ?: continue
                    request.recheck()
                    val metadata = getAppMetadata(packageName, needIcon = true)
                    pushMap(Arguments.createMap().apply {
                        putString("packageName", packageName)
                        putString("appName", metadata.name)
                        putString("appIcon", metadata.icon)
                    })
                }
            }
        }

    @ReactMethod
    fun getTodayUsageSnapshotWithKnownIcons(knownPackages: ReadableArray, promise: Promise) {
        val known = buildSet {
            for (index in 0 until minOf(128, knownPackages.size())) {
                if (knownPackages.getType(index) == ReadableType.String) {
                    knownPackages.getString(index)?.let(::add)
                }
            }
        }
        readToday(promise, includeCoverage = true, knownIcons = known)
    }

    private fun readToday(promise: Promise, includeCoverage: Boolean, knownIcons: Set<String> = emptySet()) {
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
                val needIcon = app.packageName !in knownIcons
                val metadata = getAppMetadata(app.packageName, needIcon)
                row.putString("appName", metadata.name)
                if (needIcon) row.putString("appIcon", metadata.icon)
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
                is UsageHistorySetupRequired ->
                    promise.reject("USAGE_HISTORY_SETUP_REQUIRED", "Complete usage history setup first.")
                is java.util.concurrent.CancellationException ->
                    promise.reject("STALE_RISK_HISTORY", "The local assessment context changed.")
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
                    promise.resolve(request.read {
                        if (!settings.getBoolean("onboarding_completed", false)) {
                            throw UsageHistorySetupRequired()
                        }
                        action(request)
                    })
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

    @ReactMethod
    fun advanceRiskCheckpointGeneration(promise: Promise) {
        promise.resolve(riskRequests.advance())
    }

    @ReactMethod
    fun saveRiskCheckpoint(permit: String, targetRevision: Double, generation: String, payload: String, promise: Promise) =
        readUsage(promise, "RISK_HISTORY_ERROR", "Could not save the local assessment.") { request ->
            require(targetRevision >= 0 && targetRevision == targetRevision.toLong().toDouble())
            require(payload.length <= 32_768)
            val record = org.json.JSONObject(payload)
            val zone = TimeZone.getDefault()
            val calendar = UsageCalendar(zone)
            val now = System.currentTimeMillis()
            val date = calendar.date(now)
            val scope = collectionPolicy().collectionStartMs
            val snapshot = record.getLong("snapshotAtMs")
            val verifyClock = {
                val currentZone = TimeZone.getDefault()
                val current = System.currentTimeMillis()
                riskRequests.recheck(generation)
                if (record.getString("referenceDate") != date || record.getString("timeZoneId") != currentZone.id ||
                    date != UsageCalendar(currentZone).date(current) ||
                    currentZone.getOffset(snapshot) != currentZone.getOffset(current)) {
                    throw java.util.concurrent.CancellationException()
                }
            }
            RiskTargetPreferences.withRevision(settings, targetRevision.toLong()) { target ->
                val storedTarget = record.getJSONObject("target")
                val duration = if (storedTarget.isNull("durationMs")) null else storedTarget.getLong("durationMs")
                require(storedTarget.getLong("revision") == target.revision && duration == target.durationMs)
                ReportAuthorization.withVerifiedGeneration(reactApplicationContext, permit) {
                    riskHistory.save(payload, scope, date, calendar.date(calendar.midnight(now, -364)), now) {
                        verifyClock()
                        request.recheck()
                        ReportAuthorization.verify(reactApplicationContext, permit)
                    }
                }
            }
        }

    @ReactMethod
    fun getRiskCheckpointPage(permit: String, period: String, beforeDate: String?, beforeId: String?,
                              limit: Int, promise: Promise) =
        readUsage(promise, "RISK_HISTORY_ERROR", "Could not read local assessments.") {
            val calendar = UsageCalendar(TimeZone.getDefault())
            val now = System.currentTimeMillis()
            ReportAuthorization.withVerifiedGeneration(reactApplicationContext, permit) {
                riskHistory.page(collectionPolicy().collectionStartMs, period,
                    calendar.date(calendar.midnight(now, -364)), beforeDate, beforeId, limit)
            }
        }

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

    private class UsageHistorySetupRequired : IllegalStateException()

    private fun scopedDailyHistory(start: String, end: String): List<DailyAppUsage> {
        val cutoff = collectionPolicy().collectionStartMs
        // Daily aggregates alone cannot be accurately prorated across a cutoff.
        return usageRepository.getUsageHistory(start, end).filter { it.firstTimestamp >= cutoff }
    }

    private fun historyRows(start: String, end: String): WritableArray {
        validateHistoryRange(start, end)
        val result = Arguments.createArray()
        for (record in scopedDailyHistory(start, end)) {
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
        val records = scopedDailyHistory(startDate, endDate)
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
    fun getUsageRangeSnapshot(startDate: String, endDate: String, includeDaily: Boolean, promise: Promise) =
        readHistory(promise) { request ->
        val (read, sessions) = sessionRange(startDate, endDate, request, null)
        val from = read.calendar.parseDate(startDate)
        val until = minOf(read.now, read.calendar.midnight(read.calendar.parseDate(endDate), 1))
        val scopedStart = maxOf(from, read.collectionStart)
        val carryIn = sessions.firstOrNull { it.source == USAGE_EVENTS }
        val archiveEnd = minOf(read.today, carryIn?.startTimestamp ?: read.today)
        val archived = if (scopedStart < minOf(archiveEnd, until)) {
            sessionRepository.observedCoverage(scopedStart, minOf(archiveEnd, until))
        } else emptyList()
        val active = read.scan.provisional
        val provisionalInterval = active?.takeIf { it.packageName !in read.excluded }
        val observed = read.scan.observedRanges(maxOf(scopedStart, archiveEnd), until)
        val covered = Arguments.createArray()
        for (range in snapshotObservedRanges(archived, observed, provisionalInterval, read.today)) {
            covered.pushMap(Arguments.createMap().apply {
                putDouble("startMs", range.start.toDouble())
                putDouble("endMs", range.end.toDouble())
            })
        }
        val provisional = provisionalInterval?.let { interval ->
            UsageTimeRange(interval.start, interval.end).clip(scopedStart, until)?.let { range ->
                Arguments.createMap().apply {
                    putString("packageName", interval.packageName)
                    putDouble("startMs", range.start.toDouble())
                    putDouble("endMs", range.end.toDouble())
                }
            }
        }
        Arguments.createMap().apply {
            putString("startDate", startDate)
            putString("endDate", endDate)
            putString("localDate", read.calendar.date(read.today))
            putDouble("localDayStartMs", read.today.toDouble())
            putString("timeZoneId", read.timeZoneId)
            putString("todayCoverage", read.coverage.value)
            putDouble("snapshotAtMs", read.now.toDouble())
            putDouble("rangeStartMs", from.toDouble())
            putDouble("rangeEndMs", maxOf(from, until).toDouble())
            putDouble("collectionStartMs", read.collectionStart.toDouble())
            putDouble("comparisonThroughMs", (active?.start ?: read.now).toDouble())
            putArray("sessions", sessionRows(sessions))
            putArray("observed", covered)
            putMap("provisional", provisional)
            if (includeDaily) putArray("records", usageDayRows(read, sessions, startDate, endDate))
        }
    }

    private fun usageDayRows(
        read: UsageRead,
        sessions: List<AppUsageSession>,
        startDate: String,
        endDate: String
    ): WritableArray {
        val from = read.calendar.parseDate(startDate)
        val until = minOf(read.now, read.calendar.midnight(read.calendar.parseDate(endDate), 1))
        val date = read.calendar.date(read.today)
        val rows = Arguments.createArray()
        val days = completedUsageDays(sessions, scopedDailyHistory(startDate, endDate), from, until, date, read.calendar)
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
        return rows
    }

    @ReactMethod
    fun getUsageDayTotalsSnapshot(startDate: String, endDate: String, promise: Promise) =
        readHistory(promise) { request ->
            val (read, sessions) = sessionRange(startDate, endDate, request, null)
            val rows = usageDayRows(read, sessions, startDate, endDate)
            Arguments.createMap().apply {
                putArray("records", rows)
                putString("localDate", read.calendar.date(read.today))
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
