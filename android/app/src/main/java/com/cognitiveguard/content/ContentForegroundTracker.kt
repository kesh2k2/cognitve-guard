package com.cognitiveguard.content

/**
 * Tracks observed application package transitions.
 *
 * Only a privacy-authorized package may be retained.
 *
 * This is an observed application tracker,
 * not a guaranteed foreground application detector.
 */
class ContentForegroundTracker {

    private var lastObservedPackage: String? = null

    /**
     * Update the observed application.
     *
     * The caller must validate privacy permissions
     * before passing a package identifier.
     *
     * Null clears the previously observed package.
     */
    @Synchronized
    fun hasApplicationChanged(
        authorizedPackageName: String?
    ): Boolean {

        val supportedPackage =
            authorizedPackageName?.takeIf {

                ContentConfig.isSupportedPackage(it)
            }

        val changed =
            lastObservedPackage != supportedPackage

        lastObservedPackage = supportedPackage

        return changed
    }

    /**
     * Check whether an incoming event belongs
     * to the currently observed application.
     */
    @Synchronized
    fun isObservedPackage(
        packageName: String?
    ): Boolean {

        return packageName != null &&
            lastObservedPackage == packageName
    }

    /**
     * Clear temporary application state.
     */
    @Synchronized
    fun reset() {

        lastObservedPackage = null
    }
}