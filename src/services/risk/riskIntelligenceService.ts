import { NativeModules, Platform } from 'react-native';
import { formatLocalDate } from '../usage/usageHistoryService';
import {
  getUsageClockKey,
  getUsageRangeSnapshot,
  getUsageSnapshotGeneration,
  InvalidUsageRangeSnapshotError,
  StaleUsageSnapshotError,
} from '../usage/usageRangeService';
import { defaultRiskConfig, validateRiskConfig } from './riskConfig';
import type { RiskModelConfig } from './riskConfig';
import {
  assembleRiskEvidence,
  InvalidRiskEvidenceError,
  riskPeriodDates,
} from './riskEvidenceService';
import { assessRiskEvidence } from './riskScoringService';
import type { RiskAssessment } from './riskScoringService';
import { freezeRisk } from './riskTypes';
import type { DailyUsageTarget, RiskPeriod, RiskReason } from './riskTypes';
import {
  riskTargetChangePending,
  riskTargetGeneration,
} from './riskTargetService';
import type { UsageRangeSnapshot } from '../usage/usageRangeService';
import { isHistoryDate } from './riskCheckpoint';
import { historyRules } from './riskHistoryTypes';
import { getBaselineQuery } from '../behaviour/personalBaselineService';

export type RiskRequest = Readonly<{
  period: RiskPeriod;
  target?: DailyUsageTarget;
  config?: RiskModelConfig;
  /** Explicit scenario using the supplied target and the retained record set. */
  referenceDate?: string;
  includeRecommendationHistory?: boolean;
}>;
export type RiskReadFailure = Readonly<{
  status: 'stale' | 'unavailable';
  period: RiskPeriod;
  reasons: readonly RiskReason[];
}>;
export type RiskReadResult = RiskAssessment | RiskReadFailure;

function canonicalZone(timeZone: string): string {
  return Intl.DateTimeFormat(undefined, { timeZone }).resolvedOptions()
    .timeZone;
}

/**
 * One instance per assessment consumer. Call setRequest as selection, target or
 * model changes, and invalidate on disposal. A superseded read returns no evidence.
 */
