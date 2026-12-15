package com.cognitiveguard.database

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

class CognitiveGuardDatabase(
    context: Context
) : SQLiteOpenHelper(
    context.applicationContext,
    DATABASE_NAME,
    null,
    DATABASE_VERSION
) {

    companion object {
        const val DATABASE_NAME = "cognitiveguard.db"

        const val DATABASE_VERSION = 6
        const val TABLE_RISK_CHECKPOINT = "risk_checkpoint"
        const val TABLE_USAGE_HISTORY_CONTROL = "usage_history_control"
        const val TABLE_USAGE_COVERAGE = "usage_observed_coverage"
        const val INDEX_SESSION_END = "idx_session_end_time"

        const val TABLE_DAILY_APP_USAGE =
            "daily_app_usage"

        const val TABLE_APP_USAGE_SESSIONS =
            "app_usage_sessions"
    }

    /**
     * Create all required tables for a fresh installation.
     */
    override fun onCreate(db: SQLiteDatabase) {

        createDailyUsageTable(db)

        createAppUsageSessionsTable(db)
        createUsageHistoryControlTable(db)
        createUsageCoverageTable(db)
        createSessionEndIndex(db)
        createRiskCheckpointTable(db)
    }

    private fun createRiskCheckpointTable(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_RISK_CHECKPOINT (
                checkpoint_id TEXT PRIMARY KEY NOT NULL,
                period TEXT NOT NULL CHECK(period IN ('week', 'month')),
                reference_date TEXT NOT NULL CHECK(length(reference_date) = 10),
                scope_start_ms INTEGER NOT NULL CHECK(scope_start_ms >= 0),
                snapshot_ms INTEGER NOT NULL CHECK(snapshot_ms >= 0),
                record_version INTEGER NOT NULL CHECK(record_version > 0),
                payload TEXT NOT NULL,
                created_ms INTEGER NOT NULL,
                updated_ms INTEGER NOT NULL CHECK(updated_ms >= created_ms)
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE INDEX IF NOT EXISTS idx_risk_checkpoint_page ON $TABLE_RISK_CHECKPOINT
            (scope_start_ms, period, reference_date DESC, checkpoint_id DESC)
            """.trimIndent()
        )
    }

    private fun createUsageHistoryControlTable(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_USAGE_HISTORY_CONTROL (
                id INTEGER PRIMARY KEY CHECK(id = 1),
                import_choice TEXT NOT NULL CHECK(import_choice IN ('existing', 'import', 'from-now')),
                collection_start_ms INTEGER NOT NULL CHECK(collection_start_ms >= 0)
            )
            """.trimIndent()
        )
    }

    private fun createUsageCoverageTable(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_USAGE_COVERAGE (
                start_ms INTEGER PRIMARY KEY CHECK(start_ms >= 0),
                end_ms INTEGER NOT NULL CHECK(end_ms > start_ms)
            )
            """.trimIndent()
        )
    }

    private fun createSessionEndIndex(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE INDEX IF NOT EXISTS $INDEX_SESSION_END
            ON $TABLE_APP_USAGE_SESSIONS (end_timestamp)
            """.trimIndent()
        )
    }

    /**
     * Existing daily usage table.
     *
     * The original schema is preserved.
     */
    private fun createDailyUsageTable(
        db: SQLiteDatabase
    ) {

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_DAILY_APP_USAGE (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                usage_date TEXT NOT NULL,
                package_name TEXT NOT NULL,
                app_name TEXT,
                duration_ms INTEGER NOT NULL DEFAULT 0
                    CHECK(duration_ms >= 0),
                first_timestamp INTEGER NOT NULL DEFAULT 0,
                last_timestamp INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL,
                UNIQUE(usage_date, package_name)
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE INDEX IF NOT EXISTS idx_usage_date
            ON $TABLE_DAILY_APP_USAGE (usage_date)
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE INDEX IF NOT EXISTS idx_package_name
            ON $TABLE_DAILY_APP_USAGE (package_name)
            """.trimIndent()
        )
    }

    /**
     * Store completed application usage sessions.
     *
     * Timestamps and durations are stored in milliseconds.
     */
    private fun createAppUsageSessionsTable(
        db: SQLiteDatabase
    ) {

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS $TABLE_APP_USAGE_SESSIONS (
                id INTEGER PRIMARY KEY AUTOINCREMENT,

                package_name TEXT NOT NULL
                    CHECK(length(trim(package_name)) > 0),

                start_timestamp INTEGER NOT NULL
                    CHECK(start_timestamp >= 0),

                end_timestamp INTEGER NOT NULL
                    CHECK(end_timestamp > start_timestamp),

                duration_ms INTEGER NOT NULL
                    CHECK(duration_ms > 0),

                usage_date TEXT NOT NULL,

                created_at INTEGER NOT NULL,

                CHECK(
                    duration_ms =
                    end_timestamp - start_timestamp
                ),

                UNIQUE(
                    package_name,
                    start_timestamp,
                    end_timestamp
                )
            )
            """.trimIndent()
        )

        /**
         * Optimize daily session history queries.
         */
        db.execSQL(
            """
            CREATE INDEX IF NOT EXISTS idx_session_usage_date
            ON $TABLE_APP_USAGE_SESSIONS (
                usage_date
            )
            """.trimIndent()
        )

        /**
         * Optimize individual application analytics.
         */
        db.execSQL(
            """
            CREATE INDEX IF NOT EXISTS idx_session_package_date
            ON $TABLE_APP_USAGE_SESSIONS (
                package_name,
                usage_date
            )
            """.trimIndent()
        )

        /**
         * Optimize chronological session queries.
         */
        db.execSQL(
            """
            CREATE INDEX IF NOT EXISTS idx_session_start_time
            ON $TABLE_APP_USAGE_SESSIONS (
                start_timestamp
            )
            """.trimIndent()
        )
    }

    /**
     * Non-destructive database migrations.
     *
     * Existing user data must always be preserved.
     */
    override fun onUpgrade(
        db: SQLiteDatabase,
        oldVersion: Int,
        newVersion: Int
    ) {

        /**
         * Migration from version 1 to version 2.
         *
         * Add session tracking without modifying
         * or deleting existing daily usage records.
         */
        if (oldVersion < 2 && newVersion >= 2) {

            createAppUsageSessionsTable(db)
        }
        if (oldVersion < 3 && newVersion >= 3) createUsageHistoryControlTable(db)
        if (oldVersion < 4 && newVersion >= 4) createUsageCoverageTable(db)
        if (oldVersion < 5 && newVersion >= 5) createSessionEndIndex(db)
        if (oldVersion < 6 && newVersion >= 6) createRiskCheckpointTable(db)
    }
}
