import type { LineIconName } from '../../components/icons/LineIcon';
import type { Category, UiTheme } from '../../theme/appearance';
import type {
  RiskBand,
  RiskDomain,
  RiskIndicator,
  RiskPeriod,
  SampleId,
} from '../../services/risk/riskTypes';
import type { RiskCheckpoint } from '../../services/risk/riskHistoryTypes';
import {
  defaultRiskConfig,
  domainIds,
  interactionIds,
} from '../../services/risk/riskConfig';
import { riskReasonExplanations } from '../../services/risk/riskExplanationService';
import type { RiskView } from './useRiskDashboard';

export const periods: readonly RiskPeriod[] = ['today', 'week', 'month'];
export const periodNames = { today: 'Today', week: 'Week', month: 'Month' };
export const behaviourNames: Record<RiskIndicator, string> = {
  U: 'Screen Time',
  N: 'Late-night Phone Use',
  S: 'App Switching',
  C: 'App Checking',
  L: 'Long Sessions',
  F: 'Short App Visits',
  B: 'Changes in Your Habits',
};
const behaviourNotes: Record<RiskIndicator, string> = {
  U: 'Time spent in recorded foreground apps.',
  N: 'Phone use during the measured night window.',
  S: 'Moves from one app to another in observed time.',
  C: 'Quick returns to the same app.',
  L: 'Recorded active time in the longest block.',
  F: 'Recorded app visits of five minutes or less.',
  B: 'Recorded use compared with matched earlier dates.',
};
export function behaviourReading(
  data: RiskView,
  id: RiskIndicator,
  duration: (ms: number | null) => string,
) {
  const { descriptive, historical } = data.assessment.evidence;
  const elapsed = data.period === 'today' ? 'today' : 'on completed dates';
  const difference = historical.comparison?.differenceMs ?? null;
  const count = (value: number | null, singular: string, plural: string) =>
    value === null ? null : `${value} ${value === 1 ? singular : plural}`;
  const values: Record<RiskIndicator, string | null> = {
    U:
      descriptive.completedMs === null
        ? null
        : `${duration(descriptive.completedMs)} recorded ${elapsed}`,
    N:
      descriptive.nightMs === null
        ? null
        : `${duration(descriptive.nightMs)} recorded ${elapsed}`,
    S: count(descriptive.switches, 'eligible switch', 'eligible switches'),
    C: count(descriptive.checks, 'quick app return', 'quick app returns'),
    L:
      descriptive.longestActiveMs === null
        ? null
        : `${duration(descriptive.longestActiveMs)} active`,
    F: count(descriptive.briefVisits, 'short visit', 'short visits'),
    B:
      difference === null
        ? null
        : difference === 0
        ? 'No difference in recorded time'
        : `${duration(Math.abs(difference))} ${
            difference < 0 ? 'less' : 'more'
          } on matched dates`,
  };
  return {
    value: values[id],
    explanation: behaviourNotes[id],
    provisional:
      id === 'U' && descriptive.provisionalMs !== null
        ? duration(descriptive.provisionalMs)
        : null,
  };
}

