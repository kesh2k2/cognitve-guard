import { riskPeriodDates } from '../../src/services/risk/riskEvidenceService';
import { compareCompletedElapsedUsage } from '../../src/services/usage/usageComparisonService';
import {
  candidatePolicy,
  dailyThresholds,
  evaluateCoverageAwareRisk,
  passesCoverage,
} from '../../test-support/coverageAwareRiskEvaluation';
import {
  day,
  eligibleRawFixture,
  evidenceFor,
  midnight,
  minute,
  now,
  rawFixture,
  visit,
} from '../../test-support/riskFixtures';
import type {
  UsageRangeSnapshot,
  UsageWindow,
} from '../../src/services/usage/usageRangeService';

const target = { durationMs: 60 * minute };
const gap = (offset: number, time: number, durationMs: number) => {
  const startMs = midnight(day(offset)) + time * minute;
  return { startMs, endMs: startMs + durationMs };
};
const mask = (
  raw: UsageRangeSnapshot,
  gaps: UsageWindow[],
): UsageRangeSnapshot => {
  let cursor = raw.rangeStartMs;
  const observed = [...gaps]
    .sort((a, b) => a.startMs - b.startMs)
    .flatMap(window => {
      const startMs = cursor;
      cursor = Math.max(cursor, window.endMs);
      return startMs < window.startMs
        ? [{ startMs, endMs: window.startMs }]
        : [];
    });
  return {
    ...raw,
    observed: [...observed, { startMs: cursor, endMs: raw.rangeEndMs }],
  };
};

const known = [
  [85_458_274, 23],
  [84_325_057, 39],
  [77_724_759, 55],
  [83_204_953, 35],
  [84_655_481, 36],
] as const;
const civilDay = 86_400_000;

test('evaluates the five supplied dates at exact thresholds and preserves the missing date', () => {
  expect(
    dailyThresholds.map(
      threshold =>
        known.filter(([observed]) =>
          passesCoverage(observed, civilDay, threshold),
        ).length,
    ),
  ).toEqual([4, 4, 3, 1, 0, 0]);
  expect(passesCoverage(77_724_759, civilDay, 90)).toBe(false);
  expect(passesCoverage(95, 100, 95)).toBe(true);

  // Synthetic gap locations and sessions. The five total durations and counts alone come from the device.
  const raw = eligibleRawFixture('week');
  const missing = known.flatMap(([observed, count], index) => {
    const unknown = civilDay - observed;
    const even = Math.floor(unknown / count);
    const remainder = unknown % count;
    let cursor = 12 * 60 * minute;
    return Array.from({ length: count }, (_, i) => {
      const duration = even + (i < remainder ? 1 : 0);
      const window = gap(index - 6, cursor / minute, duration);
      cursor += duration + minute;
      return window;
    });
  });
  missing.push(gap(-1, 0, civilDay));
  const replay = evaluateCoverageAwareRisk(mask(raw, missing), 'week', {
    durationMs: 240 * minute,
  });
  expect(replay.dates.map(date => date.daily.observedMs)).toEqual([
    ...known.map(([observed]) => observed),
    0,
  ]);
  expect(replay.dates.map(date => date.gapCount)).toEqual([
    ...known.map(([, count]) => count),
    1,
  ]);
  expect(replay.effectiveDates).toHaveLength(4);
  expect(replay.recordedIndex.score).toBeNull();
  expect(replay.recordedIndex.quality.score).toBeLessThan(70);
  expect(replay.strict.effectivePeriod.dates).toHaveLength(0);
});

test.each(['week', 'month'] as const)(
  'complete %s data reproduces the strict result and bounds',
  period => {
    const result = evaluateCoverageAwareRisk(
      eligibleRawFixture(period),
      period,
      target,
    );
    expect(result.strict.model.version).toBe('1.0');
    expect(result.model).toEqual({
      id: 'PDBRI',
      version: '1.1',
      policy: candidatePolicy,
    });
    expect(result.indicators.U.modelVersion).toBe('1.1');
    expect(result.recordedIndex.score).toBeCloseTo(
      result.strict.overall.score!,
    );
    expect(result.fullPeriodScoreBounds?.lower).toBeCloseTo(
      result.strict.overall.score!,
    );
    expect(result.fullPeriodScoreBounds?.upper).toBeCloseTo(
      result.strict.overall.score!,
    );
    expect(result.stableCohortBand).toBe('HIGH');
    expect(result.indicators.B.score).toBe(result.strict.indicators.B.score);
  },
);

