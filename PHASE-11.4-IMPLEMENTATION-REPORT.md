# Phase 11.4 — Personalised Insights, App Switching Patterns, Profile and Settings

## 1. Existing architecture

The app already built chronological switch events from normalised completed visits. It also had a shared Android range snapshot with tracking windows, SQLite history and cutoff controls, a permission gate, focused refresh, and a local Package Manager icon cache. This phase builds on those paths. Profile and display preferences use the native application preferences already used for onboarding.

## 2. Files created and modified

| Area | Files |
| --- | --- |
| Switching data and refresh | [switchingAnalytics.ts](src/services/behaviour/switchingAnalytics.ts), [usageObservation.ts](src/services/usage/usageObservation.ts), [useSwitchingAnalytics.ts](src/hooks/useSwitchingAnalytics.ts), [usageMetadata.ts](src/services/usage/usageMetadata.ts) |
| Existing behaviour analytics | [appSwitchingService.ts](src/services/behaviour/appSwitchingService.ts), [behaviourIntelligenceService.ts](src/services/behaviour/behaviourIntelligenceService.ts), [personalBaselineService.ts](src/services/behaviour/personalBaselineService.ts) |
| Switching interface | [SwitchingScreen.tsx](src/screens/switching/SwitchingScreen.tsx), [SwitchingVisuals.tsx](src/screens/switching/SwitchingVisuals.tsx), [connectionLayout.ts](src/screens/switching/connectionLayout.ts) |
| Dashboard data and insights | [dashboardService.ts](src/services/dashboard/dashboardService.ts), [dashboardTypes.ts](src/services/dashboard/dashboardTypes.ts), [personalisedInsights.ts](src/services/dashboard/personalisedInsights.ts) |
| Dashboard interface | [DashboardScreen.tsx](src/screens/dashboard/DashboardScreen.tsx), [DashboardEvidence.tsx](src/screens/dashboard/components/DashboardEvidence.tsx), [DashboardExplore.tsx](src/screens/dashboard/components/DashboardExplore.tsx), [DashboardHeader.tsx](src/screens/dashboard/components/DashboardHeader.tsx), [DashboardDetails.tsx](src/screens/dashboard/components/DashboardDetails.tsx), [DashboardMetrics.tsx](src/screens/dashboard/components/DashboardMetrics.tsx), [DashboardTrend.tsx](src/screens/dashboard/components/DashboardTrend.tsx) |
| Local preferences and screens | [localPreferences.ts](src/services/preferences/localPreferences.ts), [PreferencesProvider.tsx](src/services/preferences/PreferencesProvider.tsx), [ProfileScreen.tsx](src/screens/settings/ProfileScreen.tsx), [PreferencesLayout.tsx](src/screens/settings/PreferencesLayout.tsx), [SettingsScreen.tsx](src/screens/settings/SettingsScreen.tsx) |
| Navigation and help | [AppNavigator.tsx](src/navigation/AppNavigator.tsx), [MainTabNavigator.tsx](src/navigation/MainTabNavigator.tsx), [types.ts](src/navigation/types.ts), [LineIcon.tsx](src/components/icons/LineIcon.tsx), [metricHelp.ts](src/components/analytics/metricHelp.ts) |
| Android bridge | [AppSettingsModule.kt](android/app/src/main/java/com/cognitiveguard/AppSettingsModule.kt), [UsageStatsModule.kt](android/app/src/main/java/com/cognitiveguard/UsageStatsModule.kt) |
| Tests | [switchingAnalytics.test.ts](__tests__/behaviour/switchingAnalytics.test.ts), [localPreferences.test.ts](__tests__/settings/localPreferences.test.ts), [DashboardScreen.test.tsx](__tests__/dashboard/DashboardScreen.test.tsx), [dashboardService.test.ts](__tests__/dashboard/dashboardService.test.ts), [permissionNavigation.test.tsx](__tests__/permissions/permissionNavigation.test.tsx), [LocalProfileValidationTest.kt](android/app/src/test/java/com/cognitiveguard/LocalProfileValidationTest.kt) |

## 3. Switching-pair aggregation

The aggregation iterates the existing reducer’s eligible cross-app events. It keys a pair by the ordered tuple of its two package identifiers, preserves each event’s direction, and accumulates the combined count, quick count, total gap, time buckets, and recorded transition history. Per-app nodes accumulate incoming and outgoing counts, source and destination counts, and their eligible pairs. Pair and app ties are ordered by package identifier.

