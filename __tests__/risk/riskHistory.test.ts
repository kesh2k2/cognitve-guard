import {
  createRiskCheckpoint,
  decodeRiskCheckpoint,
} from '../../src/services/risk/riskCheckpoint';
import { assessRiskEvidence } from '../../src/services/risk/riskScoringService';
import { explainRiskInsight } from '../../src/services/risk/riskInsightExplanation';
import { riskTargetIdentity } from '../../src/services/risk/riskTargetService';
import {
  analyseRiskHistory,
  assessHistoryCompatibility,
  calculateDomainChanges,
  calculateHistoryChange,
  calculateRiskRegression,
} from '../../src/services/risk/riskTrendService';
import type { RiskCheckpoint } from '../../src/services/risk/riskHistoryTypes';
import { domainIds, indicatorIds } from '../../src/services/risk/riskConfig';
import {
  day,
  formulaEvidence,
  midnight,
  minute,
  today,
} from '../../test-support/riskFixtures';

const weekMs = 7 * 86_400_000;
const durationMs = 240 * minute;
const target = {
  durationMs,
  revision: 1,
  identity: riskTargetIdentity(durationMs, 1),
};
const assessment = assessRiskEvidence(formulaEvidence(), { durationMs });
const base = createRiskCheckpoint(assessment, target)!;
const envelope = (row: RiskCheckpoint) => ({
  id: row.id,
  referenceDate: row.referenceDate,
  version: row.version,
  payload: JSON.stringify(row),
  createdAtMs: row.snapshotAtMs,
  updatedAtMs: row.snapshotAtMs,
});

function point(offset: number, score: number | null): RiskCheckpoint {
  const band =
    score === null
      ? null
      : score < 25
      ? 'LOWER'
      : score < 50
      ? 'MODERATE'
      : score < 75
      ? 'ELEVATED'
      : 'HIGH';
  const dates = Array.from({ length: 6 }, (_, index) =>
    day(offset - 6 + index),
  );
  const indicators = { ...base.indicators };
  for (const key of indicatorIds)
    indicators[key] = { ...indicators[key], score, band, dates, quality: 90 };
  const domains = { ...base.domains };
  for (const key of domainIds)
    domains[key] = {
      score,
      weight: 0.25,
      contribution: score === null ? null : score / 4,
    };
  return {
    ...base,
    id: `point-${offset}`,
    referenceDate: day(offset),
    referenceAtMs: midnight(day(offset)),
    snapshotAtMs: midnight(day(offset)) + minute,
    startDate: day(offset - 6),
    endDate: day(offset - 1),
    dates,
    score,
    band,
    indicators,
    domains,
    quality: score === null ? 60 : 90,
  };
}

test('encodes and validates aggregate history without serialising protected raw state', () => {
  const saved = createRiskCheckpoint(assessment, target)!;
  expect(saved.id).toBe(base.id);
  expect(decodeRiskCheckpoint(envelope(saved), today)).toMatchObject({
    id: base.id,
    target,
    finalisation: 'current-mutable',
    score: assessment.overall.score,
  });
  expect(
    decodeRiskCheckpoint(envelope(saved), '2026-06-19')?.finalisation,
  ).toBe('historical-recorded');
  const serialized = JSON.stringify(saved);
  expect(serialized).not.toMatch(
    /permissionGeneration|clockKey|packageName|provisional|sessions/,
  );
  expect(
    createRiskCheckpoint(assessment, { ...target, durationMs: 1 }),
  ).toBeNull();
});

test.each([
  { ...envelope(base), version: 2 },
  { ...envelope(base), id: 'bad' },
  { ...envelope(base), payload: '{bad' },
  envelope({ ...base, quality: 101 }),
  envelope({ ...base, dates: [day(0)] }),
  envelope({
    ...base,
    domains: { ...base.domains, U: { ...base.domains.U, contribution: 0 } },
  }),
])('rejects malformed or unsupported stored history', row => {
  expect(decodeRiskCheckpoint(row, today)).toBeNull();
});

test('reconstructs only the schema fields, even if a payload has unrelated data', () => {
  const encoded = {
    ...envelope(base),
    payload: JSON.stringify({ ...base, rawSessions: ['sensitive'] }),
  };
  expect(JSON.stringify(decodeRiskCheckpoint(encoded, today))).not.toContain(
    'sensitive',
  );
});

test('computes absolute and relative change at full precision', () => {
  const current = point(0, 46.2);
  const prior = point(-7, 58.7);
  const change = calculateHistoryChange(current, prior);
  expect(change.absoluteChange).toBeCloseTo(-12.5, 12);
  expect(change.relativeChange).toBeCloseTo(-21.2947189, 6);
  expect(change.direction).toBe('DECREASING');
  expect(calculateHistoryChange(point(0, 60), prior).direction).toBe(
    'INCREASING',
  );
  expect(calculateHistoryChange(current, point(-7, 0))).toMatchObject({
    absoluteChange: 46.2,
    relativeChange: null,
    relativeReason: 'ZERO_PREVIOUS_SCORE',
  });
  expect(
    calculateHistoryChange(current, point(-7, null)).absoluteChange,
  ).toBeNull();
});

test.each([
  ['PERIOD_MISMATCH', { period: 'month' }],
  ['TARGET_CHANGED', { target: { ...target, identity: 'another-target' } }],
  ['MODEL_MISMATCH', { model: { ...base.model, configuration: 'changed' } }],
  [
    'MEASUREMENT_MISMATCH',
    { model: { ...base.model, measurements: 'changed-night' } },
  ],
  ['TIME_ZONE_MISMATCH', { timeZoneId: 'Pacific/Tahiti' }],
  ['HISTORY_SCOPE_CHANGED', { scopeStartMs: 0 }],
  ['RETROSPECTIVE_SCENARIO', { origin: 'retrospective-scenario' }],
  ['INSUFFICIENT_QUALITY', { quality: 40 }],
  ['INCOMPARABLE_EXPOSURE', { coverage: 0.5 }],
] as const)('rejects incompatible history with %s', (reason, change) => {
  const report = assessHistoryCompatibility(point(0, 50), {
    ...point(-7, 50),
    ...change,
  });
  expect(report.compatible).toBe(false);
  expect(report.reasons).toContain(reason);
});

