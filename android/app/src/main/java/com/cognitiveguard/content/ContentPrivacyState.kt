package com.cognitiveguard.content

/**
 * Process-local synchronization coordinator
 * for Content Intelligence privacy operations.
 *
 * Does not store personal content, application
 * identifiers or interaction timestamps.
 */
object ContentPrivacyState {

    private val lock = Any()

    private var resetListener: (() -> Unit)? = null

    /**
     * Execute an operation under the shared
     * privacy synchronization lock.
     */
    fun <T> withLock(
        operation: () -> T
    ): T {

        return synchronized(lock) {
            operation()
        }
    }

    /**
     * Register the active accessibility service's
     * temporary state reset callback.
     */
    fun registerResetListener(
        listener: () -> Unit
    ) {

        synchronized(lock) {

            resetListener?.invoke()

            resetListener = listener

            listener.invoke()
        }
    }

    /**
     * Remove the callback when the service
     * is disconnected or destroyed.
     */
    fun unregisterResetListener(
        listener: () -> Unit
    ) {

        synchronized(lock) {

            if (resetListener === listener) {

                resetListener?.invoke()

                resetListener = null
            }
        }
    }

    /**
     * Immediately invalidate temporary processing
     * state after a privacy configuration change.
     */
    fun invalidate() {

        synchronized(lock) {

            resetListener?.invoke()
        }
    }
}