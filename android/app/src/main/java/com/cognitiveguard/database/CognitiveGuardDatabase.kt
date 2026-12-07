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

        const val DATABASE_VERSION = 2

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
    }
}