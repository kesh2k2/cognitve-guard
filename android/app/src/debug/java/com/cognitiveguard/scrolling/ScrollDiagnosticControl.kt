package com.cognitiveguard.scrolling

/** Test consent and diagnostic sessions are deliberately process-local. */
internal class ScrollDiagnosticControl {
    var enabled = false
        private set
    var permitted = false
        private set
    var selected: Set<String> = emptySet()
        private set
    var active: ScrollDiagnosticRun? = null
        private set
    var completed: ScrollDiagnosticRun? = null
        private set

    fun enable(value: Boolean) {
        enabled = value
        if (!value) revoke()
    }

    fun permission(value: Boolean) {
        permitted = value
        if (!value) revoke()
    }

    fun grant(packages: Set<String>, supported: Set<String>): Boolean {
        if (!enabled || !permitted || active != null || packages.isEmpty() || !supported.containsAll(packages)) return false
        selected = packages.toSet()
        completed = null
        return true
    }

    fun start(id: String, now: Long, schedule: ScrollSchedule): Boolean {
        if (!enabled || !permitted || selected.isEmpty() || active != null) return false
        active = ScrollDiagnosticRun(id, selected, now, schedule)
        completed = null
        return true
    }

    fun stop(now: Long, reason: String) {
        val run = active ?: return
        run.finish(now, reason)
        active = null
        completed = run
    }

    fun revoke() {
        active = null
        completed = null
        selected = emptySet()
    }
}
