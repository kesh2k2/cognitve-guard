# Phase 12.7.2 Risk Intelligence functional repair

## Findings

Verified `feature/risk-intelligence`. The working tree already contained Phase 12.7 and an uncommitted Phase 12.7.2 repair. This pass reviewed that work from the event reducer through the gauge, added live Today progress and focus refresh, and reran the regressions. The supplied report and fixtures reproduce the coverage failure. On-device evidence from this revision remains pending.

**Week and Month are requesting assessments.** The default Week selection and subsequent selections set the insight request, read an authorised range snapshot, run the same evidence and scoring functions, and update the selected view. A successful snapshot read can contain an unavailable composite. The reported 96.3% aggregate observation with zero eligible dates means every selected completed date failed the full-window or provenance checks. Aggregate coverage weights elapsed time. Date eligibility requires every millisecond of that date to be observed and eligible session evidence. One gap on each date is sufficient to exclude every date regardless of the percentage. Legacy daily totals or a visit still in progress can also exclude a date. The supplied aggregate cannot tell which condition excluded each physical-device date. A fresh ADB check was blocked by a client/server version mismatch.

**Today now uses measured screen time and refreshes on return.** Today has always been descriptive under PDBRI. The in-progress repair displayed only completed time against the daily target, leaving a session in progress out of the gauge even when its elapsed time was known. The gauge now counts the union of completed and ongoing intervals inside today's local bounds. The screen also previously cached the successful assessment by period, usage revision, clock and refresh count. Leaving and reopening Risk on the same day could reuse the same reading as time accumulated. Returning to Risk now requests a fresh authorised reading for the selected period, including on return from Appearance. Appearance updates while Risk is focused restyle the existing reading.

### Period selection and authorisation

| Selection | Displayed local range | Scoring range | Underlying read |
| --- | --- | --- | --- |
| Today | Current date through snapshot time | Descriptive only | Current date, with earlier data requested when the recommendation engine needs a baseline |
| Week | Seven rolling dates ending today | Up to six completed dates from `today − 6` through `today − 1` | Starts `today − 13` for the matched historical window |
| Month | Thirty rolling dates ending today | Up to 29 completed dates from `today − 29` through `today − 1` | Starts `today − 59` for the matched historical window |

Local midnight boundaries follow calendar dates and can span 23 or 25 hours. The insight service captures the period, reads the saved target, authorises one source snapshot, and publishes after rechecking the permit, scope, target identity and generation. Rules for sharing an in-flight native read allow a wider range of the same revision to satisfy the request. Assessment, recommendations, and advanced displays project the currently selected period. The screen also rejects a result bearing another period. A stale or revoked response cannot replace the selected data. The existing local-midnight expiry and foreground permission invalidation remain in use. Fixed duplicate sibling keys in Advanced Risk Analysis that could confuse reconciliation when the rendered result changed.

### Native coverage and measurement corrections