## 4. Eligibility and thresholds

The existing reducer still compares consecutive normalised visits in the overall dataset. It uses completed visits, skips clipped and overlapping transitions, and allows nonnegative gaps up to two minutes. A gap of 30 seconds or less qualifies as quick. Existing validation and deduplication still apply. The five-eligible-transition threshold remains the basis for publishing a switching pattern. Same-app transitions can contribute to that sample threshold, while switch totals count only transitions to a different app.

When canonical tracking windows are available, the reducer also requires that tracking covers the transition gap. The Dashboard, dedicated screen, and canonical overall Behaviour Intelligence path share that rule. The previous Behaviour Intelligence reader remains a compatibility fallback when the range bridge is unavailable.

## 5. Count reconciliation

For each usable dataset, the combined pair count equals the two directional counts added together. The sum across all pairs equals the existing reducer’s cross-app event count for the identical observation window. Pair shares use that full count, including pairs outside the map preview. Quick-switch totals and average gaps use those same events. An overlapping dataset shows measurements as unavailable. A small sample can show recorded counts with a limitation notice, while personalised conclusions require sufficient evidence.

## 6. App Connection Map

The SVG map renders package-backed app nodes, curved pastel connections, count chips, and selection highlights. It reuses locally cached Android app icons and displays name-based initials where icons are unavailable. Node taps reveal incoming and outgoing counts, the most frequent origin and destination, and connected pairs. Users can tap a curve, its count chip, or its ranked row to read pair details. Reset clears the selection.

## 7. Layout and interaction

The deterministic layout starts with the strongest pair, then adds highly connected apps within the width limit. It uses up to four nodes on narrow or enlarged-text layouts and six where space allows. Fixed position templates and package ordering keep positions stable when membership stays the same. Curve thickness is proportional to the leading pair frequency, with a two-unit minimum for legibility. Count chips try multiple positions along their curves. The complete ranked list remains available in pages of six pairs. Large native touch targets and accessible rows complement the SVG interaction.

## 8. Differences from the SVG reference

The supplied SVG shows a fixed four-node arrangement with illustrative brands, letters, and numbers. The implemented map uses that visual language with dynamically chosen apps, actual icons when available, curved pastel links, and measured counts. The layout also supports a single pair, sparse graphs, bounded six-node graphs, and empty states. Labels may wrap or truncate on narrow screens. The ranked list exposes full names and every eligible pair.

## 9. Directional analysis

Selected pairs show both directions with labelled counts and bars scaled to that pair’s total. The panel also shows combined switches, quick switches, average gap, busiest hours including ties, and share of all switches for the selected period. Selected apps show direction totals and their leading recorded origin and destination.

## 10. Switching history and trends

Today, Week, and Month use one current range snapshot per refresh. Overall and pair panels offer selectable hourly bars and daily bars for Week and Month. The historical daily counts group eligible events by the local date of the destination visit’s start. Today’s independent scope still applies its own visit-boundary eligibility. Counts are confirmed as zero only with tracked coverage, and unavailable bins are labelled. Pair history shows the local time, origin, destination, gap, and quick-switch marker in pages of eight events.

## 11. Dashboard integration

App Switching Patterns previews the strongest eligible pair, the two app icons, the combined count, and a short explanation for the current day. The preview and Explore Your Digital Habits open the same switching route. The Dashboard derives the preview during its existing refresh and keeps its five bottom tabs.

## 12. Personalised insights

The Dashboard offers up to two insight categories at once. It prioritises an evidenced switching connection, existing Behaviour Summary recommendations, and recorded comparisons or observations. The local insight service can reference elapsed use, app visits and average visit length, continuous use, night hours, busiest hours, quick reopens, repeated checking, brief visits, matched usage windows, and usable personal baseline measurements. Each insight includes a measurement and period, with expandable context, limitations, and a relevant destination. Optional actions describe practical ways to review existing activity. Pair insights describe recorded behaviour and ties in neutral language.

## 13. Profile editing and persistence

My Profile supports a trimmed display name up to 36 characters, an optional occupation up to 48 characters, and four built-in vector avatars. A blank name restores the generic greeting. Save updates the active app state after the native write succeeds. Cancel and back navigation offer to discard unsaved changes. Optional details can be reset without removing the display name. The Dashboard greeting incorporates the saved name immediately.

