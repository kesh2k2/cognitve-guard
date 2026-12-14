# Phase 11.1 — Intelligent Dashboard Foundation

## 1. Existing architecture findings

- Navigation already opened the Dashboard bottom tab after onboarding. The tab previously rendered a placeholder. The dedicated Dashboard screen now uses that route.
- Usage Intelligence already provided a validated, coalesced native range snapshot. It contains completed app sessions, observation windows, provisional active usage, and daily records. Android combines recent usage events with saved SQLite sessions and coverage, with source tags for legacy daily aggregates.
- Session, hourly, night-time, and comparison services already provided reusable calculations. Behaviour Intelligence already provided reducers for continuous usage, rapid reopening, repeated checking, app switching, fragmentation, and personal baselines. Behaviour Summary already converted supported insights into actionable recommendations.
- `PermissionProvider` already rechecked Usage Access on app lifecycle changes and listened for Android permission and history events. `UsageAccessGate` provided the permission prompt and Android Settings action. `useFocusedUsageRefresh` already serialized refreshes and rejected responses from an inactive focus cycle.
- The Dashboard uses the app’s existing colors, typography, and spacing, with a scrollable summary, pull-to-refresh, and loading, permission, empty, and error states.

## 2. Files created and modified

| Change | Files |
| --- | --- |
| Created Dashboard data model and service | [dashboardTypes.ts](src/services/dashboard/dashboardTypes.ts), [dashboardService.ts](src/services/dashboard/dashboardService.ts) |
| Created Dashboard hook and screen | [useDashboard.ts](src/hooks/useDashboard.ts), [DashboardScreen.tsx](src/screens/dashboard/DashboardScreen.tsx) |
| Created automated tests | [dashboardService.test.ts](__tests__/dashboard/dashboardService.test.ts), [DashboardScreen.test.tsx](__tests__/dashboard/DashboardScreen.test.tsx) |
| Updated navigation and permission integration | [MainTabNavigator.tsx](src/navigation/MainTabNavigator.tsx), [PermissionProvider.tsx](src/services/permissions/PermissionProvider.tsx), [UsageAccessGate.tsx](src/screens/usage/UsageAccessGate.tsx) |
| Extended shared Usage Intelligence services | [usageSnapshotService.ts](src/services/usage/usageSnapshotService.ts), [usageRangeService.ts](src/services/usage/usageRangeService.ts), [sessionAnalyticsService.ts](src/services/usage/sessionAnalyticsService.ts), [nightTimeAnalyticsService.ts](src/services/usage/nightTimeAnalyticsService.ts) |
| Extended Behaviour Intelligence services | [behaviourIntelligenceService.ts](src/services/behaviour/behaviourIntelligenceService.ts), [personalBaselineService.ts](src/services/behaviour/personalBaselineService.ts) |
| Extended Android bridge | [UsageStatsModule.kt](android/app/src/main/java/com/cognitiveguard/UsageStatsModule.kt) |
| Created implementation report | [PHASE-11.1-IMPLEMENTATION-REPORT.md](PHASE-11.1-IMPLEMENTATION-REPORT.md) |

## 3. Dashboard data model and service architecture

`getUsageIntelligenceSnapshot()` supplies the primary data. The Dashboard requests today and the three comparison periods together and opts in to the underlying range data so additional reducers can work from the same read. The loader checks permission and clock context, resolves metadata for up to five ranked apps, and maps the result to the typed `DashboardData` model.

| Model area | Data exposed |
| --- | --- |
| Today | Elapsed screen time, elapsed completed time, completed and provisional app-attributed time, completed session count, average and longest session, top applications with shares, hourly distribution, peak hours, and night-time usage |
| Trends and comparisons | Daily points for today, the trailing 7 days, and the trailing 30 days. Matched previous-period statistics and coverage for each window. |
| Behaviour | Today and trailing-week patterns, including the longest continuous stretch, rapid returns, repeated checks, switching, fragmentation, existing insights, and recommendations. Personal baseline and completed-day comparisons. |
| Quality and state | Local date and timezone, measurement timestamp and freshness, observed duration, collection start, overlap and provisional flags, provenance, permission, loading, availability, and refresh errors |

Confirmed zero requires full observation of the elapsed day and zero elapsed use. Missing measurements are represented as `null`. Partial observation, provisional usage, and insufficient evidence each have explicit indicators. Hourly and night-time results carry their own coverage.

## 4. Data sources and calculation reuse

