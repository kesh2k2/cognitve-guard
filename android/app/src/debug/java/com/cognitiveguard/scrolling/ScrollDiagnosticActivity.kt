package com.cognitiveguard.scrolling

import android.app.Activity
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.os.Bundle
import android.text.InputType
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.cognitiveguard.content.ContentConfig
import java.util.Locale

/** Explicit controls for a local test. Intent extras cannot enable or start the collector. */
class ScrollDiagnosticActivity : Activity() {
    private lateinit var status: TextView
    private lateinit var summary: TextView
    private lateinit var setup: EditText
    private lateinit var activity: EditText
    private lateinit var observation: EditText
    private val packages = linkedMapOf<String, CheckBox>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            val padding = (16 * resources.displayMetrics.density).toInt()
            setPadding(padding, padding, padding, padding)
        }
        setContentView(ScrollView(this).apply { addView(panel) })
        panel.label("Scrolling feasibility (debug)").textSize = 22f
        panel.label("This local test measures scroll events from selected apps. It keeps a bounded timestamp buffer in memory. Only the aggregate summary can be read from this panel or over authorised USB debugging while test consent is active.")
        status = panel.label("")
        panel.action("Enable diagnostics") { ScrollDiagnosticHooks.enable(true); render() }
        val installed = ContentConfig.SUPPORTED_PACKAGES.sorted().filter { packageName ->
            try {
                @Suppress("DEPRECATION")
                packageManager.getApplicationInfo(packageName, 0)
                true
            } catch (_: PackageManager.NameNotFoundException) { false }
        }.toSet()
        if (installed.isEmpty()) panel.label("No supported application is visible on this device.")
        for (name in installed) {
            packages[name] = CheckBox(this).apply {
                text = name
                isChecked = name in ScrollDiagnosticHooks.control.selected
                panel.addView(this)
            }
        }
        val consent = CheckBox(this).apply {
            text = "I consent to this temporary scrolling metadata test for the checked apps."
            panel.addView(this)
        }
        panel.action("Grant test consent") {
            val selected = packages.filterValues { it.isChecked }.keys
            val granted = consent.isChecked && ScrollDiagnosticHooks.grant(selected, installed)
            render(if (granted) "Test consent granted." else "Enable the Accessibility Service, choose apps and confirm test consent.")
        }
        setup = panel.seconds("Setup seconds", "15")
        activity = panel.seconds("Scripted activity seconds (0 for passive control)", "60")
        observation = panel.seconds("Observation seconds after activity", "30")
        panel.action("Start test session") {
            val schedule = runCatching {
                ScrollSchedule(setup.secondsMs(), activity.secondsMs(), observation.secondsMs())
            }.getOrNull()
            if (schedule == null) render("Use 0–60 setup, 0–240 activity and 1–120 observation seconds. Total must be at most 300 seconds.")
            else render(if (ScrollDiagnosticHooks.start(schedule)) "Test started. Open a consented app now."
                else "Check test consent, Accessibility Service availability and screen state.")
        }
        panel.action("Stop collection") { ScrollDiagnosticHooks.stop("manual-stop"); render() }
        panel.action("Read aggregate summary") { render() }
        panel.action("Revoke test consent") {
            consent.isChecked = false
            ScrollDiagnosticHooks.revoke()
            render("Test data cleared.")
        }
        panel.action("Disable diagnostics") {
            consent.isChecked = false
            ScrollDiagnosticHooks.enable(false)
            render("Diagnostics disabled and test data cleared.")
        }
        summary = panel.label("").apply {
            typeface = Typeface.MONOSPACE
            setTextIsSelectable(true)
        }
        render()
    }

    override fun onResume() {
        super.onResume()
        render()
    }

    private fun render(message: String? = null) {
        if (!::summary.isInitialized) return
        val data = ScrollDiagnosticHooks.summary()
        val state = ScrollDiagnosticHooks.control
        status.text = listOfNotNull(
            message,
            "Diagnostics: ${if (state.enabled) "enabled" else "disabled"}",
            "Service: ${if (state.permitted) "available" else "unavailable"}",
            "Consented apps: ${state.selected.sorted().joinToString().ifEmpty { "none" }}",
        ).joinToString("\n")
        summary.text = data?.format() ?: "No test summary."
    }

    private fun LinearLayout.label(value: String) = TextView(context).also { it.text = value; addView(it) }

    private fun LinearLayout.action(value: String, action: () -> Unit) {
        addView(Button(context).apply { text = value; setOnClickListener { action() } })
    }

    private fun LinearLayout.seconds(label: String, value: String): EditText {
        val field = EditText(context).apply {
            inputType = InputType.TYPE_CLASS_NUMBER
            id = android.view.View.generateViewId()
            setText(value)
        }
        label(label).labelFor = field.id
        addView(field)
        return field
    }

    private fun EditText.secondsMs(): Long = text.toString().toInt().also { require(it in 0..300) } * 1_000L

}

internal fun ScrollSummary.format(): String = buildString {
        fun formatted(value: Double?) = value?.let { String.format(Locale.ROOT, "%.2f", it) } ?: "unavailable"
        appendLine("Session: $id ($reason)")
        appendLine("Selected: ${packages.joinToString()}")
        appendLine("Schedule ms: ${schedule.setupMs} / ${schedule.activityMs} / ${schedule.observationMs}")
        appendLine("Scheduled mode: ${if (schedule.activityMs == 0L) "passive control" else "scripted activity + observation"}")
        appendLine("Session elapsed ms: $durationMs")
        appendLine("Attributed observation ms: $observedMs")
        appendLine("Scroll callbacks: $received received / $accepted accepted")
        appendLine("Rejected by reason: ${rejected.entries.joinToString { "${it.key}=${it.value}" }}")
        appendLine("Rejected scroll callbacks: $received − $accepted = ${received - accepted}")
        appendLine("Repeated accepted timestamps: $repeatedTimestamp")
        appendLine("Accepted by app: $perPackage")
        appendLine("Accepted by scheduled phase: $perPhase")
        appendLine("Attributed ms by scheduled phase: $observedPerPhaseMs")
        appendLine("Accepted / attributed minute: ${formatted(eventsPerObservedMinute)}")
        appendLine("All within-segment gaps: $allGapCount")
        appendLine("Gap ms: min ${minGapMs ?: "–"}, max ${maxGapMs ?: "–"}, mean ${formatted(meanGapMs)}")
        appendLine("Median gap ms (retained $retainedGapCount): ${formatted(medianRetainedGapMs)}")
        appendLine("Gap histogram ms: $gapHistogram")
        appendLine("Timestamp buffer: $bufferSize / $bufferCapacity; evicted $droppedFromBuffer")
        appendLine("Episode candidates (retained timestamps only):")
        episodes.forEach {
            appendLine("${it.gapLimitMs} ms: ${it.episodes} episodes, ${it.singles} single-event; max ${it.longestSpanMs} ms; total ${it.totalSpanMs} ms")
        }
        appendLine("Callback work µs ($timedCallbacks samples): mean ${formatted(meanCallbackMicros)}; max ${formatted(maxCallbackMicros)}")
}
