import { calculateAppSwitching } from '../../src/services/behaviour/appSwitchingService';
import { prepareBehaviourDataset } from '../../src/services/behaviour/behaviourDataService';
import { calculateContinuousUsage } from '../../src/services/behaviour/continuousUsageService';
import { calculateFragmentation } from '../../src/services/behaviour/fragmentationService';
import { calculateRapidReopening } from '../../src/services/behaviour/rapidReopeningService';
import { calculateNightTimeAnalytics } from '../../src/services/usage/nightTimeAnalyticsService';
import { calculateSessionAnalytics } from '../../src/services/usage/sessionAnalyticsService';
import { compareReportUsage } from '../../src/services/usage/usageComparisonService';
import { summarizeUsageSnapshot } from '../../src/services/usage/usageSnapshotService';
import { assessRiskEvidence } from '../../src/services/risk/riskScoringService';
import {
  day,
  eligibleRawFixture,
  evidenceFor,
  midnight,
  minute,
  now,
  rawFixture,
  visit,
  withDailyObservationGaps,
} from '../../test-support/riskFixtures';

const target = { durationMs: 60 * minute };

test('the same 96.3% coverage can lose every night when gaps fall inside the night window', () => {
  const evidence = evidenceFor(withDailyObservationGaps('week', 4));
  const assessment = assessRiskEvidence(evidence, target);
  expect(
    evidence.dayCoverage.observedMs / evidence.dayCoverage.expectedMs,
  ).toBeCloseTo(0.963, 8);
  expect(evidence.nightDays).toEqual([]);
  expect(evidence.descriptive.nightMs).toBe(6 * 90 * minute);
  expect(assessment.indicators.N).toMatchObject({
    score: null,
    reasons: expect.arrayContaining(['INSUFFICIENT_SAMPLE']),
  });
  expect(assessment.overall.score).toBeNull();
});

test.each(['week', 'month'] as const)(
  '%s can have 96.3%% elapsed coverage and zero eligible completed dates',
  period => {
    const evidence = evidenceFor(withDailyObservationGaps(period), period);
    const result = assessRiskEvidence(evidence, target);
    const { observedMs, expectedMs } = evidence.dayCoverage;
    expect(observedMs / expectedMs).toBeCloseTo(0.963, 8);
    expect(evidence.effectiveDates).toEqual([]);
    expect(evidence.days.filter(item => item.completed)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          gapCount: 1,
          exclusions: ['OBSERVATION_GAPS'],
        }),
      ]),
    );
    expect(
      evidence.days
        .filter(item => item.completed)
        .every(item => item.gapCount === 1 && !item.full),
    ).toBe(true);
    expect(evidence.descriptive).toMatchObject({
      partial: true,
      switches: expect.any(Number),
    });
    expect(result.indicators.N.score).toBeCloseTo(80);
    for (const id of ['U', 'S', 'C', 'L', 'F', 'B'] as const)
      expect(result.indicators[id].score).toBeNull();
    expect(result.overall).toMatchObject({
      score: null,
      reasons: expect.arrayContaining([
        'INCOMPATIBLE_COHORT',
        'REQUIRED_DOMAIN_UNAVAILABLE',
      ]),
    });
  },
);

test.each(['week', 'month'] as const)(
  '%s computes each indicator and the genuine composite from session data',
  period => {
    const evidence = evidenceFor(eligibleRawFixture(period), period);
    expect(evidence.effectiveDates).toHaveLength(period === 'week' ? 6 : 29);
    const assessment = assessRiskEvidence(evidence, target);
    const { indicators } = assessment;
    const switching = 60 * ((23 / 2.1 - 5) / 25) + 40;
    const checking = 60 * ((22 / 2.1 - 2) / 13) + 40;
    expect(indicators.U.score).toBeCloseTo(100);
    expect(indicators.N.score).toBeCloseTo(80);
    expect(indicators.S.score).toBeCloseTo(switching);
    expect(indicators.C.score).toBeCloseTo(checking);
    expect(indicators.L.score).toBeCloseTo(80);
    expect(indicators.F.score).toBeCloseTo(100);
    expect(indicators.B.score).toBeCloseTo(100);
    expect(assessment.overall.score).toBeCloseTo(
      (260 + (switching + checking + 100) / 3) / 4,
    );
    expect(assessment.overall.classification).toBe('HIGH');
  },
);

