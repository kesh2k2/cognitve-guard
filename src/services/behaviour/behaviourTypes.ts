
/**
 * CognitiveGuard Digital Behaviour Intelligence Engine
 * (CDBIE)
 *
 * Shared data models for local behavioural analytics.
 *
 * All timestamps and durations are in milliseconds.
 * All percentages use a scale of 0 to 100.
 *
 * These models describe observed digital behaviour.
 * They do not represent medical diagnoses or
 * validated cognitive impairment assessments.
 */

import type {RecommendationResult} from '../recommendations/recommendationTypes';

export type BehaviourScope = 'overall' | 'application';

export type BehaviourDateRange = {
  startDate: string;
  endDate: string;
};

export type BehaviourQuery =
  BehaviourDateRange &
    (
      | {
          scope: 'overall';
          packageName?: never;
        }
      | {
          scope: 'application';
          packageName: string;
        }
    );

/**
 * A normalized completed application session.
 *
 * Original timestamps are preserved for analysing
 * visit boundaries and transitions.
 */
export type BehaviourSession = {
  id: string;
  packageName: string;
  usageDate: string;

  originalStartTimestamp: number;
  originalEndTimestamp: number;

  startTimestamp: number;
  endTimestamp: number;
  durationMs: number;

  isStartClipped: boolean;
  isEndClipped: boolean;
};

/**
 * Information about the available dataset.
 *
 * Recorded days do not necessarily represent
 * complete tracking coverage.
 */
export type BehaviourDataQuality = {
  rawSessionCount: number;
  validSessionCount: number;
  duplicateSessionCount: number;
  invalidSessionCount: number;
  overlappingSessionCount: number;
  clippedSessionCount: number;

  recordedDays: number;
  periodDays: number;

  hasRecordedSessions: boolean;
  hasOverlappingSessions: boolean;
};

/**
 * Shared dataset consumed by behaviour services.
 */
export type BehaviourDataset = {
  query: BehaviourQuery;

  rangeStartTimestamp: number;
  rangeEndExclusiveTimestamp: number;

  generatedAt: number;

  sessions: BehaviourSession[];
  quality: BehaviourDataQuality;
};

/**
 * Basic behavioural usage metrics.
 */
export type BehaviourSummary = {
  totalDurationMs: number;
  sessionCount: number;
  uniqueApplicationCount: number;

  averageSessionDurationMs: number;
  longestSessionDurationMs: number;

  recordedDays: number;
  periodDays: number;

  averageSessionsPerRecordedDay: number;

  hasRecordedSessions: boolean;
};

/**
 * Usage fragmentation metrics.
 *
 * Fragmentation index represents the percentage
 * of eligible visits classified as brief visits.
 */
export type FragmentationMetrics = {
  eligibleSessionCount: number;

  briefSessionCount: number;
  regularSessionCount: number;
  extendedSessionCount: number;
  longSessionCount: number;

  briefSessionPercentage: number;
  fragmentationIndex: number | null;

  sessionsPerUsageHour: number | null;

  averageSessionDurationMs: number;
  medianSessionDurationMs: number;

  hasSufficientData: boolean;
};

/**
 * A recorded return to the same application.
 */
export type ReopeningEvent = {
  packageName: string;

  previousSessionId: string;
  currentSessionId: string;

  previousEndTimestamp: number;
  currentStartTimestamp: number;

  gapMs: number;

  isRapidReturn: boolean;
  isRepeatedCheck: boolean;
};

/**
 * Rapid reopening and repeated checking metrics.
 */
export type RapidReopeningMetrics = {
  eligibleReturnCount: number;

  rapidReturnCount: number;
  repeatedCheckCount: number;

  rapidReturnPercentage: number | null;

  averageReturnGapMs: number | null;
  shortestReturnGapMs: number | null;

  events: ReopeningEvent[];

  hasSufficientData: boolean;
};

/**
 * An observed transition between two applications.
 */
export type AppSwitchEvent = {
  fromPackageName: string;
  toPackageName: string;

  fromSessionId: string;
  toSessionId: string;

  timestamp: number;
  gapMs: number;

  isRapidSwitch: boolean;
};

export type AppSwitchPair = {
  fromPackageName: string;
  toPackageName: string;
  switchCount: number;
};

