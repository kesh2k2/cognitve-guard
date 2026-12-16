import { prepareBehaviourDataset } from '../behaviour/behaviourDataService';
import { defaultRiskConfig, domainIds, interactionIds } from './riskConfig';
import type { RiskEvidence } from './riskEvidenceService';
import { calculateRiskIndicators } from './riskIndicatorService';
import { classifyRisk, normaliseRisk } from './riskNormalisation';
import { measureRiskPatterns } from './riskPatternEvidence';
import { scoreRiskDomains } from './riskScoringService';
import type { RiskAssessment } from './riskScoringService';
import { freezeRisk } from './riskTypes';
import type { DailyUsageTarget } from './riskTypes';
import { isNightTimeHour } from '../usage/hourlyAnalyticsService';
import { visitLocalHours } from '../usage/sessionAnalyticsService';
import {
  intersectUsageWindows,
  unionUsageWindows,
  usageWindowDuration,
} from '../usage/usageIntervals';
import type {
  UsageRangeSnapshot,
  UsageWindow,
} from '../usage/usageRangeService';
import { BEHAVIOUR_TIME } from '../behaviour/behaviourConfig';

const { minuteMs: minute } = BEHAVIOUR_TIME;

type Policy = Readonly<{
  daily: number;
  night: number;
  longestDayGapMs: number;
  longestNightGapMs: number;
}>;
export const candidatePolicy: Policy = {
  daily: 95,
  night: 90,
  longestDayGapMs: 60 * minute,
  longestNightGapMs: 30 * minute,
};

export function passesCoverage(
  observedMs: number,
  expectedMs: number,
  percent: number,
) {
  return (
    expectedMs > 0 &&
    observedMs >= 0 &&
    observedMs <= expectedMs &&
    observedMs * 100 >= expectedMs * percent
  );
}

type Bounds = Readonly<{ lower: number; upper: number }>;
const bounds = (lower: number, upper = lower): Bounds => ({ lower, upper });
const config = {
  ...defaultRiskConfig,
  version: '1.1',
  definitions: {
    U: 'certified-foreground-with-duration-bounds-v1',
    N: 'certified-calendar-night-with-duration-and-prevalence-bounds-v1',
    S: 'observed-run-app-switch-v1',
    C: 'observed-run-app-return-v1',
    L: 'observed-run-continuous-foreground-v1',
    F: 'observed-run-complete-brief-visit-share-v1',
    B: defaultRiskConfig.definitions.B,
  },
} as const;

function nightWindows(startMs: number, endMs: number) {
  const windows: UsageWindow[] = [];
  let cursor = startMs;
  visitLocalHours(startMs, endMs, (hour, duration) => {
    if (isNightTimeHour(hour))
      windows.push({ startMs: cursor, endMs: cursor + duration });
    cursor += duration;
  });
  return unionUsageWindows(windows);
}

function exposure(
  scope: UsageWindow[],
  observed: UsageWindow[],
  usage: UsageWindow[],
) {
  const runs = intersectUsageWindows(observed, scope);
  const expectedMs = usageWindowDuration(scope);
  const observedMs = usageWindowDuration(runs);
  const unknownMs = expectedMs - observedMs;
  const lower = usageWindowDuration(intersectUsageWindows(usage, runs));
  let largestGapMs = 0;
  for (const window of scope) {
    let cursor = window.startMs;
    for (const run of intersectUsageWindows(runs, [window])) {
      largestGapMs = Math.max(largestGapMs, run.startMs - cursor);
      cursor = run.endMs;
    }
    largestGapMs = Math.max(largestGapMs, window.endMs - cursor);
  }
  return {
    runs,
    expectedMs,
    observedMs,
    unknownMs,
    largestGapMs,
    usageMs: bounds(lower, Math.min(expectedMs, lower + unknownMs)),
  };
}

function scoreEndpoints(id: 'U' | 'N' | 'L', components: Bounds[]): Bounds {
  const endpoint = (side: keyof Bounds) =>
    components.reduce((total, component, index) => {
      const rule = config.components[id][index];
      return (
        total +
        rule.weight * normaliseRisk(component[side], rule.lower, rule.upper)!
      );
    }, 0);
  return bounds(endpoint('lower'), endpoint('upper'));
}

