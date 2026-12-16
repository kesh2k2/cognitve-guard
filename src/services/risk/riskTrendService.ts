import { domainIds, indicatorIds, weightTolerance } from './riskConfig';
import { historyRules } from './riskHistoryTypes';
import type { HistoryReason, RiskCheckpoint } from './riskHistoryTypes';
import type { RiskIndicator } from './riskTypes';

const weekMs = 7 * 86_400_000;
const bandsForPersistence = new Set(['ELEVATED', 'HIGH']);
const finiteScore = (value: number | null): value is number =>
  value !== null && Number.isFinite(value) && value >= 0 && value <= 100;
const datesCount = (row: RiskCheckpoint) => (row.period === 'week' ? 6 : 29);

export function assessHistoryCompatibility(
  current: RiskCheckpoint,
  previous: RiskCheckpoint,
  indicator?: RiskIndicator,
) {
  const reasons: HistoryReason[] = [];
  if (current.origin !== 'recorded' || previous.origin !== 'recorded')
    reasons.push('RETROSPECTIVE_SCENARIO');
  if (current.period !== previous.period) reasons.push('PERIOD_MISMATCH');
  if (
    current.model.id !== previous.model.id ||
    current.model.version !== previous.model.version ||
    current.model.configuration !== previous.model.configuration
  )
    reasons.push('MODEL_MISMATCH');
  if (current.model.measurements !== previous.model.measurements)
    reasons.push('MEASUREMENT_MISMATCH');
  if (
    current.target.identity !== previous.target.identity ||
    current.target.durationMs !== previous.target.durationMs
  )
    reasons.push('TARGET_CHANGED');
  if (current.scopeStartMs !== previous.scopeStartMs)
    reasons.push('HISTORY_SCOPE_CHANGED');
  if (current.timeZoneId !== previous.timeZoneId)
    reasons.push('TIME_ZONE_MISMATCH');

  const earlier =
    current.referenceDate > previous.referenceDate ? previous : current;
  const later = earlier === previous ? current : previous;
  if (earlier.referenceDate >= later.startDate)
    reasons.push('OVERLAPPING_PERIODS');
  const a = indicator ? current.indicators[indicator] : current;
  const b = indicator ? previous.indicators[indicator] : previous;
  const quality = Math.min(a.quality, b.quality);
  if (!finiteScore(a.score) || !finiteScore(b.score))
    reasons.push('SCORE_UNAVAILABLE');
  if (!finiteScore(quality) || quality < historyRules.minimumQuality)
    reasons.push('INSUFFICIENT_QUALITY');
  if (
    Math.abs(a.coverage - b.coverage) >
      historyRules.maximumCoverageDifference ||
    Math.abs(
      a.dates.length / datesCount(current) -
        b.dates.length / datesCount(previous),
    ) > historyRules.maximumCohortFractionDifference
  )
    reasons.push('INCOMPARABLE_EXPOSURE');
  return { compatible: reasons.length === 0, reasons, quality };
}

export function calculateHistoryChange(
  current: RiskCheckpoint,
  previous: RiskCheckpoint,
  indicator?: RiskIndicator,
) {
  const compatibility = assessHistoryCompatibility(
    current,
    previous,
    indicator,
  );
  const currentScore = indicator
    ? current.indicators[indicator].score
    : current.score;
  const previousScore = indicator
    ? previous.indicators[indicator].score
    : previous.score;
  const absoluteChange =
    compatibility.compatible &&
    finiteScore(currentScore) &&
    finiteScore(previousScore)
      ? currentScore - previousScore
      : null;
  const relative =
    absoluteChange !== null && previousScore !== null && previousScore > 0
      ? 100 * (absoluteChange / previousScore)
      : null;
  const relativeChange =
    relative !== null && Number.isFinite(relative) ? relative : null;
  const relativeReason =
    absoluteChange !== null && previousScore === 0
      ? ('ZERO_PREVIOUS_SCORE' as const)
      : null;
  const direction =
    absoluteChange === null
      ? 'UNAVAILABLE'
      : absoluteChange < 0
      ? 'DECREASING'
      : absoluteChange > 0
      ? 'INCREASING'
      : 'STABLE';
  return {
    currentScore,
    previousScore,
    absoluteChange,
    relativeChange,
    relativeReason,
    direction,
    compatibility,
  } as const;
}

