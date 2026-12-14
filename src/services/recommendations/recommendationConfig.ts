import { BEHAVIOUR_CONFIG, BEHAVIOUR_TIME } from '../behaviour/behaviourConfig';

export const minute = BEHAVIOUR_TIME.minuteMs;
export const recommendationConfig = {
  weights: {
    magnitude: 0.3,
    frequency: 0.2,
    persistence: 0.2,
    recency: 0.15,
    actionability: 0.15,
  },
  coverage: { observation: 0.7, distribution: 0.85, comparison: 1 },
  recencyDays: 7,
  normalizationCeiling: 3,
  combinedPreference: 0.08,
  contextualWeight: 0.2,
  diversityTolerance: 0.025,
  context: {
    frequentSwitches: 18,
    lowQuickShare: 30,
    shortMeanGapMs: 15_000,
    minimumTimedSwitches: 8,
    appGrowthMs: 15 * minute,
    appGrowthPercent: 25,
    peakGrowthMs: 10 * minute,
  },
  feedback: { helpfulBoost: 0.04, notRelevantPenalty: 0.25 },
  connections: {
    minimumPairForDirection: 6,
    directionalShare: 0.8,
    minimumEachDirection: 4,
    minimumNeighbours: 3,
    minimumEarlierPairCount: 3,
    minimumEarlierLeaderCount: 5,
    minimumPairGrowth: 1.5,
    minimumPairGrowthCount: 4,
  },
  dashboardLimit: 2,
  initialLimit: 5,
  pageSize: 5,
  comparison: {
    days: BEHAVIOUR_CONFIG.baseline.minimumRecordedDays,
    minimumMatchedMs: 60 * minute,
    percent: BEHAVIOUR_CONFIG.baseline.significantChangePercentage,
    peakShiftHours: 2,
    stablePercent: 10,
  },
  morning: { start: 6, end: 12 },
  evening: { start: 18, end: 22 },
} as const;

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
