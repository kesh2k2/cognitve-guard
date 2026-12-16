import { loadLocalPreferences } from '../preferences/localPreferences';
import {
  evaluateRiskActionEvidence,
  selectRiskActions,
} from './riskActionService';
import { createRiskCheckpoint } from './riskCheckpoint';
import { validateRiskConfig } from './riskConfig';
import { assessCoverageAwareRisk } from './riskCoverageAssessment';
import {
  advanceCheckpointGeneration,
  captureRiskLifecycle,
  readCheckpointPage,
  recheckRiskPermit,
  riskHistoryFailure,
  RiskHistoryError,
  writeRiskCheckpoint,
} from './riskHistoryRepository';
import { historyRules } from './riskHistoryTypes';
import type { CheckpointCursor, StoredCheckpoint } from './riskHistoryTypes';
import { explainRiskInsight } from './riskInsightExplanation';
import { createRiskIntelligenceService } from './riskIntelligenceService';
import type { RiskRequest } from './riskIntelligenceService';
import { readRiskTarget, riskTargetIdentity } from './riskTargetService';
import { analyseRiskHistory } from './riskTrendService';
import { freezeRisk } from './riskTypes';
import type { AssessmentPeriod, RiskReason } from './riskTypes';

export type RiskInsightRequest = Pick<RiskRequest, 'period' | 'config'>;

function copyRequest(request: RiskInsightRequest): RiskInsightRequest {
  if (!request.config) return { ...request };
  validateRiskConfig(request.config);
  const config = JSON.parse(
    JSON.stringify(request.config),
  ) as RiskInsightRequest['config'];
  return { period: request.period, config };
}

/** Demand-driven service for the future Risk view. A changed request invalidates pending work. */
export function createRiskInsightService(initial: RiskInsightRequest) {
  let request = copyRequest(initial);
  let expected = 0;
  const engine = createRiskIntelligenceService(initial);
  let pendingWrites = 0;
  function invalidate() {
    expected++;
    engine.invalidate();
    if (pendingWrites > 0) advanceCheckpointGeneration().catch(() => undefined);
  }
  return {
    setRequest(next: RiskInsightRequest) {
      const selected = copyRequest(next);
      invalidate();
      request = selected;
      engine.setRequest(selected);
    },
    invalidate,
    async refresh() {
      invalidate();
      const revision = expected;
      const selected = request;
      const checkLifecycle = captureRiskLifecycle();
      const assertCurrent = () => {
        checkLifecycle();
        if (revision !== expected)
          throw new RiskHistoryError('STALE_ASSESSMENT');
      };
      try {
        assertCurrent();
        const target = await readRiskTarget();
        assertCurrent();
        const generation =
          selected.period === 'today'
            ? null
            : await advanceCheckpointGeneration();
        assertCurrent();
        engine.setRequest({
          ...selected,
          target:
            target.durationMs === null
              ? undefined
              : { durationMs: target.durationMs },
          includeRecommendationHistory: true,
        });
        const result = await engine.assessWith((raw, strict) => ({
          actions: evaluateRiskActionEvidence(raw, strict),
          assessment:
            selected.period === 'today' || selected.config
              ? strict
              : assessCoverageAwareRisk(
                  raw,
                  strict,
                  strict.target.durationMs === null
                    ? undefined
                    : { durationMs: strict.target.durationMs },
                ),
        }));
        assertCurrent();
        if (!('assessment' in result)) return result;
        const {
          assessment: strict,
          derived: { assessment, actions: actionEvidence },
        } = result;
        const permit = strict.authorisation.permissionGeneration;
        // Only the original 1.0 assessment participates in the scalar history.
        const checkpoint = createRiskCheckpoint(strict, target);
        const records: StoredCheckpoint[] = [];
        let invalidRecords = 0;
        let cursor: CheckpointCursor | undefined;
        let write: Awaited<ReturnType<typeof writeRiskCheckpoint>> | null =
          null;
        let historyReason: RiskReason | null = null;

        if (checkpoint && generation !== null) {
          try {
            pendingWrites++;
            try {
              write = await writeRiskCheckpoint(permit, generation, checkpoint);
            } finally {
              pendingWrites--;
            }
            assertCurrent();
            for (let page = 0; page < historyRules.analysisPages; page++) {
              const batch = await readCheckpointPage(
                permit,
                checkpoint.period,
                cursor,
              );
              assertCurrent();
              records.push(...batch.records);
              invalidRecords += batch.invalidRecords;
              cursor = batch.next ?? undefined;
              if (!cursor) break;
            }
          } catch (error) {
            const reason = riskHistoryFailure(error);
            if (
              reason === 'PERMISSION_UNAVAILABLE' ||
              reason === 'STALE_ASSESSMENT'
            )
              throw error;
            historyReason = reason;
          }
        }
        const preferences = await loadLocalPreferences();
        const latestTarget = await readRiskTarget();
        if (latestTarget.identity !== target.identity)
          throw new RiskHistoryError('STALE_ASSESSMENT');
        const history =
          checkpoint && historyReason === null
            ? analyseRiskHistory(checkpoint, records)
            : null;
        const explanation = explainRiskInsight(
          assessment,
          assessment.coverageAware ? null : history,
        );
        const actions = selectRiskActions(
          actionEvidence,
          assessment,
          preferences.recommendationFeedback ?? {},
        );
        await recheckRiskPermit(permit);
        assertCurrent();
        return freezeRisk({
          status: 'available' as const,
          period: selected.period,
          assessment,
          target,
          checkpoint,
          write,
          history,
          historyPage: {
            invalidRecords,
            next: cursor ?? null,
            reason: historyReason,
          },
          explanation,
          actions,
          actionEvidence: actionEvidence && {
            candidates: actionEvidence.candidates,
            names: [...actionEvidence.names],
            qualityNote: actionEvidence.qualityNote,
          },
          source: {
            snapshotAtMs: assessment.snapshotAtMs,
            scopeStartMs: assessment.evidence.collectionStartMs,
            timeZoneId: assessment.timeZoneId,
            period: assessment.effectivePeriod,
          },
        });
      } catch (error) {
        const reason = riskHistoryFailure(error);
        return {
          status: reason === 'STALE_ASSESSMENT' ? 'stale' : 'unavailable',
          period: selected.period,
          reasons: [reason],
        } as const;
      }
    },
  };
}