test('identical high coverage can keep a replay available or eliminate every eligible night', () => {
  const raw = eligibleRawFixture('week');
  const run = (at: number) =>
    evaluateCoverageAwareRisk(
      mask(
        raw,
        Array.from({ length: 6 }, (_, i) => gap(i - 6, at, 3_196_800)),
      ),
      'week',
      target,
    );
  const midday = run(12 * 60);
  const overnight = run(4 * 60);
  expect(midday.dates.map(dayEntry => dayEntry.daily.observedMs)).toEqual(
    overnight.dates.map(dayEntry => dayEntry.daily.observedMs),
  );
  expect(midday.strict.overall.score).toBeNull();
  expect(midday.recordedIndex.score).toBeCloseTo(84.45054945);
  expect(midday.indicatorBounds.U).toEqual({ lower: 100, upper: 100 });
  expect(midday.fullPeriodScoreBounds).toEqual({ lower: 55, upper: 95 });
  expect(midday.stableCohortBand).toBeNull();
  expect(midday.indicators.B.score).toBeNull();
  expect(
    overnight.dates.every(entry => entry.dailyEligible && !entry.nightEligible),
  ).toBe(true);
  expect(overnight.recordedIndex.score).toBeNull();
  const concentrated = mask(raw, [gap(-1, 4 * 60, 35 * minute)]);
  const nightCap = evaluateCoverageAwareRisk(concentrated, 'week', target);
  expect(nightCap.dates[5].dailyEligible).toBe(true);
  expect(nightCap.dates[5].nightEligible).toBe(false);
  expect(
    evaluateCoverageAwareRisk(concentrated, 'week', target, {
      ...candidatePolicy,
      longestNightGapMs: Infinity,
    }).dates[5].nightEligible,
  ).toBe(true);
  const month = evaluateCoverageAwareRisk(
    mask(
      eligibleRawFixture('month'),
      Array.from({ length: 29 }, (_, i) => gap(i - 29, 12 * 60, 3_196_800)),
    ),
    'month',
    target,
  );
  expect(month.effectiveDates).toHaveLength(29);
  expect(month.strict.overall.score).toBeNull();
  expect(month.recordedIndex.score).toBeCloseTo(midday.recordedIndex.score!);
  expect(month.fullPeriodScoreBounds).toEqual(midday.fullPeriodScoreBounds);
});

test('a capped long gap and multiple short gaps produce different eligibility at the same coverage', () => {
  const raw = eligibleRawFixture('week');
  const long = mask(raw, [gap(-1, 12 * 60, 70 * minute)]);
  const short = mask(raw, [
    gap(-1, 12 * 60, 35 * minute),
    gap(-1, 14 * 60, 35 * minute),
  ]);
  const excluded = evaluateCoverageAwareRisk(long, 'week', target);
  const retained = evaluateCoverageAwareRisk(short, 'week', target);
  expect(excluded.dates[5].daily.observedMs).toBe(
    retained.dates[5].daily.observedMs,
  );
  expect(excluded.effectiveDates).toHaveLength(5);
  expect(excluded.fullPeriodScoreBounds).toBeNull();
  expect(retained.effectiveDates).toHaveLength(6);
  expect(
    evaluateCoverageAwareRisk(long, 'week', target, {
      ...candidatePolicy,
      longestDayGapMs: Infinity,
    }).effectiveDates,
  ).toHaveLength(6);
  expect(
    dailyThresholds.map(
      daily =>
        evaluateCoverageAwareRisk(short, 'week', target, {
          ...candidatePolicy,
          daily,
        }).effectiveDates.length,
    ),
  ).toEqual([6, 6, 5, 5, 5, 5]);
});