1. `UsageStatsModule` reads Android UsageStats event metadata through `SessionTrackingEngine`. The reducer tracks independent screen and keyguard state, closes visits on observed boundaries, and retains any unsettled visit separately. A known screen-off or locked state supplies observed inactivity. Missing initial state, an interactive and unlocked interval with no established foreground state, or loss of state at a shutdown, startup, or out-of-order stream remains unknown. A foreground gap can occur near unlock when the screen and keyguard allow usage before the first reliable foreground event. An initial missing event history and observed zero use are distinct test cases. Android keeps queryable events for only a few days, and Android 11 can return no event stream before the Android user is unlocked after boot. Ordinary lock-screen periods are a separate state the event reducer can observe. [Android UsageStatsManager](https://developer.android.com/reference/android/app/usage/UsageStatsManager#queryEvents(long,long))
2. Recovery requests material for roughly the most recent week, with the preceding day supplying context and the collection cutoff limiting persistence. Routine scans also now read a preceding context date. Before the fix, these scans began at the first archive date and could lose a screen-off or lock event just before it. The context date can restore known inactivity through midnight without extending the saved date range. Process termination does not itself prove device inactivity. Restarting the app can recover retained events and use existing SQLite observations. Recovery cannot recreate events Android discarded, and a device reboot resets inferred foreground state.
3. SQLite saves completed intervals and certified observation windows transactionally. Exact adjacent and overlapping coverage intervals merge. Real gaps remain. Where a scan cannot reproduce a saved interval or a candidate conflicts with saved data, the newly certified coverage excludes the affected span. The range bridge combines archived coverage with live scan coverage using the same carry-in ownership boundary as completed sessions. Cutoff clipping and the existing completed-session provenance are retained.
4. The bridge previously clipped the provisional visit at today's midnight even in a wider query. The archived part could therefore lack the provisional exclusion, and the comparison watermark could extend past the unsettled start. The bridge now supplies the provisional interval clipped to the requested range and collection cutoff, withholds historical completed-observation certification over its unsettled part, and uses its original start as the comparison watermark. Today's part still contributes to live observation and is displayed separately. A retrospective checkpoint scenario cannot treat an unsettled record before its reference boundary as completed. Range consumers share the corrected measurement through the existing bridge.
5. Exact duplicates are removed before measurement. Completed durations use elapsed unions and date clipping. Pattern reducers operate on contiguous eligible runs and exclude boundary-clipped visits from visit ratios. Unknown intervals do not connect runs. Overlap stays measurable as elapsed union where supported but suppresses affected pattern scores. Night overlap is checked within its own segments. Legacy aggregate-only contributions do not establish visits. Time-zone disagreement between Android and JavaScript expires the read. Local-date history compatibility and differing elapsed lengths across daylight-saving changes are checked before matched comparison.

### Per-date diagnostics

In **Advanced Risk Analysis → View evidence details**, each selected date shows eligibility, observed and expected milliseconds, gap count and duration, session source types, and exclusion reasons. The panel also shows the cutoff, local zone, eligible dates, and aggregate record-integrity counts. Indicator details show effective dates, observation coverage, samples, formulas and unavailability reasons. These views use aggregates from the authorised snapshot.

| Reproduced date group | Observed / expected per date | Unknown | Scoring outcome |
| --- | --- | --- | --- |
| Every completed date in the 96.3% Week and Month fixtures | 83,203,200 / 86,400,000 ms | One daytime gap of 3,196,800 ms | All 6 Week or 29 Month dates excluded from the full-date cohort. All night windows remain individually eligible. |
| Every completed date in the full-observation fixtures | 86,400,000 / 86,400,000 ms | 0 ms | All 6 Week or 29 Month dates eligible. |
| Yesterday in the unsettled-midnight fixture | 86,340,000 / 86,400,000 ms | One minute of unsettled usage | Yesterday is excluded. Its completed total is unavailable. The live portion of the visit appears separately within Today. |

### Independent indicator verification

`f(x,a,b)` scales linearly from 0 to 100 across `[a,b]` and clamps outside that interval. The positive Week and Month fixtures give each eligible date 24 short daytime visits with 15-second gaps, one 90-minute night visit, a 60-minute daily target, and a matched earlier date with 60 minutes of completed usage. The gap fixtures preserve the same sessions and put one unknown interval at midday on every completed date. Scores and quality are derived from the fixtures.

| Indicator | Inputs, formula and sample checks | Fully observed Week and Month result | 96.3% coverage with zero eligible completed dates |
| --- | --- | --- | --- |
| Usage Intensity | Mean daily elapsed union ÷ target → `f(ratio,1,2)`. Needs target and ≥3 Week or ≥7 Month dates for the indicator. | 126 min/day ÷ 60 min → **100**, quality 100 | No eligible full-date average, quality 0. Recorded completed time remains available descriptively. |
| Night-time Usage | `0.7 f(mean minutes,15,120) + 0.3 f(qualifying share,0,1)`. Windows span local 00:00–06:00 and 22:00–24:00. A qualifying night has ≥15 active minutes. ≥3 Week or ≥7 Month windows. | 90 min and 100% qualifying → **80**, quality 100 | **80**, quality 100. All nights are observed, but their dates differ from the full-date cohort. |
| App Switching | `0.6 f(switches/active hour,5,30) + 0.4 f(quick share,0.2,0.8)`. ≥10 transitions, ≥10 switches and ≥60 active min. | 23 switches per 126 min, all quick → **54.29**, quality 100 | No full-date pattern runs or eligible transition denominator, quality 0. Switches inside observed runs remain descriptive. |
| Repeated Checking | `0.6 f(checks/active hour,2,15) + 0.4 f(checks/visits,0.1,0.6)`. ≥5 eligible returns, ≥20 visits and ≥60 active min. | 22 checks per 126 min and 25 visits → **79.12**, quality 100 | No full-date return or visit denominator, quality 0. |
| Continuous Usage | `0.6 f(longest active block min,30,120) + 0.4 f(extended active share,0.1,0.6)`. Requires at least one eligible session and the period's date minimum. | Longest 90 min, extended share 100% → **80**, quality 100 | No eligible full-date blocks, quality 0. |
| Fragmentation | `f(100 × brief visits / visits,30,85)`. ≥10 eligible visits. | 24 of 25 visits ≤5 minutes → **100**, quality 100 | No eligible full-date visits, quality 0. |
| Personal Baseline Deviation | `f(100 × (current − prior)/prior,10,100)`. ≥3 fully observed compatible date pairs and a positive prior total. | 126 vs 60 min/day in 6 or 29 pairs, +110% → **100**, quality 100 | No compatible fully observed pairs, quality 0. |

The positive fixtures produce `I = (54.285714 + 79.120879 + 100) / 3 ≈ 77.802198`. The four equal-weight domains then produce **84.450549 / 100 (High)**, displayed as **84.4**. Baseline deviation is independent. The gap fixtures leave the composite unavailable and produce no substitute score from the valid night measurement. The existing minimum relevant coverage is 70%. Each composite domain also needs at least LIMITED quality, the minimum of coverage, sample adequacy, and integrity. For normal-length dates, pattern coverage alone makes the effective composite requirement at least five fully observed Week dates and 21 fully observed Month dates. Sample targets and night-date agreement can impose additional limits. For example, Limited quality for switching requires at least 21 switches and 126 eligible active minutes even after the indicator minimums are reached. These limits are why a target and three Week dates can still be insufficient for the composite.

## Assessment alternatives

| Option | Full fixture | 96.3% fixture | Practical trade-off |
| --- | --- | --- | --- |
| A. Existing strict assessment | 84.4 High in Week and Month | Unavailable, night indicator available | Achievable with continuous, eligible history and all required patterns. A small recurring unknown interval can suppress every date. Extending recent event context helps only where records actually establish state. Month depends heavily on accumulated SQLite history. |
| B. Coverage-aware assessment | Reproduces the strict result with complete evidence | Candidate dates pass a proposed 95% per-date threshold, and all relevant fixture visits and nights fall outside the gaps | More representative coverage, with possible selection bias from time-of-day gaps and lost pattern boundaries. Requires a versioned methodology and validation across gap types. |
| C. Preliminary assessment | Complete assessment is available under existing rules | Preliminary evidence profile could show the observed night result and available descriptive measures | Immediately useful with sparse data. A preliminary profile communicates which indicators qualify. A single numeric preliminary composite remains undefined when domains are missing. |

I recommend evaluating B on authorised aggregate diagnostics before changing production scoring. Start a replay experiment with 95% known elapsed time per completed date and keep at least five Week or 21 Month dates for candidate composites. Keep the existing event minimums and sample-quality requirements. For U, bound each full civil date's usage between recorded completed usage and that usage plus unknown elapsed time. Use the same date denominator and suppress a point or band when the missing-time bounds materially change it. For S and C, use only fully observed visits and eligible event pairs within observed runs, with observed eligible visit-active hours and visit counts as denominators. For L, never join a block across unknown time. Treat the measured maximum as a lower bound and mark the exposure used by the extended-share denominator. F uses only fully observed eligible visits. Retain independent, fully observed night buckets initially and require the same dates across composite domains. Keep B on fully observed matched pairs during the initial experiment. Require at least 70% quality in every domain and use the weakest domain's quality for the composite. Retain a separate version and checkpoint compatibility identity for partial-date cohorts.

In the midday-gap fixture, U's lower bound is already above the upper normalization threshold, so the missing 53.28 minutes cannot change its normalized score. The eligible visits and night windows remain measurable by construction. Moving the same gaps to 04:00 leaves aggregate day coverage at 96.3% and preserves the recorded nightly minutes. It removes every eligible night window, so B's proposed night rule would still withhold the composite and C would have only descriptive night data. Gaps around wake, unlock, or fast app transitions can disproportionately remove active periods and inflate or depress rates and fractions. Validate the candidate rules with gaps over active visits, long carry-in sessions, missed transitions, and clustered missing dates before approving B. C can be evaluated as a separately labelled profile with explicit unavailable indicators and no redistribution of domain weights.

## Dashboard behaviour

- **Today** uses the existing semicircular animation and presents recorded screen time against the saved daily target. It includes observed ongoing time through the snapshot, labels that amount, and counts overlapping elapsed time once. It shows the target, remaining or exceeded duration, and the percentage at display precision. The visual fill stops at 100%. Partial observation is flagged, and unavailable evidence, verified zero and an unset target have distinct states. The action opens the existing target editor.
- **Week and Month** use the actual composite value as the animation target and present its existing classification and score out of 100. The card shows the selected completed period, eligible dates, and a contributor explanation or an eligible action. Unavailable assessments show observed descriptive results and adjacent readiness requirements. Users can open the detailed measurements from the existing Advanced Risk Analysis section.
- The compact header, shorter cards, and nearby target action use the existing palette and motion tokens. The readiness explanation appears when a Week or Month assessment is unavailable. Advanced Risk Analysis remains available in every period. Jest covers all seven palettes in Light, Dark and both System schemes, plus reduced-motion and animated arc targets. The existing large-font layout rules remain in use.

## Files modified for this phase

| Area | Files |
| --- | --- |
| Android range measurements | `android/app/src/main/java/com/cognitiveguard/UsageStatsModule.kt`, `UsageCoverageRanges.kt` |
| Risk assessment and display | `src/services/risk/riskEvidenceService.ts`, `riskIntelligenceService.ts`, `src/screens/risk/RiskOverview.tsx`, `RiskScreen.tsx`, `RiskDetails.tsx`, `RiskIndicators.tsx`, `riskPresentation.ts`, `useRiskDashboard.ts` |
| Regression tests | `__tests__/risk/RiskScreen.test.tsx`, `riskEvidence.test.ts`, `riskIntelligence.test.ts`, `riskInsightLifecycle.test.ts`, `test-support/riskFixtures.ts`, `android/app/src/test/java/com/cognitiveguard/UsageCoverageRangesTest.kt`, `UsageEventReducerTest.kt` |
| Report | `PHASE-12.7.2-RISK-FUNCTIONAL-REPAIR-REPORT.md` |

This pass edited `riskEvidenceService.ts`, `RiskOverview.tsx`, `RiskScreen.tsx`, `useRiskDashboard.ts`, `RiskScreen.test.tsx`, `__tests__/usage/usageConsistency.test.ts`, and this report. The other Phase 12.7.2 changes listed above were already in the working tree.

## Verification

- `tsc --noEmit`, scoped ESLint with `--max-warnings 0`, and tracked and untracked Git whitespace checks passed. Full Jest passed **511 tests across 36 suites**, including pull-to-refresh from unavailable evidence to a real Week or Month result and to measured Today progress. The existing SafeAreaView deprecation warning appeared.
- Risk and Usage suites passed **166 tests across 12 suites** with `TZ=America/New_York`. The shared consistency fixture now constructs its dawn interval at local 05:45–06:15. Adding elapsed hours to midnight had placed the entire interval after 06:00 on the spring clock-change date.
- `:app:testDebugUnitTest --rerun` executed **77 tests across 15 suites**, including the shared coverage regressions and 11 isolated scrolling diagnostic tests. All passed. Gradle reused the up-to-date compiled inputs. The offline run used the workspace Gradle distribution and existing read-only dependency cache. Gradle emitted its existing deprecation warnings.
- `python scripts/test-risk-history-migration.py`, `python scripts/test-usage-database.py`, and `python scripts/test-scroll-diagnostic-isolation.py` passed three checks each. No SQLite schema change was needed.

## Manual Android 11 verification

Build into a separate app build directory from the repository root in PowerShell. The install command is a manual in-place update and requires the installed package and APK to have matching signing certificates.

```powershell
$riskReleaseInit = Join-Path $PWD 'test-results\phase-12.7.2-release.init.gradle'
New-Item -ItemType Directory -Force (Split-Path $riskReleaseInit) | Out-Null
@'
gradle.beforeProject { project ->
    if (project.path == ':app') {
        project.layout.buildDirectory.set(project.layout.projectDirectory.dir('build/phase-12.7.2'))
    }
}
'@ | Set-Content -Encoding ascii $riskReleaseInit
Push-Location android
try {
    .\gradlew.bat --init-script $riskReleaseInit :app:assembleRelease
    if ($LASTEXITCODE -ne 0) { throw 'Release build failed.' }
} finally {
    Pop-Location
}
$riskApk = Join-Path $PWD 'android\app\build\phase-12.7.2\outputs\apk\release\app-release.apk'
adb devices -l
adb install -r $riskApk
adb shell am start -n com.cognitiveguard/.MainActivity
```

Verify Today against app-attributed screen time for the same local snapshot, including any ongoing visit. Switch tabs and return, then pull to refresh. Observe an ongoing visit settling on a later refresh and confirm its elapsed time is counted once. Check that the arc saturates at 100% while the displayed percentage can exceed it. Check Week and Month in both directions and open Advanced Risk Analysis. If a score remains unavailable, capture only the eligible date count, aggregate gap sizes and counts, source categories, and indicator eligibility reasons visible in the app. Check screen-off and lock through midnight, app relaunch, and a reboot that spans observation. Validate large system fonts, reduced motion, and Light, Dark and System on the device. No app install, history deletion, or raw data export was performed during this repair.

Production retains PDBRI 1.0. A partial-date methodology or a numerical preliminary score requires explicit approval. A confirmed device-specific diagnosis requires the authorised per-date aggregate checks above. Phase 13 is gated on review of this repair and Phase 12.8 integration.