export function createRiskIntelligenceService(initial: RiskRequest) {
  let revision = 0;
  let request: RiskRequest;
  function setRequest(next: RiskRequest) {
    const config = next.config ?? defaultRiskConfig;
    validateRiskConfig(config);
    request = {
      period: next.period,
      target: next.target && { ...next.target },
      config:
        config === defaultRiskConfig
          ? config
          : freezeRisk(JSON.parse(JSON.stringify(config)) as RiskModelConfig),
      referenceDate: next.referenceDate,
      includeRecommendationHistory: next.includeRecommendationHistory,
    };
    revision++;
  }

  async function assessWith<T>(
    derive: (raw: UsageRangeSnapshot, result: RiskAssessment) => T,
  ): Promise<{ assessment: RiskAssessment; derived: T } | RiskReadFailure> {
    const {
      period,
      target,
      config,
      referenceDate,
      includeRecommendationHistory,
    } = request;
    const expected = ++revision;
    const now = new Date();
    const clockKey = getUsageClockKey(now);
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const historyRevision = getUsageSnapshotGeneration();
    const targetGeneration = riskTargetGeneration();
    const today = formatLocalDate(now);
    const dates = riskPeriodDates(period, referenceDate ?? today);
    const expired = () =>
      revision !== expected ||
      getUsageClockKey() !== clockKey ||
      getUsageSnapshotGeneration() !== historyRevision ||
      riskTargetGeneration() !== targetGeneration ||
      riskTargetChangePending();
    const failure = (reason: RiskReason): RiskReadFailure => ({
      status: reason === 'STALE_ASSESSMENT' ? 'stale' : 'unavailable',
      period,
      reasons: [reason],
    });
    const native = NativeModules.DigitalReportModule;
    if (expired()) return failure('STALE_ASSESSMENT');
    if (
      referenceDate !== undefined &&
      (!isHistoryDate(referenceDate) ||
        period === 'today' ||
        referenceDate >= today ||
        (Date.parse(today) - Date.parse(referenceDate)) / 86_400_000 >=
          historyRules.retentionDates)
    )
      return failure('INCOMPATIBLE_HISTORY');
    if (Platform.OS !== 'android' || !native?.authorise || !native?.recheck)
      return failure('SOURCE_UNAVAILABLE');
    try {
      // The existing native permit is generation-bound to Usage Access and history.
      const permit: string = await native.authorise();
      if (expired()) return failure('STALE_ASSESSMENT');
      const earlierStart =
        dates.earlierStart ??
        (includeRecommendationHistory
          ? getBaselineQuery({
              startDate: dates.startDate,
              endDate: dates.endDate,
              scope: 'overall',
            }).startDate
          : dates.startDate);
      const raw = await getUsageRangeSnapshot(
        earlierStart,
        dates.endDate,
        true,
      );
      if (expired()) return failure('STALE_ASSESSMENT');
      if (!raw) return failure('SOURCE_UNAVAILABLE');
      if (
        raw.localDate !== today ||
        canonicalZone(raw.timeZoneId) !== canonicalZone(zone)
      )
        return failure('STALE_ASSESSMENT');
      const source = referenceDate
        ? retrospectiveSnapshot(raw, referenceDate)
        : raw;
      if (!source) return failure('INCOMPATIBLE_HISTORY');
      const evidence = assembleRiskEvidence(source, period, {
        permissionGeneration: permit,
        historyRevision,
        clockKey,
      });
      const result = assessRiskEvidence(evidence, target, config);
      const derived = derive(source, result);
      await native.recheck(permit);
      return expired()
        ? failure('STALE_ASSESSMENT')
        : { assessment: result, derived };
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (
        expired() ||
        error instanceof StaleUsageSnapshotError ||
        code === 'REPORT_CANCELLED'
      )
        return failure('STALE_ASSESSMENT');
      if (code === 'USAGE_ACCESS_REQUIRED' || code === 'USAGE_ACCESS_REVOKED')
        return failure('PERMISSION_UNAVAILABLE');
      return failure(
        error instanceof InvalidRiskEvidenceError ||
          error instanceof InvalidUsageRangeSnapshotError
          ? 'INVALID_EVIDENCE'
          : 'SOURCE_UNAVAILABLE',
      );
    }
  }

  setRequest(initial);
  return {
    setRequest,
    invalidate: () => {
      revision++;
    },
    assessWith,
    async assess(): Promise<RiskReadResult> {
      const response = await assessWith(() => undefined);
      return 'assessment' in response ? response.assessment : response;
    },
  };
}

function retrospectiveSnapshot(
  raw: UsageRangeSnapshot,
  date: string,
): UsageRangeSnapshot | null {
  const boundary = new Date(`${date}T00:00:00`).getTime();
  if (
    raw.rangeEndMs < boundary ||
    raw.collectionStartMs >= boundary ||
    (raw.provisional !== null && raw.provisional.startMs < boundary) ||
    raw.sessions.some(
      row => row.startTimestamp < boundary && row.endTimestamp > boundary,
    )
  )
    return null;
  return {
    ...raw,
    localDate: date,
    localDayStartMs: boundary,
    snapshotAtMs: boundary,
    rangeEndMs: boundary,
    comparisonThroughMs: Math.min(boundary, raw.comparisonThroughMs),
    observed: raw.observed
      .filter(window => window.startMs < boundary)
      .map(window => ({
        startMs: window.startMs,
        endMs: Math.min(window.endMs, boundary),
      })),
    sessions: raw.sessions.filter(row => row.endTimestamp <= boundary),
    records: raw.records?.filter(row => row.usageDate < date),
    provisional: null,
  };
}
