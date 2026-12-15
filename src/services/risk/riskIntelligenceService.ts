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

export type RiskRequest = Readonly<{
  period: RiskPeriod;
  target?: DailyUsageTarget;
  config?: RiskModelConfig;
}>;
export type RiskReadResult =
  | RiskAssessment
  | Readonly<{
      status: 'stale' | 'unavailable';
      period: RiskPeriod;
      reasons: readonly RiskReason[];
    }>;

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
    };
    revision++;
  }

  setRequest(initial);
  return {
    setRequest,
    invalidate: () => {
      revision++;
    },
    async assess(): Promise<RiskReadResult> {
      const { period, target, config } = request;
      const expected = ++revision;
      const now = new Date();
      const clockKey = getUsageClockKey(now);
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const historyRevision = getUsageSnapshotGeneration();
      const dates = riskPeriodDates(period, formatLocalDate(now));
      const expired = () =>
        revision !== expected ||
        getUsageClockKey() !== clockKey ||
        getUsageSnapshotGeneration() !== historyRevision;
      const failure = (reason: RiskReason): RiskReadResult => ({
        status: reason === 'STALE_ASSESSMENT' ? 'stale' : 'unavailable',
        period,
        reasons: [reason],
      });
      const native = NativeModules.DigitalReportModule;
      if (Platform.OS !== 'android' || !native?.authorise || !native?.recheck)
        return failure('SOURCE_UNAVAILABLE');
      try {
        // The existing native permit is generation-bound to Usage Access and history.
        const permit: string = await native.authorise();
        if (expired()) return failure('STALE_ASSESSMENT');
        const raw = await getUsageRangeSnapshot(
          dates.earlierStart ?? dates.startDate,
          dates.endDate,
          true,
        );
        if (expired()) return failure('STALE_ASSESSMENT');
        if (!raw) return failure('SOURCE_UNAVAILABLE');
        if (
          raw.localDate !== dates.endDate ||
          canonicalZone(raw.timeZoneId) !== canonicalZone(zone)
        )
          return failure('STALE_ASSESSMENT');
        const evidence = assembleRiskEvidence(raw, period, {
          permissionGeneration: permit,
          historyRevision,
          clockKey,
        });
        const result = assessRiskEvidence(evidence, target, config);
        await native.recheck(permit);
        return expired() ? failure('STALE_ASSESSMENT') : result;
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
    },
  };
}
