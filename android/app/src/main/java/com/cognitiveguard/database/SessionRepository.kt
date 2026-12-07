package com.cognitiveguard.database

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import java.text.SimpleDateFormat
import java.util.Locale

/**
 * Represents a completed application foreground session.
 *
 * All timestamps and durations are in milliseconds.
 */
data class AppUsageSession(
    val packageName: String,
    val startTimestamp: Long,
    val endTimestamp: Long,
    val usageDate: String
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

        validateDate(session.usageDate)
    }

    /**
     * Check whether a session already exists
     * or overlaps another session of the same app.
     *
     * Adjacent sessions are allowed.
     */
    private fun hasOverlappingSession(
        db: SQLiteDatabase,
        session: AppUsageSession
    ): Boolean {

        db.rawQuery(
            """
            SELECT 1
            FROM $table
            WHERE package_name = ?
                AND start_timestamp < ?
                AND end_timestamp > ?
            LIMIT 1
            """.trimIndent(),
            arrayOf(
                session.packageName,
                session.endTimestamp.toString(),
                session.startTimestamp.toString()
            )
        ).use { cursor ->

            return cursor.moveToFirst()
        }
    }

    /**
     * Save completed sessions in one transaction.
     *
     * Exact duplicates and overlapping sessions
     * of the same application are skipped.
     *
     * Returns the number of newly inserted sessions.
     */
    fun saveSessions(
        sessions: List<AppUsageSession>
    ): Int {

        if (sessions.isEmpty()) return 0

        sessions.forEach {
            validateSession(it)
        }

        val db = database.writableDatabase

        var insertedCount = 0

        db.beginTransaction()

        try {

            val createdAt =
                System.currentTimeMillis()

            val sortedSessions =
                sessions.sortedBy {
                    it.startTimestamp
                }

            for (session in sortedSessions) {

                if (
                    hasOverlappingSession(
                        db,
                        session
                    )
                ) {
                    continue
                }

                val values =
                    ContentValues().apply {

                        put(
                            "package_name",
                            session.packageName
                        )

                        put(
                            "start_timestamp",
                            session.startTimestamp
                        )

                        put(
                            "end_timestamp",
                            session.endTimestamp
                        )

                        put(
                            "duration_ms",
                            session.durationMs
                        )

                        put(
                            "usage_date",
                            session.usageDate
                        )

                        put(
                            "created_at",
                            createdAt
                        )
                    }

                db.insertOrThrow(
                    table,
                    null,
                    values
                )

                insertedCount++
            }

            db.setTransactionSuccessful()

        } finally {

            db.endTransaction()
        }

        return insertedCount
    }

    /**
     * Internal session retrieval function.
     */
    private fun querySessions(
        selection: String,
        selectionArgs: Array<String>
    ): List<AppUsageSession> {

        val db = database.readableDatabase

        val sessions =
            mutableListOf<AppUsageSession>()

        db.query(
            table,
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