export function evaluateCoverageAwareRisk(
  raw: UsageRangeSnapshot,
  strictEvidence: RiskEvidence,
  target?: DailyUsageTarget,
  policy = candidatePolicy,
) {
  const completed = strictEvidence.days.filter(day => day.completed);
  const dataset = prepareBehaviourDataset(
    raw.sessions.filter(row => row?.endTimestamp <= raw.snapshotAtMs),
    {
      startDate: strictEvidence.range.startDate,
      endDate:
        completed[completed.length - 1]?.date ?? strictEvidence.range.endDate,
      scope: 'overall',
    },
  );
  const usage = unionUsageWindows(
    dataset.sessions.map(row => ({
      startMs: row.startTimestamp,
      endMs: row.endTimestamp,
    })),
  );
  const observed = unionUsageWindows(raw.observed);
  const integrity =
    strictEvidence.quality.invalidRecords === 0 &&
    !dataset.quality.hasOverlappingSessions;
  const dates = completed.map(day => {
    const daily = exposure(
      [{ startMs: day.startMs, endMs: day.endMs }],
      observed,
      usage,
    );
    const night = exposure(
      nightWindows(day.startMs, day.endMs),
      observed,
      usage,
    );
    const provenance =
      integrity &&
      day.startMs >= raw.collectionStartMs &&
      !day.legacy &&
      day.provisionalMs === 0 &&
      !day.sources.includes('unspecified');
    const dailyEligible =
      passesCoverage(daily.observedMs, daily.expectedMs, policy.daily) &&
      daily.largestGapMs <= policy.longestDayGapMs;
    const nightEligible =
      passesCoverage(night.observedMs, night.expectedMs, policy.night) &&
      night.largestGapMs <= policy.longestNightGapMs;
    return {
      date: day.date,
      gapCount: day.gapCount,
      daily,
      night,
      provenance,
      dailyEligible,
      nightEligible,
    };
  });
  const dailyDates = dates.filter(day => day.provenance && day.dailyEligible);
  const nightDates = dates.filter(day => day.provenance && day.nightEligible);
  const cohort = dailyDates.filter(day => day.nightEligible);
  const project = (daily: typeof dates, night: typeof dates): RiskEvidence => {
    const dayCoverage = {
      observedMs: daily.reduce((sum, day) => sum + day.daily.observedMs, 0),
      expectedMs: dates.reduce((sum, day) => sum + day.daily.expectedMs, 0),
    };
    return {
      ...strictEvidence,
      effectiveDates: daily.map(day => day.date),
      completedElapsedMs: daily.reduce(
        (sum, day) => sum + day.daily.usageMs.lower,
        0,
      ),
      dayCoverage,
      patternCoverage: dayCoverage,
      nightCoverage: {
        observedMs: night.reduce((sum, day) => sum + day.night.observedMs, 0),
        expectedMs: dates.reduce((sum, day) => sum + day.night.expectedMs, 0),
      },
      nightDays: night.map(day => ({
        date: day.date,
        durationMs: day.night.usageMs.lower,
      })),
      patterns: measureRiskPatterns(
        dataset,
        unionUsageWindows(daily.flatMap(day => day.daily.runs)),
      ),
    };
  };
  const evidence = project(cohort, cohort);
  const { effectiveDates, patterns } = evidence;
  const sum = (side: keyof Bounds, window: 'daily' | 'night') =>
    cohort.reduce((total, day) => total + day[window].usageMs[side], 0);
  const indicators = calculateRiskIndicators(evidence, target, config);
  const recordedIndex = scoreRiskDomains(indicators, effectiveDates, config);
  const displayIndicators =
    recordedIndex.score === null &&
    (dailyDates.length !== cohort.length || nightDates.length !== cohort.length)
      ? calculateRiskIndicators(project(dailyDates, nightDates), target, config)
      : indicators;
  const count = cohort.length;
  const dailyAverageMs = count
    ? bounds(sum('lower', 'daily') / count, sum('upper', 'daily') / count)
    : null;
  const nightAverageMinutes = count
    ? bounds(
        sum('lower', 'night') / count / minute,
        sum('upper', 'night') / count / minute,
      )
    : null;
  const qualifying = (side: keyof Bounds) =>
    cohort.filter(
      day => day.night.usageMs[side] >= config.qualifyingNightMinutes * minute,
    ).length;
  const qualifyingShare = count
    ? bounds(qualifying('lower') / count, qualifying('upper') / count)
    : null;
  const partial = cohort.some(day => day.daily.unknownMs > 0);
  const fullPeriod = count > 0 && count === dates.length;
  const usageScore =
    indicators.U.eligible && target && dailyAverageMs
      ? scoreEndpoints('U', [
          bounds(
            dailyAverageMs.lower / target.durationMs,
            dailyAverageMs.upper / target.durationMs,
          ),
        ])
      : null;
  const nightScore =
    indicators.N.eligible && nightAverageMinutes && qualifyingShare
      ? scoreEndpoints('N', [nightAverageMinutes, qualifyingShare])
      : null;
  const range = (id: 'S' | 'C' | 'F' | 'L') => {
    const score = indicators[id].score;
    if (score === null) return null;
    if (!partial) return bounds(score);
    if (id !== 'L') return bounds(0, 100);
    const longest = patterns.longestActiveMs / minute;
    return bounds(scoreEndpoints('L', [bounds(longest), bounds(0)]).lower, 100);
  };
  const indicatorBounds = {
    U: usageScore,
    N: nightScore,
    S: range('S'),
    C: range('C'),
    F: range('F'),
    L: range('L'),
  };
  let cohortScoreBounds: Bounds | null = null;
  if (
    recordedIndex.score !== null &&
    usageScore &&
    nightScore &&
    indicatorBounds.L &&
    indicatorBounds.S &&
    indicatorBounds.C &&
    indicatorBounds.F
  ) {
    const endpoint = (side: keyof Bounds) => {
      const interaction = interactionIds.reduce(
        (score, id) =>
          score + indicatorBounds[id]![side] * config.interaction[id],
        0,
      );
      const domains = {
        U: usageScore[side],
        N: nightScore[side],
        L: indicatorBounds.L![side],
        I: interaction,
      };
      return Math.min(
        100,
        domainIds.reduce(
          (score, id) => score + domains[id] * config.domains[id],
          0,
        ),
      );
    };
    cohortScoreBounds = bounds(endpoint('lower'), endpoint('upper'));
  }
  const lowerBand = classifyRisk(cohortScoreBounds?.lower ?? null, config);
  const upperBand = classifyRisk(cohortScoreBounds?.upper ?? null, config);
  return {
    model: { id: config.id, version: config.version, policy: { ...policy } },
    dates,
    evidence,
    dailyDateCount: dailyDates.length,
    nightDateCount: nightDates.length,
    displayIndicators,
    effectiveDates,
    integrity,
    patterns,
    indicators,
    recordedIndex,
    partial,
    fullPeriod,
    dailyAverageMs,
    nightAverageMinutes,
    qualifyingShare,
    indicatorBounds,
    cohortScoreBounds,
    stableCohortBand: lowerBand === upperBand ? lowerBand : null,
    fullPeriodScoreBounds: fullPeriod ? cohortScoreBounds : null,
  };
}

