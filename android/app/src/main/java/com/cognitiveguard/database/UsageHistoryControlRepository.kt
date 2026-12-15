package com.cognitiveguard.database

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import com.cognitiveguard.UsageHistoryPolicy

internal class UsageHistoryControlRepository(context: Context) : AutoCloseable {
    private val database = CognitiveGuardDatabase(context)
    private val table = CognitiveGuardDatabase.TABLE_USAGE_HISTORY_CONTROL

    fun get(): UsageHistoryPolicy? = get(database.readableDatabase)

    override fun close() = database.close()

    private fun get(db: SQLiteDatabase): UsageHistoryPolicy? =
        db.query(table, arrayOf("import_choice", "collection_start_ms"), "id = 1", null,
            null, null, null).use { rows ->
            if (rows.moveToFirst()) UsageHistoryPolicy(rows.getString(0), rows.getLong(1)) else null
        }

    fun save(policy: UsageHistoryPolicy) = save(database.writableDatabase, policy)

    private fun save(db: SQLiteDatabase, policy: UsageHistoryPolicy) {
        val row = ContentValues().apply {
            put("id", 1)
            put("import_choice", policy.importChoice)
            put("collection_start_ms", policy.collectionStartMs)
        }
        check(db.insertWithOnConflict(table, null, row, SQLiteDatabase.CONFLICT_REPLACE) != -1L)
    }

    /** Usage evidence, derived checkpoints and the recovery cutoff are committed together. */
    fun deleteThrough(now: Long): UsageHistoryPolicy {
        val db = database.writableDatabase
        db.beginTransaction()
        try {
            val policy = (get(db) ?: UsageHistoryPolicy.existing).afterDeletion(now)
            db.delete(CognitiveGuardDatabase.TABLE_DAILY_APP_USAGE, null, null)
            db.delete(CognitiveGuardDatabase.TABLE_APP_USAGE_SESSIONS, null, null)
            db.delete(CognitiveGuardDatabase.TABLE_USAGE_COVERAGE, null, null)
            db.delete(CognitiveGuardDatabase.TABLE_RISK_CHECKPOINT, null, null)
            save(db, policy)
            db.setTransactionSuccessful()
            return policy
        } finally {
            db.endTransaction()
        }
    }
}
