# Phase 11.5.2 implementation report

December 14, 2026

## What changed

The previous interactive map showed up to four apps and six pairs on narrow screens, or up to six apps and eight pairs on wider screens. Those limits applied to the compact layout. The underlying analytics and ranked list already retained the full set of eligible pairs.

**Top Connections** continues to show the compact map, with real app icons, weighted lines, selectable nodes and connections, and the existing charts and rankings. **All Connections** gives each eligible package and observed pair a place in the graph, with complete-period totals displayed alongside the map and list subset. Today, Week and Month use their actual snapshot date ranges. A selected app stays selected when its package is present in the new period. Selections absent from the new period clear.

| Feature | Behaviour |
| --- | --- |
| Map navigation | Drag and pinch use the React Native responder and animated transforms. Zoom controls, Fit Map and Reset View are available inline and in the explorer. Fit frames the current subset. Reset restores the original full-graph camera. |
| Full-screen explorer | Opens in a safe-area modal that shares the current observation period, selection, filters and camera. Closing or using Android back returns to the switching screen. Opening it adds no native usage-range read. |
| App search | Matches display names case-insensitively across the complete graph. Results show package names to disambiguate duplicate labels. Selecting a result frames the app and reveals its connections, clearing conflicting filters with a message. |
| Filters and focus | Quick Switches uses measured quick directions. Incoming and Outgoing require an explicit app and use its measured direction. A minimum count applies to the displayed measurement. Focus on App isolates the immediate network. Selecting an app without isolation highlights its neighbours and dims the rest. |
| App and pair details | App details show incoming, outgoing, incident, quick and neighbour counts plus leading origins and destinations. Pair details show both icons and names, directions, recorded total, quick count, period share, average gap, busiest hour and the existing historical evidence. |
| Complete connections list | Six rows per page, sortable by total, quick counts or app name. It uses the graph’s app and measurement filters and includes weak or unlabelled pairs. Activating a row highlights the line and returns to the map. |
| Accessibility and appearance | Accessible node and edge descriptions, button selection states and numeric direction counts supplement the graphics. Search and list rows remain usable with system text scaling. Colours use the existing theme resolver. The map uses no continuous motion. |

## Architecture and measured evidence

The explorer indexes the result of `buildSwitchingAnalytics` from the current authorised range snapshot. Its graph reuses canonical package pairs and their existing event, hourly and daily evidence. The reducer now keeps forward and reverse quick counts alongside the existing directional counts. It still uses the existing completed-visit eligibility, observed gaps, clipping, duplicate and overlap safeguards. For an observed pair, the sum of its directions equals its total. The period total is the sum of pair totals, and each app’s incident count is its incoming count plus its outgoing count. All pair shares use the full-period switch denominator.

Layout uses deterministic breadth-first component discovery with degree and package tie-breaks, serpentine grids, component spacing, and bounded Bézier bends. Count-only updates reuse geometry. Radius and line width use bounded square-root scaling. The renderer groups comparable edges into SVG paths, culls around the viewport, bounds the Android raster buffer and hides colliding labels at low zoom. The complete data stays available through search, focus, zoom and the paginated list. Full formulas, complexity and visual choices are in the [App Switching Map methodology](APP-SWITCHING-MAP-METHODOLOGY.md).

All computation and metadata lookup run locally. The explorer uses the existing app metadata cache in native batches of up to 32 packages. Permission, history and snapshot invalidations remove the visible graph and close its modal. Stale native range or metadata responses cannot restore protected results. Permission restoration refreshes the authorised snapshot.

The Dashboard keeps its compact Today preview and existing route. The Recommendation Engine still reads the same eligible transition evidence and pair denominator. Its 80 personalised entries, 82 detectors, six general tips, reference registry, eligibility and ranking were preserved. The Personal Insights and Dashboard regressions passed.

## Files

| Status | Files |
| --- | --- |
| Added explorer and viewport | `src/screens/switching/AllConnectionsExplorer.tsx` and `src/screens/switching/ConnectionCanvas.tsx` |
| Added graph projection and layout | `src/screens/switching/connectionGraph.ts` and `src/screens/switching/graphLayout.ts` |
| Updated screen and shared visuals | `src/screens/switching/SwitchingScreen.tsx` and `src/screens/switching/SwitchingVisuals.tsx` |
| Updated authorised data and metadata | `src/hooks/useSwitchingAnalytics.ts`, `src/services/behaviour/switchingAnalytics.ts`, `src/services/usage/usageMetadata.ts` and `src/services/usage/usageRangeService.ts` |
| Added tests | `__tests__/behaviour/switchingGraph.test.ts` and `__tests__/behaviour/SwitchingExplorer.test.tsx` |
| Added documentation | `APP-SWITCHING-MAP-METHODOLOGY.md` and this report |

