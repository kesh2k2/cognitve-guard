import { BEHAVIOUR_CONFIG } from '../behaviour/behaviourConfig';
import { minute, recommendationConfig as config } from './recommendationConfig';
import type { EvidenceRequirement, MetricId } from './recommendationTypes';

const { fragmentation, reopening, continuousUsage } = BEHAVIOUR_CONFIG;
const { observation, distribution, comparison } = config.coverage;
const days = config.comparison.days;

const at = (
  metric: MetricId,
  threshold: number,
  minimumRecords: number,
  minimumCoverage = observation as number,
): EvidenceRequirement => ({
  metric,
  operator: 'at-least',
  threshold,
  minimumRecords,
  minimumCoverage,
});
const recurring = (
  metric: MetricId,
  threshold: number,
  records: number,
  support: number,
): EvidenceRequirement => ({
  ...at(metric, threshold, records, distribution),
  minimumDays: support,
  minimumSupportingDays: support,
});
const change = (
  metric: MetricId,
  operator: 'increase' | 'decrease',
  threshold: number,
  percent = config.comparison.percent as number,
): EvidenceRequirement => ({
  ...at(metric, threshold, days, comparison),
  operator,
  minimumDays: days,
  minimumComparisonDays: days,
  minimumPercentChange: percent,
});
const matched = (operator: 'increase' | 'decrease'): EvidenceRequirement => ({
  ...at('matchedUsage', 20 * minute, 3, comparison),
  operator,
  minimumPercentChange: config.comparison.percent,
});
const peakShift: EvidenceRequirement = {
  ...at('peakShift', config.comparison.peakShiftHours, days, comparison),
  operator: 'changed-hour',
  minimumDays: days,
  minimumComparisonDays: days,
};