test('ongoing carry-in stays provisional on both sides of midnight in shared measurements', () => {
  const raw = rawFixture();
  const boundary = midnight(day(0));
  raw.provisional = {
    packageName: 'a',
    startMs: boundary - minute,
    endMs: now,
  };
  raw.observed = [
    { startMs: raw.rangeStartMs, endMs: boundary - minute },
    { startMs: boundary, endMs: now },
  ];
  const evidence = evidenceFor(raw);
  expect(evidence.effectiveDates).not.toContain(day(-1));
  expect(evidence.days.find(item => item.date === day(-1))).toMatchObject({
    exclusions: ['OBSERVATION_GAPS', 'PROVISIONAL_USAGE'],
    provisionalMs: minute,
  });
  const priorDay = { startDate: day(-1), endDate: day(-1) };
  expect(summarizeUsageSnapshot(raw, priorDay)).toMatchObject({
    completedUsageMs: null,
    provisionalUsageMs: minute,
    daily: [{ coverage: 'partial', completedMs: null }],
  });
  expect(evidenceFor(raw, 'today').descriptive).toMatchObject({
    completedMs: 0,
    provisionalMs: now - boundary,
  });
});

test('reconciles completed elapsed, night, switches, checks, visits, blocks and history on identical dates', () => {
  const sessions = [
    ...Array.from({ length: 44 }, (_, index) =>
      visit(-2, 22 * 60 + index * 2.25, 2, index % 2 ? 'a' : 'b'),
    ),
    visit(-4, 2 * 60, 65),
    visit(-11, 2 * 60, 30),
    visit(-9, 22 * 60, 50),
    visit(0, 8 * 60, 12),
  ];
  const raw = rawFixture('week', sessions);
  const snapshot = evidenceFor(raw);
  const dates = { startDate: day(-6), endDate: day(-1) };
  const dataset = prepareBehaviourDataset(raw.sessions, {
    ...dates,
    scope: 'overall',
  });
  const switches = calculateAppSwitching(dataset)!;
  const checks = calculateRapidReopening(dataset);
  const continuous = calculateContinuousUsage(dataset);
  const fragmentation = calculateFragmentation(dataset);
  const night = calculateNightTimeAnalytics(
    calculateSessionAnalytics(dataset.sessions, dates.startDate, dates.endDate),
  );
  const usage = summarizeUsageSnapshot(raw, dates);
  const history = compareReportUsage(
    raw,
    dates.startDate,
    dates.endDate,
    day(-13),
  );
  const result = assessRiskEvidence(snapshot, target);

  expect(snapshot.completedElapsedMs).toBe(usage.elapsedCompletedMs);
  expect(
    snapshot.nightDays.reduce((sum, date) => sum + date.durationMs, 0),
  ).toBe(night.nightDurationMs);
  expect(snapshot.patterns).toMatchObject({
    switches: switches.totalSwitchCount,
    quickSwitches: switches.rapidSwitchCount,
    eligibleTransitions: switches.eligibleTransitionCount,
    checks: checks.repeatedCheckCount,
    visits: fragmentation.eligibleSessionCount,
    longestActiveMs: continuous.longestActiveUsageDurationMs,
    extendedActiveMs: continuous.totalExtendedUsageDurationMs,
  });
  expect(result.indicators.F.metrics).toContainEqual(
    expect.objectContaining({
      id: 'existingFragmentationIndex',
      value: fragmentation.fragmentationIndex,
    }),
  );
  expect(snapshot.historical.comparison).toEqual(history.change);
  expect(result.overall.score).not.toBeNull();
  expect(snapshot.effectiveDates).toHaveLength(6);
});