## Synthetic benchmark

Windows 11 build 22631, Intel Core Ultra 5 225H, approximately 15 GiB RAM, Node.js 26.13.1, Jest 29, run in-band. Medians are from 21 runs after warm-up. Each fixture used synthetic completed visits passed through the existing switching analytics. Timings start after aggregation and cover graph indexing and a fresh layout. Native SVG rendering, Android memory and gesture responsiveness were outside this measurement.

| Apps | Pairs | Fixture | Graph index | Layout |
| ---: | ---: | --- | ---: | ---: |
| 5 | 7 | Sparse | 0.005 ms | 0.016 ms |
| 20 | 40 | Four disconnected components | 0.015 ms | 0.076 ms |
| 50 | 97 | Skewed, with 901 transitions on the strongest pair | 0.030 ms | 0.134 ms |
| 100 | 4,950 | Complete graph | 1.004 ms | 6.462 ms |

## Validation and APK

| Check | Result |
| --- | --- |
| TypeScript | `tsc --noEmit` passed. |
| Switching graph and interaction | Passed as part of the full Jest run. Coverage includes all eligible pairs, directional reconciliation, layout stability, synthetic scaling, mode selection, package search, isolation, filters, minimum counts, full-screen back, zoom and pinch state, period changes, complete list selection, metadata batching and protected-data invalidation. |
| Full Jest regression | **26 suites and 356 tests passed.** Includes switching analytics, Dashboard preview, usage and behaviour analytics, recommendations, Personal Insights navigation, profile and settings, privacy, history deletion and permission restoration. React Native reported an existing SafeAreaView deprecation in onboarding. |
| Relevant ESLint and Git whitespace | Passed. ESLint used a zero-warning threshold for the affected code and tests. |
| Standalone Android release | Offline Gradle 9.4.1 assembly passed in 29 seconds using the established ARM configuration. The APK uses package `com.cognitiveguard`, version name `1.0`, version code `1`, and includes `arm64-v8a` and `armeabi-v7a`. |
| Android signature and bundle | Android Build Tools verified APK Signature Scheme v2 for Android 11 API 30. The signing certificate matches the previous evaluation APK. The 2,323,688-byte Hermes bundle contains the new explorer, search and complete-list code. |

[Standalone app-release.apk](android/app/build/outputs/apk/release/app-release.apk) · 37,415,148 bytes

- APK SHA-256 `adbc3afb02e4da15d3321f652ec719f6ee34ea5d513607caacc891ab24d8aa93`
- Development signing certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`

### Failed, skipped and deferred checks

- **Failed initial build attempts.** The default Windows Gradle wrapper pointed at an unwritable cache. Using the installed Gradle cache reached the release-lint dependency, but offline resolution could not find `com.android.tools.lint:lint-gradle:32.2.1`. The verified APK used the same release-lint exclusions documented for the previous phase.
- **Skipped.** Android release-lint tasks were excluded. Android native unit and instrumentation tests were outside this change because there were no native source changes.
- **Deferred.** On-device installation and physical interaction, frame pacing, memory and TalkBack testing were not performed. A connected SM-M022G reported Android API 30. Its installed app and local data were left intact. Dense graphs still present crossing lines where the list can be more precise than touch picking.

## Physical Android 11 checklist

1. Use the signed APK as an in-place update on a compatible test installation. Confirm launch offline without Metro and verify that previously collected non-test data remains available.
2. Compare Today on Dashboard, Top Connections and All Connections. Repeat for Week and Month in the switching screen. Verify observed zero, partial coverage and unavailable records separately.
3. Explore a one-pair graph, several disconnected components, a 20–50-app graph and a busy graph. Pan, pinch, combine both gestures, use zoom buttons, Fit Map and Reset View. Confirm a gesture never selects an item by accident and vertical scrolling works outside the canvas.
4. Search long names, duplicate names and known historical or uninstalled packages. Verify missing icon fallback, filtered search feedback, neighbour highlight and app details.
5. Check quick, incoming, outgoing, app focus and minimum filters against known transitions. Select a weak pair from a later list page and verify the map highlight, directional numbers, share and history.
6. Open and close the full-screen modal, including Android back. Verify correct period, safe-area layout, viewport and selection. Repeat with large text, TalkBack, animations disabled and Light, Dark and System appearances.
7. Revoke Usage Access while the map is visible, then restore it and check fresh data. Exercise history deletion only with disposable local test history. Verify data from old responses stays hidden.
8. Measure memory and frame pacing on the dense graph during repeated zoom, pan, modal entry and dismissal. Check memory again after leaving the screen.
