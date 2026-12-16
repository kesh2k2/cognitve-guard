import { BEHAVIOUR_CONFIG, BEHAVIOUR_TIME } from '../behaviour/behaviourConfig';
import { scoreMaximum } from './riskConfig';
import type { RiskModelConfig } from './riskConfig';
import type { RiskEvidence } from './riskEvidenceService';
import type { RiskCoverage, RiskSample } from './riskQualityService';
import type {
  DailyUsageTarget,
  RiskIndicator,
  RiskReason,
  SampleId,
} from './riskTypes';
const { minuteMs, hourMs } = BEHAVIOUR_TIME;
const { appSwitching, reopening, continuousUsage, fragmentation } =
  BEHAVIOUR_CONFIG;

type Unit =
  | 'ms'
  | 'minutes'
  | 'count'
  | 'ratio'
  | 'percent'
  | 'per-active-hour';
type Reading = Readonly<{
  id: string;
  value: number | null;
  unit: Unit;
  numerator?: number;
  denominator?: number;
}>;
export type IndicatorInput = {
  metrics: Reading[];
  components: Reading[];
  dates: readonly string[];
  coverage: RiskCoverage;
  samples: RiskSample[];
  reasons: RiskReason[];
  provenanceEligible: boolean;
};

function reading(id: string, value: number | null, unit: Unit): Reading {
  return {
    id,
    value: value !== null && Number.isFinite(value) ? value : null,
    unit,
  };
}

function ratio(
  id: string,
  numerator: number,
  denominator: number,
  unit: Unit = 'ratio',
  scale = 1,
): Reading {
  return {
    ...reading(
      id,
      denominator > 0 ? (numerator / denominator) * scale : null,
      unit,
    ),
    numerator,
    denominator,
  };
}

export function targetState(target?: DailyUsageTarget) {
  if (target === undefined)
    return {
      identity: 'absent',
      durationMs: null,
      reason: 'TARGET_NOT_CONFIGURED',
    } as const;
  if (!Number.isFinite(target.durationMs) || target.durationMs <= 0)
    return {
      identity: 'invalid',
      durationMs: null,
      reason: 'INVALID_TARGET',
    } as const;
  return {
    identity: `daily-ms:${target.durationMs}`,
    durationMs: target.durationMs,
    reason: null,
  } as const;
}

export function isNoObservedActivity(evidence: RiskEvidence): boolean {
  const completed = evidence.days.filter(day => day.completed);
  return (
    completed.length > 0 &&
    completed.every(day => day.full) &&
    evidence.effectiveDates.length === completed.length &&
    evidence.completedElapsedMs === 0 &&
    evidence.quality.invalidRecords === 0
  );
}