/** Reads retained evidence at the original local midnight. Scenario results are never stored. */
export async function readRetrospectiveRiskScenario(
  period: AssessmentPeriod,
  referenceDate: string,
  options: { useCurrentTarget: boolean; config?: RiskRequest['config'] },
) {
  const assertCurrent = captureRiskLifecycle();
  try {
    assertCurrent();
    const target = options.useCurrentTarget
      ? await readRiskTarget()
      : {
          durationMs: null,
          revision: 0,
          identity: riskTargetIdentity(null, 0),
        };
    assertCurrent();
    const assessment = await createRiskIntelligenceService({
      period,
      referenceDate,
      config: options.config,
      target:
        target.durationMs === null
          ? undefined
          : { durationMs: target.durationMs },
    }).assess();
    assertCurrent();
    if (!('evidence' in assessment)) return assessment;
    const checkpoint = createRiskCheckpoint(
      assessment,
      target,
      'retrospective-scenario',
    );
    if (!checkpoint) throw new RiskHistoryError('INCOMPATIBLE_HISTORY');
    return freezeRisk({
      status: 'retrospective-scenario' as const,
      period,
      checkpoint,
      assessment,
      targetBasis: options.useCurrentTarget
        ? ('current-configuration' as const)
        : ('historical-target-unknown' as const),
      limitation:
        'The scenario uses retained evidence and the current local time-zone rules. It cannot establish the target or score that existed on the reference date.',
    });
  } catch (error) {
    const reason = riskHistoryFailure(error);
    return {
      status: reason === 'STALE_ASSESSMENT' ? 'stale' : 'unavailable',
      period,
      reasons: [reason],
    } as const;
  }
}