/** Projects the eligible assessment from the same snapshot as the legacy checkpoint. */
export function assessCoverageAwareRisk(
  raw: UsageRangeSnapshot,
  strict: RiskAssessment,
  target?: DailyUsageTarget,
): RiskAssessment {
  const result = evaluateCoverageAwareRisk(raw, strict.evidence, target);
  const { evidence, recordedIndex: overall } = result;
  const limited = result.partial || !result.fullPeriod;
  return freezeRisk({
    ...strict,
    status:
      overall.score !== null
        ? 'available'
        : strict.status === 'no-observed-activity' &&
          result.integrity &&
          !limited
        ? 'no-observed-activity'
        : 'unavailable',
    overall,
    indicators: { ...result.displayIndicators, B: strict.indicators.B },
    evidence,
    model: {
      id: config.id,
      version: config.version,
      configurationIdentity: JSON.stringify({
        ...config,
        coveragePolicy: candidatePolicy,
      }),
    },
    effectivePeriod: {
      ...strict.effectivePeriod,
      dates: result.effectiveDates,
    },
    coverageAware: {
      limited,
      fullPeriod: result.fullPeriod,
      dailyDates: result.dailyDateCount,
      nightDates: result.nightDateCount,
      integrity: result.integrity,
      range: result.cohortScoreBounds,
      stableBand: result.stableCohortBand,
    },
  } as const);
}
