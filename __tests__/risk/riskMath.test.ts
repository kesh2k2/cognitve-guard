import {
  defaultRiskConfig as config,
  InvalidRiskConfigurationError,
  validateRiskConfig,
} from '../../src/services/risk/riskConfig';
import { calculateRiskIndicators } from '../../src/services/risk/riskIndicatorService';
import {
  classifyRisk,
  displayRiskScore,
  normaliseRisk,
} from '../../src/services/risk/riskNormalisation';
import { calculateRiskQuality } from '../../src/services/risk/riskQualityService';
import {
  assessRiskEvidence,
  scoreRiskDomains,
} from '../../src/services/risk/riskScoringService';
import { formulaEvidence, minute } from '../../test-support/riskFixtures';

const target = { durationMs: 240 * minute };
test.each([
  [0, 0],
  [15, 0],
  [45, 200 / 3],
  [60, 100],
  [61, 100],
])('normalises %s to %s', (x, expected) => {
  expect(normaliseRisk(x, 15, 60)).toBeCloseTo(expected, 12);
});
test.each([
  [NaN, 0, 1],
  [0, Infinity, 1],
  [0, 1, 1],
  [0, 2, 1],
  [0, -Number.MAX_VALUE, Number.MAX_VALUE],
])(
  'returns unavailable for invalid normalisation inputs (%s, %s, %s)',
  (x, a, b) => {
    expect(normaliseRisk(x, a, b)).toBeNull();
  },
);
test.each([
  { ...config, domains: { ...config.domains, I: 0.3 } },
  { ...config, interaction: { ...config.interaction, C: -1 } },
  { ...config, coverage: { minimum: 0.9, strong: 0.85 } },
  { ...config, bands: [25, 50, Infinity] as const },
  {
    ...config,
    components: {
      ...config.components,
      S: [{ lower: 1, upper: NaN, weight: 1 }],
    },
  },
  {
    ...config,
    samples: { ...config.samples, historicalPairs: { minimum: 3, target: 2 } },
  },
])('rejects invalid model settings', candidate => {
  expect(() => validateRiskConfig(candidate)).toThrow(
    InvalidRiskConfigurationError,
  );
});
test.each([
  [0, 'LOWER'],
  [24.999, 'LOWER'],
  [25, 'MODERATE'],
  [50, 'ELEVATED'],
  [75, 'HIGH'],
  [100, 'HIGH'],
] as const)('classifies %s using full precision', (value, band) => {
  expect(classifyRisk(value, config)).toBe(band);
  expect(classifyRisk(displayRiskScore(value, config), config)).toBe(band);
});

test('evaluates all seven formulas and reconciles their component points', () => {
  const result = calculateRiskIndicators(formulaEvidence(), target);
  const expected = {
    U: 50,
    N: 80,
    S: 44,
    C: (60 * (7.5 - 2)) / 13 + 16,
    L: 50,
    F: 3000 / 55,
    B: 50,
  };
  for (const id of Object.keys(expected) as Array<keyof typeof expected>) {
    const indicator = result[id];
    expect(indicator.score).toBeCloseTo(expected[id], 12);
    expect(
      indicator.components.reduce(
        (sum, item) => sum + (item.contribution ?? 0),
        0,
      ),
    ).toBeCloseTo(expected[id], 12);
  }
});

test('each formula is monotone with eligibility fixed', () => {
  const e = formulaEvidence();
  const base = calculateRiskIndicators(e, target);
  const cases = {
    U: { ...e, completedElapsedMs: e.completedElapsedMs + 60 * minute },
    N: {
      ...e,
      nightDays: e.nightDays.map(d => ({ ...d, durationMs: 100 * minute })),
    },
    S: {
      ...e,
      patterns: {
        ...e.patterns,
        switches: 70,
        quickSwitches: 40,
        eligibleTransitions: 80,
      },
    },
    C: { ...e, patterns: { ...e.patterns, checks: 33 } },
    L: {
      ...e,
      patterns: {
        ...e.patterns,
        longestActiveMs: 80 * minute,
        extendedActiveMs: 100 * minute,
      },
    },
    F: { ...e, patterns: { ...e.patterns, briefVisits: 70 } },
    B: {
      ...e,
      historical: {
        ...e.historical,
        comparison: {
          ...e.historical.comparison,
          currentMs: 160 * minute,
          differenceMs: 60 * minute,
          percentChange: 60,
        },
      },
    },
  };
  for (const id of Object.keys(cases) as Array<keyof typeof cases>) {
    expect(
      calculateRiskIndicators(cases[id], target)[id].score,
    ).toBeGreaterThan(base[id].score!);
  }
});

