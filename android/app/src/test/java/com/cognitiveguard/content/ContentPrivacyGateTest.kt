package com.cognitiveguard.content

import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ContentPrivacyGateTest {
    private val preferences = InMemoryPreferences()
    private val context = object : ContextWrapper(null) {
        override fun getApplicationContext(): Context = this

        override fun getSharedPreferences(name: String, mode: Int): SharedPreferences {
            assertEquals("cognitiveguard_content_privacy", name)
            assertEquals(Context.MODE_PRIVATE, mode)
            return preferences
        }
    }
    private val gate = ContentPrivacyGate(context)
    private val currentVersion = ContentPrivacyGate.CONSENT_VERSION
    private val youtube = "com.google.android.youtube"
    private val unsupported = "example.unsupported"

    @Test
    fun `tracking is disabled by default`() {
        assertFalse(gate.hasConsent())
        assertNull(gate.getGrantedConsentVersion())
        assertFalse(gate.isTrackingEnabled())
        assertTrue(gate.getSelectedPackages().isEmpty())
    }

    @Test
    fun `saved consent with a missing outdated or incorrect version fails closed`() {
        for (version in listOf(null, "1.0", "unrecognized")) {
            preferences.edit()
                .putBoolean("consent_granted", true)
                .putString("consent_version", version)
                .putBoolean("tracking_enabled", true)
                .putStringSet("selected_packages", setOf(youtube))
                .apply()

            val savedGate = ContentPrivacyGate(context)
            assertFalse("saved version $version", savedGate.hasConsent())
            assertEquals(version, savedGate.getGrantedConsentVersion())
            assertFalse("saved version $version", savedGate.isTrackingEnabled())
            assertTrue(savedGate.getSelectedPackages().isEmpty())
            assertFalse(savedGate.setTrackingEnabled(true))
        }
    }

    @Test
    fun `grant rejects blank outdated and incorrect versions without changing valid settings`() {
        configureTracking()

        for (version in listOf("", "1.0", "unrecognized")) {
            assertFalse("grant version '$version'", gate.grantConsent(version))
            assertTrue(gate.hasConsent())
            assertEquals(currentVersion, gate.getGrantedConsentVersion())
            assertTrue(gate.isTrackingEnabled())
            assertEquals(setOf(youtube), gate.getSelectedPackages())
        }
    }

    @Test
    fun `valid consent does not enable tracking even after an application is selected`() {
        assertTrue(gate.grantConsent(currentVersion))
        assertTrue(gate.hasConsent())
        assertEquals(currentVersion, gate.getGrantedConsentVersion())
        assertFalse(gate.isTrackingEnabled())
        assertTrue(gate.setSelectedPackages(setOf(youtube)))
        assertFalse(gate.isTrackingEnabled())
    }

    @Test
    fun `a current version alone is not consent and a valid grant still requires selections`() {
        preferences.edit().putString("consent_version", currentVersion).apply()
        assertFalse(gate.hasConsent())
        assertNull(gate.getGrantedConsentVersion())
        assertFalse(gate.setSelectedPackages(setOf(youtube)))
        assertFalse(gate.setTrackingEnabled(true))

        assertTrue(gate.grantConsent(currentVersion))
        assertFalse(gate.setTrackingEnabled(true))
        assertFalse(gate.isTrackingEnabled())
        assertTrue(gate.setSelectedPackages(setOf(youtube)))
        assertTrue(gate.setTrackingEnabled(true))
        assertTrue(gate.isTrackingEnabled())
    }

    @Test
    fun `unsupported packages are excluded from both new and persisted selections`() {
        assertTrue(gate.grantConsent(currentVersion))
        assertTrue(gate.setSelectedPackages(setOf(unsupported)))
        assertTrue(gate.getSelectedPackages().isEmpty())
        assertFalse(gate.setTrackingEnabled(true))

        assertTrue(gate.setSelectedPackages(setOf(youtube, unsupported)))
        assertEquals(setOf(youtube), preferences.getStringSet("selected_packages", null))
        preferences.edit().putStringSet("selected_packages", setOf(youtube, unsupported)).apply()
        assertEquals(setOf(youtube), gate.getSelectedPackages())
        assertFalse(gate.canInspectPackage(unsupported))
    }

    @Test
    fun `clearing selections disables tracking until the user explicitly enables it again`() {
        configureTracking()

        assertTrue(gate.setSelectedPackages(emptySet()))
        assertFalse(gate.isTrackingEnabled())
        assertTrue(gate.hasConsent())
        assertTrue(gate.getSelectedPackages().isEmpty())
        assertFalse(gate.setTrackingEnabled(true))
        assertTrue(gate.setSelectedPackages(setOf(youtube)))
        assertFalse(gate.isTrackingEnabled())
    }

    @Test
    fun `pausing preserves consent and selection for an explicit resume`() {
        configureTracking()

        assertTrue(gate.setTrackingEnabled(false))
        val pausedGate = ContentPrivacyGate(context)
        assertFalse(pausedGate.isTrackingEnabled())
        assertTrue(pausedGate.hasConsent())
        assertEquals(currentVersion, pausedGate.getGrantedConsentVersion())
        assertEquals(setOf(youtube), pausedGate.getSelectedPackages())
        assertTrue(pausedGate.setTrackingEnabled(true))
        assertTrue(pausedGate.isTrackingEnabled())
    }

    @Test
    fun `revoking consent disables tracking and removes the stored consent version and selections`() {
        configureTracking()

        gate.revokeConsent()

        val revokedGate = ContentPrivacyGate(context)
        assertFalse(revokedGate.hasConsent())
        assertNull(revokedGate.getGrantedConsentVersion())
        assertFalse(revokedGate.isTrackingEnabled())
        assertTrue(revokedGate.getSelectedPackages().isEmpty())
        assertFalse(revokedGate.setTrackingEnabled(true))
        assertFalse(preferences.contains("consent_version"))
        assertFalse(preferences.contains("selected_packages"))
        assertFalse(preferences.getBoolean("tracking_enabled", true))
    }

    @Test
    fun `granting fresh consent resets a previous tracking configuration`() {
        configureTracking()

        assertTrue(gate.grantConsent(currentVersion))

        assertTrue(gate.hasConsent())
        assertEquals(currentVersion, gate.getGrantedConsentVersion())
        assertTrue(gate.getSelectedPackages().isEmpty())
        assertFalse(gate.setTrackingEnabled(true))
        assertFalse(gate.isTrackingEnabled())
        assertFalse(preferences.contains("selected_packages"))
        assertFalse(preferences.getBoolean("tracking_enabled", true))
    }

    @Test
    fun `the safety switch denies inspection even for an enabled selected supported package`() {
        configureTracking()

        assertFalse(ContentConfig.EVENT_PROCESSING_ENABLED)
        assertTrue(gate.isTrackingEnabled())
        assertEquals(setOf(youtube), gate.getSelectedPackages())
        assertFalse(gate.canInspectPackage(youtube))
        assertFalse(gate.canInspectPackage("com.instagram.android"))
        assertFalse(gate.canInspectPackage(unsupported))
        assertFalse(gate.canInspectPackage(null))
    }

    @Test
    fun `an eligible detection result cannot authorize tracking even with valid configured consent`() {
        configureTracking()
        val eligible = ContentDetectionResult(
            platform = ContentPlatform.YOUTUBE,
            packageName = youtube,
            format = ContentFormat.SHORT_FORM_VIDEO,
            formatConfidence = DetectionConfidence.HIGH,
            eventTimestampMs = 1L,
            isConfirmedPublicSurface = true
        )

        assertTrue(eligible.isEligibleForTracking)
        assertFalse(gate.canTrackContent(eligible))
        assertFalse(gate.canTrackContent(eligible.copy(isConfirmedPublicSurface = false)))
    }

    @Test
    fun `accepted privacy changes invalidate processing state after updating the preferences`() {
        val snapshots = mutableListOf<Triple<Boolean, Boolean, Set<String>>>()
        val listener: () -> Unit = {
            snapshots.add(Triple(gate.hasConsent(), gate.isTrackingEnabled(), gate.getSelectedPackages()))
        }
        ContentPrivacyState.registerResetListener(listener)
        try {
            assertFalse(gate.grantConsent("1.0"))
            assertFalse(gate.setTrackingEnabled(true))
            configureTracking()
            assertTrue(gate.setTrackingEnabled(false))
            gate.revokeConsent()

            assertEquals(
                listOf(
                    Triple(false, false, emptySet()),
                    Triple(true, false, emptySet()),
                    Triple(true, false, setOf(youtube)),
                    Triple(true, true, setOf(youtube)),
                    Triple(true, false, setOf(youtube)),
                    Triple(false, false, emptySet())
                ),
                snapshots
            )
        } finally {
            ContentPrivacyState.unregisterResetListener(listener)
        }
    }

    private fun configureTracking() {
        assertTrue(gate.grantConsent(currentVersion))
        assertTrue(gate.setSelectedPackages(setOf(youtube)))
        assertTrue(gate.setTrackingEnabled(true))
    }
}