test('unknown active time removes visits and transitions and splits continuous blocks', () => {
  const raw = eligibleRawFixture('week');
  const full = evaluateCoverageAwareRisk(raw, 'week', target);
  const gaps = Array.from({ length: 6 }, (_, i) => [
    gap(i - 6, 9 * 60 + 0.75, minute),
    gap(i - 6, 22 * 60 + 40, 20 * minute),
  ]).flat();
  const masked = evaluateCoverageAwareRisk(mask(raw, gaps), 'week', target);
  expect(masked.patterns.visits).toBeLessThan(full.patterns.visits);
  expect(masked.patterns.switches).toBeLessThan(full.patterns.switches);
  expect(masked.patterns.checks).toBeLessThan(full.patterns.checks);
  expect(masked.patterns.longestActiveMs).toBe(40 * minute);
  expect(masked.patterns.visitActiveMs).toBeLessThan(masked.patterns.activeMs);
  expect(masked.nightAverageMinutes).toEqual({ lower: 70, upper: 90 });
  expect(masked.dailyAverageMs).toEqual({
    lower: 105.25 * minute,
    upper: 126.25 * minute,
  });
  expect(masked.qualifyingShare).toEqual({ lower: 1, upper: 1 });
  expect(masked.recordedIndex.score!).toBeLessThan(full.recordedIndex.score!);
  expect(masked.cohortScoreBounds!.lower).toBeLessThan(
    full.recordedIndex.score!,
  );
  expect(masked.cohortScoreBounds!.upper).toBeGreaterThan(
    full.recordedIndex.score!,
  );
  if (process.env.PDBRI_EVALUATION_TABLE === '1') {
    for (const [fixture, output] of [
      ['complete', full],
      ['active/night loss', masked],
    ] as const) {
      console.log(
        JSON.stringify({
          fixture,
          proxy: output.recordedIndex.score,
          band: output.recordedIndex.classification,
          quality: output.recordedIndex.quality.score,
          scores: Object.fromEntries(
            Object.entries(output.indicators).map(([id, result]) => [
              id,
              result.score,
            ]),
          ),
          bounds: output.cohortScoreBounds,
        }),
      );
    }
  }
});

test('night qualification uncertainty is bounded separately from observed zero', () => {
  const raw = rawFixture('week', [visit(-1, 23 * 60, 10)]);
  const result = evaluateCoverageAwareRisk(
    mask(raw, [gap(-1, 4 * 60, 10 * minute)]),
    'week',
    target,
  );
  expect(result.qualifyingShare).toEqual({ lower: 0, upper: 1 / 6 });
  expect(result.indicatorBounds.N?.lower).toBe(0);
  expect(result.indicatorBounds.N?.upper).toBeCloseTo(5);
  expect(result.recordedIndex.score).toBeNull();
  const zero = evaluateCoverageAwareRisk(rawFixture('week'), 'week', target);
  expect(zero.strict.status).toBe('no-observed-activity');
  expect(zero.dailyAverageMs).toEqual({ lower: 0, upper: 0 });
  expect(zero.recordedIndex.score).toBeNull();
  const partialZero = evaluateCoverageAwareRisk(
    mask(rawFixture('week'), [gap(-1, 12 * 60, 10 * minute)]),
    'week',
    target,
  );
  expect(partialZero.dailyAverageMs?.lower).toBe(0);
  expect(partialZero.dailyAverageMs?.upper).toBeGreaterThan(0);
  expect(partialZero.indicators.S.reasons).not.toContain(
    'NO_OBSERVED_ACTIVITY',
  );
  expect(result.effectiveDates).not.toContain(day(0));
});

test('a scoreable indicator can still fail the composite sample quality gate', () => {
  const raw = eligibleRawFixture('week');
  const selected = raw.sessions.filter(row => {
    const minutes = (row.startTimestamp - midnight(row.usageDate)) / minute;
    return (
      minutes >= 22 * 60 || (row.usageDate === day(-1) && minutes < 9 * 60 + 21)
    );
  });
  const result = evaluateCoverageAwareRisk(
    {
      ...raw,
      sessions: [...selected, visit(-2, 7 * 60, 2), visit(-3, 7 * 60, 2)],
    },
    'week',
    target,
  );
  expect(result.patterns.switches).toBe(11);
  expect(result.indicators.S.score).not.toBeNull();
  expect(result.indicators.S.quality.score).toBeCloseTo((100 * 11) / 30);
  expect(result.recordedIndex.reasons).toContain('WEAK_DOMAIN_QUALITY');
  expect(result.recordedIndex.score).toBeNull();
});