test('uses all domain contributions and excludes behavioural change', () => {
  const data = formulaEvidence();
  const base = calculateRiskIndicators(data, target);
  const scores = { U: 60, N: 80, S: 70, C: 75, L: 40, F: 65, B: 50 };
  for (const id of Object.keys(scores) as Array<keyof typeof scores>)
    base[id] = { ...base[id], score: scores[id] };
  const result = scoreRiskDomains(base, data.effectiveDates);
  expect(result.score).toBeCloseTo(62.5, 12);
  expect(result.domains.I.score).toBeCloseTo(70, 12);
  expect(
    Object.values(result.domains).map(domain => domain.contribution),
  ).toEqual([15, 20, 10, 17.5]);
  expect(
    scoreRiskDomains(
      { ...base, B: { ...base.B, score: 0 } } as typeof base,
      data.effectiveDates,
    ),
  ).toEqual(result);
});

test.each([0, 100])('preserves the synthetic composite endpoint %s', score => {
  const evidence = formulaEvidence();
  const base = calculateRiskIndicators(evidence, target);
  for (const id of Object.keys(base) as Array<keyof typeof base>)
    base[id] = { ...base[id], score };
  expect(scoreRiskDomains(base, evidence.effectiveDates).score).toBeCloseTo(
    score,
    12,
  );
});

test('keeps quality independent of score and uses the weakest adequacy and provenance', () => {
  const coverage = { observedMs: 90, expectedMs: 100 };
  const samples = [
    { id: 'switches' as const, observed: 15, minimum: 10, target: 30 },
    {
      id: 'switchActiveMinutes' as const,
      observed: 120,
      minimum: 60,
      target: 180,
    },
  ];
  expect(calculateRiskQuality(coverage, samples, true, config)).toMatchObject({
    score: 50,
    classification: 'WEAK',
    sampleAdequacy: 0.5,
  });
  expect(calculateRiskQuality(coverage, samples, false, config).score).toBe(0);
});

test('gates the composite when an eligible indicator has weak quality', () => {
  const e = formulaEvidence();
  const assessment = assessRiskEvidence(
    {
      ...e,
      patterns: {
        ...e.patterns,
        switches: 12,
        quickSwitches: 6,
        eligibleTransitions: 15,
      },
    },
    target,
  );
  expect(assessment.indicators.S).toMatchObject({
    eligible: true,
    qualityWarning: true,
    quality: { score: 40 },
  });
  expect(assessment.overall).toMatchObject({
    score: null,
    reasons: ['WEAK_DOMAIN_QUALITY'],
  });
});

test('rejects missing interaction components and incompatible domains without redistributing weights', () => {
  const e = formulaEvidence();
  const indicators = calculateRiskIndicators(e, target);
  const missing = {
    ...indicators,
    C: { ...indicators.C, eligible: false, score: null },
  };
  const result = scoreRiskDomains(missing, e.effectiveDates);
  expect(result.score).toBeNull();
  expect(result.domains.I).toMatchObject({
    score: null,
    weight: 0.25,
    contribution: null,
  });
  expect(result.domains.I.components.map(s => s.weight)).toEqual([
    1 / 3,
    1 / 3,
    1 / 3,
  ]);
  expect(result.domains.U.contribution).toBe(12.5);
  const incompatible = {
    ...indicators,
    N: { ...indicators.N, effectiveDates: e.effectiveDates.slice(1) },
  };
  expect(scoreRiskDomains(incompatible, e.effectiveDates).reasons).toContain(
    'INCOMPATIBLE_COHORT',
  );
});

test.each([
  [undefined, 'TARGET_NOT_CONFIGURED'],
  [{ durationMs: 0 }, 'INVALID_TARGET'],
  [{ durationMs: Infinity }, 'INVALID_TARGET'],
] as const)('blocks a composite for target %j', (value, reason) => {
  const a = assessRiskEvidence(formulaEvidence(), value);
  expect(a.indicators.U.reasons).toContain(reason);
  expect(a.indicators.N.score).toBeCloseTo(80);
  expect(a.overall.score).toBeNull();
  expect(a.overall.reasons).toContain(reason);
});

test('suppresses impossible extended-duration evidence', () => {
  const e = formulaEvidence();
  const result = calculateRiskIndicators(
    {
      ...e,
      patterns: { ...e.patterns, extendedActiveMs: e.patterns.activeMs + 1 },
    },
    target,
  );
  expect(result.L).toMatchObject({
    score: null,
    reasons: ['INVALID_EVIDENCE'],
    quality: { score: 0 },
  });
});

test('reports incompatible historical windows without affecting the composite', () => {
  const evidence = formulaEvidence();
  const result = assessRiskEvidence(
    {
      ...evidence,
      historical: {
        ...evidence.historical,
        comparison: null,
        pairs: [],
        incompatiblePairs: 6,
        coverage: { ...evidence.historical.coverage, observedMs: 0 },
      },
    },
    target,
  );
  expect(result.behaviouralChange.score).toBeNull();
  expect(result.behaviouralChange.reasons).toContain('INCOMPATIBLE_HISTORY');
  expect(result.overall.score).toBe(
    assessRiskEvidence(evidence, target).overall.score,
  );
});