test('zero usage requires observation and does not create event ratios or a composite', () => {
  const assessment = assessRiskEvidence(evidenceFor(), target);
  expect(assessment.status).toBe('no-observed-activity');
  expect(assessment.overall.reasons).toContain('NO_OBSERVED_ACTIVITY');
  expect(assessment.overall.score).toBeNull();
  expect(assessment.indicators.U.score).toBe(0);
  expect(assessment.indicators.N.score).toBe(0);
  for (const id of ['S', 'C', 'F'] as const) {
    expect(assessment.indicators[id].score).toBeNull();
    expect(
      assessment.indicators[id].components.some(
        component => component.value === null,
      ),
    ).toBe(true);
  }
  const missing = assessRiskEvidence(
    evidenceFor({ ...rawFixture(), observed: [] }),
    target,
  );
  expect(missing.status).toBe('unavailable');
  expect(missing.indicators.U.reasons).toContain('INSUFFICIENT_COVERAGE');
});

test('separates zero repeated checks with adequate evidence from insufficient samples', () => {
  const visits = Array.from({ length: 22 }, (_, index) =>
    visit(-1, 60 + index * 10, 6),
  );
  const result = assessRiskEvidence(
    evidenceFor(rawFixture('week', visits)),
    target,
  );
  expect(result.indicators.C).toMatchObject({ score: 0, eligible: true });
  expect(result.indicators.S.reasons).toContain('INSUFFICIENT_SAMPLE');
  expect(result.overall.score).toBeNull();
  const sparse = assessRiskEvidence(
    evidenceFor(rawFixture('week', visits.slice(0, 3))),
    target,
  );
  expect(sparse.indicators.C.reasons).toContain('INSUFFICIENT_SAMPLE');
});

test('zero historical baseline keeps an absolute difference, and negative change is descriptive', () => {
  const positive = assessRiskEvidence(
    evidenceFor(rawFixture('week', [visit(-3, 500, 23)])),
    target,
  );
  expect(positive.behaviouralChange).toMatchObject({
    score: null,
    reasons: ['ZERO_BASELINE'],
  });
  expect(positive.behaviouralChange.metrics).toContainEqual(
    expect.objectContaining({ id: 'absoluteChange', value: 23 * minute }),
  );
  const negative = assessRiskEvidence(
    evidenceFor(rawFixture('week', [visit(-10, 500, 30), visit(-3, 500, 15)])),
  );
  expect(negative.behaviouralChange.score).toBe(0);
  expect(negative.behaviouralChange.components[0].value).toBe(-50);
});

test('historical evidence needs sufficiently observed matched windows and mixture is elapsed union', () => {
  const raw = rawFixture('week', [
    visit(-3, 100, 30),
    visit(-3, 110, 30, 'b'),
    visit(-10, 100, 20),
  ]);
  const union = evidenceFor(raw);
  expect(union.historical.comparison).toMatchObject({
    currentMs: 40 * minute,
    previousMs: 20 * minute,
  });
  raw.observed = [{ startMs: midnight(day(-6)), endMs: now }];
  const assessment = assessRiskEvidence(evidenceFor(raw), target);
  expect(assessment.behaviouralChange.reasons).toEqual(
    expect.arrayContaining(['MISSING_EVIDENCE', 'INSUFFICIENT_COVERAGE']),
  );
  raw.observed = [{ startMs: raw.rangeStartMs, endMs: now }];
  raw.comparisonThroughMs = midnight(day(-6)) + minute;
  expect(evidenceFor(raw).historical.pairs).toEqual([]);
});

test('excludes current, legacy and provisional windows from the completed cohort', () => {
  const raw = rawFixture('week', [visit(-2, 100, 20), visit(0, 400, 40)]);
  raw.provisional = { packageName: 'a', startMs: now - 5 * minute, endMs: now };
  raw.records = [
    {
      packageName: 'legacy',
      appName: null,
      usageDate: day(-3),
      source: 'legacy-aggregate',
      totalTimeInForeground: 100,
      firstTimeStamp: 0,
      lastTimeStamp: 0,
    },
  ];
  const snapshot = evidenceFor(raw);
  expect(snapshot.completedElapsedMs).toBe(20 * minute);
  expect(snapshot.todayCompletedMs).toBe(40 * minute);
  expect(snapshot.days.at(-1)?.provisionalMs).toBe(5 * minute);
  expect(snapshot.effectiveDates).not.toContain(day(-3));
  const today = rawFixture('today', [visit(0, 400, 40)]);
  today.provisional = raw.provisional;
  const descriptive = assessRiskEvidence(evidenceFor(today, 'today'), target);
  expect(descriptive.status).toBe('descriptive');
  expect(descriptive.evidence.todayCompletedMs).toBe(40 * minute);
  expect(descriptive.overall.score).toBeNull();

  raw.records = Array.from({ length: 6 }, (_, index) => ({
    ...raw.records![0],
    usageDate: day(index - 6),
  }));
  expect(
    assessRiskEvidence(evidenceFor(raw), target).indicators.F.reasons,
  ).toContain('LEGACY_ONLY');
});