test('matched offsets remove the false decline from equal-duration but differently placed gaps', () => {
  const rows = [visit(-8, 9 * 60, 60), visit(-1, 9 * 60, 60)];
  const raw = mask(rawFixture('week', rows), [
    gap(-8, 12 * 60, 20 * minute),
    gap(-1, 9 * 60, 20 * minute),
  ]);
  const result = compareCompletedElapsedUsage(
    raw,
    day(-1),
    day(-1),
    day(-8),
    new Set([day(-1)]),
    rows.map(row => ({ startMs: row.startTimestamp, endMs: row.endTimestamp })),
  );
  expect(result.matchedMs).toBe(civilDay - 40 * minute);
  expect(result.change).toMatchObject({
    currentMs: 40 * minute,
    previousMs: 40 * minute,
    differenceMs: 0,
  });
  expect(
    evaluateCoverageAwareRisk(raw, 'week', target).indicators.B.score,
  ).toBeNull();
  const zeroBaseline = evaluateCoverageAwareRisk(
    rawFixture('week', [rows[1]]),
    'week',
    target,
  );
  expect(zeroBaseline.indicators.B.reasons).toContain('ZERO_BASELINE');
});

test('target absence, invalid records, and overlaps independently prevent a composite', () => {
  const raw = eligibleRawFixture('week');
  const absent = evaluateCoverageAwareRisk(raw, 'week');
  expect(absent.indicators.U.reasons).toContain('TARGET_NOT_CONFIGURED');
  expect(absent.recordedIndex.score).toBeNull();
  const invalid = evaluateCoverageAwareRisk(
    {
      ...raw,
      sessions: [...raw.sessions, { ...visit(-1, 60, 15), durationMs: -1 }],
    },
    'week',
    target,
  );
  const overlap = evaluateCoverageAwareRisk(
    {
      ...raw,
      sessions: [...raw.sessions, visit(-1, 22 * 60 + 5, 15, 'overlap')],
    },
    'week',
    target,
  );
  for (const result of [invalid, overlap]) {
    expect(result.integrity).toBe(false);
    expect(result.recordedIndex.score).toBeNull();
  }
});

test('Today includes an earlier ongoing portion even when a completed record starts inside it', () => {
  const raw = rawFixture('today', [visit(0, 11 * 60, 15)]);
  raw.provisional = {
    packageName: 'active',
    startMs: now - 2 * 60 * minute,
    endMs: now,
  };
  expect(evidenceFor(raw, 'today').descriptive.todayScreenTimeMs).toBe(
    120 * minute,
  );
});

test.each([
  ['2026-03-08', '2026-03-09', 23, 7],
  ['2026-11-01', '2026-11-02', 25, 9],
] as const)(
  'uses civil-date and night lengths across the %s clock change',
  (completed, localDate, nyDayHours, nyNightHours) => {
    const startDate = riskPeriodDates('week', localDate).earlierStart!;
    const rangeStartMs = midnight(startDate);
    const snapshotAtMs = new Date(`${localDate}T12:00:00`).getTime();
    const result = evaluateCoverageAwareRisk(
      {
        ...rawFixture(),
        startDate,
        endDate: localDate,
        localDate,
        localDayStartMs: midnight(localDate),
        snapshotAtMs,
        rangeStartMs,
        rangeEndMs: snapshotAtMs,
        collectionStartMs: rangeStartMs,
        comparisonThroughMs: snapshotAtMs,
        observed: [{ startMs: rangeStartMs, endMs: snapshotAtMs }],
      },
      'week',
      target,
    );
    const evaluated = result.dates.find(entry => entry.date === completed)!;
    expect(evaluated.daily.expectedMs).toBe(
      midnight(localDate) - midnight(completed),
    );
    expect(evaluated.night.expectedMs).toBe(
      new Date(`${completed}T06:00:00`).getTime() -
        midnight(completed) +
        midnight(localDate) -
        new Date(`${completed}T22:00:00`).getTime(),
    );
    if (process.env.TZ === 'America/New_York') {
      expect(evaluated.daily.expectedMs).toBe(nyDayHours * 60 * minute);
      expect(evaluated.night.expectedMs).toBe(nyNightHours * 60 * minute);
    }
    expect(evaluated.dailyEligible).toBe(true);
    expect(evaluated.nightEligible).toBe(true);
    expect(passesCoverage(23 * 60 * minute, 23 * 60 * minute, 100)).toBe(true);
    expect(passesCoverage(23 * 60 * minute, 25 * 60 * minute, 95)).toBe(false);
  },
);