- Android usage events drive current completed and provisional use. SQLite supplies archived completed sessions, observation coverage, and available legacy daily aggregates.
- The shared snapshot calculates elapsed time by counting overlapping app activity once. App rankings and proportions use app-attributed time. Trends expose legacy aggregate duration alongside completed session duration so a legacy record cannot become a completed session count.
- The Dashboard runs the existing session, hourly, and night-time reducers on today’s completed visits. The existing Behaviour Intelligence reducers calculate patterns and use Behaviour Summary’s evidence and eligibility rules to select recommendations.
- Previous-period comparisons reuse the existing matched-observation windows. Zero or unavailable baselines yield a null percentage. Personal baseline comparisons reuse Behaviour Intelligence’s completed-day definitions and require full observation of the eligible days.
- App labels and icons come from Android’s existing Package Manager metadata lookup. The separate metadata call uses the existing native cache, is limited to five packages, and performs no usage scan.

## 5. Refresh and performance strategy

- Initial load, focus, return to the active app, and pull-to-refresh use `useFocusedUsageRefresh`. Automatic polling runs every 30 seconds while the Dashboard is focused and the app is active.
- Refreshes are serialized. Polls skip a running request, and repeated manual refreshes coalesce into one queued refresh. Shared snapshot reads with compatible ranges can reuse an in-flight native request.
- Permission and history revisions, the focus cycle, and the local clock context invalidate old responses. Date rollover and timezone changes refresh on the next focused poll or manual refresh. The loader checks that Android and JavaScript agree on the local day boundaries before publishing data.
- A silent refresh retains valid data, and a transient refresh failure shows a message with the last valid snapshot. A permission or history change clears the corresponding visible data.
- The Dashboard keeps metadata for the current top apps with a five-minute JavaScript cache lifetime. Usage storage continues to use the native worker’s existing write scheduling.

## 6. Privacy and permission safeguards

- The existing Usage Access gate controls rendering, and Android guards both usage reads and metadata reads. A native permission denial or revocation rejects the Dashboard result.
- Permission rechecks hide protected data while access is uncertain. A fresh load after restoration replaces any earlier snapshot. Native history-change events invalidate the Dashboard’s local view.
- Collection and processing stay on the device. The implementation uses Android usage events, existing SQLite usage history, and local app metadata. The SQLite schema and onboarding storage are preserved.
- Content Intelligence is hidden in the app and native content processing is disabled. The implementation adds no dependencies, external services, or future intelligence modules.

## 7. Automated test results

| Check | Result |
| --- | --- |
| TypeScript, `tsc --noEmit` | Passed |
| Jest, full suite | 301 tests passed across 20 suites, including 12 new Dashboard tests |
| Scoped ESLint, changed TypeScript files | Zero errors and one existing nested-component warning in `MainTabNavigator.tsx` |
| Android, `:app:compileDebugKotlin --offline` | Passed with the existing Gradle deprecation warnings |
| Git whitespace check with tracked CRLF conventions | Passed |

Dashboard tests cover usage and behaviour parity, historical aggregation, partial and missing coverage, confirmed zero, provisional use, comparison validity, app metadata, permission revocation and restoration, refresh concurrency, stale responses, midnight and timezone changes, history invalidation, and screen states.

## 8. Remaining limitations and known issues

- Physical-device behavior, Android 11 compatibility in practice, and performance on low-memory devices still need verification. Kotlin compilation and Jest validate the build and simulated lifecycle paths.
- Older Android builds without the metadata bridge can display usage with saved labels or package names. App icons require the updated Android build and metadata availability for the package.
- The Phase 11.1 screen shows a minimal subset of the model. Trends, detailed hourly distributions, personal baseline comparisons, and recommendations are available to the next UI phase.

## 9. Real-device verification checklist

- [ ] On Android 11 and a newer Android device, verify Dashboard is the first tab after onboarding and on relaunch.
- [ ] Compare elapsed screen time, completed session count, and most-used apps with Usage and Behaviour Intelligence for the same date. Check app labels and icons.
- [ ] Open an app, return to the Dashboard, and check that provisional and completed usage reconcile as Android closes the visit.
- [ ] Pull to refresh repeatedly. Switch tabs and background the app. Verify the Dashboard resumes with a fresh reading and only polls while focused and active.
- [ ] Revoke and restore Usage Access manually in Android Settings. Verify protected data is hidden during revocation and freshly loaded after restoration.
- [ ] Verify the view after midnight and after a timezone change. Confirm that prior-day or prior-timezone results do not reappear.
- [ ] On a disposable test profile, exercise a history-control change and a history deletion. Verify stale data disappears, partial and missing data stay distinct, and confirmed zero appears only with full observation.
- [ ] Review foreground responsiveness and memory on a low-memory device with a populated usage history.

## 10. Readiness for Phase 11.2 — Premium Dashboard UI Design

The existing home route, typed Dashboard contract, and refresh hook are ready for Phase 11.2 development. The premium UI can use the exposed durations, trends, comparisons, insights, and quality states directly. Use the device checklist for release verification. This delivery covers Phase 11.1.