## 14. Settings functionality

Settings offers profile viewing and editing, avatar changes through My Profile, optional-detail reset, compact or written durations, and a seconds toggle. Display preferences apply to Dashboard readings and switch-gap details. Usage Access status updates through the existing permission lifecycle and the link opens Android’s Usage Access settings. Settings also includes metric help, the installed app version, and a route to the existing Privacy tab with real local history controls.

## 15. Local storage

Private SharedPreferences in the existing Android settings module store profile and display keys. Writes update only those keys. The installed version comes from the Android build configuration. Phase 11.4 adds no tables, migrations, storage permissions, custom photo handling, external services, or dependencies.

## 16. Privacy and refresh safeguards

Usage Access protects switching data and Android metadata reads. Profile, Settings, and the Privacy tab remain reachable independently. Existing app-state and native permission/history events invalidate stale analytics. The Privacy tab explains the consequences and requires an explicit confirmation before calling the existing delete-through-cutoff operation, which excludes prior history from future reads. Profile and onboarding use independent keys. Content Intelligence remains hidden and disabled.

## 17. Performance

The dedicated screen reuses the serial focused refresh infrastructure and shared canonical range reader, with a 30-second foreground cadence and manual refresh. The Dashboard preview adds no polling loop. A bounded, generation-scoped metadata cache coalesces reads and hydrates visible apps in batches. The graph caps both nodes and edges, the layout is memoised, and reference counts are accumulated in a single pass over the eligible events. Pagination bounds mounted pair and history rows. The visuals use the installed SVG package and static geometry.

## 18. Automated verification

| Check | Result |
| --- | --- |
| TypeScript | Passed |
| Full Jest regression | 322 passing tests across 22 suites |
| Scoped ESLint | Passed |
| Git whitespace | Passed with the repository’s CRLF conventions |
| Offline Android Kotlin compile and unit tests | Passed. 57 native tests across 12 suites. |

Coverage includes directional reconciliation, coverage gaps, false adjacency prevention, clipping, duplicate and invalid visits, overlap, zero versus unavailable, tie ordering, selected-pair and node interactions, map subsets, real metadata paths and fallbacks, periods, refresh and permission/history invalidation, evidence selection, local profile persistence through a fresh React app mount, duration preferences, and explicit deletion confirmation.

## 19. Known limitations

The app requires an updated Android debug or release build for the new local preference methods. Some packages can lack an icon or an installed label. The map shows a bounded subset and the ranked list supplies the rest. Android tracking gaps and visit eligibility limit which transitions can be measured. Physical-device readability, accessibility, and low-memory performance are still pending. This report includes no device screenshots.

## 20. Android 11 physical-device verification

- [ ] Open the Dashboard and compare its switching preview with Today on the dedicated screen. Verify real app icons and unavailable-icon fallbacks.
- [ ] Test the map with one pair and with several frequent pairs. Tap nodes, paths and count chips, and reset the selection. Check labels, thickness, highlights and off-map pairs.
- [ ] Compare directional counts with the pair total and confirm ranked counts sum to the overall count across all pages. Review quick switches, individual app details, recent history, tied peaks and the hourly and daily charts.
- [ ] Switch among Today, Week and Month, then refresh and background/resume. Check that valid selections remain and that missing measurements are distinct from zero.
- [ ] Review insight measurements and periods. Follow the offered navigation and verify the destinations.
- [ ] Edit a profile with a long name and an optional occupation. Verify cancel, save, reset, avatar selection, restart persistence, and the personalised or generic greeting.
- [ ] Toggle both duration settings. Verify the Dashboard and switching details update. Check the installed version and help sheets.
- [ ] Revoke and restore Usage Access manually on a test device. Check that Profile and Settings are reachable and that protected views clear while access is unavailable. Verify history deletion and cutoff only on a disposable test profile.
- [ ] Check back navigation from settings, the map and the profile, narrow-screen chart scrolling, enlarged text, TalkBack, and low-memory responsiveness.

## 21. Readiness for Phase 11.5

The implemented switching, insight, profile, and settings interfaces provide the state and navigation for Phase 11.5. The device checklist covers the visual, accessibility, and performance checks still needed before release.