export const recommendationRegistry = {
  'usage-matched-rise': [matched('increase')],
  'usage-usual-rise': [change('dailyUsage', 'increase', 20 * minute)],
  'usage-recurring-rise': [recurring('usageRiseDays', 3, 3, 3)],
  'usage-matched-fall': [matched('decrease')],
  'usage-usual-fall': [change('dailyUsage', 'decrease', 20 * minute)],
  'usage-consistent': [recurring('usageConsistency', 4, 4, 4)],
  'visits-usual-rise': [change('dailyVisits', 'increase', 4)],
  'visits-usual-fall': [change('dailyVisits', 'decrease', 4)],
  'night-recurring': [
    recurring('nightDays', 3, 4, 3),
    at('nightDuration', 25 * minute, 4, distribution),
  ],
  'night-share': [
    at('nightShare', 40, 8, distribution),
    at('nightDuration', 25 * minute, 3, distribution),
  ],
  'night-after-midnight': [at('afterMidnight', 30 * minute, 4, distribution)],
  'night-app': [at('nightApp', 25 * minute, 4, distribution)],
  'night-continuous': [
    at('nightBlock', continuousUsage.extendedUsageThresholdMs, 1, distribution),
  ],
  'night-checking': [
    at('nightChecks', 5, reopening.minimumEligibleReturns, distribution),
  ],
  'night-trend-up': [change('dailyNight', 'increase', 10 * minute)],
  'night-trend-down': [change('dailyNight', 'decrease', 10 * minute)],
  'night-new-pattern': [
    {
      ...at('dailyNight', 15 * minute, days, comparison),
      operator: 'emerging',
      minimumDays: days,
      minimumComparisonDays: days,
    },
  ],
  'continuous-prolonged': [
    at('longestBlock', continuousUsage.prolongedUsageThresholdMs, 1),
  ],
  'continuous-multiple': [at('extendedBlocks', 3, 3, distribution)],
  'continuous-recurring-hour': [recurring('extendedHour', 3, 3, 3)],
  'continuous-multiple-apps': [at('multiAppBlock', 40 * minute, 2)],
  'continuous-single-visit': [at('longAppVisit', 45 * minute, 1)],
  'continuous-longer-than-usual': [
    change('dailyLongest', 'increase', 15 * minute),
  ],
  'continuous-fewer-extended': [change('dailyExtended', 'decrease', 0.5)],
  'switch-quick-share': [at('quickShare', 65, 12, distribution)],
  'switch-hour': [at('switchHour', 45, 12, distribution)],
  'switch-small-network': [at('switchNetwork', 72, 12, distribution)],
  'switch-trend-up': [change('dailySwitches', 'increase', 3)],
  'switch-trend-down': [change('dailySwitches', 'decrease', 3)],
  'switch-quick-fall': [change('dailyQuick', 'decrease', 3)],
  'pair-most-frequent': [at('pairVolume', 8, 14, distribution)],
  'pair-dominant': [at('pairShare', 55, 12, distribution)],
  'pair-direction': [at('pairDirection', 7, 12, distribution)],
  'pair-bidirectional': [
    at(
      'pairBothWays',
      config.connections.minimumEachDirection,
      12,
      distribution,
    ),
  ],
  'pair-hourly': [recurring('pairHour', 5, 12, 2)],
  'pair-increase': [
    change(
      'pairTrend',
      'increase',
      config.connections.minimumPairGrowthCount,
      (config.connections.minimumPairGrowth - 1) * 100,
    ),
  ],
  'pair-leader-change': [at('pairChanged', 7, 12, comparison)],
  'app-outgoing-hub': [at('outgoingApp', 10, 15, distribution)],
  'app-incoming-hub': [at('incomingApp', 10, 15, distribution)],
  'returns-rapid-share': [
    at('rapidShare', reopening.highRapidReturnPercentage, 10, distribution),
  ],
  'returns-recurring-app': [recurring('returnApp', 6, 6, 2)],
  'checks-repeated': [
    at('checks', reopening.repeatedCheckInsightCount, 8, distribution),
  ],
  'checks-hour': [at('checkHour', 5, 9, distribution)],
  'checks-persistent': [recurring('checkDays', 4, 7, 4)],
  'checks-increasing': [change('dailyChecks', 'increase', 2)],
  'checks-decreasing': [change('dailyChecks', 'decrease', 2)],
  'returns-decreasing': [change('dailyReturns', 'decrease', 3)],
  'brief-share': [
    at(
      'briefShare',
      fragmentation.highBriefSessionPercentage,
      fragmentation.minimumSessionCount,
      distribution,
    ),
  ],
  'brief-app': [at('briefApp', 7, 10, distribution)],
  'brief-recurring-hour': [recurring('briefHour', 7, 12, 3)],
  'brief-share-up': [change('dailyBrief', 'increase', 15, 0)],
  'brief-share-down': [change('dailyBrief', 'decrease', 15, 0)],
  'hour-peak': [at('peakHour', 25 * minute, 3, distribution)],
  'hour-recurring-peak': [recurring('recurringPeak', 3, 3, 3)],
  'hour-morning-concentration': [at('morningShare', 65, 10, distribution)],
  'hour-evening-concentration': [at('eveningShare', 55, 10, distribution)],
  'hour-leading-app': [
    at('hourApp', 65, 3, distribution),
    at('peakHour', 25 * minute, 4, distribution),
  ],
  'hour-peak-shift': [peakShift],
  'combined-brief-checks': [
    at(
      'briefShare',
      fragmentation.highBriefSessionPercentage,
      fragmentation.minimumSessionCount,
      distribution,
    ),
    at('checks', reopening.repeatedCheckInsightCount, 8, distribution),
  ],
  'combined-continuous-switches': [
    at('transitionsInBlock', 8, 12, distribution),
  ],
  'combined-night-returns': [
    recurring('nightDays', 3, 4, 3),
    recurring('nightReturns', 5, 8, 2),
  ],
  'combined-dominant-pair-rising-switches': [
    at('pairShare', 55, 12, distribution),
    change('dailySwitches', 'increase', 3),
  ],
  'combined-usage-rise-peak-shift': [
    change('dailyUsage', 'increase', 20 * minute),
    peakShift,
  ],
  'combined-brief-quick-switches': [
    at(
      'briefShare',
      fragmentation.highBriefSessionPercentage,
      fragmentation.minimumSessionCount,
      distribution,
    ),
    at('quickShare', 65, 12, distribution),
  ],
  'switch-frequent-ordinary': [
    at('switchCount', config.context.frequentSwitches, 18, distribution),
    {
      ...at('quickShare', config.context.lowQuickShare, 18, distribution),
      operator: 'at-most',
    },
  ],
  'switch-quick-volume': [at('quickCount', 18, 18, distribution)],
  'switch-short-gap': [
    {
      ...at('switchMeanGap', config.context.shortMeanGapMs, 15, distribution),
      operator: 'at-most',
    },
  ],
  'switch-gaps-shorter': [change('dailySwitchGap', 'decrease', 10_000)],
  'switch-recurring-days': [recurring('switchDays', 4, 18, 4)],
  'night-rapid-returns': [at('nightReturns', 6, 8, distribution)],
  'night-switch-volume': [at('nightSwitches', 12, 12, distribution)],
  'combined-night-quick-switches': [
    at('nightQuickSwitches', 8, 12, distribution),
  ],
  'combined-quick-long-block': [at('quickInBlock', 10, 15, distribution)],
  'continuous-tiny-gaps': [at('shortGapsInBlock', 8, 10, distribution)],
  'app-time-concentration': [at('appTimeShare', 65, 8, distribution)],
  'app-checks-concentrated': [at('checksInApp', 5, 6, distribution)],
  'night-app-checks': [at('nightChecksInApp', 5, 6, distribution)],
  'combined-checks-at-peak': [
    at('checksAtPeak', 5, 6, distribution),
    at('peakHour', 25 * minute, 4, distribution),
  ],
  'combined-app-use-checks': [
    {
      ...at('matchedAppTime', config.context.appGrowthMs, 3, comparison),
      operator: 'increase',
      minimumPercentChange: config.context.appGrowthPercent,
    },
    at('matchedChecksInApp', 5, 6, comparison),
  ],
  'combined-peak-long-block': [
    recurring('recurringPeak', 3, 3, 3),
    recurring('extendedHour', 3, 3, 3),
  ],
  'hour-peak-growth': [
    change('peakHourRise', 'increase', config.context.peakGrowthMs),
  ],
  'combined-brief-returns': [
    at(
      'briefShare',
      fragmentation.highBriefSessionPercentage,
      fragmentation.minimumSessionCount,
      distribution,
    ),
    at('rapidShare', 50, 10, distribution),
  ],
} satisfies Record<string, readonly EvidenceRequirement[]>;

export type BehaviourRuleId = keyof typeof recommendationRegistry;
