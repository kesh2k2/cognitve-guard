import type {BehaviourSummaryModel} from '../behaviour/behaviourSummaryService';
import type {
  BehaviourComparison,
  BehaviourDataQuality,
  BehaviourInsight,
  PersonalBehaviourBaseline,
} from '../behaviour/behaviourTypes';
import type {UsageComparison} from '../usage/usageComparisonService';
import type {RecommendationResult} from '../recommendations/recommendationTypes';
import type {UsageIntelligenceSnapshot, UsageSnapshotDay} from '../usage/usageSnapshotService';

export type DashboardCoverage = 'observed' | 'partial' | 'missing';

export type DashboardApplication = {
  packageName: string;
  name: string;
  iconUri: string | null;
  completedMs: number;
  provisionalMs: number;
  attributedMs: number;
  /** Share of all app-attributed time today, including provisional time. */
  proportion: number;
};

export type DashboardTrend = {
  startDate: string;
  endDate: string;
  coverage: DashboardCoverage;
  days: UsageSnapshotDay[];
  /** Sum of completed app-attributed time on days with a measurement. */
  recordedCompletedMs: number | null;
  legacyAggregateMs: number;
};

export type DashboardBehaviour = {
  startDate: string;
  endDate: string;
  quality: BehaviourDataQuality;
  status: BehaviourSummaryModel['status'];
  longestContinuousMs: number | null;
  longestContinuousSpanMs: number | null;
  rapidReturns: number | null;
  rapidReturnPercentage: number | null;
  repeatedChecks: number | null;
  appSwitches: number | null;
  switchesPerUsageHour: number | null;
  fragmentationIndex: number | null;
  sessionsPerUsageHour: number | null;
  insights: BehaviourInsight[];
};

export type DashboardData = {
  permission: 'granted';
  date: string;
  timeZoneId: string;
  recommendations: RecommendationResult;
  quality: {
    availability: 'available' | 'partial' | 'insufficient' | 'confirmed-zero';
    coverage: DashboardCoverage;
    observedMs: number;
    elapsedDayMs: number;
    generatedAtMs: number;
    freshnessMs: number;
    collectionStartMs: number;
    hasOverlappingSessions: boolean;
    hasProvisionalUsage: boolean;
    provenance: UsageIntelligenceSnapshot['provenance'];
  };
  today: {
    /** Elapsed time, counting overlapping app activity once. */
    screenTimeMs: number | null;
    elapsedCompletedMs: number | null;
    completedAppTimeMs: number | null;
    provisionalAppTimeMs: number;
    completedSessionCount: number | null;
    averageSessionMs: number | null;
    longestSessionMs: number | null;
    mostUsedApps: DashboardApplication[];
    hours: {
      hour: number;
      label: string;
      coverage: DashboardCoverage | 'not-elapsed';
      completedMs: number | null;
    }[];
    peakHours: number[];
    night: {completedMs: number | null; coverage: DashboardCoverage | 'not-elapsed'};
  };
  trends: {daily: DashboardTrend; weekly: DashboardTrend; monthly: DashboardTrend};
  comparisons: {daily: UsageComparison; weekly: UsageComparison; monthly: UsageComparison};
  switching: {
    pair: {a: {packageName: string; name: string; iconUri: string | null}; b: {packageName: string; name: string; iconUri: string | null}; total: number} | null;
    total: number | null; tied: boolean; sufficient: boolean;
  };
  behaviour: {
    today: DashboardBehaviour;
    week: DashboardBehaviour;
    personalBaseline: PersonalBehaviourBaseline;
    baselineComparisons: BehaviourComparison[];
  };
};

export type DashboardLoadResult =
  | {status: 'ready'; data: DashboardData}
  | {status: 'permission'; permission: 'denied' | 'revoked'}
  | {status: 'unavailable' | 'error'}
  | {status: 'stale' | 'clock-changed'};
