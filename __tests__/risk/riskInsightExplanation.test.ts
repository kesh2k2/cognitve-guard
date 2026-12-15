import {
  evaluateRiskActionEvidence,
  selectRiskActions,
} from '../../src/services/risk/riskActionService';
import { explainRiskInsight } from '../../src/services/risk/riskInsightExplanation';
import { assessRiskEvidence } from '../../src/services/risk/riskScoringService';
import {
  evidenceFor,
  formulaEvidence,
  minute,
  rawFixture,
  visit,
} from '../../test-support/riskFixtures';

const target = { durationMs: 240 * minute };

test('ranks actual contribution points and explains the model-weighted interaction', () => {
  const result = assessRiskEvidence(formulaEvidence(), target);
  const explanation = explainRiskInsight(result, null);
  expect(explanation.mainDomain?.id).toBe('N');
  expect(explanation.contributions.map(item => item.points)).toEqual(
    Object.values(result.overall.domains)
      .map(item => item.contribution)
      .sort((a, b) => b! - a!),
  );
  expect(explanation.mainInteraction?.contribution).toBe(
    result.overall.domains.I.components[2].contribution,
  );
  expect(explanation.indicators.find(item => item.id === 'N')?.metrics).toEqual(
    result.indicators.N.metrics,
  );
});

test('unavailable and zero-activity explanations use actual evidence without composite contributions', () => {
  const missing = assessRiskEvidence(formulaEvidence());
  const text = explainRiskInsight(missing, null);
  expect(text.reasons).toContain(
    'A daily usage target is required for usage intensity.',
  );
  expect(text.contributions).toEqual([]);
  expect(text.mainDomain).toBeNull();
  expect(
    explainRiskInsight(assessRiskEvidence(evidenceFor()), null).summary,
  ).toMatch(/No completed activity was recorded/);
});

test('a high risk score cannot produce actions from an empty detector result', () => {
  const assessment = assessRiskEvidence(formulaEvidence(), target);
  const result = selectRiskActions(
    evaluateRiskActionEvidence(rawFixture(), assessment),
    assessment,
    {},
  );
  expect(assessment.indicators.N.score).toBeGreaterThanOrEqual(75);
  expect(result.primary).toEqual([]);
  expect(result.additional).toEqual([]);
  expect(result.general.length).toBeGreaterThan(0);
  expect(result.general.every(item => item.kind === 'general')).toBe(true);
});

test('uses detector evidence, completed date bounds, valid destinations and existing dismissal', () => {
  const sessions = [-5, -4, -3, -2, -1].flatMap(offset => [
    visit(offset, 22 * 60, 52, 'one'),
    visit(offset, 23 * 60, 25, 'two'),
  ]);
  const raw = rawFixture('week', sessions);
  const assessment = assessRiskEvidence(evidenceFor(raw), target);
  const evaluated = evaluateRiskActionEvidence(raw, assessment)!;
  const actions = selectRiskActions(evaluated, assessment, {});
  expect(actions.primary.length).toBeGreaterThan(0);
  const items = [...actions.primary, ...actions.additional];
  expect(items.some(item => item.indicator === 'N')).toBe(true);
  expect(
    items.every(item => item.destination !== null && item.evidence.length > 0),
  ).toBe(true);
  expect(new Set(items.map(item => item.id)).size).toBe(items.length);
  expect(
    new Set(
      items.map(
        item => item.recommendation.actionGroup ?? item.recommendation.action,
      ),
    ).size,
  ).toBe(items.length);
  const feedback = Object.fromEntries(
    evaluated.candidates.map(item => [item.id, 'dismissed' as const]),
  );
  expect(selectRiskActions(evaluated, assessment, feedback).primary).toEqual(
    [],
  );

  const partialToday = {
    ...evaluated,
    candidates: evaluated.candidates.map(item => ({
      ...item,
      period: { ...item.period, endDate: raw.localDate },
    })),
  };
  expect(selectRiskActions(partialToday, assessment, {}).primary).toEqual([]);
});
