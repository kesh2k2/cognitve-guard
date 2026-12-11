package com.cognitiveguard.database

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import com.cognitiveguard.UsageTimeRange
import com.cognitiveguard.mergeUsageRanges
import com.cognitiveguard.verifiedUsageRanges
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * Represents a completed application foreground session.
 *
 * All timestamps and durations are in milliseconds.
 */
data class AppUsageSession(
    val packageName: String,
    val startTimestamp: Long,
    val endTimestamp: Long,
    val usageDate: String,
    val source: String? = null
) {
    val durationMs: Long
        get() = endTimestamp - startTimestamp
}

class SessionRepository(context: Context) {

    private val database =
        CognitiveGuardDatabase(context.applicationContext)

    private val table =
        CognitiveGuardDatabase.TABLE_APP_USAGE_SESSIONS

    /**
     * Validate a calendar date.
     */
    private fun validateDate(date: String) {

        require(
            Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}")
                .matches(date)
        ) {
            "Invalid date format."
        }

        val formatter =
            SimpleDateFormat("yyyy-MM-dd", Locale.US)

        formatter.isLenient = false
        formatter.timeZone = TimeZone.getTimeZone("UTC")

        val parsed = formatter.parse(date)

        require(
            parsed != null &&
                formatter.format(parsed) == date
        ) {
            "Invalid calendar date."
        }
    }

    /**
     * Validate an inclusive date range.
     */
    private fun validateDateRange(
        startDate: String,
        endDate: String
    ) {

        validateDate(startDate)
        validateDate(endDate)

        require(startDate <= endDate) {
            "Start date must not be after end date."
        }
    }

    /**
     * Validate a completed usage session.
     */
    private fun validateSession(
        session: AppUsageSession
    ) {

        require(session.packageName.isNotBlank()) {
            "Package name is required."
        }

        require(session.startTimestamp >= 0L) {
            "Invalid session start timestamp."
        }

        require(
            session.endTimestamp >
                session.startTimestamp
        ) {
            "Invalid session end timestamp."
        }

        require(
            session.endTimestamp <=
                System.currentTimeMillis()
        ) {
            "Session cannot end in the future."
        }

        require(session.durationMs > 0L) {
            "Session duration must be positive."
        }

    }

    /**
     * Insert completed sessions transactionally. Keep legacy records, skip exact
     * duplicates, and return candidates that conflict with any saved interval.
     */
    internal fun saveSessions(
        sessions: List<AppUsageSession>,
        observed: List<UsageTimeRange>,
        verifyAccess: () -> Unit
    ): List<AppUsageSession> {
        if (sessions.isEmpty() && observed.isEmpty()) return emptyList()

        val sorted = sessions.distinct().sortedBy { it.startTimestamp }
        val start = minOf(sorted.firstOrNull()?.startTimestamp ?: Long.MAX_VALUE,
            observed.firstOrNull()?.start ?: Long.MAX_VALUE)
        val end = maxOf(sorted.maxOfOrNull { it.endTimestamp } ?: 0L, observed.lastOrNull()?.end ?: 0L)
        sorted.forEach(::validateSession)
        sorted.map { it.usageDate }.distinct().forEach(::validateDate)
        val db = database.writableDatabase
        db.beginTransaction()
        return try {
            verifyAccess()
            val existing = querySessions(
                "start_timestamp < ? AND end_timestamp > ?",
                arrayOf(end.toString(), start.toString()),
                recent = true
            )
            val plan = planCompletedSessionInserts(sorted, existing)
            verifyAccess()
            val createdAt = System.currentTimeMillis()
            for (session in plan.inserts) {
                val values = ContentValues().apply {
                    put("package_name", session.packageName)
                    put("start_timestamp", session.startTimestamp)
                    put("end_timestamp", session.endTimestamp)
                    put("duration_ms", session.durationMs)
                    put("usage_date", session.usageDate)
                    put("created_at", createdAt)
                }
                db.insertOrThrow(table, null, values)
            }
            saveObservedCoverage(db, verifiedUsageRanges(observed, sorted, existing, plan.conflicts))
            verifyAccess()
            db.setTransactionSuccessful()
            plan.conflicts
        } finally {
            db.endTransaction()
        }
    }

    internal fun observedCoverage(start: Long, end: Long): List<UsageTimeRange> =
        coverageRows(database.readableDatabase, start, end).mapNotNull { it.clip(start, end) }

    private fun coverageRows(db: SQLiteDatabase, start: Long, end: Long): List<UsageTimeRange> {
        val tableName = CognitiveGuardDatabase.TABLE_USAGE_COVERAGE
        return db.query(tableName, arrayOf("start_ms", "end_ms"), "start_ms <= ? AND end_ms >= ?",
            arrayOf(end.toString(), start.toString()), null, null, "start_ms ASC").use { cursor ->
            buildList {
                while (cursor.moveToNext()) add(UsageTimeRange(cursor.getLong(0), cursor.getLong(1)))
            }
        }
    }

    private fun saveObservedCoverage(db: SQLiteDatabase, observed: List<UsageTimeRange>) {
        if (observed.isEmpty()) return
        val previous = coverageRows(db, observed.first().start, observed.last().end)
        val merged = mergeUsageRanges(previous + observed)
        if (previous == merged) return
        val tableName = CognitiveGuardDatabase.TABLE_USAGE_COVERAGE
        val oldRows = previous.toSet()
        val newRows = merged.toSet()
        for (row in oldRows - newRows) {
            db.delete(tableName, "start_ms = ?", arrayOf(row.start.toString()))
        }
        for (row in newRows - oldRows) {
            val values = ContentValues().apply {
                put("start_ms", row.start)
                put("end_ms", row.end)
            }
            db.insertOrThrow(tableName, null, values)
        }
    }

    /**
     * Internal session retrieval function.
     */
    private fun querySessions(
        selection: String,
        selectionArgs: Array<String>,
        recent: Boolean = false
    ): List<AppUsageSession> {

        val db = database.readableDatabase

        val sessions =
            mutableListOf<AppUsageSession>()

        db.query(
            if (recent) "$table INDEXED BY ${CognitiveGuardDatabase.INDEX_SESSION_END}" else table,
            arrayOf(
                "package_name",
                "start_timestamp",
                "end_timestamp",
                "usage_date"
            ),
            selection,
            selectionArgs,
            null,
            null,
            "start_timestamp ASC, id ASC"
        ).use { cursor ->

            val packageIndex =
                cursor.getColumnIndexOrThrow(
                    "package_name"
                )

            val startIndex =
                cursor.getColumnIndexOrThrow(
                    "start_timestamp"
                )

            val endIndex =
                cursor.getColumnIndexOrThrow(
                    "end_timestamp"
                )

            val dateIndex =
                cursor.getColumnIndexOrThrow(
                    "usage_date"
                )

            while (cursor.moveToNext()) {

                sessions.add(
                    AppUsageSession(

                        packageName =
                            cursor.getString(
                                packageIndex
                            ),

                        startTimestamp =
                            cursor.getLong(
                                startIndex
                            ),

                        endTimestamp =
                            cursor.getLong(
                                endIndex
                            ),

                        usageDate =
                            cursor.getString(
                                dateIndex
                            )
                    )
                )
            }
        }

        return sessions
    }

    internal fun getSessionsOverlapping(start: Long, end: Long, packageName: String?): List<AppUsageSession> {
        val bounds = arrayOf(end.toString(), start.toString())
        val range = "start_timestamp < ? AND end_timestamp > ?"
        val recent = start >= System.currentTimeMillis() - 62 * 86_400_000L
        return if (packageName == null) querySessions(range, bounds, recent)
        else querySessions("package_name = ? AND $range", arrayOf(packageName, *bounds))
    }

    /**
     * Retrieve all sessions starting within
     * an inclusive date range.
     */
    fun getSessions(
        startDate: String,
        endDate: String
    ): List<AppUsageSession> {

        validateDateRange(startDate, endDate)

        return querySessions(
            "usage_date BETWEEN ? AND ?",
            arrayOf(
                startDate,
                endDate
            )
        )
    }

    /**
     * Retrieve sessions for a specific application.
     */
    fun getAppSessions(
        packageName: String,
        startDate: String,
        endDate: String
    ): List<AppUsageSession> {

        require(packageName.isNotBlank())

        validateDateRange(startDate, endDate)

        return querySessions(
            """
            package_name = ?
            AND usage_date BETWEEN ? AND ?
            """.trimIndent(),
            arrayOf(
                packageName,
                startDate,
                endDate
            )
        )
    }

    /**
     * Retrieve all sessions starting on one date.
     */
    fun getDailySessions(
        date: String
    ): List<AppUsageSession> {

        return getSessions(date, date)
    }

    /**
     * Count stored sessions for a specific app.
     */
    fun getSessionCount(
        packageName: String,
        startDate: String,
        endDate: String
    ): Long {

        require(packageName.isNotBlank())

        validateDateRange(startDate, endDate)

        val db = database.readableDatabase

        db.rawQuery(
            """
            SELECT COUNT(*)
            FROM $table
            WHERE package_name = ?
            AND usage_date BETWEEN ? AND ?
            """.trimIndent(),
            arrayOf(
                packageName,
                startDate,
                endDate
            )
        ).use { cursor ->

            return if (cursor.moveToFirst()) {
                cursor.getLong(0)
            } else {
                0L
            }
        }
    }

    /**
     * Calculate the total duration of stored sessions
     * starting within the selected date range.
     */
    fun getTotalSessionDuration(
        packageName: String,
        startDate: String,
        endDate: String
    ): Long {

        require(packageName.isNotBlank())

        validateDateRange(startDate, endDate)

        val db = database.readableDatabase

        db.rawQuery(
            """
            SELECT COALESCE(SUM(duration_ms), 0)
            FROM $table
            WHERE package_name = ?
            AND usage_date BETWEEN ? AND ?
            """.trimIndent(),
            arrayOf(
                packageName,
                startDate,
                endDate
            )
        ).use { cursor ->

            return if (cursor.moveToFirst()) {
                cursor.getLong(0)
            } else {
                0L
            }
        }
    }

    /**
     * Delete sessions starting on a specific date.
     */
    fun deleteDailySessions(
        date: String
    ): Int {

        validateDate(date)

        return database.writableDatabase.delete(
            table,
            "usage_date = ?",
            arrayOf(date)
        )
    }

    /**
     * Delete all stored sessions for one application.
     */
    fun deleteAppSessions(
        packageName: String
    ): Int {

        require(packageName.isNotBlank())

        return database.writableDatabase.delete(
            table,
            "package_name = ?",
            arrayOf(packageName)
        )
    }

    /**
     * Delete all stored application sessions.
     */
    fun deleteAllSessions(): Int {

        return database.writableDatabase.delete(
            table,
            null,
            null
        )
    }

    /**
     * Release database resources.
     */
    fun close() {

        database.close()
    }
}
internal data class CompletedSessionInsertPlan(
    val inserts: List<AppUsageSession>,
    val conflicts: List<AppUsageSession>
)

