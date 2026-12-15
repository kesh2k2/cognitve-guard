package com.cognitiveguard

import android.content.SharedPreferences
import com.facebook.react.bridge.Arguments

internal data class RiskTargetPreference(val durationMs: Long?, val revision: Long) {
    fun next(value: Double?): RiskTargetPreference {
        val duration = value?.let {
            require(it.isFinite() && it in 1.0..86_400_000.0 && it == it.toLong().toDouble())
            it.toLong()
        }
        return if (duration == durationMs) this else RiskTargetPreference(duration, Math.addExact(revision, 1L))
    }

    fun toBridge() = Arguments.createMap().apply {
        if (durationMs == null) putNull("durationMs") else putDouble("durationMs", durationMs.toDouble())
        putDouble("revision", revision.toDouble())
    }
}

/** Shared lock linearizes a target edit with the checkpoint commit. */
internal object RiskTargetPreferences {
    private const val durationKey = "risk_daily_target_ms"
    private const val revisionKey = "risk_daily_target_revision"

    @Synchronized
    fun read(settings: SharedPreferences): RiskTargetPreference {
        val values = settings.all
        val revision = values[revisionKey] as? Long ?: 0L
        val duration = values[durationKey] as? Long
        require(revision >= 0 && (duration == null || duration in 1L..86_400_000L))
        require(!values.containsKey(durationKey) || duration != null)
        require(!values.containsKey(revisionKey) || values[revisionKey] is Long)
        return RiskTargetPreference(duration, revision)
    }

    @Synchronized
    fun set(settings: SharedPreferences, duration: Double?): RiskTargetPreference {
        val current = read(settings)
        val next = current.next(duration)
        if (next == current) return current
        val hadRevision = settings.contains(revisionKey)
        fun commit(value: RiskTargetPreference, includeRevision: Boolean): Boolean = settings.edit().apply {
            if (includeRevision) putLong(revisionKey, value.revision) else remove(revisionKey)
            if (value.durationMs == null) remove(durationKey) else putLong(durationKey, value.durationMs)
        }.commit()
        if (!commit(next, true)) {
            commit(current, hadRevision)
            error("Unable to save daily target settings.")
        }
        return next
    }

    @Synchronized
    fun <T> withRevision(settings: SharedPreferences, expected: Long, operation: (RiskTargetPreference) -> T): T {
        val current = read(settings)
        if (current.revision != expected) throw java.util.concurrent.CancellationException()
        return operation(current)
    }
}