export type RegressionPoint = Readonly<{ atMs: number; score: number }>;
export function calculateRiskRegression(
  points: readonly RegressionPoint[],
  stableTolerance = historyRules.stablePointsPerWeek as number,
) {
  const unavailable = (reason: HistoryReason) => ({
    direction: 'UNAVAILABLE' as const,
    slope: null,
    intercept: null,
    sampleCount: points.length,
    spanWeeks: null,
    referenceAtMs: null,
    reason,
  });
  if (points.length < historyRules.minimumSamples)
    return unavailable('INSUFFICIENT_HISTORY');
  const sorted = [...points].sort((a, b) => a.atMs - b.atMs);
  if (
    !Number.isFinite(stableTolerance) ||
    stableTolerance < 0 ||
    sorted.some(
      (point, index) =>
        !Number.isSafeInteger(point.atMs) ||
        point.atMs < 0 ||
        !finiteScore(point.score) ||
        (index > 0 && sorted[index - 1].atMs === point.atMs),
    )
  )
    return unavailable('INVALID_TIME_COORDINATES');
  const referenceAtMs = sorted[0].atMs;
  const rows = sorted.map(point => ({
    x: (point.atMs - referenceAtMs) / weekMs,
    y: point.score,
  }));
  const meanX = rows.reduce((sum, row) => sum + row.x, 0) / rows.length;
  const meanY = rows.reduce((sum, row) => sum + row.y, 0) / rows.length;
  const variance = rows.reduce((sum, row) => sum + (row.x - meanX) ** 2, 0);
  const covariance = rows.reduce(
    (sum, row) => sum + (row.x - meanX) * (row.y - meanY),
    0,
  );
  if (variance <= 0) return unavailable('INVALID_TIME_COORDINATES');
  const slope = covariance / variance;
  const intercept = meanY - slope * meanX;
  if (!Number.isFinite(slope) || !Number.isFinite(intercept))
    return unavailable('INVALID_TIME_COORDINATES');
  const direction =
    slope < -stableTolerance
      ? 'DECREASING'
      : slope > stableTolerance
      ? 'INCREASING'
      : 'STABLE';
  return {
    direction,
    slope,
    intercept,
    referenceAtMs,
    spanWeeks: rows[rows.length - 1].x,
    sampleCount: rows.length,
    reason: null,
  } as const;
}

export function calculateDomainChanges(
  current: RiskCheckpoint,
  previous: RiskCheckpoint,
) {
  const change = calculateHistoryChange(current, previous);
  const unavailable = {
    entries: [],
    largestPositive: null,
    largestNegative: null,
    sum: null,
    reason: 'CONTRIBUTIONS_UNAVAILABLE' as const,
  };
  if (change.absoluteChange === null) return unavailable;
  const entries = domainIds.flatMap(id => {
    const a = current.domains[id];
    const b = previous.domains[id];
    return a.contribution === null ||
      b.contribution === null ||
      a.weight !== b.weight
      ? []
      : [
          {
            id,
            weight: a.weight,
            current: a.contribution,
            previous: b.contribution,
            change: a.contribution - b.contribution,
          },
        ];
  });
  const sum = entries.reduce((total, row) => total + row.change, 0);
  if (
    entries.length !== domainIds.length ||
    !Number.isFinite(sum) ||
    Math.abs(sum - change.absoluteChange) > 400 * weightTolerance
  )
    return unavailable;
  const largestPositive =
    [...entries]
      .sort((a, b) => b.change - a.change)
      .find(row => row.change > 0) ?? null;
  const largestNegative =
    [...entries]
      .sort((a, b) => a.change - b.change)
      .find(row => row.change < 0) ?? null;
  return { entries, largestPositive, largestNegative, reason: null, sum };
}

