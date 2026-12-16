# Phase 12 final completion report

## Delivered

The Risk tab on `feature/risk-intelligence` now uses PDBRI 1.1 for live Week and Month assessments. It shows the existing animated gauge and classification when the recorded activity index qualifies. The gauge labels limited-data assessments as **Recorded Activity Risk** and shows the number of completed dates assessed. Advanced Risk Analysis shows the possible score range and whether missing activity could change the risk level. An unavailable composite leaves independently eligible habit cards and existing recommendations visible. The personal baseline remains a separate indicator. The Today gauge continues to measure actual recorded progress against the daily screen-time target, including bounded ongoing use without double counting.

The dashboard retains its existing navigation, charts, seven palettes, Light, Dark and System modes, and target editing. A single authorised native snapshot supplies the current assessment, legacy checkpoint, and recommendations. The existing access, history generation, and stale-request checks guard publication. The PDBRI 1.1 assessment is temporary. The existing strict PDBRI 1.0 calculation continues to supply compatible checkpoints, history, and explicit retrospective scenarios. The history panel identifies that scope. No database or signing configuration changes were made.

## Final eligibility and interpretation

| Rule | Production value |
| --- | --- |
| Completed local date | At least 95% certified elapsed coverage and no contiguous unknown interval over 60 minutes |
| Local night bucket | At least 90% certified elapsed coverage and no contiguous unknown interval over 30 minutes within either 00:00–06:00 or 22:00–24:00 |
| Cohort | Use the same eligible completed dates across required domains. Calculate independent habit cards on their applicable cohorts when the composite is unavailable. |
| Samples and quality | Keep the existing indicator minimums, sample targets, and weakest-domain composite quality floor of 70/100. Coverage quality divides measured cohort exposure by applicable exposure over the selected completed period. |
| Composite | 25% each for Usage Intensity, Night-time Usage, Continuous Usage, and Interaction. Interaction is the equal-weight mean of Switching, Repeated Checking, and Fragmentation. Preserve existing normalization and classification boundaries. |

Certified observation intervals exclude unknown time. Visit-based measurements keep their original eligibility and never span a positive unknown gap. A partial recorded-activity index is a measurement of the retained observations. The advanced range is a conservative envelope over the assessed dates and can cross bands. It may exclude some completed dates. Missing or incompatible evidence can leave some indicators or the score unavailable. These thresholds support digital wellbeing awareness and have no clinical interpretation. The [PDBRI 1.1 methodology proposal](PDBRI-1.1-COVERAGE-AWARE-METHODOLOGY-PROPOSAL.md) documents the underlying formulas and replay assumptions.

## Files changed in this final pass

| Area | Files |
| --- | --- |
| Assessment and history | `src/services/risk/riskCoverageAssessment.ts`, `riskScoringService.ts`, `riskInsightService.ts`, `riskCheckpoint.ts` |
| Risk dashboard | `src/screens/risk/RiskOverview.tsx`, `RiskDetails.tsx`, `RiskHistory.tsx`, `riskPresentation.ts` |
| Focused regressions and existing replay | `__tests__/risk/RiskScreen.test.tsx`, `riskInsightLifecycle.test.ts`, `test-support/coverageAwareRiskEvaluation.ts` |
| Release record | `PHASE-12-FINAL-COMPLETION-REPORT.md` |

## Automated verification

- Full Jest passed **528 tests across 37 suites**, including Week and Month coverage-aware scores and classification, calculation on one authorised read, independent indicator availability, strict checkpoint isolation, limited-data labels and Advanced Risk Analysis, Today progress, period switching, theme compatibility, and the existing permission and history lifecycle checks. React Native emitted its existing SafeAreaView deprecation warning.
- Risk and Usage passed **183 tests across 13 suites** with `TZ=America/New_York`, including both daylight-saving transitions.
- Gradle reran **77 Android unit tests across 15 suites** with zero failures, errors, or skips.
- TypeScript compilation, scoped ESLint with `--max-warnings 0`, and tracked and untracked Git whitespace checks passed.
- SQLite history migration, usage database and scrolling-isolation scripts passed three checks each.

## Release APK

| Item | Result |
| --- | --- |
| Build | `:app:assembleRelease` succeeded in **3m 16s** with `:app:lintVitalRelease` completed. |
| APK | `D:/projects/cognitve-guard/android/app/build/phase-12-final/outputs/apk/release/app-release.apk` |
| Size | **37,675,024 bytes** |
| SHA-256 | `a8f2908514b03c1d4c2cbffc8df65a18d5d5e96e68e193b47b31b3ef36383b2f` |
| Package | `com.cognitiveguard`, version `1.0`, version code `1`, minimum API `24` |
| Native libraries | `armeabi-v7a` and `arm64-v8a` |
| Standalone bundle | APK archive verification passed. The archive contains the Hermes React Native bytecode with the PDBRI 1.1 changes and packaged Android resources. It can launch without Metro. |
| Signing | Release variant signed with the existing Android debug signing configuration. The signature verified for Android 11 (API 30) and the signer certificate matched the previous local working APK. |

The initial sandboxed build reached CMake and failed when Ninja launched the installed Android NDK `clang.exe` with `Permission denied`. The approved offline retry completed with release lint enabled and used a separate app build directory. The checksums of both previous local APKs remained unchanged. The APK signature comparison used local artifacts. The installed device certificate remains a manual check if Android rejects the update.

Manual installation and launch after review:

```powershell
adb install -r "D:\projects\cognitve-guard\android\app\build\phase-12-final\outputs\apk\release\app-release.apk"
adb shell am start -n com.cognitiveguard/.MainActivity
```

## Remaining manual device checks

On the Android 11 device, verify an in-place update with usage history and the existing target retained, then launch with Metro stopped. Confirm Today progress, Week and Month with enough and insufficient evidence, Advanced Risk Analysis, and the legacy history panel. Check Usage Access revoke and restore, navigation, and Light, Dark and System with a large font size. The updated APK has not been installed or physically verified in this pass.

Uncertainty checkpoints, mixed-version trends, deferred scrolling and short-form content intelligence, and later planning and alert workflows remain deferred. Phase 13 awaits review of the release APK.
