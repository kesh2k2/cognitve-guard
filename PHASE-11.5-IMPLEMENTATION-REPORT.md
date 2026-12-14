# Phase 11.5 implementation report

December 14, 2026

CognitiveGuard now has a hydration-aware profile editor, private cropped profile pictures, independently saved Dashboard and Usage palettes, and Light, Dark and System appearance. The standalone Android release is for local device evaluation. Full regression and hands-on device verification are deferred.

## 1. Profile-save root cause

The editor could open from Settings with its draft populated from default preferences before the native preference read finished. The provider waited for the read before writing, but the draft had already captured those defaults. Saving that draft could overwrite existing fields. Inspection of the installed APK confirmed that `getLocalPreferences` and `saveLocalProfile` were included, so the installed build had the native bridge for those operations. This race was identified in the code. The original incident was not replayed using the phone’s private data.

## 2. Profile persistence fix

The editor opens from the loaded profile. A failed read offers Retry and blocks writes that would have started from an unverified draft. Edits are trimmed and validated in React Native and Kotlin. Profile writes keep the existing local file and preference keys, publish the saved values to the shared provider only after a successful native commit, and restore the previous in-memory values if the commit fails. The Dashboard greeting and avatar use the resulting shared state.

## 3. Files created and modified

| Area | Phase 11.5 files |
| --- | --- |
| App and navigation | `App.tsx`, `src/navigation/AppNavigator.tsx`, `AuthNavigator.tsx`, `MainTabNavigator.tsx`, `types.ts` |
| Theme and motion | New `src/theme/appearance.ts`, `src/theme/ThemeProvider.tsx` and `src/components/motion.tsx` |
| Preferences and profile | `src/services/preferences/PreferencesProvider.tsx`, `localPreferences.ts`, `src/screens/settings/PreferencesLayout.tsx`, `ProfileScreen.tsx`, `SettingsScreen.tsx`, new `AppearanceScreen.tsx` and `ProfilePhotoCrop.tsx` |
| Dashboard and app switching | `src/screens/dashboard/DashboardScreen.tsx`; `DashboardArt.tsx`, `DashboardDetails.tsx`, `DashboardEvidence.tsx`, `DashboardExplore.tsx`, `DashboardHeader.tsx`, `DashboardMetrics.tsx`, `DashboardPanel.tsx` and `DashboardTrend.tsx` in its `components/` directory; `src/screens/switching/SwitchingScreen.tsx` and `SwitchingVisuals.tsx` |
| Analytics | `src/screens/usage/UsageTestScreen.tsx`, `AppAnalyticsScreen.tsx`, `SessionAnalyticsScreen.tsx`, `SessionIntelligence.tsx`, `SessionTimelineScreen.tsx`, `InteractiveSessionTimeline.tsx`, `HourlyAnalyticsScreen.tsx`, `HourlyUsageIntelligence.tsx`, `InteractiveHourlyHeatmap.tsx`, `NightTimeAnalyticsScreen.tsx`, `UsageHistoryAnalyticsScreen.tsx`, `BehaviourIntelligenceScreen.tsx`, `BehaviourSummaryScreen.tsx` and `UsageAccessGate.tsx`; `BehaviourInsights.tsx`, `BehaviourMetricCard.tsx`, `BehaviourOverview.tsx`, `BehaviourPatterns.tsx`, `BehaviourTrendChart.tsx` and `PersonalBaselineComparison.tsx` in `behaviour/`; `src/components/analytics/MetricInfo.tsx` |
| Startup and onboarding | `src/screens/startup/StartupScreen.tsx` and `StartupEmblem.tsx`; `WelcomeScreen.tsx`, `HowItWorksScreen.tsx`, `PrivacyFirstScreen.tsx` and `PermissionIntroScreen.tsx` under `src/screens/onboarding/`; `src/components/branding/CognitiveGuardMark.tsx` |
| Android bridge and resources | `android/app/src/main/java/com/cognitiveguard/AppSettingsModule.kt` and `MainActivity.kt`, new `ProfilePhotoStore.kt`, and the launcher and startup resources listed in section 22 |

