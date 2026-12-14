# Phase 11.3 — Interactive Analytics and Feature Discoverability

The premium Dashboard now lets people explore their local usage by hour or day, learn what a measurement means, and open the app’s existing analytics directly. It keeps the Phase 11.2 branding, botanical artwork, color palette, and five-tab navigation.

## 1. Files created and modified

| Area | Files |
| --- | --- |
| Created help and terminology | [MetricInfo.tsx](src/components/analytics/MetricInfo.tsx), [metricHelp.ts](src/components/analytics/metricHelp.ts) |
| Created discovery and app routing | [DashboardExplore.tsx](src/screens/dashboard/components/DashboardExplore.tsx), [usageDestinations.ts](src/navigation/usageDestinations.ts) |
| Updated Dashboard | [DashboardScreen.tsx](src/screens/dashboard/DashboardScreen.tsx), [DashboardTrend.tsx](src/screens/dashboard/components/DashboardTrend.tsx), [DashboardMetrics.tsx](src/screens/dashboard/components/DashboardMetrics.tsx), [DashboardDetails.tsx](src/screens/dashboard/components/DashboardDetails.tsx) |
| Updated routes and usage screens | [types.ts](src/navigation/types.ts), [UsageTestScreen.tsx](src/screens/usage/UsageTestScreen.tsx), [AppAnalyticsScreen.tsx](src/screens/usage/AppAnalyticsScreen.tsx), [SessionAnalyticsScreen.tsx](src/screens/usage/SessionAnalyticsScreen.tsx), [HourlyAnalyticsScreen.tsx](src/screens/usage/HourlyAnalyticsScreen.tsx), [NightTimeAnalyticsScreen.tsx](src/screens/usage/NightTimeAnalyticsScreen.tsx), [UsageHistoryAnalyticsScreen.tsx](src/screens/usage/UsageHistoryAnalyticsScreen.tsx) |
| Updated behaviour screens | [BehaviourIntelligenceScreen.tsx](src/screens/usage/BehaviourIntelligenceScreen.tsx), [BehaviourSummaryScreen.tsx](src/screens/usage/BehaviourSummaryScreen.tsx), [BehaviourOverview.tsx](src/screens/usage/behaviour/BehaviourOverview.tsx), [BehaviourPatterns.tsx](src/screens/usage/behaviour/BehaviourPatterns.tsx), [BehaviourTrendChart.tsx](src/screens/usage/behaviour/BehaviourTrendChart.tsx), [BehaviourInsights.tsx](src/screens/usage/behaviour/BehaviourInsights.tsx), [PersonalBaselineComparison.tsx](src/screens/usage/behaviour/PersonalBaselineComparison.tsx) |
| Updated tests | [DashboardScreen.test.tsx](__tests__/dashboard/DashboardScreen.test.tsx), [permissionNavigation.test.tsx](__tests__/permissions/permissionNavigation.test.tsx) |

## 2. User-friendly terminology

| Previous term | User-facing label |
| --- | --- |
| Screen Time | Time on Your Phone |
| App Sessions | App Visits |
| Rapid App Returns | Quick App Reopens |
| Repeated Checks | Repeated App Checking |
| Longest Stretch | Longest Usage Period |
| Fragmentation | Short Usage Patterns |
| Peak Usage | Busiest Hour |
| Observation Coverage | Tracking Coverage |
| Provisional Usage | Live Usage Estimate |
| Personal Baseline | Your Usual Usage |

The information buttons open a shared bottom sheet with the meaning, measurement, relevance, limits, and an example where useful. Thresholds come from the existing configuration. For example, a quick reopen occurs within five minutes of leaving the same app. Repeated checking also requires returning within two minutes and a short follow-up visit of five minutes or less.

The UI distinguishes elapsed phone use, app-attributed time, completed visit counts, and estimated active use. The Dashboard shows a count for quick reopens, while Your Digital Story explicitly labels its rate as a share. The terminology changes leave the existing metric identifiers and storage fields in place.

## 3. Interactive chart implementation

- **Day** shows the 24 local hours in today’s completed-use data. **Week** starts selected and shows the trailing seven dates. **Month** shows the trailing 30 dates. All three use the already-loaded Dashboard snapshot.
- Every displayed date or hour can be selected. The chart highlights the selection and shows its date or time window, recorded duration, and tracking status in a detail panel. Screen readers can reach individual readings and hear the selection and measurement count.
- Measured zero is plotted. Missing readings create gaps. Outlined bars or points show partial or ongoing periods. The Day view identifies hours with no elapsed measurement separately.
- The chart compares completed app use across equivalent tracked windows using the existing comparison service. Unavailable comparisons are hidden. A measured zero in the previous window uses the existing zero-baseline wording.
- Selecting a period or point is a local UI action. It uses no extra usage reads. The explicit completed-use label distinguishes the chart from the elapsed total in the hero.

## 4. Existing features exposed through the UI

| Explore group | Features |
| --- | --- |
| Apps and activity | Daily Activity, App Usage Analytics, Night-time Habits, Hourly Usage Patterns, Session Timeline, Usage Heatmap |
| Habits and patterns | Quick App Reopens, Repeated App Checking, App Switching, Short Usage Patterns, Continuous Usage Patterns, Behaviour Intelligence |
| History and comparisons | Personal Usage Comparisons, Usage History, Your Digital Story |

One group expands at a time. This section replaces the old quick-actions grid. App-specific features open the existing Usage list with a prompt to select an app. The selected package, icon, and date range go to the existing destination. Heatmap selection opens the existing heatmap at the top of Hourly Usage Patterns, and a behaviour shortcut brings its existing pattern to the top of the analysis.

