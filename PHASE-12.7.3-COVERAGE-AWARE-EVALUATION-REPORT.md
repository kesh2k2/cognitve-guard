# Phase 12.7.3 coverage-aware evaluation report

## Delivery

The [PDBRI 1.1 methodology proposal](PDBRI-1.1-COVERAGE-AWARE-METHODOLOGY-PROPOSAL.md) recommends a shadow replay with at least 95% daily coverage, a 60-minute maximum daily gap, and separate night gates of 90% coverage and a 30-minute maximum night gap. The proposal keeps the four domains, existing normalization and sample rules, common-cohort requirement and quality floor of 70. Week and Month still use PDBRI 1.0 in the app. The replay has no production import, publication, storage or recommendation path.

## Repository findings and technical corrections

Verified `feature/risk-intelligence` and reviewed the Phase 12.2–12.4, 12.5–12.6, 12.7 and 12.7.2 reports. The risk and history methodology documents govern the current score and persistence. The switching-map, recommendation and report definitions clarify where consumers share sessions and observation and where intentional denominators differ. The working tree already contained the earlier Phase 12 work. This pass built on those changes and left their files and history in place.

| Layer | Verified behaviour |
| --- | --- |
| Android event collection | `SessionTrackingEngine` reads `UsageStatsManager.queryEvents` and passes event metadata to `UsageEventReducer`. Until the reducer can establish screen, keyguard and foreground state, elapsed time can be unknown. A verified screen-off or locked interval supports known inactivity. A shutdown or restart clears inferred state. Android retains the event stream only for a limited period and on Android 11 the query can return null before first user unlock. [Android UsageStatsManager](https://developer.android.com/reference/android/app/usage/UsageStatsManager#queryEvents(long,long)) |
| Recovery and SQLite | `UsageStatsModule` reads context before the save boundary. `SessionRepository` merges certified coverage, reconciles completed-session inserts and excludes spans lost to conflicting or unverified evidence. Existing coverage can survive a short Android history. Recovery cannot reconstruct an event the OS discarded when no certified archive already covers it. Tests exercise context carry-in, archive conflicts, and a provisional visit across midnight. |
| Shared measurements | The native range reader and the permission and history generation guards remain the measurement source. Dashboard and reports can show descriptive completed, ongoing or legacy totals with their existing labels. Switching and checking use eligible complete visits. Risk uses elapsed union and excludes incompatible evidence. The replay intersects the same snapshot observation and session intervals, with zero changes to the coverage stored or supplied to other screens. |
| Current scoring and history | PDBRI 1.0 requires complete dates for day and pattern cohorts, tests night windows independently and requires one common cohort for the composite. `RiskCheckpoint` stores canonical configuration, measurement and target identities. `riskTrendService` already checks those identities, period, time zone, collection scope, overlap, exposure and quality. These checks are a base for 1.1, which needs a separate payload for interval results and stronger time-of-day compatibility for partial exposures. |

**Confirmed Today defect.** `unionUsageWindows` expects chronological input. The Today branch appended the provisional interval after completed windows even when it started earlier. For a completed record from 11:00–11:15 inside an ongoing interval from 10:00–12:00, the previous union could return 11:00–12:00. The branch now orders the inputs before merging, so the test reports 120 minutes once. The existing gauge and target wording are reused. The no-activity predicate now also verifies full observation explicitly on every completed date. Under the existing strict cohort this is redundant. It prevents a replay with zero recorded use on eligible partial dates from receiving a confirmed zero-use label.

**Device diagnosis remains bounded by the evidence.** The five rows establish actual unknown exposure and show why zero dates passed the 100% rule. They contain durations and counts, so they cannot establish where the gaps fell or attribute any share to event delivery, lost archive history or a particular reducer path. Native tests reproduce legitimate gaps at startup, unlock and unsettled boundaries. They also exercise exact coverage union and conflict handling. This phase found no reproducible issue in those paths that justified changing their coverage rules. The Today union defect affects screen-time duration, not the timestamps of the certified coverage windows.

## Replay implementation and results

The isolated evaluator uses synthetic snapshots and existing Phase 12 fixtures. It calls the existing risk normalizers, complete-visit and continuous-block reducers, quality calculation, and domain scorer. It adds exact daily and night gate diagnostics, exposure intersected with observed time, U and N bounds, ranges for a common completed cohort, and a clearly diagnostic observed-window index. The replay labels its output as 1.1 with the tested policy and definition identifiers alongside a separate 1.0 reference. It retains the full-date personal baseline. An independent test reuses the matched observed-offset comparator to demonstrate the effect of equal amounts of missing time at different hours. The replay demonstrates availability, changes in indicator scores, changes in provisional point bands, and uncertainty relative to the complete control. The detailed calculations and sensitivity tables are in the proposal.

The exact threshold sweep admitted **4, 4, 3, 1, 0 and 0** of the five supplied dates at 90%, 95%, 97%, 98%, 99% and 100%. In a synthetic replay matching the five disclosed totals and gap counts, the four daily-eligible dates were insufficient for the 70% composite exposure gate when the missing sixth date was withheld from the simulation. That result says nothing about what was observed on Dec 15. With fully observed synthetic data both periods reproduced the strict score of **84.450549**. With 96.3% observation after masking midday, the observed-window index stayed **84.450549** but the defensible common-cohort envelope widened to **55–95**. Moving those gaps to 04:00 withheld every candidate night. Masking active intervals changed the observed index to **72.1875**, from High to Elevated, with a range of **37.1875–95** and evidence quality of **95.83**. These results illustrate why the coverage gate alone cannot be used to display a definitive risk score.

### Files changed for this phase

| File | Change |
| --- | --- |
| `src/services/risk/riskEvidenceService.ts` | Order completed and provisional intervals before computing the live-inclusive Today elapsed union. |
| `src/services/risk/riskIndicatorMeasurements.ts` | Require fully observed dates before declaring observed zero activity. |
| `test-support/coverageAwareRiskEvaluation.ts` | Isolated coverage, uncertainty, quality and composite replay. |
| `__tests__/risk/coverageAwareRiskEvaluation.test.ts` | Regression, loss-mask, threshold, sample, integrity, matched baseline and clock-change tests. |
| `PDBRI-1.1-COVERAGE-AWARE-METHODOLOGY-PROPOSAL.md` | Reviewable rules, derivations, evidence, results and compatibility strategy. |
| `PHASE-12.7.3-COVERAGE-AWARE-EVALUATION-REPORT.md` | This implementation and verification record. |

## Verification

- Full Jest passed **524 tests across 37 suites**, including 13 tests in the new replay suite. The existing React Native SafeAreaView deprecation warning appeared.
- The Risk and Usage suites passed **179 tests across 13 suites** with `TZ=America/New_York`. The evaluator used 23- and 25-hour dates and 7- and 9-hour night exposures across the test transitions.
- `npx.cmd tsc --noEmit`, scoped ESLint with `--max-warnings 0`, and Git whitespace checks passed.
- Gradle ran `:app:testDebugUnitTest --rerun` offline with the workspace Gradle distribution and read-only dependency cache. **77 Android unit tests across 15 suites passed**. Existing Gradle deprecation warnings appeared.
- `python scripts/test-risk-history-migration.py`, `python scripts/test-usage-database.py` and `python scripts/test-scroll-diagnostic-isolation.py` passed three checks each.

To reproduce the optional numerical output in PowerShell:

```powershell
$env:PDBRI_EVALUATION_TABLE = '1'
npm.cmd test -- --runInBand __tests__/risk/coverageAwareRiskEvaluation.test.ts
Remove-Item Env:PDBRI_EVALUATION_TABLE
```

## Decisions for approval and physical-device verification

Approve the shadow policy, cohort and integrity gates, quality denominators and uncertainty scope before gathering comparable device diagnostics. Then approve an interval presentation and decide whether to persist interval checkpoints with separate retention and exposure compatibility. Enable no new production scoring until those decisions and real-device verification are complete. Phase 13 remains outside this phase.

1. On the existing Android 11 install, record the currently installed build and the Today, Week and Month display through the user-authorised Risk screen. Use an already configured target where possible. Record only exposure/quality aggregates and reasons. Treat the undisclosed Dec 15 diagnostic as missing until it is actually available. Stop the completed period at the start of the reference date.
2. Check that Today increases after a tracked visit and authorised refresh and that an ongoing visit settles without being counted twice. Check switching periods, returning to the tab, permission revoke/restore and a local date rollover. Compare equivalent elapsed-union measures across screens and account for differences between recorded, live and legacy app-attributed totals. A build containing this phase's patch is needed to verify the corrected Today edge case.
3. In a separately authorised local shadow run, record date length, known elapsed time, gap-count and largest-gap aggregates by day and night, integrity and sample counts, and eligible cohort sizes. Exercise screen-off through midnight, unlock, recent history recovery, and a normal reboot. Compare exact 90–100% threshold decisions and interval widths. Check a clock transition with a DST-capable setup as well as the device's normal zone.
4. Verify that target revisions and PDBRI 1.0 history still resolve and that partial or mixed-version checkpoints never enter existing scalar trends. Review the seven palettes and Light, Dark and System, large fonts and reduced motion if an approved uncertainty display is later built.

This phase used supplied Android 11 aggregates and local regressions. The updated code and proposal were not physically tested. No APK or user data was replaced and no commit, push or merge was performed.
