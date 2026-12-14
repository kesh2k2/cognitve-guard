# Phase 11.2 — Premium Dashboard UI Design

The Dashboard is the existing CognitiveGuard home tab. This phase gives it a native React Native layout backed by the Phase 11.1 snapshot and refresh hook. The supplied Android screenshots show the first implementation with real usage data. They informed the final adjustments to the hero gradient, comparison copy, and chart spacing.

## Files changed in Phase 11.2

| Area | Files |
| --- | --- |
| Dashboard screen and visual styles | [DashboardScreen.tsx](src/screens/dashboard/DashboardScreen.tsx), [dashboardTheme.ts](src/screens/dashboard/dashboardTheme.ts) |
| Dashboard components | [DashboardHeader.tsx](src/screens/dashboard/components/DashboardHeader.tsx), [DashboardArt.tsx](src/screens/dashboard/components/DashboardArt.tsx), [DashboardMetrics.tsx](src/screens/dashboard/components/DashboardMetrics.tsx), [DashboardPanel.tsx](src/screens/dashboard/components/DashboardPanel.tsx), [DashboardTrend.tsx](src/screens/dashboard/components/DashboardTrend.tsx), [DashboardDetails.tsx](src/screens/dashboard/components/DashboardDetails.tsx) |
| Shared icon and tab navigation | [LineIcon.tsx](src/components/icons/LineIcon.tsx), [MainTabNavigator.tsx](src/navigation/MainTabNavigator.tsx), [types.ts](src/navigation/types.ts) |
| Existing destination screens | [UsageTestScreen.tsx](src/screens/usage/UsageTestScreen.tsx), [BehaviourIntelligenceScreen.tsx](src/screens/usage/BehaviourIntelligenceScreen.tsx) |
| Tests | [DashboardScreen.test.tsx](__tests__/dashboard/DashboardScreen.test.tsx), [permissionNavigation.test.tsx](__tests__/permissions/permissionNavigation.test.tsx) |

## Visual components and data

| Component | What it displays |
| --- | --- |
| Branded header | CognitiveGuard shield-and-leaf mark, botanical details, a local time-based greeting, and today’s date |
| Emerald hero | Elapsed screen time, confirmed zero or insufficient data, a compact coverage and active-estimate notice, and yesterday’s comparison when matched completed app use supports it |
| Four pastel cards | Screen Time, Night Usage, App Sessions, and Rapid App Returns. Cards use two columns on narrow screens and four when width and text size permit. |
| Behaviour Overview | Average session duration, longest active stretch, repeated checks, and peak usage hours with tied peaks identified |
| Seven-day trend | Recorded completed app duration, including observed zero values. Missing days create gaps. Open markers and dashed segments indicate partial days. |
| Most-used Apps | The top three apps with local icons, recorded durations, and bars proportional to all app-attributed time. An app row opens App Analytics and View all opens the Usage tab. |
| Your Insight | The first evidence-supported recommendation from the existing Behaviour Summary. The preview opens Digital Summary when a recommendation is available. |
| Quick Actions and tab bar | Usage Analytics, Behaviour Intelligence, Digital Summary, and Usage History open existing routes. Five tabs use vector icons, a selected underline, and labels sized for narrow screens. |

The hero reports elapsed screen time. The trend and comparison are labelled as completed app use because they use a different measured quantity. The Dashboard keeps provisional use, incomplete observation, and insufficient evidence visible, and it withholds comparisons when the baseline or matched measurement is unavailable. It preserves pull-to-refresh, focused refresh, permission gating, and existing error recovery.

## Differences from the reference

- On a narrow phone, the metric and behaviour sections use two columns and the full Dashboard scrolls. The original reference shows four across. The horizontal app bars move below the app names on narrow screens so the duration and share fit.
- The date is displayed as an informational chip. The notification and profile icons in the reference have no corresponding Dashboard action. The fourth quick action opens Usage History, as requested.
- The reference’s per-metric percentage changes are illustrative. The Dashboard shows the supported matched comparison in the hero, and each tile shows its measured value and relevant status.
- The user-supplied Android screenshots showed a sharp edge in the gradient and a tall, wrapped comparison badge. The final gradient spans the whole rounded card, the status text shares one line where it fits, and the badge gives the comparison and the matched-coverage context separate lines. The trend has tighter spacing and a wider plot area.

## Validation

| Check | Result |
| --- | --- |
| TypeScript, `tsc --noEmit` | Passed |
| Jest, full regression suite | 307 tests passed across 20 suites |
| Dashboard and navigation tests | Coverage includes responsive reflow, actual local icons and counts, matched comparisons, chart gaps and confirmed zero, insight eligibility, quick-action routing, refresh, and permission revocation |
| Scoped ESLint | Zero errors and one existing inline-style warning in `UsageTestScreen.tsx` |
| Git whitespace check | Passed with the repository’s CRLF conventions |

## Performance and known limitations

- The screen uses the existing theme and SVG dependency. Gradients, foliage, and icons are small vectors. The trend renders at most seven points, and the app preview renders three icons. The UI uses standard native scrolling and contains no continuous animations.
- The existing Dashboard loader and focused refresh policy supply all data. Phase 11.2 adds no native code, queries, tracking, database changes, dependencies, or external services. Content Intelligence is hidden and its processing is disabled.
- Older builds can lack local app icon metadata. In that case the app row uses a letter fallback with the available app label or package name.
- The chart is a read-only preview. Advanced chart interaction, expanded personalised insights, and animations are scoped to later phases.
- The supplied device screenshots confirm the earlier layout rendered with actual values, a seven-day series, local icons, an evidence-based recommendation, and a visible Dashboard label. The final polish still needs a fresh physical-device visual check.

## Real-device verification

- [ ] Reload the installed debug build with the current JavaScript bundle and inspect the Dashboard on Android 11. Check the hero gradient across the left and right edges and inspect the status and comparison text on a narrow screen.
- [ ] Check default and enlarged system text. Verify the value, metric labels, date chip, and five tab labels remain readable.
- [ ] Scroll through the chart and app list. Confirm a measured zero is plotted, a missing date leaves a gap, and the app icons, durations, and shares agree with the Usage view.
- [ ] Tap an app, View all, and each quick action. Confirm the expected screen opens and the back stack returns to the intended tab.
- [ ] Verify pull-to-refresh, tab switching, and the return from Android Settings. On a test profile, check denied and restored Usage Access, partial coverage, and a history period with sparse records.
- [ ] Use TalkBack to check chart descriptions, data status, metric labels, and button announcements. Check scrolling on a low-memory Android 11 device with populated history.
