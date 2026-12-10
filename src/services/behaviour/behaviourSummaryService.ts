import {BEHAVIOUR_CONFIG, BEHAVIOUR_TIME} from './behaviourConfig';
import type {BehaviourIntelligenceResult} from './behaviourTypes';

export type SummaryMetricId = 'short' | 'returns' | 'checks' | 'switches' | 'long';
export type SummaryIcon = SummaryMetricId | 'history';

export type SummaryMetric = {
  id: SummaryMetricId;
  title: string;
  value: number | null;
  unit: 'percent' | 'count' | 'duration';
  caption: string;
  detail: string;
};

type Suggestion = {
  id: string;
  icon: SummaryIcon;
  title: string;
  action: string;
  evidence: string;
  smallStep: string;
};

type UsageComparison = {
  direction: 'increased' | 'decreased' | 'stable';
  current: number;
  previous: number;
  text: string;
};

export type SummaryChartDay = {date: string; durationMs: number | null};

export type BehaviourSummaryModel = {
  status: 'empty' | 'limited' | 'insufficient' | 'ready';
  totalActiveMs: number | null;
  headline: string;
  description: string;
  suggestions: Suggestion[];
  metrics: SummaryMetric[];
  comparison: UsageComparison | null;
  chart: SummaryChartDay[];
  evidence: string[];
};

const {session, reopening, appSwitching, continuousUsage, baseline} = BEHAVIOUR_CONFIG;
const minutes = (ms: number) => ms / BEHAVIOUR_TIME.minuteMs;
const isNonNegative = (value: number | null): value is number =>
  value !== null && Number.isFinite(value) && value >= 0;

export function formatSummaryDuration(ms: number): string {
  const total = Math.floor(minutes(ms));
  const hours = Math.floor(total / 60);
  const remainder = total % 60;
  if (ms > 0 && total === 0) {
    return '<1 min';
  }
  return hours ? `${hours}h ${remainder}m` : `${total} min`;
}

function dailyComparison(result: BehaviourIntelligenceResult): UsageComparison | null {
  const historical = result.personalBaseline;
  const comparison = result.comparisons.find(item => item.metric === 'averageDailyUsageMs');
  if (
    !historical?.hasSufficientData ||
    historical.endDate >= result.query.startDate ||
    !comparison ||
    comparison.direction === 'insufficient-data' ||
    !isNonNegative(comparison.currentValue) ||
    !isNonNegative(comparison.baselineValue)
  ) {
    return null;
  }

  const {currentValue: current, baselineValue: previous, direction, percentageChange} = comparison;
  const amount = previous > 0 && percentageChange !== null && Number.isFinite(percentageChange)
    ? `${Math.abs(percentageChange)}%`
    : formatSummaryDuration(Math.abs(current - previous));
  const text = direction === 'stable'
    ? 'Recorded daily use was close to your earlier average.'
    : `Recorded daily use was ${amount} ${direction === 'increased' ? 'higher' : 'lower'} than your earlier average.`;
  return {direction, current, previous, text};
}

type SuggestionCopy = {
  icon: SummaryIcon;
  group: string;
  title: string;
  headline: string;
  smallStep: string;
};

const screenBreak: SuggestionCopy = {
  icon: 'long', group: 'break', title: 'Take a short screen break',
  headline: 'Long stretches of screen time',
  smallStep: 'At your next natural stopping point, put your phone down for a few minutes.',
};

const suggestionCopy: Partial<Record<string, SuggestionCopy>> = {
  'prolonged-active-usage': screenBreak,
  'extended-active-usage': screenBreak,
  'repeated-checking-pattern': {
    icon: 'checks', group: 'checking', title: 'Quiet a non-essential notification',
    headline: 'A pattern of frequent checks',
    smallStep: 'Pick one non-essential notification you could silence today.',
  },
  'frequent-short-sessions': {
    icon: 'short', group: 'checking', title: 'Group your quick app checks',
    headline: 'Little and often',
    smallStep: 'Choose one time today to catch up on non-urgent updates.',
  },
  'frequent-rapid-reopening': {
    icon: 'returns', group: 'checking', title: 'Pause before reopening an app',
    headline: 'Quick returns to apps',
    smallStep: 'Before reopening an app, take a moment to decide what you want to do.',
  },
  'application-switching-pattern': {
    icon: 'switches', group: 'switching', title: 'Finish one task before switching',
    headline: 'Moving between apps',
    smallStep: 'Choose one task to finish before opening a different app.',
  },
  'baseline-usage-increased': {
    icon: 'history', group: 'history', title: 'See what added to your screen time',
    headline: 'More recorded time than usual',
    smallStep: 'Look for one activity that contributed to the extra time.',
  },
  'baseline-usage-decreased': {
    icon: 'history', group: 'history', title: 'Reflect on what changed',
    headline: 'Less recorded time than usual',
    smallStep: 'Think about one change that may have affected your screen time.',
  },
};