The four pastel metric cards also open relevant views. Time on Your Phone opens Daily Activity. Night-time Usage and App Visits open the app selection flow. Quick App Reopens opens the focused behaviour pattern. Information buttons are separate actions.

## 5. Default periods

- App Usage Analytics opens on Today when there is no explicit period. Apps selected from a weekly or monthly history view retain that explicit context.
- Daily Activity and app selection start on Today. New Behaviour Intelligence entries also default to Today. Personal Usage Comparisons and the Dashboard’s Your Digital Story entry open with an explicit Week period because their historical context is useful.
- Detailed app screens use the period and dates passed by their entry point. App analytics, per-app history, and Behaviour Intelligence keep manual period choices in route state so refreshes and permission-gate remounts preserve them. The Dashboard chart keeps its period above the permission gate and starts a new Dashboard on Week.

## 6. Visual and performance improvements

The emerald hero now presents the elapsed figure with a short tracking or estimate notice. The chart carries the matched-comparison detail. Metric cards retain their pastel colors and responsive two-column layout on narrow phones. The Explore groups keep the default screen compact.

The Night-time Usage card includes a sparkline when at least two fully observed hours in a contiguous night window have completed-use data and at least one has activity. The other tiles use their measured totals. The existing snapshot lacks equivalent historical series for those tile metrics.

Chart rendering is bounded to 30 readings. It uses the existing SVG library and native scroll views. The Phase 11.1 permission gate, polling schedule, serialization, history invalidation, and data storage remain in use. Phase 11.3 adds no native code, tracking, dependencies, database writes, or continuous animations. Content Intelligence remains disabled and hidden.

## 7. Proposed offline PDF reporting architecture

**Report data.** In Phase 11.6, capture one permission-verified, immutable export model from the shared Dashboard snapshot. It should include the selected date range, timezone, generation time, elapsed and completed usage with their separate definitions, day-by-day tracking status, top apps, available matched comparisons, and evidence-supported insights for the stated scope. Carry missing measurements as null and label any live estimate. Export only the fields the template uses. Recheck Usage Access and history generation before publishing an export so a pending job can be discarded after revocation or history deletion.

**Rendering.** Use a small Kotlin bridge and a background worker to paginate a fixed report template with Android’s `PdfDocument` and `Canvas`. A compact table and vector chart can reuse the export model. The project already has a Kotlin native bridge and targets Android versions that support `PdfDocument`. The platform API covers drawing and serialization, so the basic template needs no PDF rendering dependency. [Android PdfDocument reference](https://developer.android.com/reference/android/graphics/pdf/PdfDocument)

**Save.** Use `ACTION_CREATE_DOCUMENT` with `application/pdf` and write to the user-selected content URI. Choosing a local destination keeps the save offline. Android’s picker grants access to the selected document, so the app needs no broad storage permission. [Android Storage Access Framework guide](https://developer.android.com/training/data-storage/shared/documents-files)

**Share.** Generate a temporary copy in a dedicated app-private cache directory. Expose only that directory through AndroidX `FileProvider` and present the Android Sharesheet with a temporary read grant. The React Android dependency chain already includes AndroidX Core through AppCompat. Clean up temporary reports after the sharing window and after failed or cancelled operations. [Android FileProvider reference](https://developer.android.com/reference/androidx/core/content/FileProvider)

**Estimate.** Three to five engineering days for one basic template, the typed export mapping, pagination, save and share, cancellation and cleanup, and Android 11 device checks. Complex report layouts and advanced customisation would need a separate estimate. This phase delivers the design; PDF generation and export controls are planned for Phase 11.6.

## 8. Automated test results

| Check | Result |
| --- | --- |
| TypeScript | `tsc --noEmit` passed |
| Full Jest regression | 311 tests passed across 20 suites |
| Scoped ESLint | Zero errors. Eleven existing inline-style warnings in the legacy usage screens. |
| Git whitespace | Passed with the repository’s CRLF conventions |

Tests cover terminology, the configured quick-reopen explanation, Day/Week/Month selection, zero and missing points, partial tracking, selection details, navigation from cards and Explore groups, use of a selected package for the heatmap, Today defaults, period persistence, permission revocation/restoration, and prior refresh behaviour.

## 9. Remaining limitations

- The interactive chart shows today’s hourly readings and fixed trailing date ranges. It does not drill down to hourly data for earlier dates.
- A selected app or period can have incomplete Android usage records. A pattern, comparison, or sparkline appears only when the corresponding data supports it.
- This phase’s layout, TalkBack behaviour, and performance under load still need physical-device verification.

## 10. Real-device verification checklist

- [ ] Open Dashboard on a narrow Android 11 phone. Check the compact hero, two-column metric cards, text at default and enlarged settings, and the five navigation labels.
- [ ] Confirm Week starts selected. Switch to Day and Month, select dates and hours, and verify the detail panel and matched comparison change to the correct window. Swipe Day and Month horizontally.
- [ ] Check a measured zero, a tracking gap, an ongoing hour, and a partial date. Verify the chart marks them distinctly.
- [ ] Tap the four metric cards and their info buttons. Confirm the information sheet and navigation work separately.
- [ ] Expand each Explore group, open its analytics, and select a real app for night-time activity, the timeline, and the heatmap. Confirm that choosing an app from history passes the selected weekly or monthly window.
- [ ] Change the period, refresh, background and reopen the app, and manually revoke and restore Usage Access on a test device. Verify protected data is hidden and the selected period is retained.
- [ ] With TalkBack, verify period selectors, individual readings, the updated detail announcement, app selection, and bottom-sheet dismissal.
