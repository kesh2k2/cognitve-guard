# Phase 12.2–12.4 implementation report

Implemented PDBRI v1.0 on `feature/risk-intelligence`, starting from a clean working tree at the Phase 11.6 merge. The local service implements all seven indicators, the four-domain composite, independent quality and eligibility, structured reasons, effective dates and contribution points. Behavioural Change is available independently of the composite.

## Architecture and file inventory

| File | Responsibility |
| --- | --- |
| `src/services/risk/riskTypes.ts`, `riskConfig.ts` | Public request types, identifiers, immutable defaults and model validation |
| `riskEvidenceService.ts`, `riskPatternEvidence.ts` | Completed-date and night cohorts, provenance, reducer inputs, matched historical evidence |
| `riskNormalisation.ts`, `riskIndicatorMeasurements.ts`, `riskIndicatorService.ts` | Bounded normalization, indicator formulas, observed metrics, contribution points and classifications |
| `riskQualityService.ts`, `riskScoringService.ts` | Observation and sample adequacy, four-domain eligibility, quality gate and composite |
| `riskExplanationService.ts`, `riskReferences.ts` | Reason descriptions, interpretation limits, reference metadata and links to candidate recommendation IDs |
| `riskIntelligenceService.ts` | Consumer-scoped authorisation, single range read and stale-result rejection |
| `src/services/usage/usageIntervals.ts`, `usageComparisonService.ts`, `usageRangeService.ts` | Sorted interval helpers, an opt-in elapsed-union projection on the existing matched-offset comparison, and explicit invalid-range-payload errors |
| `__tests__/risk/`, `test-support/riskFixtures.ts` | Mathematical, reconciliation, lifecycle and sensitivity tests with shared fixtures |
| `RISK-INTELLIGENCE-METHODOLOGY.md` | Model, measurement rules, research references and reproducible sensitivity results |

The implementation uses the existing range API and observation check, behaviour normalizer and completed-visit filter, continuous and fragmentation reducers, reopening and switching reducers, local-hour segmentation, and historical comparison. It reuses the native generation-bound permit already used by the reporting snapshot and the shared permission/history invalidation lifecycle. Candidate recommendation IDs reference the existing registry. They carry no claim of recommendation eligibility.

## Measurement decisions and reconciliation

- The prior personal baseline's attributed usage values are unsuitable for elapsed-union comparison. An opt-in mode reuses the matched date and observation alignment code with union inputs. Existing comparison callers retain their attributed values.
- Both the switching rate and quick-switch share use the same completed observation cohort. Switching eligibility requires the specified ten transitions and the sample table’s ten actual switches. Same-app transitions count toward the former alone.
- Fragmentation uses the exact brief-visit fraction before normalization and also exposes the existing rounded index. Split runs pool underlying counts. This preserves the measurement under uneven run sizes.
- A night bucket can remain usable when its daytime coverage is partial. An overlap confined to one night excludes that bucket and an overlap confined to daytime leaves the night measurement available. A mismatch with the effective daytime cohort suppresses the composite.
- A common synthetic snapshot reconciled elapsed usage, calendar-date night duration, eligible transitions, quick and total switches, repeated checks, eligible visits, Fragmentation Index, longest continuous active duration, extended active duration and matched historical values against existing analytics. Intentional differences arise with incomplete or excluded dates, cross-gap events, provisional records, and elapsed-union history when app-attributed durations overlap.
- The checked-out repository and local Git refs contained no Phase 12.1 proposed design or identifiable Phase 12.1 commit. A line-by-line comparison requires that document. The supplied Phase 12.2–12.4 specification establishes three explicit design choices recorded here for comparison: separate Behavioural Change, grouped interaction measures within four equal-weight domains, and quality-based score suppression without weight redistribution. The report attributes those choices to the supplied specification only.

## Sensitivity and performance

The synthetic analysis compared defaults with approximately ±20% normalization bounds and a 30/20/30/20 domain mix. The mixed-case score moved from 56.7 to 79.6 or 41.5 under the two threshold variants. The alternative domain mix produced 55.3. All seven elevated scenarios changed bands under at least one threshold variant. Missing-target and weak-evidence scenarios stayed unavailable. The methodology gives the complete scenario and indicator tables.

The mocked integration test observed one native range request for both selected and historical windows, followed by a native permit recheck. The adapter performs no app metadata reads, background polling or persistence. Results retain date-level aggregates instead of raw sessions. The behavioural reducers continue to sort their own input copies. Device-level runtime and memory benchmarks were outside this verification.

## Verification

- `npx.cmd tsc --noEmit` passed.
- `npm.cmd test -- --runInBand` passed all 424 tests in 32 suites. This includes the previous 369 tests in 28 suites and 55 new tests in four suites. Jest emitted the existing React Native SafeAreaView deprecation warning.
- `npx.cmd eslint src/services/risk src/services/usage/usageComparisonService.ts src/services/usage/usageRangeService.ts src/services/usage/usageIntervals.ts __tests__/risk test-support/riskFixtures.ts --ext .ts --max-warnings 0` passed.
- `git -c core.whitespace=cr-at-eol diff --check` passed. Each untracked deliverable was also checked individually with `git diff --no-index --check`.
- Sensitivity output was reproduced with `$env:PDBRI_SENSITIVITY='1'` and `npm.cmd test -- --runInBand __tests__/risk`.

## Remaining integration

Phase 12.5 can consume `createRiskIntelligenceService` and the result contracts. A future UI must update the request when its period, target or model changes and clear published assessments on permission/history invalidation. Goal management, assessment history, interventions and display integration remain future work. This phase uses an optional in-memory target because the current preferences schema has no compatible daily usage target. Android permit and bridge behaviour were inspected in source and tested with Jest mocks. No device-level run was performed.