export function createBehaviourSummary(result: BehaviourIntelligenceResult): BehaviourSummaryModel {
  const {dataQuality, fragmentation, rapidReopening, continuousUsage: usage} = result;
  const hasRecords = dataQuality.hasRecordedSessions;
  const reliable = hasRecords && !dataQuality.hasOverlappingSessions;
  const switching = result.query.scope === 'overall' ? result.appSwitching : null;
  const available = (value: number | null, sufficient: boolean) =>
    reliable && sufficient && isNonNegative(value) ? value : null;
  const percent = (value: number | null, sufficient: boolean) =>
    available(value !== null && value <= 100 ? value : null, sufficient);
  const short = percent(fragmentation.fragmentationIndex, fragmentation.hasSufficientData);
  const returns = percent(rapidReopening.rapidReturnPercentage, rapidReopening.hasSufficientData);
  const checks = available(rapidReopening.repeatedCheckCount, rapidReopening.hasSufficientData);
  const longest = available(usage.longestActiveUsageDurationMs, usage.hasSufficientData);
  const switches = available(switching?.totalSwitchCount ?? null, switching?.hasSufficientData ?? false);
  const briefLimit = minutes(session.briefSessionMs);
  const returnLimit = minutes(reopening.rapidReturnThresholdMs);
  const checkLimit = minutes(reopening.repeatedCheckGapMs);
  const checkLength = minutes(reopening.repeatedCheckSessionMs);
  const longLimit = minutes(continuousUsage.extendedUsageThresholdMs);
  const comparison = reliable ? dailyComparison(result) : null;

  const metrics: SummaryMetric[] = [
    {
      id: 'short', title: 'Short app visits', value: short, unit: 'percent',
      caption: `Visits of ${briefLimit} minutes or less.`,
      detail: `${fragmentation.briefSessionCount} of ${fragmentation.eligibleSessionCount} completed visits included in this calculation lasted ${briefLimit} minutes or less. Visits cut off by the date range are excluded.`,
    },
    {
      id: 'returns', title: 'Quick returns', value: returns, unit: 'percent',
      caption: 'Returning soon after leaving the same app.',
      detail: `${rapidReopening.rapidReturnCount} of ${rapidReopening.eligibleReturnCount} recorded returns included in this calculation happened within ${returnLimit} minutes of leaving the same app.`,
    },
    {
      id: 'checks', title: 'Frequent app checking', value: checks, unit: 'count',
      caption: 'Quick returns followed by short visits.',
      detail: `These returns happened within ${checkLimit} minutes of leaving the same app and the next visit lasted ${checkLength} minutes or less.`,
    },
    {
      id: 'long', title: 'Long usage periods', value: longest, unit: 'duration',
      caption: 'Your longest stretch of recorded active use.',
      detail: `${usage.extendedBlockCount} recorded stretches reached ${longLimit} minutes of active use. Sessions separated by up to ${continuousUsage.maximumSessionGapMs / BEHAVIOUR_TIME.secondMs} seconds can form one stretch. Time between sessions is excluded.`,
    },
  ];
  if (result.query.scope === 'overall') {
    metrics.push({
      id: 'switches', title: 'Jumping between apps', value: switches, unit: 'count',
      caption: 'Recorded transitions between different apps.',
      detail: `These switches happened within ${minutes(appSwitching.maximumTransitionGapMs)} minutes of leaving another app. Longer gaps are excluded.`,
    });
  }

  const chart = result.dailyMetrics.map(day => ({
    date: day.date,
    durationMs: hasRecords && day.hasRecordedSessions && isNonNegative(day.totalDurationMs)
      ? day.totalDurationMs
      : null,
  }));
  // Daily active time already uses interval unions and is split at midnight.
  const recorded = result.dailyMetrics.filter(day => day.hasRecordedSessions);
  const total = chart.reduce((sum, day) => sum + (day.durationMs ?? 0), 0);
  const totalActiveMs = hasRecords && recorded.length > 0 &&
    recorded.length === dataQuality.recordedDays &&
    recorded.every(day => isNonNegative(day.totalDurationMs)) && Number.isFinite(total)
    ? total : null;

  const suggestions: Suggestion[] = [];
  const groups = new Set<string>();
  let headline: string | undefined;
  if (reliable) {
    // The existing insight service returns observations in priority order.
    for (const insight of result.insights) {
      const copy = suggestionCopy[insight.id];
      if (!copy || !insight.recommendation || groups.has(copy.group)) {
        continue;
      }
      const metric = metrics.find(item => item.id === copy.icon);
      const evidence = copy.icon === 'history'
        ? comparison && comparison.direction !== 'stable' && comparison.text
        : metric && metric.value !== null && metric.detail;
      if (!evidence) {
        continue;
      }
      groups.add(copy.group);
      headline ??= copy.headline;
      suggestions.push({
        id: insight.id,
        icon: copy.icon,
        title: copy.title,
        action: insight.recommendation,
        evidence,
        smallStep: copy.smallStep,
      });
      if (suggestions.length === 3) {
        break;
      }
    }
  }

  const status = !hasRecords ? 'empty' : !reliable ? 'limited'
    : short === null && returns === null && switches === null && !suggestions.length && !comparison
      ? 'insufficient' : 'ready';
  const fallback = {
    empty: ['No recorded activity yet', 'This period has no completed app visits available to summarise.'],
    limited: ['Some records overlap', 'Active time counts overlapping minutes once. We need clearer records to describe patterns.'],
    insufficient: ['Still learning your habits', 'We need a little more recorded activity to describe your habits.'],
    ready: ['Your recorded activity', 'Here is how your recorded screen time was spread across this period.'],
  }[status];

  const top = suggestions[0];
  const topDescription = top && {
    short: `${short}% of app visits included in the analysis lasted ${briefLimit} minutes or less.`,
    returns: `${returns}% of recorded returns included in the analysis happened within ${returnLimit} minutes of leaving the same app.`,
    checks: `You made ${checks} quick returns to the same app followed by a short visit.`,
    switches: `You switched between apps ${switches} times within the recorded transition window.`,
    long: longest === null ? undefined : `Your longest recorded stretch included ${formatSummaryDuration(longest)} of active use.`,
    history: comparison?.text,
  }[top.icon];

  const evidence = [
    `${dataQuality.recordedDays} of ${dataQuality.periodDays} dates have records. Tracking coverage may be partial, and a date without records has unknown usage.`,
    `Based on ${dataQuality.validSessionCount} completed app visits with recorded time in this period. In-progress visits are excluded.`,
    'Comparisons use recorded days before today and earlier days with usable records.',
  ];
  if (dataQuality.hasOverlappingSessions) {
    evidence.push(`${dataQuality.overlappingSessionCount} overlapping records limit pattern summaries and suggestions.`);
  }
  if (dataQuality.invalidSessionCount || dataQuality.duplicateSessionCount) {
    evidence.push(`Excluded records: ${dataQuality.invalidSessionCount} invalid, ${dataQuality.duplicateSessionCount} duplicate.`);
  }
  if (dataQuality.clippedSessionCount) {
    const count = dataQuality.clippedSessionCount;
    const visits = count === 1 ? 'visit' : 'visits';
    evidence.push(`${count} ${visits} crossed the date range boundary. Only recorded time inside the range contributes to active usage.`);
  }
  if (!comparison) {
    evidence.push(`Comparisons require at least ${baseline.minimumRecordedDays} usable earlier dates and a usable day before today in the selected period.`);
  }

  return {
    status, totalActiveMs, headline: headline ?? fallback[0],
    description: topDescription ?? fallback[1],
    suggestions,
    metrics: metrics.map(metric => metric.value !== null ? metric : {
      ...metric,
      detail: status === 'limited'
        ? 'This measurement is unavailable because some records overlap.'
        : 'We need a little more usable recorded activity to show this measurement.',
    }),
    comparison, chart, evidence,
  };
}