export function readIndicators(
  evidence: RiskEvidence,
  target: DailyUsageTarget | undefined,
  config: RiskModelConfig,
) {
  const period =
    config.periods[evidence.period === 'today' ? 'week' : evidence.period];
  const {
    quality,
    patterns,
    dayCoverage,
    nightCoverage,
    patternCoverage,
    historical,
  } = evidence;
  const dates = evidence.effectiveDates;
  const count = dates.length;
  const noActivity = isNoObservedActivity(evidence);
  const daySample: RiskSample = { id: 'days', observed: count, ...period.days };
  const sample = (
    id: Exclude<SampleId, 'days' | 'nights'>,
    observed: number,
    reducerMinimum = 0,
  ): RiskSample => ({
    id,
    observed,
    ...config.samples[id],
    minimum: Math.max(config.samples[id].minimum, reducerMinimum),
    target: Math.max(config.samples[id].target, reducerMinimum),
  });
  const targetDetails = targetState(target);
  const average = ratio(
    'averageCompletedDaily',
    evidence.completedElapsedMs,
    count,
    'ms',
  );
  const targetRatio = ratio(
    'usageTargetRatio',
    average.value ?? 0,
    targetDetails.durationMs ?? 0,
  );
  const nightTotal = evidence.nightDays.reduce(
    (sum, day) => sum + day.durationMs,
    0,
  );
  const qualifying = evidence.nightDays.filter(
    day => day.durationMs / minuteMs >= config.qualifyingNightMinutes,
  ).length;
  const nightCount = evidence.nightDays.length;
  const nightMean = ratio(
    'averageNightMinutes',
    nightTotal / minuteMs,
    nightCount,
    'minutes',
  );
  const nightShare = ratio('qualifyingNightShare', qualifying, nightCount);
  const switchingRate = ratio(
    'switchesPerActiveHour',
    patterns.switches,
    patterns.visitActiveMs / hourMs,
    'per-active-hour',
  );
  const quickShare = ratio(
    'quickSwitchShare',
    patterns.quickSwitches,
    patterns.switches,
  );
  const checkingRate = ratio(
    'checksPerActiveHour',
    patterns.checks,
    patterns.visitActiveMs / hourMs,
    'per-active-hour',
  );
  const checkingShare = ratio(
    'checksPerVisit',
    patterns.checks,
    patterns.visits,
  );
  const longest = reading(
    'longestBlockActiveMinutes',
    patterns.longestActiveMs / minuteMs,
    'minutes',
  );
  const invalidContinuous =
    patterns.extendedActiveMs < 0 ||
    patterns.extendedActiveMs > patterns.activeMs ||
    patterns.longestActiveMs < 0 ||
    patterns.longestActiveMs > patterns.activeMs;
  const extendedShare = ratio(
    'extendedBlockActiveShare',
    patterns.extendedActiveMs,
    patterns.activeMs,
  );
  const index = ratio(
    'fragmentationIndexUnrounded',
    patterns.briefVisits,
    patterns.visits,
    'percent',
    scoreMaximum,
  );
  const change = historical.comparison;
  const delta = ratio(
    'relativeChange',
    change?.differenceMs ?? 0,
    change?.previousMs ?? 0,
    'percent',
    scoreMaximum,
  );

  const global: RiskReason[] =
    quality.invalidRecords > 0 ? ['INVALID_EVIDENCE'] : [];
  if (evidence.period === 'today') global.push('INCOMPLETE_PERIOD');
  const integrity = (eligible: number, overlaps: number): RiskReason[] => {
    if (overlaps > 0) return ['OVERLAPPING_RECORDS'];
    if (eligible === 0 && quality.completedLegacyDates > 0)
      return ['LEGACY_ONLY'];
    if (eligible === 0 && quality.completedProvisionalDates > 0)
      return ['PROVISIONAL_EVIDENCE'];
    return [];
  };
  const make = (
    metrics: Reading[],
    components: Reading[],
    coverage: RiskCoverage,
    samples: RiskSample[],
    effectiveDates: readonly string[],
    integrityReasons: RiskReason[],
    reasons: RiskReason[] = [],
  ): IndicatorInput => ({
    metrics,
    components,
    coverage,
    samples,
    dates: effectiveDates,
    reasons: [...global, ...integrityReasons, ...reasons],
    provenanceEligible:
      quality.invalidRecords === 0 &&
      integrityReasons.length === 0 &&
      effectiveDates.length > 0,
  });

  const elapsedIntegrity = integrity(count, 0);
  const patternIntegrity = integrity(count, patterns.overlappingRecords);
  const nightIntegrity = integrity(
    nightCount,
    nightCount === 0 ? quality.excludedNightOverlaps : 0,
  );
  const historyIntegrity: RiskReason[] =
    historical.pairs.length > 0
      ? []
      : historical.legacyDates > 0
      ? ['LEGACY_ONLY']
      : historical.provisionalDates > 0
      ? ['PROVISIONAL_EVIDENCE']
      : [];
  const nightDates = evidence.nightDays.map(day => day.date);
  const activityReasons: RiskReason[] = noActivity
    ? ['NO_OBSERVED_ACTIVITY']
    : [];
  const durationMetrics = [
    reading('eligibleVisitActiveMs', patterns.visitActiveMs, 'ms'),
    reading('eligibleVisits', patterns.visits, 'count'),
  ];
  const currentDay = evidence.period === 'today' ? evidence.days[0] : undefined;

  return {
    U: make(
      [
        reading('completedElapsed', evidence.completedElapsedMs, 'ms'),
        average,
        reading('dailyTarget', targetDetails.durationMs, 'ms'),
        ...(currentDay
          ? [
              reading(
                'todayCompletedElapsed',
                evidence.descriptive.completedMs,
                'ms',
              ),
              reading(
                'todayProvisional',
                evidence.descriptive.provisionalMs,
                'ms',
              ),
            ]
          : []),
      ],
      [
        average.value === null
          ? reading(targetRatio.id, null, 'ratio')
          : targetRatio,
      ],
      dayCoverage,
      [daySample],
      dates,
      elapsedIntegrity,
      targetDetails.reason
        ? [targetDetails.reason]
        : average.value !== null && targetRatio.value === null
        ? ['INVALID_EVIDENCE']
        : [],
    ),
    N: make(
      [
        reading('eligibleNightTotal', nightTotal, 'ms'),
        reading('eligibleNightWindows', nightCount, 'count'),
        reading('qualifyingNightWindows', qualifying, 'count'),
        ...(currentDay
          ? [reading('todayRecordedNight', evidence.descriptive.nightMs, 'ms')]
          : []),
      ],
      [nightMean, nightShare],
      nightCoverage,
      [{ id: 'nights', observed: nightCount, ...period.nights }],
      nightDates,
      nightIntegrity,
    ),
    S: make(
      [
        ...durationMetrics,
        reading('eligibleTransitions', patterns.eligibleTransitions, 'count'),
        reading('switches', patterns.switches, 'count'),
        reading('quickSwitches', patterns.quickSwitches, 'count'),
      ],
      [switchingRate, quickShare],
      patternCoverage,
      [
        sample('switches', patterns.switches),
        sample('switchActiveMinutes', patterns.visitActiveMs / minuteMs),
      ],
      dates,
      patternIntegrity,
      [
        ...activityReasons,
        ...(patterns.eligibleTransitions <
        Math.max(
          config.samples.switches.minimum,
          appSwitching.minimumEligibleTransitions,
        )
          ? ['REDUCER_INELIGIBLE' as const]
          : []),
      ],
    ),
    C: make(
      [
        ...durationMetrics,
        reading('eligibleReturns', patterns.returns, 'count'),
        reading('repeatedChecks', patterns.checks, 'count'),
      ],
      [checkingRate, checkingShare],
      patternCoverage,
      [
        sample('checkingVisits', patterns.visits),
        sample('checkingActiveMinutes', patterns.visitActiveMs / minuteMs),
      ],
      dates,
      patternIntegrity,
      [
        ...activityReasons,
        ...(patterns.returns < reopening.minimumEligibleReturns
          ? ['REDUCER_INELIGIBLE' as const]
          : []),
      ],
    ),
    L: make(
      [
        reading('eligibleActiveMs', patterns.activeMs, 'ms'),
        reading('extendedActiveMs', patterns.extendedActiveMs, 'ms'),
        reading('prolongedBlocks', patterns.prolongedBlocks, 'count'),
      ],
      [
        longest,
        invalidContinuous ? { ...extendedShare, value: null } : extendedShare,
      ],
      patternCoverage,
      [daySample],
      dates,
      patternIntegrity,
      [
        ...activityReasons,
        ...(patterns.blockSessions < continuousUsage.minimumSessionCount
          ? ['REDUCER_INELIGIBLE' as const]
          : []),
        ...(invalidContinuous ? ['INVALID_EVIDENCE' as const] : []),
      ],
    ),
    F: make(
      [
        ...durationMetrics,
        reading('briefVisits', patterns.briefVisits, 'count'),
        reading(
          'existingFragmentationIndex',
          patterns.visits >= fragmentation.minimumSessionCount &&
            !patterns.overlappingRecords &&
            index.value !== null
            ? Math.round(index.value * 10) / 10
            : null,
          'percent',
        ),
      ],
      [patterns.overlappingRecords > 0 ? { ...index, value: null } : index],
      patternCoverage,
      [
        sample(
          'fragmentationVisits',
          patterns.visits,
          fragmentation.minimumSessionCount,
        ),
      ],
      dates,
      patternIntegrity,
      activityReasons,
    ),
    B: make(
      [
        reading('currentMatchedUsage', change?.currentMs ?? null, 'ms'),
        reading('historicalMatchedUsage', change?.previousMs ?? null, 'ms'),
        reading('absoluteChange', change?.differenceMs ?? null, 'ms'),
      ],
      [delta],
      historical.coverage,
      [sample('historicalPairs', historical.pairs.length)],
      historical.pairs.map(pair => pair.current),
      historyIntegrity,
      change === null
        ? [
            historical.incompatiblePairs
              ? 'INCOMPATIBLE_HISTORY'
              : 'MISSING_EVIDENCE',
          ]
        : change.previousMs === 0
        ? ['ZERO_BASELINE']
        : [],
    ),
  } satisfies Record<RiskIndicator, IndicatorInput>;
}
