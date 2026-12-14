import type { BehaviourPattern } from '../../navigation/types';

export type InsightPeriod = 'today' | 'week' | 'month';
export type RecommendationCategory =
  | 'activity'
  | 'night'
  | 'continuous'
  | 'switching'
  | 'connections'
  | 'checking'
  | 'fragmentation'
  | 'timing'
  | 'history'
  | 'supportive'
  | 'combined';

export type RecommendationDestination =
  | 'usage'
  | 'switching-map'
  | 'visits'
  | 'hourly'
  | 'night'
  | 'baseline'
  | BehaviourPattern;

export type EvidencePeriod = {
  startDate: string;
  endDate: string;
  startMs: number;
  endMs: number;
};

export type MetricId =
  | 'matchedUsage'
  | 'dailyUsage'
  | 'dailyVisits'
  | 'usageConsistency'
  | 'usageRiseDays'
  | 'nightDuration'
  | 'nightShare'
  | 'nightDays'
  | 'nightApp'
  | 'afterMidnight'
  | 'nightBlock'
  | 'nightChecks'
  | 'nightReturns'
  | 'dailyNight'
  | 'longestBlock'
  | 'extendedBlocks'
  | 'extendedHour'
  | 'multiAppBlock'
  | 'longAppVisit'
  | 'dailyLongest'
  | 'dailyExtended'
  | 'transitionsInBlock'
  | 'switchCount'
  | 'quickCount'
  | 'switchMeanGap'
  | 'nightQuickSwitches'
  | 'nightSwitches'
  | 'quickInBlock'
  | 'dailySwitchGap'
  | 'quickShare'
  | 'switchHour'
  | 'switchDays'
  | 'switchNetwork'
  | 'dailySwitches'
  | 'dailyQuick'
  | 'pairVolume'
  | 'pairShare'
  | 'pairDirection'
  | 'pairBothWays'
  | 'pairHour'
  | 'pairTrend'
  | 'pairChanged'
  | 'outgoingApp'
  | 'incomingApp'
  | 'rapidShare'
  | 'checks'
  | 'returnApp'
  | 'checkHour'
  | 'checkDays'
  | 'checksInApp'
  | 'nightChecksInApp'
  | 'checksAtPeak'
  | 'appTimeShare'
  | 'matchedAppTime'
  | 'matchedChecksInApp'
  | 'peakHourRise'
  | 'shortGapsInBlock'
  | 'dailyChecks'
  | 'dailyReturns'
  | 'briefShare'
  | 'briefApp'
  | 'briefHour'
  | 'dailyBrief'
  | 'peakHour'
  | 'recurringPeak'
  | 'morningShare'
  | 'eveningShare'
  | 'hourApp'
  | 'peakShift';

export type EvidenceUnit =
  | 'ms'
  | 'gap-ms'
  | 'percent'
  | 'count'
  | 'days'
  | 'hour'
  | 'ms/day'
  | 'count/day';
export type EvidenceSource =
  | 'Completed sessions'
  | 'Session analytics'
  | 'Hourly analytics'
  | 'Night-time analytics'
  | 'Behaviour Intelligence'
  | 'App Switching Map'
  | 'Personal baseline'
  | 'Matched usage comparison';

export type EvidenceComparison = {
  period: EvidencePeriod;
  value: number;
  difference: number;
  percentage: number | null;
  reliableDays: number;
  earlierHour?: number;
};

export type RecommendationEvidence = {
  metric: MetricId;
  label: string;
  value: number;
  unit: EvidenceUnit;
  period: EvidencePeriod;
  comparison?: EvidenceComparison;
  apps: readonly string[];
  hour?: number;
  numerator?: number;
  denominator?: number;
  denominatorLabel?: string;
  pair?: { a: string; b: string; aToB: number; bToA: number };
  network?: { incoming: number; outgoing: number; neighbors: number };
  timing?: { limitMs?: number; meanGapMs?: number; activeMs?: number };
  supportingDays?: number;
  latestDate?: string;
  coverage: number;
  eligibleRecords: number;
  reliableDays: number;
  source: EvidenceSource;
  generatedAt: number;
  limitations: readonly string[];
};

export type EvidenceSnapshot = {
  period: EvidencePeriod;
  generatedAt: number;
  metrics: Partial<Record<MetricId, RecommendationEvidence>>;
  names: ReadonlyMap<string, string>;
  qualityNote?: string;
};

export type Operator =
  | 'at-least'
  | 'at-most'
  | 'increase'
  | 'decrease'
  | 'emerging'
  | 'changed-hour';
export type EvidenceRequirement = {
  metric: MetricId;
  operator: Operator;
  threshold: number;
  minimumRecords: number;
  minimumCoverage: number;
  minimumDays?: number;
  minimumSupportingDays?: number;
  minimumComparisonDays?: number;
  minimumPercentChange?: number;
};

export type ScientificSupport =
  | 'direct research'
  | 'indirect research'
  | 'professional guidance'
  | 'engineering inference';

export type Recommendation = {
  id: string;
  category: RecommendationCategory;
  title: string;
  observation: string;
  why: string;
  action: string;
  supportingActions?: readonly string[];
  feedbackAliases?: readonly string[];
  support?: ScientificSupport;
  restrictions?: readonly string[];
  actionGroup?: string;
  targetApp?: string;
  conflicts?: readonly string[];
  limitation: string;
  referenceIds: readonly string[];
  evidence: readonly RecommendationEvidence[];
  period: EvidencePeriod;
  destination: RecommendationDestination;
  groups: readonly string[];
  priority: number;
};

export type RecommendationResult = {
  items: readonly Recommendation[];
  candidates: readonly Recommendation[];
  names: ReadonlyMap<string, string>;
  qualityNote?: string;
};