/** Models the synchronous in-memory effect of SharedPreferences.Editor.apply(). */
private class InMemoryPreferences : SharedPreferences {
    private val values = mutableMapOf<String, Any>()

    override fun contains(key: String): Boolean = values.containsKey(key)
    override fun getBoolean(key: String, defValue: Boolean): Boolean = (values[key] as Boolean?) ?: defValue
    override fun getString(key: String, defValue: String?): String? = (values[key] as String?) ?: defValue

    @Suppress("UNCHECKED_CAST")
    override fun getStringSet(key: String, defValues: Set<String>?): Set<String>? =
        (values[key] as Set<String>?)?.toSet() ?: defValues

    override fun edit(): SharedPreferences.Editor = object : SharedPreferences.Editor {
        private val changes = mutableMapOf<String, Any?>()

        override fun putBoolean(key: String, value: Boolean) = apply { changes[key] = value }
        override fun putString(key: String, value: String?) = apply { changes[key] = value }
        override fun putStringSet(key: String, values: Set<String>?) = apply { changes[key] = values?.toSet() }
        override fun remove(key: String) = apply { changes[key] = null }

        override fun apply() {
            for ((key, value) in changes) {
                if (value == null) values.remove(key) else values[key] = value
            }
        }

        override fun commit(): Boolean = unsupportedPreferenceOperation()
        override fun clear(): SharedPreferences.Editor = unsupportedPreferenceOperation()
        override fun putInt(key: String, value: Int): SharedPreferences.Editor = unsupportedPreferenceOperation()
        override fun putLong(key: String, value: Long): SharedPreferences.Editor = unsupportedPreferenceOperation()
        override fun putFloat(key: String, value: Float): SharedPreferences.Editor = unsupportedPreferenceOperation()
    }

    override fun getAll(): Map<String, *> = unsupportedPreferenceOperation()
    override fun getInt(key: String, defValue: Int): Int = unsupportedPreferenceOperation()
    override fun getLong(key: String, defValue: Long): Long = unsupportedPreferenceOperation()
    override fun getFloat(key: String, defValue: Float): Float = unsupportedPreferenceOperation()
    override fun registerOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) =
        unsupportedPreferenceOperation()

    override fun unregisterOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) =
        unsupportedPreferenceOperation()

    private fun unsupportedPreferenceOperation(): Nothing = error("Unexpected SharedPreferences operation")
}