The working tree already included changes and reports for earlier Dashboard phases. This inventory identifies files touched for Phase 11.5. Usage collection, databases, calculation services, algorithm thresholds and package dependencies were preserved.

## 4. Profile picture selection and cropping

Edit Profile opens Android’s system photo picker where supported and falls back to the Storage Access Framework document picker. The crop sheet shows a square preview with drag, directional buttons, zoom controls up to 3×, Confirm crop and Cancel crop. Picker cancellation returns to the editor quietly. Confirmation stages a preview avatar until the user saves the profile. [Android Photo Picker](https://developer.android.com/training/data-storage/shared/photopicker)

## 5. Image validation rules

The bridge checks the selected content URI and read access, counts bytes while streaming, checks the file signature against the supported still formats, inspects dimensions before pixel decode and rejects failed decodes. The limits are 10 MiB, 128 × 128 minimum, 8,192 pixels per axis and 40 million source pixels. Accepted formats are single-frame JPEG/JPG, PNG and WebP. The crop bridge checks the stage identifier, normalized coordinates and zoom range. Invalid, empty, oversized, animated, unsupported and damaged images surface an error in the editor.

## 6. Image processing and local storage

A serialized native worker bounds the preview to 1,536 pixels on the longest edge. Android 9 and newer use Android’s software ImageDecoder. Android 7 and 8 use sampled BitmapFactory decoding with JPEG orientation correction. The saved square is at most 512 × 512 pixels. Re-encoding to JPEG removes source metadata. Transparent pixels are flattened onto white before the crop. Files use generated identifiers in app-private, backup-excluded storage. SharedPreferences stores the managed filename with the existing profile fields. [Android ImageDecoder](https://developer.android.com/reference/android/graphics/ImageDecoder)

## 7. Replacement and cleanup safeguards

The original copied source is removed after preview preparation. Cancelled and superseded stages are discarded. A replacement is written and synced before switching the saved reference. The prior photo is removed after the preference commit succeeds. A failed save preserves the prior photo and leaves the staged crop available for retry while the editor stays open. Startup sweeps expired, unreferenced managed files. An interrupted session can leave a temporary file until a later startup reaches the two-hour cleanup threshold.

## 8. Dynamic theme architecture

`ThemeProvider` resolves shared, Dashboard and Usage palettes from local preferences and the system colour scheme. Semantic tokens cover backgrounds, surfaces, text, borders, selections, charts, inputs, navigation and status colours. Theme-aware styles adapt the existing presentation layer and cache resolved styles by theme. React Navigation receives the shared appearance, while Dashboard and Usage screens get their configured scope. Charts, protected data and actual app icon images retain their existing data sources.

## 9. Dashboard presets

Emerald Nature, Ocean Blue, Lavender, Sunset Coral, Golden Amber, Midnight Slate and Pastel Mix. Emerald Nature is the default. The active palette reaches the hero and botanical art, metric cards, chart, usage bars, insights, feature discovery and relevant actions.

## 10. Usage presets

All seven presets are independently available to Usage and detailed analytics. Pastel Mix is the default. A detailed analytics route opened from Dashboard still gets the Usage palette.

## 11. Pastel Mix Usage design

Today’s Usage uses a gradient summary with mint, blue and lavender statistics. Usage charts and details use complementary blues, violets, amber, coral and teal where appropriate. The hourly heatmap derives a single stepped scale for both the grid and legend. These colours identify presentation categories and intensity, while values still come from local usage.

## 12. Light, Dark and System

Light is the default for existing users. Dark uses deep neutral backgrounds, muted tinted surfaces, brighter text and visible chart guides. System follows React Native’s colour-scheme updates. Native launch reads the saved mode for the activity background and bar contrast, with a dark emerald system splash in either mode. The React Native startup preserves the existing readiness checks, onboarding handoff and timing.

## 13. Appearance & Themes settings

Settings opens the dedicated Appearance & Themes screen. It has three appearance options and independent Dashboard and Usage preset selectors. Radio state and selection labels supplement colour. Illustrative previews show the hero, metrics, Usage summary, trend and actions, with no usage request.

## 14. Persistence and reset behaviour

Previews update immediately. Save Changes commits the selections together and applies them to the app. A failure retains the saved appearance and leaves the displayed draft available for retry. Dashboard reset restores Emerald Nature. Usage reset restores Pastel Mix. Reset all also restores Light. Resets take effect on Save and leave profile, history and duration preferences intact.

## 15. Dashboard animation

The header and hero get a short entrance, and metric cards enter in sequence. Chart-period changes and selected readings receive brief transitions. Insight explanations and Explore groups animate their layout. Automatic refresh keeps the existing component state and does not drive the entrance animations.

## 16. App Switching Map

The graph keeps its Phase 11.4 node positions, edge paths and widths, app icons, switch counts, directional data, reset and ranked-list alternative. Connection opacities transition on selection and unrelated edges dim. Selected or related nodes receive a themed ring, and pair details get a short entrance. Edges keep distinct hues in dark appearance.

## 17. Analytics UI

Themed selectors, charts, chart labels, empty states, permission gates, tooltips, notice cards and metric information sheets use the active appearance. Main Usage and detailed analytics keep their existing inputs and navigation. The Usage history and app-analytics transitions respect reduced motion. The existing chart and comparison evidence rules remain in place.

## 18. Profile and Settings UI

The profile and Settings cards show the saved picture when present and fall back to the selected built-in avatar. Profile edit includes local-storage guidance, distinct photo-processing and save indicators, and explicit discard confirmation. Settings groups Appearance, Profile, duration formatting and privacy controls. Profile and appearance remain available without Usage Access.

## 19. Navigation

Dashboard, Usage, Risk, Habits and Privacy remain the five tabs. The active indicator and label use the corresponding accent. The existing navigation stack is preserved when preferences change. The Appearance screen is the only new route, with the crop editor presented in the Profile screen.

## 20. Performance and accessibility

Profile images are bounded before processing, decoded on one worker and retained as small local files. Theme definitions and style maps are memoized. Most added animations run native-driver opacity and translation, with a bounded set of SVG edge fades for graph selection. Android reduced motion bypasses the new effects, and effects stop when their components unmount. Controls retain screen-reader labels, selected states and touch targets.

## 21. Official CognitiveGuard icon

The icon uses a high-contrast emerald field, mint and white shield, and a leaf silhouette. Its design follows the existing Dashboard shield and botanical branding. Startup and onboarding use the matching shield-and-leaf motif.

## 22. Android launcher resources

`res/drawable/` adds adaptive foreground and monochrome vectors and updates the startup mark. `res/mipmap-anydpi-v26/` defines adaptive launcher and round icons, with monochrome support in `res/mipmap-anydpi-v33/`. Standard and round legacy PNGs cover mdpi, hdpi, xhdpi, xxhdpi and xxxhdpi. The existing manifest points to `@mipmap/ic_launcher` and `@mipmap/ic_launcher_round`. [Android adaptive icon design](https://developer.android.com/develop/ui/compose/system/icon_design_adaptive)

## 23. Android build

The final release assembled successfully in 28 seconds using the warmed Gradle cache. The first attempt stopped at the uncached Android release lint tool. The build was rerun with release-lint tasks excluded, consistent with the requested minimal validation. This is a development-signed evaluation artifact for manual installation.

```powershell
Set-Location 'D:\projects\cognitve-guard\android'
$env:GRADLE_USER_HOME = 'C:\Users\ASUS\.gradle'
.\gradlew.bat :app:assembleRelease --offline --console=plain '-PreactNativeArchitectures=armeabi-v7a,arm64-v8a' -x :app:lintVitalRelease -x :app:lintVitalReportRelease -x :app:lintVitalAnalyzeRelease
```

## 24. APK identity and location

| Item | Result |
| --- | --- |
| File | `D:\projects\cognitve-guard\android\app\build\outputs\apk\release\app-release.apk` |
| Size | 37,255,052 bytes (35.53 MiB) |
| SHA-256 | `f269c7b1d4c56e7ba4525be2352694bc17a7730f42fbad218aa4a38a18b966a8` |
| App | CognitiveGuard, `com.cognitiveguard`, version `1.0` (code `1`) |
| SDK | Minimum API 24, target API 36, compiled with API 37 |
| Variant and ABIs | Release with development signing, `armeabi-v7a` and `arm64-v8a` |
| Bundle and runtime | `assets/index.android.bundle` contains 2,163,592 bytes of Hermes bytecode. Both ARM variants include Hermes, React Native, native application modules and the SVG runtime. Metro is not required by the package. |

## 25. Signing and update compatibility

The installed build was pulled through ADB for read-only package inspection. Its package ID, version code and signer match the evaluation APK. The SHA-256 certificate fingerprint for both is `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. Android Build Tools verified the v2 signature for API 30. The connected Samsung SM-M022G reports Android 11 and an `armeabi-v7a` userspace covered by the package. These checks support an in-place update with `adb install -r`, which retains app data. Actual installation and launch remain pending.

## 26. Windows installation and launch

These commands install the matching package in place and launch it on the connected Samsung. They were not executed during implementation.

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$apk = 'D:\projects\cognitve-guard\android\app\build\outputs\apk\release\app-release.apk'
& $adb devices -l
& $adb -s R58R76RKLHM install -r $apk
& $adb -s R58R76RKLHM shell am start -n com.cognitiveguard/.MainActivity
```

## 27. Build-readiness checks

- `node node_modules/typescript/bin/tsc --noEmit` passed.
- `git -c core.whitespace=cr-at-eol diff --check` passed using the existing Windows line endings.
- Gradle compiled Kotlin, produced the Hermes bundle and signed the release APK. Android Build Tools verified package identity, both ARM ABIs, the API 30 signature and the adaptive, legacy, round and monochrome launcher resources.
- Archive inspection verified CRC integrity, all seven preset names and the photo and appearance screens in the Hermes bundle, and the compiled native bridge identifiers for profile preferences, photo operations, appearance, system bars and Usage Stats.
- Jest, Android unit tests, full lint and hands-on device tests were deferred.

## 28. Deferred verification checklist

- Save a display name, role and built-in avatar. Restart and verify them on Profile, Settings and Dashboard. Exercise input limits, pending-draft cancellation and failed writes.
- Try JPEG/JPG, PNG and WebP, along with corrupt, unsupported and animated formats and both dimensional and byte limits. Verify crop, orientation, cancellation, removal, replacement and orphan cleanup on the evaluation device.
- Exercise all seven presets in each area and verify independence, persistence, all three reset controls, Light, Dark and System changes. Check chart and legend readability, contrast and enlarged text.
- Exercise App Switching Map edges, nodes, ranked pairs, date periods, resets and directional details. Confirm chart selections, navigation state, refresh, Usage Access restoration and history invalidation on disposable data.
- Verify TalkBack and reduced motion, low-memory responsiveness, cold startup and local analytics in airplane mode with USB disconnected and Metro stopped. Complete the postponed Jest, native and lint suites separately.

## 29. Known limitations

Device rendering, native picker behaviours, launcher masks, TalkBack and WCAG contrast across all palette combinations still require hands-on verification. Android-owned picker and confirmation UI follows the platform’s appearance. The app explicitly themes its own sheets and navigation. Older Android devices use the document picker if the system photo picker is unavailable. The evaluator build keeps the existing app version and development key. There are no Phase 11.5 device screenshots.

## 30. Phase 11.6 readiness

The workspace and standalone APK are ready for the user’s Android 11 evaluation. Installation, offline launch and the checklist in section 28 remain to be verified before Phase 11.6. The connected phone and its local data were left unchanged. No APK installation, permission change, data clearing, uninstall, commit, push or merge was performed.
