# Phase 12.7 implementation report

## Delivery

The existing Risk tab on `feature/risk-intelligence` now opens the Risk Intelligence Dashboard. The screen defaults to Week and supports descriptive Today and completed-date Month assessments. It presents an animated composite gauge, six indicator cards, separate baseline deviation, an interactive domain contribution donut, checkpoint history, personalised insights, eligible recommendations, usage target editing, and evidence quality and methodology panels.

The existing five tabs and route contracts are retained. The Risk header links to the existing Appearance screen. Recommendation evidence opens the established analytics destinations. The test and production scrolling source sets were preserved.

## Files

| File | Role |
| --- | --- |
| `src/screens/risk/RiskScreen.tsx` | Screen composition, existing navigation, permission gate, loading and recoverable errors |
| `src/screens/risk/useRiskDashboard.ts` | Scoped refresh, stale-result rejection, history pagination, target writes and date expiry |
| `src/screens/risk/RiskOverview.tsx` | Header, segmented period picker and animated gauge |
| `src/screens/risk/RiskIndicators.tsx` | Responsive indicator cards and interactive SVG contribution donut |
| `src/screens/risk/RiskHistory.tsx` | Selected-point history chart, comparison and trend information, recorded history, and a separate retrospective scenario panel |
| `src/screens/risk/RiskDetails.tsx` | Target editor, evidence quality, individual measurements and methodology |
| `src/screens/risk/RiskActions.tsx` | Existing recommendation presentation, feedback, navigation and evidence-grounded insights |
| `src/screens/risk/RiskUi.tsx`, `riskPresentation.ts` | Theme-aware presentation components, visual animation, formatting and chart layout |
| `__tests__/risk/RiskScreen.test.tsx` | Risk UI, appearance, lifecycle and navigation integration tests |

Existing files modified are `MainTabNavigator.tsx`, `riskInsightService.ts`, `riskActionService.ts`, `riskInsightExplanation.ts`, and `riskTrendService.ts`. Service changes expose the already evaluated recommendation candidates and the exact recorded series used by the trend calculation. The explanation contract accepts the existing immutable payload. These presentation-oriented changes do not alter the model, measurement definitions, classifications, eligibility gates, compatibility rules, thresholds, weights, target revision mechanism, ranking or trend calculations.

## Data and privacy

A focused screen requests one protected assessment through the existing Risk Insight Service. The resulting snapshot supplies the gauge, indicators, contribution points, explanations and recommendation evidence. The history chart takes its plotted points from the existing compatible series. It spaces points by reference timestamp and separates segments when reference windows are missing. Overlapping or incompatible records appear in the separate descriptive list. Pagination uses the existing authorised checkpoint cursor. An explicit retrospective scenario uses its own request and presentation.

The screen uses `UsageAccessGate`, the permission and history revision events, and the authorised service request generation. Period changes, new requests, deletion, permission changes, focus loss and unmount reject stale publication. When a local date rolls over while the screen stays open, a one-shot expiry hides the assessment and offers a refresh. The expiry does not calculate a new assessment. Time-zone changes are picked up on the next lifecycle, render or refresh check. A successful target change refreshes the assessment and preserves previously recorded target identities. Recommendation feedback reranks the authorised candidate set in memory.

The scrolling isolation script and source inspection confirmed that the release hooks are no-ops, the diagnostic Activity is debug-only, window-content retrieval is disabled, the older content path is gated off, and the deferred production route and onboarding request remain gated. The new Risk screen uses Android Usage Access only, with the existing lifecycle. No native files, app permissions, package installation or APK replacement were needed for this phase.

## Appearance and interaction

Risk follows the **Dashboard theme** selected in the existing Appearance settings. It reuses `ThemeProvider`, the Dashboard theme area, persisted preferences, category colours, semantic tokens and system appearance detection. The same theme supplies the header, gauge, indicator surfaces, icons, contribution chart, history plot, text, evidence panels and modals. Appearance changes rerender presentation without reading or calculating new risk data.

Jest exercises all seven palettes in Light, Dark, System with a light OS scheme, and System with a dark OS scheme. It verifies live component styles and SVG token propagation, checks representative text contrast pairs, and verifies a single assessment request across all 28 combinations. Tests exercise the persisted Appearance update path through the existing preferences provider. Physical Android rendering and large-text layout remain Phase 12.8 work.

The gauge has a progressing arc and numerical counter. Indicator bars and the segmented selection animate independently. Existing motion utilities control staggered section entry and expanding details. Reduced motion uses static progress and removes motion from modals. Section entrances run on a new displayed period rather than restarting for every refresh.

The quality section exposes the composite's evidence quality alongside coverage and eligible dates, with individual sample adequacy and integrity details available on demand. Domain and indicator details retain explicit unavailable reasons. A valid zero composite stays distinct from an unavailable result, including when there is no contribution percentage distribution.

## Verification

- `npx.cmd tsc --noEmit` passed.
- `npm.cmd test -- --runInBand` passed **484 tests in 36 suites**, including 11 new Risk Dashboard tests. The existing SafeAreaView deprecation warning appeared.
- `npx.cmd eslint <new and modified TypeScript files> --max-warnings 0` passed.
- `python scripts/test-scroll-diagnostic-isolation.py` passed all three checks.
- `git -c core.whitespace=cr-at-eol diff --check` passed. New files were also checked individually with `git diff --no-index --check`.

## Phase 12.8

Physical testing remains pending for the Android 11 device, including GPU rendering and chart hit areas, large fonts and safe-area insets, lifecycles across device settings, and APK verification. The Phase 12.7 tests cover rendered component contracts and the existing service boundaries with synthetic data. Device performance and live rendering were not benchmarked.