export function assessmentReadiness(data: RiskView) {
  const { evidence, overall, indicators: results, target } = data.assessment;
  const targetLine =
    target.durationMs === null
      ? 'Set a daily target to assess Screen Time.'
      : 'Daily target configured.';
  if (overall.score !== null)
    return [targetLine, 'Behavioural evidence sufficient.'];

  const coverage = data.assessment.coverageAware;
  if (coverage && evidence.period !== 'today') {
    if (!coverage.integrity)
      return ['Some usage records could not be verified.'];
    if (data.assessment.status === 'no-observed-activity')
      return ['No phone use was recorded on the fully observed dates.'];
    const minimum = defaultRiskConfig.periods[evidence.period].days.minimum;
    const reasons = target.durationMs === null ? [targetLine] : [];
    if (coverage.dailyDates < minimum)
      reasons.push(
        `At least ${minimum} completed dates need enough tracking across the day.`,
      );
    if (coverage.nightDates < minimum)
      reasons.push(
        `At least ${minimum} completed dates need enough night-time tracking.`,
      );
    if (
      coverage.dailyDates >= minimum &&
      coverage.nightDates >= minimum &&
      evidence.effectiveDates.length < minimum
    ) {
      reasons.push('Day and night tracking need to qualify on the same dates.');
    }
    if (evidence.effectiveDates.length >= minimum) {
      if (overall.reasons.includes('INSUFFICIENT_COVERAGE'))
        reasons.push('More of this period needs to be tracked.');
      if (
        overall.reasons.some(
          reason =>
            reason === 'INSUFFICIENT_SAMPLE' ||
            reason === 'REDUCER_INELIGIBLE' ||
            reason === 'WEAK_DOMAIN_QUALITY' ||
            reason === 'ZERO_DENOMINATOR',
        )
      ) {
        reasons.push('More recorded activity is needed to assess some habits.');
      }
    }
    return reasons.length
      ? reasons
      : ['Some habits are missing enough reliable data for a combined score.'];
  }

  const daySample = results.U.quality.samples.find(
    sample => sample.id === 'days',
  );
  const nightSample = results.N.quality.samples.find(
    sample => sample.id === 'nights',
  );
  const result = [targetLine];
  if (daySample && daySample.observed < daySample.minimum) {
    result.push(
      `Requires at least ${daySample.minimum} fully observed completed dates with eligible records.`,
    );
  }
  if (nightSample && nightSample.observed < nightSample.minimum) {
    result.push(
      `${nightSample.observed} of ${nightSample.minimum} required fully observed night windows are eligible.`,
    );
  }
  const completed = evidence.days.filter(day => day.completed);
  const missing = completed.filter(day => !day.full).length;
  const legacy = completed.filter(day => day.legacy).length;
  const provisional = completed.filter(day => day.provisionalMs > 0).length;
  if (missing)
    result.push(
      `Observation is incomplete on ${missing} completed ${
        missing === 1 ? 'date' : 'dates'
      }.`,
    );
  if (legacy)
    result.push(
      `Daily totals without eligible session evidence affect ${legacy} completed ${
        legacy === 1 ? 'date' : 'dates'
      }.`,
    );
  if (provisional) result.push('An ongoing session crosses a completed date.');

  const sampleBlockers = (['S', 'C', 'L', 'F'] as const).filter(id =>
    results[id].reasons.some(
      reason =>
        reason === 'REDUCER_INELIGIBLE' || reason === 'INSUFFICIENT_SAMPLE',
    ),
  );
  if (sampleBlockers.length) {
    result.push(
      `More eligible activity is needed for ${sampleBlockers
        .map(id => behaviourNames[id])
        .join(', ')}.`,
    );
  }
  if (overall.reasons.includes('INSUFFICIENT_COVERAGE')) {
    result.push(
      `Measures require at least ${percent(
        results.U.quality.coverage.minimum,
      )} coverage of their relevant windows.`,
    );
  }
  const weak = domainIds.filter(
    id =>
      overall.domains[id].eligible &&
      overall.domains[id].quality.classification === 'WEAK',
  );
  if (weak.length) {
    const names = weak.flatMap(id => (id === 'I' ? [...interactionIds] : [id]));
    result.push(
      `Evidence quality must reach ${percent(
        results.U.quality.coverage.minimum,
      )}. Below threshold: ${names
        .filter(id => results[id].quality.classification === 'WEAK')
        .map(id => behaviourNames[id])
        .join(', ')}.`,
    );
  }
  const integrityReasons = [
    'INCOMPATIBLE_COHORT',
    'INVALID_EVIDENCE',
    'OVERLAPPING_RECORDS',
    'NO_OBSERVED_ACTIVITY',
    'ZERO_DENOMINATOR',
  ] as const;
  result.push(
    ...integrityReasons
      .filter(reason => overall.reasons.includes(reason))
      .map(reason => riskReasonExplanations[reason]),
  );
  return result;
}

export function targetProgress(recorded: number | null, target: number | null) {
  if (recorded === null || target === null) return null;
  const percentage = (recorded / target) * 100;
  const rounded = Number(percentage.toFixed(2));
  const label =
    rounded === 100 && percentage !== 100
      ? Number(percentage.toFixed(7))
      : rounded;
  return {
    label: label.toString(),
    fill: Math.min(100, percentage),
    remainingMs: Math.max(0, target - recorded),
    exceededMs: Math.max(0, recorded - target),
  };
}
export const indicators = {
  U: {
    label: 'Usage intensity',
    icon: 'phone',
    tone: 'mint',
    highlight: 'averageCompletedDaily',
  },
  N: {
    label: 'Night-time usage',
    icon: 'moon',
    tone: 'violet',
    highlight: 'averageNightMinutes',
  },
  S: {
    label: 'App switching',
    icon: 'repeat',
    tone: 'blue',
    highlight: 'switchesPerActiveHour',
  },
  C: {
    label: 'Repeated checking',
    icon: 'returns',
    tone: 'rose',
    highlight: 'checksPerActiveHour',
  },
  L: {
    label: 'Continuous usage',
    icon: 'clock',
    tone: 'teal',
    highlight: 'longestBlockActiveMinutes',
  },
  F: {
    label: 'Fragmentation',
    icon: 'layers',
    tone: 'amber',
    highlight: 'fragmentationIndexUnrounded',
  },
  B: {
    label: 'Personal baseline deviation',
    icon: 'chart',
    tone: 'violet',
    highlight: 'relativeChange',
  },
} as const satisfies Record<
  RiskIndicator,
  { label: string; icon: LineIconName; tone: Category; highlight: string }