test('overlapping rolling windows remain visible as descriptive checkpoints', () => {
  const current = point(0, 50);
  const overlapping = point(-1, 55);
  const prior = point(-7, 65);
  const comparison = analyseRiskHistory(current, [
    overlapping,
    prior,
    point(-20, 75),
  ]);
  expect(comparison.records).toContain(overlapping);
  expect(comparison.comparisons[0].compatibility.reasons).toContain(
    'OVERLAPPING_PERIODS',
  );
  expect(comparison.previous).toBe(prior);
  expect(comparison.missingReferenceDates).toContain(day(-3));
  expect(comparison.trend.referenceDates).toEqual([day(0), day(-7), day(-20)]);
});

test('explains a target change without attributing the score difference to behaviour', () => {
  const current = point(0, 50);
  const old = point(-7, 70);
  const previous = {
    ...old,
    target: {
      durationMs: 180 * minute,
      revision: 0,
      identity: riskTargetIdentity(180 * minute, 0),
    },
  };
  const result = explainRiskInsight(
    assessment,
    analyseRiskHistory(current, [previous]),
  );
  expect(result.history).toMatch(/no compatible previous/);
  expect(result.targetChange?.explanation).toMatch(
    /target configuration changed.*cannot be directly compared/,
  );
  expect(result.comparisonLimitations[0].reasons).toContain('TARGET_CHANGED');
});

test.each([
  [3, 'INCREASING'],
  [-2, 'DECREASING'],
  [1, 'STABLE'],
  [-1, 'STABLE'],
] as const)(
  'regresses irregular dates at %s points per week',
  (slope, direction) => {
    const data = [0, 1, 3.5, 6].map(n => ({
      atMs: 1_700_000_000_000 + n * weekMs,
      score: 40 + n * slope,
    }));
    const result = calculateRiskRegression([...data].reverse());
    expect(result.slope).toBeCloseTo(slope, 11);
    expect(result.intercept).toBeCloseTo(40, 11);
    expect(result.direction).toBe(direction);
    expect(result.spanWeeks).toBe(6);
    expect(result.sampleCount).toBe(4);
  },
);
test('rejects short, duplicated, zero-variance and nonfinite time samples', () => {
  const one = { atMs: 100, score: 42 };
  expect(calculateRiskRegression([one]).reason).toBe('INSUFFICIENT_HISTORY');
  expect(
    calculateRiskRegression([one, one, { ...one, atMs: 200 }]).reason,
  ).toBe('INVALID_TIME_COORDINATES');
  expect(calculateRiskRegression([one, one, one]).reason).toBe(
    'INVALID_TIME_COORDINATES',
  );
  expect(
    calculateRiskRegression([one, { ...one, atMs: 2 }, { ...one, atMs: NaN }])
      .slope,
  ).toBeNull();
});

test('reconciles domain changes and resolves largest-contributor ties in model order', () => {
  const current = point(0, 50);
  const past = point(-7, 40);
  const result = calculateDomainChanges(current, past);
  expect(result.sum).toBe(10);
  expect(result.largestPositive?.id).toBe('U');
  expect(
    calculateDomainChanges(
      {
        ...current,
        domains: {
          ...current.domains,
          N: { ...current.domains.N, contribution: 0 },
        },
      },
      past,
    ).reason,
  ).toBe('CONTRIBUTIONS_UNAVAILABLE');
  const reverse = calculateDomainChanges(point(0, 40), point(-7, 50));
  expect(reverse.largestNegative?.id).toBe('U');
  expect(reverse.entries.map(item => item.id)).toEqual(['U', 'N', 'L', 'I']);
});

test('compares individual scores and counts eligible persistence when the composite is unavailable', () => {
  const current = { ...point(0, 80), score: null, quality: 60 };
  const unavailable = point(-14, null);
  const rows = [point(-7, 60), unavailable, point(-21, 40), point(-28, 20)];
  const result = analyseRiskHistory(current, rows);
  expect(result.change).toBeNull();
  expect(result.trend.sampleCount).toBe(3);
  const usage = result.indicators[0];
  expect(usage.change?.absoluteChange).toBe(20);
  expect(usage.persistence).toMatchObject({
    numerator: 2,
    denominator: 4,
    percentage: 50,
  });
  expect(usage.persistence.referenceDates).not.toContain(
    unavailable.referenceDate,
  );
  expect(
    analyseRiskHistory(point(0, null), rows).indicators[0].persistence
      .denominator,
  ).toBe(3);
});

test('keeps an unavailable no-activity checkpoint and retrospective origin explicit', () => {
  const zero = {
    ...base,
    score: null,
    band: null,
    assessmentState: 'no-observed-activity' as const,
    domains: Object.fromEntries(
      domainIds.map(id => [id, { ...base.domains[id], contribution: null }]),
    ) as RiskCheckpoint['domains'],
  };
  expect(decodeRiskCheckpoint(envelope(zero), today)?.assessmentState).toBe(
    'no-observed-activity',
  );
  const scenario = createRiskCheckpoint(
    assessment,
    target,
    'retrospective-scenario',
  )!;
  expect(scenario.origin).toBe('retrospective-scenario');
  expect(decodeRiskCheckpoint(envelope(scenario), today)).toBeNull();
});