/** Both inputs are in ascending start order. Earlier saved intervals win on conflict. */
internal fun planCompletedSessionInserts(
    candidates: List<AppUsageSession>,
    saved: List<AppUsageSession>
): CompletedSessionInsertPlan {
    val remaining = ArrayDeque(saved)
    val inserts = mutableListOf<AppUsageSession>()
    val conflicts = mutableListOf<AppUsageSession>()
    // A prior candidate with the same identity is also an exact duplicate.
    val seen = hashSetOf<Triple<String, Long, Long>>()
    var lastInsertedEnd = 0L
    for (session in candidates) {
        if (!seen.add(Triple(session.packageName, session.startTimestamp, session.endTimestamp))) continue
        while (remaining.firstOrNull()?.let { it.endTimestamp <= session.startTimestamp } == true) {
            remaining.removeFirst()
        }
        val overlaps = remaining.asSequence()
            .takeWhile { it.startTimestamp < session.endTimestamp }
            .filter { it.endTimestamp > session.startTimestamp }
            .toList()
        if (session.startTimestamp < lastInsertedEnd || overlaps.any { row ->
                row.packageName != session.packageName || row.startTimestamp != session.startTimestamp ||
                    row.endTimestamp != session.endTimestamp
            }) {
            conflicts.add(session)
        } else if (overlaps.isEmpty()) {
            inserts.add(session)
            lastInsertedEnd = session.endTimestamp
        }
    }
    return CompletedSessionInsertPlan(inserts, conflicts)
}