/**
 * Application switching metrics.
 */
export type AppSwitchingMetrics = {
  eligibleTransitionCount: number;

  totalSwitchCount: number;
  rapidSwitchCount: number;

  uniqueApplicationCount: number;

  switchesPerUsageHour: number | null;
  averageSwitchGapMs: number | null;

  mostFrequentSwitchPair: AppSwitchPair | null;

  switchPairs: AppSwitchPair[];
  events: AppSwitchEvent[];

  hasSufficientData: boolean;
};

/**
 * A recorded usage block.
 *
 * May contain multiple application sessions.
 * Short gaps may be allowed by the configuration.
 */
export type ContinuousUsageBlock = {
  id: string;

  startTimestamp: number;
  endTimestamp: number;

  elapsedDurationMs: number;
  activeUsageDurationMs: number;

  sessionCount: number;
  packageNames: string[];

  isExtendedUsage: boolean;
};

/**
 * Continuous and extended usage metrics.
 */
export type ContinuousUsageMetrics = {
  totalBlockCount: number;
  extendedBlockCount: number;

  longestBlockDurationMs: number;
  longestActiveUsageDurationMs: number;

  totalExtendedUsageDurationMs: number;

  averageBlockDurationMs: number;

  blocks: ContinuousUsageBlock[];

  hasSufficientData: boolean;
};

/**
 * A recorded daily behaviour summary.
 */
export type DailyBehaviourMetrics = {
  date: string;

  totalDurationMs: number;
  sessionCount: number;

  fragmentationIndex: number | null;

  rapidReturnCount: number;
  appSwitchCount: number;

  longestContinuousUsageMs: number;

  hasRecordedSessions: boolean;
};

/**
 * Personal baseline calculated from historical
 * recorded behaviour.
 */
export type PersonalBehaviourBaseline = {
  startDate: string;
  endDate: string;

  recordedDays: number;
  periodDays: number;

  averageDailyUsageMs: number | null;
  averageDailySessions: number | null;

  averageFragmentationIndex: number | null;

  averageDailyRapidReturns: number | null;
  averageDailyAppSwitches: number | null;

  averageLongestContinuousUsageMs: number | null;

  hasSufficientData: boolean;
};

export type BehaviourTrendDirection =
  | 'increased'
  | 'decreased'
  | 'stable'
  | 'insufficient-data';

/**
 * Comparison against a personal baseline.
 */
export type BehaviourComparison = {
  metric: string;

  currentValue: number | null;
  baselineValue: number | null;

  absoluteChange: number | null;
  percentageChange: number | null;

  direction: BehaviourTrendDirection;
};

/**
 * Descriptive insight categories.
 */
export type BehaviourInsightCategory =
  | 'general'
  | 'fragmentation'
  | 'rapid-reopening'
  | 'repeated-checking'
  | 'app-switching'
  | 'continuous-usage'
  | 'personal-baseline'
  | 'data-quality';

export type BehaviourInsightLevel =
  | 'information'
  | 'awareness'
  | 'suggestion';

/**
 * Explainable evidence supporting an insight.
 */
export type BehaviourInsightEvidence = {
  metric: string;
  value: number;
  unit: string;
  threshold?: number;
};

/**
 * A local, explainable behavioural observation.
 */
export type BehaviourInsight = {
  id: string;

  category: BehaviourInsightCategory;
  level: BehaviourInsightLevel;

  title: string;
  description: string;

  recommendation?: string;

  evidence: BehaviourInsightEvidence[];
};

/**
 * Complete output of the Behaviour Intelligence Engine.
 *
 * Optional modules return null when not applicable
 * or when a baseline has not been calculated.
 */
export type BehaviourIntelligenceResult = {
  query: BehaviourQuery;

  generatedAt: number;

  summary: BehaviourSummary;
  dataQuality: BehaviourDataQuality;

  fragmentation: FragmentationMetrics;
  rapidReopening: RapidReopeningMetrics;

  appSwitching: AppSwitchingMetrics | null;

  continuousUsage: ContinuousUsageMetrics;

  dailyMetrics: DailyBehaviourMetrics[];

  personalBaseline: PersonalBehaviourBaseline | null;

  comparisons: BehaviourComparison[];

  insights: BehaviourInsight[];
  recommendations?: RecommendationResult;
};
