package com.cognitiveguard

import android.app.Application

import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

    override val reactHost: ReactHost by lazy {
        getDefaultReactHost(
            context = applicationContext,
            packageList =
                PackageList(this).packages.apply {

                    // Manually register the CognitiveGuard
                    // Usage Access native module.
                    add(UsageStatsPackage())

                    // Manually register the CognitiveGuard
                    // Accessibility native module.
                    add(
                        com.cognitiveguard.accessibility.AccessibilityPackage()
                    )

                    // Manually register the CognitiveGuard
                    // Overlay native module.
                    add(OverlayPackage())
                    add(AppSettingsPackage())
                    add(DigitalReportPackage())
                },
        )
    }

    override fun onCreate() {
        super.onCreate()
        loadReactNative(this)
    }
}