function comparableSeries(
  current: RiskCheckpoint,
  history: readonly RiskCheckpoint[],
  indicator?: RiskIndicator,
) {
  const value = indicator ? current.indicators[indicator] : current;
  const series: RiskCheckpoint[] =
    finiteScore(value.score) && value.quality >= historyRules.minimumQuality
      ? [current]
      : [];
  const currentEligible = series.length > 0;
  const measurementReasons = [
    'SCORE_UNAVAILABLE',
    'INSUFFICIENT_QUALITY',
    'INCOMPARABLE_EXPOSURE',
  ];
  for (const previous of history) {
    const last = series[series.length - 1] ?? current;
    const reading = indicator ? previous.indicators[indicator] : previous;
    if (
      !finiteScore(reading.score) ||
      reading.quality < historyRules.minimumQuality ||
      previous.referenceDate >= last.startDate
    )
      continue;
    const compatibility = assessHistoryCompatibility(
      current,
      previous,
      indicator,
    );
    if (
      currentEligible
        ? !compatibility.compatible
        : compatibility.reasons.some(
            reason => !measurementReasons.includes(reason),
          )
    )
      continue;
    if (
      last !== current &&
      !assessHistoryCompatibility(last, previous, indicator).compatible
    )
      continue;
    series.push(previous);
  }
  return series;
}

function missingDates(
  current: RiskCheckpoint,
  rows: readonly RiskCheckpoint[],
) {
  const found = new Set(
    rows.filter(row => row.origin === 'recorded').map(row => row.referenceDate),
  );
  const oldest = rows.reduce(
    (date, row) =>
      row.origin === 'recorded' && row.referenceDate < date
        ? row.referenceDate
        : date,
    current.referenceDate,
  );
  const start = Date.parse(oldest);
  const end = Date.parse(current.referenceDate);
  const missing: string[] = [];
  for (
    let offset = 1;
    offset < historyRules.retentionDates && end - offset * 86_400_000 >= start;
    offset++
  ) {
    const date = new Date(end - offset * 86_400_000).toISOString().slice(0, 10);
    if (!found.has(date)) missing.push(date);
  }
  return missing;
}

export function analyseRiskHistory(
  current: RiskCheckpoint,
  records: readonly RiskCheckpoint[],
) {
  const rows = records
    .filter(row => row.id !== current.id)
    .sort(
      (a, b) =>
        b.referenceAtMs - a.referenceAtMs ||
        b.snapshotAtMs - a.snapshotAtMs ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  const series = comparableSeries(current, rows);
  const previous = series[0] === current ? series[1] ?? null : null;
  const missingReferenceDates = missingDates(current, rows);
  const indicators = indicatorIds.map(id => {
    const observations = comparableSeries(current, rows, id);
    const prior = observations[0] === current ? observations[1] ?? null : null;
    const persistenceRows = observations.filter(row =>
      finiteScore(row.indicators[id].score),
    );
    const eligible = persistenceRows.length;
    const elevated = persistenceRows.filter(row =>
      bandsForPersistence.has(row.indicators[id].band ?? ''),
    ).length;
    return {
      id,
      previous: prior,
      change: prior ? calculateHistoryChange(current, prior, id) : null,
      persistence: {
        percentage:
          eligible >= historyRules.minimumSamples
            ? (100 * elevated) / eligible
            : null,
        numerator: elevated,
        denominator: eligible,
        minimum: historyRules.minimumSamples,
        referenceDates: persistenceRows.map(row => row.referenceDate),
        effectiveDates: persistenceRows.flatMap(
          row => row.indicators[id].dates,
        ),
        missingReferenceDates,
        limitation:
          'The percentage describes repeated recorded patterns over the eligible periods.',
      },
    };
  });
  const trend = calculateRiskRegression(
    series.flatMap(row =>
      row.score === null ? [] : [{ atMs: row.referenceAtMs, score: row.score }],
    ),
  );
  const comparisons = rows.map(row => ({
    record: row,
    compatibility: assessHistoryCompatibility(current, row),
  }));
  return {
    period: current.period,
    current,
    previous,
    observations: current.dates,
    records: rows,
    comparisons,
    missingReferenceDates,
    indicators,
    change: previous ? calculateHistoryChange(current, previous) : null,
    contributionChanges: previous
      ? calculateDomainChanges(current, previous)
      : null,
    trend: {
      ...trend,
      referenceDates: series.map(row => row.referenceDate),
      records: series,
    },
    reasons: previous ? [] : ['INSUFFICIENT_HISTORY' as const],
    ruleVersion: historyRules.version,
    limitation:
      'Recorded periods may be missing. Trends describe comparable observations and have no clinical or predictive interpretation.',
  };
}

export type RiskHistoryAnalysis = ReturnType<typeof analyseRiskHistory>;