test('does not create a visit, return, transition or continuous block across a coverage gap', () => {
  const raw = rawFixture('week', [
    visit(-4, 23 * 60 + 49, 10.9),
    visit(-3, 0.1, 10, 'b'),
    visit(-3, 10.3, 10),
    visit(-2, -1, 2),
  ]);
  const boundary = midnight(day(-3));
  raw.observed = [
    { startMs: raw.rangeStartMs, endMs: boundary - 1000 },
    { startMs: boundary + 1000, endMs: now },
  ];
  const snapshot = evidenceFor(raw);
  expect(snapshot.effectiveDates).not.toContain(day(-4));
  expect(snapshot.effectiveDates).not.toContain(day(-3));
  expect(snapshot.patterns).toMatchObject({
    switches: 0,
    checks: 0,
    visits: 0,
    longestActiveMs: minute,
  });
});

test('reports overlap only where it prevents reliable interpretation', () => {
  const raw = rawFixture('week', [
    visit(-2, 1000, 40),
    visit(-2, 1020, 40, 'b'),
  ]);
  const result = assessRiskEvidence(evidenceFor(raw), target);
  expect(result.evidence.completedElapsedMs).toBe(60 * minute);
  expect(result.indicators.U.eligible).toBe(true);
  expect(result.indicators.N.eligible).toBe(true);
  expect(result.indicators.L.reasons).toContain('OVERLAPPING_RECORDS');
  expect(result.indicators.S.reasons).toContain('OVERLAPPING_RECORDS');
  expect(result.indicators.F.reasons).toContain('OVERLAPPING_RECORDS');

  raw.sessions = [visit(-2, 23 * 60, 40), visit(-2, 23 * 60 + 20, 20, 'b')];
  expect(evidenceFor(raw).nightDays.map(date => date.date)).not.toContain(
    day(-2),
  );
});

test('deduplicates without mutation or nondeterminism, and rejects invalid rows', () => {
  const session = Object.freeze(visit(-1, 500, 40));
  const raw = rawFixture('week', [session, session]);
  const before = JSON.stringify(raw);
  Object.freeze(raw.sessions);
  Object.freeze(raw);
  const first = assessRiskEvidence(evidenceFor(raw), target);
  expect(first).toEqual(assessRiskEvidence(evidenceFor(raw), target));
  expect(JSON.stringify(raw)).toBe(before);
  expect(first.evidence.quality.duplicateRecords).toBe(1);
  expect(first.evidence.completedElapsedMs).toBe(40 * minute);
  expect(Object.isFrozen(first.evidence.days[0])).toBe(true);
  const malformed = assessRiskEvidence(
    evidenceFor({ ...raw, sessions: [{ ...session, durationMs: 99 }] }),
    target,
  );
  expect(malformed.indicators.U).toMatchObject({
    score: null,
    quality: { score: 0 },
  });
  expect(malformed.indicators.U.reasons).toContain('INVALID_EVIDENCE');
});

test('uses 29 completed local dates for a rolling Month ending today', () => {
  const evidence = evidenceFor(rawFixture('month'), 'month');
  const result = assessRiskEvidence(evidence, target);
  expect(evidence.effectiveDates).toHaveLength(29);
  expect(evidence.historical.pairs).toHaveLength(29);
  expect(result.indicators.U.quality.samples[0]).toMatchObject({
    minimum: 7,
    target: 21,
  });
  expect(result.indicators.N.quality.samples[0]).toMatchObject({
    minimum: 7,
    target: 21,
  });
});
