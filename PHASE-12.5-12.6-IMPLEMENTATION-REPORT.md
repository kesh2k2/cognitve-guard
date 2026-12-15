# Phase 12.5–12.6 implementation report

Implemented on `feature/risk-intelligence` from the clean Phase 12.2–12.4 commit `0b457d8`. The phase adds versioned aggregate checkpoint storage, a persistent optional target, recorded and retrospective history APIs, descriptive trend mathematics, contribution explanations and eligible actions from the existing recommendation engine. The existing PDBRI parameterization and application screens were preserved.

## Inventory

| Area | Files and responsibilities |
| --- | --- |
| History contract and storage | `riskHistoryTypes.ts`, `riskCheckpoint.ts`, `riskHistoryRepository.ts` define versioned risk rows, validation, paginated reads and guarded writes. |
| Target and assessment | `riskTargetService.ts` provides read, set and clear. `riskIntelligenceService.ts` reuses a single native range for assessment and synchronous evidence projection and supports explicit retrospective references. |
| Trends and explanation | `riskTrendService.ts` covers compatibility, changes, stable centered regression, contributions and persistence. `riskInsightExplanation.ts` derives text and ranks contribution points. |
| Integrated service | `riskInsightService.ts` coordinates the snapshot, target, persistence, history and actions. `riskActionService.ts` delegates to the existing recommendation engine, ranker, feedback and destinations. |
| Android | `CognitiveGuardDatabase.kt` adds schema 6 and a paging index. `RiskCheckpointRepository.kt` implements bounded checkpoint storage. `UsageStatsModule.kt`, `RiskCheckpointRequests.kt`, `DigitalReportModule.kt` and `UsageHistoryControlRepository.kt` enforce native context and transactional deletion. `AppSettingsModule.kt` and `RiskTargetPreferences.kt` persist the optional target in existing preferences. |
| Tests | `riskHistory.test.ts`, `riskInsightExplanation.test.ts` and `riskInsightLifecycle.test.ts` cover the TypeScript logic. `RiskCheckpointPolicyTest.kt` covers native policy. `scripts/test-risk-history-migration.py` exercises production SQL on a disposable SQLite database. |

## Implementation decisions and checks

- The additive 5 → 6 migration creates a derived table only. The disposable SQLite tests verified preservation of daily usage, completed sessions, observed coverage and history configuration, plus primary-key enforcement, indexed retention and transactional deletion rollback/commit.
- Risk checkpoints are stored on the same serial worker as usage history operations. A versioned payload validator rejects malformed or unsupported rows. The native write checks authorisation and the active generation before and after commit. Its post-commit failure path removes the stale insert or restores the previous row. Pending results also recheck the shared JavaScript invalidation generation. No credentials or raw sessions enter a checkpoint.
- Week and Month primary comparisons use separate, non-overlapping rolling periods. Historical checkpoints are demand-driven. The default history presentation is bounded to two indexed pages. Older eligible records remain accessible using the continuation cursor.
- An explicitly requested retrospective scenario can use a current target. The service never presents it as an authentic historical checkpoint. A straddling completed record or the original history cutoff can make reconstruction unavailable.
- Risk action candidates are filtered from existing detector outputs. Tests exercised a real night-pattern detector, verified completed-date action bounds, and exercised dismissal, deduplication and an empty detector result despite a high risk indicator. General guidance remains separate.
- The integrated workflow uses one mocked native range read for the assessment and recommendation evidence. History uses separate indexed database reads. No standalone background history job, app metadata read or new storage library was introduced. Device-level latency and memory were not benchmarked.

## Verification

- `npx.cmd tsc --noEmit` passed.
- `npm.cmd test -- --runInBand` passed **473 tests across 35 suites**, including 49 new tests. The existing React Native SafeAreaView deprecation warning appeared.
- ESLint with the existing configuration and `--max-warnings 0` passed on all new or modified TypeScript files.
- `python scripts/test-risk-history-migration.py` passed all three disposable SQLite checks.
- Gradle 9.4.1 ran `:app:compileDebugKotlin :app:testDebugUnitTest --offline --no-daemon --stacktrace` successfully. All **64 native tests across 14 suites** passed, including three new policy tests. The sandbox prevented the initial Gradle and Android cache paths. The successful run used a workspace-local copy of the existing Gradle distribution and workspace-local Gradle and Android user directories with existing dependencies. The Kotlin daemon could not access its default path and compilation succeeded with Gradle's in-process fallback. AGP reported existing obsolete variant API warnings.
- `git -c core.whitespace=cr-at-eol diff --check` passed, and each untracked deliverable passed an individual no-index whitespace check.

## Remaining integration

Phase 12.7 can connect the existing Risk tab to the integrated service, target methods, explanation payload and history cursor. Phase 12.8 can validate presentation and Android behaviour with real observation and timezone transitions. This implementation performs no application installation or real-device history deletion. A product-specific full reset is not exposed by the current application. Android’s existing app-storage reset covers both stores.