>;
export const domainTones: Record<RiskDomain, Category> = {
  U: 'mint',
  N: 'violet',
  L: 'teal',
  I: 'blue',
};
export const bandNames: Record<RiskBand, string> = {
  LOWER: 'Lower',
  MODERATE: 'Moderate',
  ELEVATED: 'Elevated',
  HIGH: 'High',
};
export const bandTones: Record<RiskBand, Category> = {
  LOWER: 'mint',
  MODERATE: 'blue',
  ELEVATED: 'amber',
  HIGH: 'rose',
};
export const sampleLabels: Record<SampleId, string> = {
  days: 'Completed dates',
  nights: 'Night windows',
  switches: 'Switches',
  switchActiveMinutes: 'Switching active minutes',
  checkingVisits: 'Checking visits',
  checkingActiveMinutes: 'Checking active minutes',
  fragmentationVisits: 'Fragmentation visits',
  historicalPairs: 'Matched date pairs',
};
const metricLabels: Record<string, string> = {
  averageCompletedDaily: 'Daily average',
  completedElapsed: 'Completed foreground usage',
  usageTargetRatio: 'Share of daily target',
  dailyTarget: 'Daily target',
  todayCompletedElapsed: 'Completed today',
  todayProvisional: 'Provisional today',
  todayRecordedNight: 'Recorded night-time today',
  eligibleNightTotal: 'Eligible night-time total',
  eligibleNightWindows: 'Eligible night windows',
  qualifyingNightWindows: 'Qualifying night windows',
  averageNightMinutes: 'Average per night window',
  qualifyingNightShare: 'Share of qualifying windows',
  eligibleVisitActiveMs: 'Active visit duration',
  eligibleVisits: 'Eligible visits',
  eligibleTransitions: 'Eligible transitions',
  switches: 'Switches',
  quickSwitches: 'Quick switches',
  switchesPerActiveHour: 'Switches per active hour',
  quickSwitchShare: 'Quick switch share',
  eligibleReturns: 'Eligible returns',
  repeatedChecks: 'Repeated checks',
  checksPerActiveHour: 'Checks per active hour',
  checksPerVisit: 'Check share of visits',
  eligibleActiveMs: 'Eligible active time',
  extendedActiveMs: 'Active time in extended blocks',
  prolongedBlocks: 'Prolonged blocks',
  longestBlockActiveMinutes: 'Longest active block',
  extendedBlockActiveShare: 'Share in extended blocks',
  briefVisits: 'Brief visits',
  existingFragmentationIndex: 'Fragmentation index',
  fragmentationIndexUnrounded: 'Share of brief visits',
  currentMatchedUsage: 'Current matched usage',
  historicalMatchedUsage: 'Earlier matched usage',
  absoluteChange: 'Matched duration difference',
  relativeChange: 'Change from matched baseline',
};
type Reading = RiskView['assessment']['indicators']['U']['metrics'][number];
export const number = (value: number) => Number(value.toFixed(1)).toString();
export const percent = (ratio: number) => `${number(100 * ratio)}%`;
export const signed = (value: number) =>
  `${value > 0 ? '+' : ''}${number(value)}`;
export const qualityLabel = (quality: string) =>
  quality[0] + quality.slice(1).toLowerCase();
export function dateLabel(date: string, year = false) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(year && { year: 'numeric' as const }),
  });
}
export function metricLabel(id: string) {
  return metricLabels[id] ?? id;
}
export function metricValue(
  metric: Reading,
  duration: (ms: number | null) => string,
) {
  const { value, unit } = metric;
  if (value === null) return 'Unavailable';
  if (unit === 'ms')
    return `${value < 0 ? '−' : ''}${duration(Math.abs(value))}`;
  if (unit === 'ratio') return percent(value);
  if (unit === 'percent') return `${number(value)}%`;
  if (unit === 'minutes') return `${number(value)} min`;
  if (unit === 'per-active-hour') return `${number(value)} / active hr`;
  return number(value);
}
export function contributionShare(points: number, total: number | null) {
  return total !== null && total > 0 ? points / total : null;
}
export function targetDuration(hours: string, minutes: string) {
  if (!/^\d{0,2}$/.test(hours) || !/^\d{0,2}$/.test(minutes)) return null;
  const value = Number(hours) * 60 + Number(minutes);
  return Number(minutes) < 60 && value > 0 && value <= 1440
    ? value * 60_000
    : null;
}
export function scoreInk(ui: UiTheme, band: RiskBand | null) {
  return band ? ui.category(bandTones[band]).ink : ui.secondary;
}
export function chartSegments(records: readonly RiskCheckpoint[]) {
  const result: (RiskCheckpoint & { score: number })[][] = [];
  for (const row of [...records].sort(
    (a, b) => a.referenceAtMs - b.referenceAtMs,
  )) {
    if (row.origin !== 'recorded' || row.score === null) continue;
    const last = result[result.length - 1];
    const previous = last?.[last.length - 1];
    const days = row.period === 'week' ? 7 : 30;
    // Separate missing windows. Use calendar dates here so an ordinary DST change preserves continuity.
    if (
      !previous ||
      Date.parse(row.referenceDate) - Date.parse(previous.referenceDate) >
        days * 86_400_000
    )
      result.push([{ ...row, score: row.score }]);
    else last.push({ ...row, score: row.score });
  }
  return result;
}
