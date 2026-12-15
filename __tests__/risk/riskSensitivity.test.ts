import {
  defaultRiskConfig as config,
  indicatorIds,
} from '../../src/services/risk/riskConfig';
import type { RiskModelConfig } from '../../src/services/risk/riskConfig';
import { assessRiskEvidence } from '../../src/services/risk/riskScoringService';
import { formulaEvidence, minute } from '../../test-support/riskFixtures';

function scaledThresholds(factor: number): RiskModelConfig {
  const components = { ...config.components };
  for (const id of indicatorIds) {
    components[id] = components[id].map((rule, index) => {
      const cap = id === 'F' ? 100 : index === 1 ? 1 : Infinity;
      return {
        ...rule,
        lower: rule.lower * factor,
        upper: Math.min(cap, rule.upper * factor),
      };
    });
  }
  return {
    ...config,
    components,
    qualifyingNightMinutes: config.qualifyingNightMinutes * factor,
  };
}

test('reproduces the synthetic sensitivity scenarios documented in the methodology', () => {
  const e = formulaEvidence();
  const p = e.patterns;
  const t = { durationMs: 240 * minute };
  const night = (minutes: number) =>
    e.nightDays.map(day => ({ ...day, durationMs: minutes * minute }));
  const scenarios = {
    low: {
      ...e,
      completedElapsedMs: 6 * 60 * minute,
      nightDays: night(0),
      patterns: {
        ...p,
        switches: 24,
        quickSwitches: 2,
        checks: 1,
        briefVisits: 20,
        longestActiveMs: 20 * minute,
        extendedActiveMs: 0,
      },
    },
    highUsage: { ...e, completedElapsedMs: 6 * 500 * minute },
    night: { ...e, nightDays: night(150) },
    switching: {
      ...e,
      patterns: {
        ...p,
        switches: 140,
        quickSwitches: 128,
        eligibleTransitions: 140,
      },
    },
    checking: { ...e, patterns: { ...p, returns: 85, checks: 70 } },
    fragmentation: { ...e, patterns: { ...p, briefVisits: 92 } },
    continuous: {
      ...e,
      patterns: {
        ...p,
        longestActiveMs: 145 * minute,
        extendedActiveMs: 175 * minute,
      },
    },
    mixed: e,
    missingTarget: e,
    weakEvidence: { ...e, patterns: { ...p, switches: 12, quickSwitches: 5 } },
  };
  const models = [
    config,
    scaledThresholds(0.8),
    scaledThresholds(1.2),
    { ...config, domains: { U: 0.3, N: 0.2, L: 0.3, I: 0.2 } },
  ];
  const rows = Object.entries(scenarios).map(([id, evidence]) =>
    models.map(model => {
      const result = assessRiskEvidence(
        evidence,
        id === 'missingTarget' ? undefined : t,
        model,
      );
      const present = (n: number | null) => (n === null ? '-' : n.toFixed(1));
      const { domains, score, classification } = result.overall;
      const dominant =
        score === null
          ? '-'
          : Object.values(domains).reduce((a, b) =>
              (a.contribution ?? 0) >= (b.contribution ?? 0) ? a : b,
            ).id;
      return `${present(score)} ${
        classification ?? '-'
      } ${dominant} | ${indicatorIds
        .map(key => present(result.indicators[key].score))
        .join('/')}`;
    }),
  );
  if (process.env.PDBRI_SENSITIVITY === '1') {
    console.info(JSON.stringify(rows)); // Optional reproducible methodology table.
  }
  expect(rows).toHaveLength(10);
  expect(rows[8].every(row => row.startsWith('-'))).toBe(true);
  expect(rows[9].every(row => row.startsWith('-'))).toBe(true);
  expect(rows[7][0]).not.toEqual(rows[7][1]);
});
