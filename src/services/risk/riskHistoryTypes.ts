import type {
  AssessmentPeriod,
  RiskBand,
  RiskDomain,
  RiskIndicator,
  RiskReason,
} from './riskTypes';
import type { RiskTargetConfig } from './riskTargetService';

export const checkpointVersion = 1;
export const historyRules = Object.freeze({
  version: '1.0',
  retentionDates: 365,
  pageSize: 60,
  analysisPages: 2,
  minimumSamples: 3,
  stablePointsPerWeek: 1,
  minimumQuality: 70,
  maximumCoverageDifference: 0.2,
  maximumCohortFractionDifference: 0.2,
  primaryActions: 3,
});
export type CheckpointCursor = Readonly<{ referenceDate: string; id: string }>;
export type HistoricalReading = Readonly<{
  score: number | null;
  band: RiskBand | null;
  quality: number;
  coverage: number;
  dates: readonly string[];
  reasons: readonly RiskReason[];
  values: readonly (number | null)[];
}>;
export type HistoricalDomain = Readonly<{
  score: number | null;
  weight: number;
  contribution: number | null;
}>;
export type RiskCheckpoint = Readonly<{
  version: typeof checkpointVersion;
  id: string;
  period: AssessmentPeriod;
  referenceDate: string;
  referenceAtMs: number;
  startDate: string;
  endDate: string;
  dates: readonly string[];
  snapshotAtMs: number;
  timeZoneId: string;
  scopeStartMs: number;
  historyRevision: number;
  model: Readonly<{
    id: string;
    version: string;
    configuration: string;
    measurements: string;
  }>;
  target: RiskTargetConfig;
  origin: 'recorded' | 'retrospective-scenario';
  assessmentState: 'available' | 'unavailable' | 'no-observed-activity';
  score: number | null;
  band: RiskBand | null;
  quality: number;
  coverage: number;
  reasons: readonly RiskReason[];
  completedElapsedMs: number;
  indicators: Readonly<Record<RiskIndicator, HistoricalReading>>;
  domains: Readonly<Record<RiskDomain, HistoricalDomain>>;
}>;
export type StoredCheckpoint = RiskCheckpoint &
  Readonly<{
    origin: 'recorded';
    finalisation: 'current-mutable' | 'historical-recorded';
    createdAtMs: number;
    updatedAtMs: number;
  }>;

export type HistoryReason =
  | 'PERIOD_MISMATCH'
  | 'TIME_ZONE_MISMATCH'
  | 'MODEL_MISMATCH'
  | 'MEASUREMENT_MISMATCH'
  | 'TARGET_CHANGED'
  | 'HISTORY_SCOPE_CHANGED'
  | 'RETROSPECTIVE_SCENARIO'
  | 'OVERLAPPING_PERIODS'
  | 'INSUFFICIENT_QUALITY'
  | 'INCOMPARABLE_EXPOSURE'
  | 'SCORE_UNAVAILABLE'
  | 'INSUFFICIENT_HISTORY'
  | 'ZERO_PREVIOUS_SCORE'
  | 'INVALID_TIME_COORDINATES'
  | 'CONTRIBUTIONS_UNAVAILABLE';
