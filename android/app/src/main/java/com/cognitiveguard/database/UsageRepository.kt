
package com.cognitiveguard.database

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase

data class DailyAppUsage(
    val usageDate: String,
    val packageName: String,
    val appName: String?,
    val durationMs: Long,
    val firstTimestamp: Long,
    val lastTimestamp: Long
)

class UsageRepository(context: Context) {

    private val database =
        CognitiveGuardDatabase(context.applicationContext)

    private val table =
        CognitiveGuardDatabase.TABLE_DAILY_APP_USAGE

    /**
     * Save or update daily application usage.
     * Each record represents the complete daily
     * usage snapshot, not an incremental duration.
     */
    fun saveDailyUsage(records: List<DailyAppUsage>, verifyAccess: () -> Unit) {

        if (records.isEmpty()) return

        val db = database.writableDatabase

        db.beginTransaction()

        try {
            verifyAccess()
            val updatedAt = System.currentTimeMillis()

            for (record in records) {

                require(record.durationMs >= 0)

                val values = ContentValues().apply {
                    put("usage_date", record.usageDate)
                    put("package_name", record.packageName)
                    put("app_name", record.appName)
                    put("duration_ms", record.durationMs)
                    put("first_timestamp", record.firstTimestamp)
                    put("last_timestamp", record.lastTimestamp)
                    put("updated_at", updatedAt)
                }

                val updatedRows = db.update(
                    table,
                    values,
                    "usage_date = ? AND package_name = ?",
                    arrayOf(
                        record.usageDate,
                        record.packageName
                    )
                )

                if (updatedRows == 0) {
                    db.insertOrThrow(
                        table,
                        null,
                        values
                    )
                }
            }

            verifyAccess()
            db.setTransactionSuccessful()

        } finally {
            db.endTransaction()
        }
    }

    /**
     * Retrieve usage records for a date range.
     * Both start and end dates are inclusive.
     * Date format: yyyy-MM-dd
     */
    fun getUsageHistory(
        startDate: String,
        endDate: String
    ): List<DailyAppUsage> {

        val db = database.readableDatabase

        val records = mutableListOf<DailyAppUsage>()

        db.query(
            table,
            null,
            "usage_date BETWEEN ? AND ?",
            arrayOf(startDate, endDate),
            null,
            null,
            "usage_date DESC, duration_ms DESC"
        ).use { cursor ->

            val dateIndex =
                cursor.getColumnIndexOrThrow("usage_date")

            val packageIndex =
                cursor.getColumnIndexOrThrow("package_name")

            val nameIndex =
                cursor.getColumnIndexOrThrow("app_name")

            val durationIndex =
                cursor.getColumnIndexOrThrow("duration_ms")

            val firstIndex =
                cursor.getColumnIndexOrThrow("first_timestamp")

            val lastIndex =
                cursor.getColumnIndexOrThrow("last_timestamp")

            while (cursor.moveToNext()) {

                records.add(
                    DailyAppUsage(
                        usageDate =
                            cursor.getString(dateIndex),

                        packageName =
                            cursor.getString(packageIndex),

                        appName =
                            if (cursor.isNull(nameIndex))
                                null
                            else
                                cursor.getString(nameIndex),

                        durationMs =
                            cursor.getLong(durationIndex),

                        firstTimestamp =
                            cursor.getLong(firstIndex),

                        lastTimestamp =
                            cursor.getLong(lastIndex)
                    )
                )
            }
        }

        return records
    }

    /**
     * Retrieve usage for one specific day.
     */
    fun getDailyUsage(
        date: String
    ): List<DailyAppUsage> {

        return getUsageHistory(date, date)
    }

    /**
     * Calculate total usage within a date range.
     */
    fun getTotalUsage(
        startDate: String,
        endDate: String
    ): Long {

        val db = database.readableDatabase

        db.rawQuery(
            """
            SELECT COALESCE(SUM(duration_ms), 0)
            FROM $table
            WHERE usage_date BETWEEN ? AND ?
            """.trimIndent(),
            arrayOf(startDate, endDate)
        ).use { cursor ->

            return if (cursor.moveToFirst()) {
                cursor.getLong(0)
            } else {
                0L
            }
        }
    }

    /**
     * Delete usage records for a specific date.
     */
    fun deleteDailyUsage(date: String): Int {

        return database.writableDatabase.delete(
            table,
            "usage_date = ?",
            arrayOf(date)
        )
    }

    /**
     * Delete all stored application usage records.
     */
    fun deleteAllUsage(): Int {

        return database.writableDatabase.delete(
            table,
            null,
            null
        )
    }

    /**
     * Release database resources when no longer needed.
     */
    fun close() {
        database.close()
    }
}
