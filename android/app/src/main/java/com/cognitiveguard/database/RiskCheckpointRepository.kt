package com.cognitiveguard.database

import android.content.ContentValues
import android.content.Context
import android.database.DatabaseUtils
import com.facebook.react.bridge.Arguments
import org.json.JSONObject

internal class RiskCheckpointRepository(context: Context) : AutoCloseable {
    private val database = CognitiveGuardDatabase(context)
    private val table = CognitiveGuardDatabase.TABLE_RISK_CHECKPOINT

    override fun close() = database.close()

    fun save(payload: String, scope: Long, referenceDate: String, retainFrom: String, now: Long, recheck: () -> Unit): String {
        require(payload.length <= 32_768)
        val record = JSONObject(payload)
        val id = record.getString("id")
        val period = record.getString("period")
        val snapshot = record.getLong("snapshotAtMs")
        require(id.length in 1..8_192 && period in periods && record.getInt("version") == 1)
        require(record.getString("referenceDate") == referenceDate && record.getLong("scopeStartMs") == scope)
        require(snapshot in scope..now)
        val db = database.writableDatabase
        var previous: ContentValues? = null
        db.beginTransaction()
        try {
            recheck()
            previous = db.query(table, null,
                "checkpoint_id = ?", arrayOf(id), null, null, null).use { rows ->
                if (rows.moveToFirst()) ContentValues().also { DatabaseUtils.cursorRowToContentValues(rows, it) } else null
            }
            val existing = previous
            val existingSnapshot = existing?.getAsLong("snapshot_ms")
            val existingVersion = existing?.getAsInteger("record_version")
            if (existingSnapshot != null && (existingVersion != 1 || existingSnapshot >= snapshot)) {
                return if (existingSnapshot == snapshot && existingVersion == 1) "unchanged" else "superseded"
            }
            val created = existing?.getAsLong("created_ms") ?: now
            val values = ContentValues().apply {
                put("checkpoint_id", id)
                put("period", period)
                put("reference_date", referenceDate)
                put("scope_start_ms", scope)
                put("snapshot_ms", snapshot)
                put("record_version", 1)
                put("payload", payload)
                put("created_ms", created)
                put("updated_ms", maxOf(existing?.getAsLong("updated_ms") ?: created, now))
            }
            if (existing == null) db.insertOrThrow(table, null, values)
            else check(db.update(table, values, "checkpoint_id = ?", arrayOf(id)) == 1)
            db.delete(table, "scope_start_ms != ? OR reference_date < ?", arrayOf(scope.toString(), retainFrom))
            db.execSQL(
                """
                DELETE FROM $table WHERE checkpoint_id IN (
                    SELECT checkpoint_id FROM $table
                    WHERE scope_start_ms = ? AND period = ?
                    ORDER BY reference_date DESC, checkpoint_id DESC LIMIT -1 OFFSET 365
                )
                """.trimIndent(), arrayOf(scope, period)
            )
            recheck()
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        try {
            recheck()
        } catch (failure: Exception) {
            // A permission or request change during the commit cannot leave a new protected checkpoint.
            val original = previous
            if (original == null) db.delete(table, "checkpoint_id = ? AND snapshot_ms = ?", arrayOf(id, snapshot.toString()))
            else db.update(table, original, "checkpoint_id = ? AND snapshot_ms = ?", arrayOf(id, snapshot.toString()))
            throw failure
        }
        return "saved"
    }

    fun page(scope: Long, period: String, retainFrom: String, beforeDate: String?, beforeId: String?, limit: Int) =
        Arguments.createMap().apply {
            require(period in periods && limit in 1..60 && (beforeDate == null) == (beforeId == null))
            require(beforeDate == null || beforeDate.length == 10 && beforeId!!.length in 1..8_192)
            val args = mutableListOf(scope.toString(), period, retainFrom)
            var selection = "scope_start_ms = ? AND period = ? AND reference_date >= ?"
            if (beforeDate != null && beforeId != null) {
                selection += " AND (reference_date < ? OR (reference_date = ? AND checkpoint_id < ?))"
                args.addAll(listOf(beforeDate, beforeDate, beforeId))
            }
            val records = Arguments.createArray()
            var date: String? = null
            var id: String? = null
            database.readableDatabase.query(table,
                arrayOf("checkpoint_id", "reference_date", "record_version", "payload", "created_ms", "updated_ms"),
                selection, args.toTypedArray(), null, null,
                "reference_date DESC, checkpoint_id DESC", (limit + 1).toString()).use { rows ->
                var count = 0
                while (count < limit && rows.moveToNext()) {
                    id = rows.getString(0)
                    date = rows.getString(1)
                    records.pushMap(Arguments.createMap().apply {
                        putString("id", id)
                        putString("referenceDate", date)
                        putInt("version", rows.getInt(2))
                        putString("payload", rows.getString(3))
                        putDouble("createdAtMs", rows.getLong(4).toDouble())
                        putDouble("updatedAtMs", rows.getLong(5).toDouble())
                    })
                    count++
                }
                if (rows.moveToNext()) putMap("next", Arguments.createMap().apply {
                    putString("referenceDate", date)
                    putString("id", id)
                })
            }
            putArray("rows", records)
        }

    private companion object {
        val periods = setOf("week", "month")
    }
}
