import { BEHAVIOUR_CONFIG } from '../behaviour/behaviourConfig';
import {
  indicatorExplanations,
  recommendationCandidates,
  riskReasonExplanations,
} from './riskExplanationService';
import {
  defaultRiskConfig,
  indicatorIds,
  scoreMaximum,
  validateRiskConfig,
} from './riskConfig';
import type { RiskModelConfig } from './riskConfig';
import type { RiskEvidence } from './riskEvidenceService';
import {
  classifyRisk,
  displayRiskScore,
  normaliseRisk,
} from './riskNormalisation';
import { calculateRiskQuality } from './riskQualityService';
import { readIndicators } from './riskIndicatorMeasurements';
import type { IndicatorInput } from './riskIndicatorMeasurements';
import type { DailyUsageTarget, RiskIndicator } from './riskTypes';

function assessIndicator(
  id: RiskIndicator,
  input: IndicatorInput,
  config: RiskModelConfig,
) {
  const reasons = [...input.reasons];
  const quality = calculateRiskQuality(
    input.coverage,
    input.samples,
    input.provenanceEligible && !reasons.includes('INVALID_EVIDENCE'),
    config,
  );
  if (!quality.validCoverage) reasons.push('INVALID_EVIDENCE');
  if (quality.coverage.ratio < config.coverage.minimum)
    reasons.push('INSUFFICIENT_COVERAGE');
  if (input.samples.some(sample => sample.observed < sample.minimum))
    reasons.push('INSUFFICIENT_SAMPLE');
  if (
    input.components.some(metric => metric.value === null) &&
    reasons.length === 0
  )
    reasons.push('ZERO_DENOMINATOR');
  const components = input.components.map((metric, i) => {
    const rule = config.components[id][i];
    const score =
      reasons.length === 0 && metric.value !== null
        ? normaliseRisk(metric.value, rule.lower, rule.upper)
        : null;
    return {
      ...metric,
      ...rule,
      score,
      contribution: score === null ? null : score * rule.weight,
    };
  });
  if (
    components.some(component => component.score === null) &&
    reasons.length === 0
  )
    reasons.push('INVALID_EVIDENCE');
  const eligible = reasons.length === 0;
  const score = eligible
    ? Math.min(
        scoreMaximum,
        components.reduce(
          (sum, component) => sum + (component.contribution ?? 0),
          0,
        ),
      )
    : null;
  const [explanation, limitation] = indicatorExplanations[id];
  return {
    id,
    modelVersion: config.version,
    status: eligible ? ('available' as const) : ('unavailable' as const),
    eligible,
    reasons: Array.from(new Set(reasons)),
    reasonExplanations: Array.from(
      new Set(reasons),
      reason => riskReasonExplanations[reason],
    ),
    score,
    classification: classifyRisk(score, config),
    displayScore: displayRiskScore(score, config),
    quality,
    qualityWarning: eligible && quality.classification === 'WEAK',
    metrics: [...input.metrics, ...input.components],
    components,
    effectiveDates: [...input.dates],
    definition: config.definitions[id],
    references: [...config.references[id]],
    engineeringRule: `PDBRI-${config.version}-${id}`,
    explanation,
    limitation,
    recommendationCandidates: [...recommendationCandidates[id]],
    evidenceReference: { indicator: id, measurement: config.definitions[id] },
    eligibilityRules:
      id === 'N'
        ? { qualifyingNightMinutes: config.qualifyingNightMinutes }
        : existingRules[id],
  };
}

const { appSwitching, reopening, continuousUsage } = BEHAVIOUR_CONFIG;
const existingRules = {
  U: {},
  N: {},
  S: {
    minimumEligibleTransitions: appSwitching.minimumEligibleTransitions,
    maximumTransitionGapMs: appSwitching.maximumTransitionGapMs,
    quickGapMs: appSwitching.rapidSwitchThresholdMs,
  },
  C: {
    minimumEligibleReturns: reopening.minimumEligibleReturns,
    rapidReturnGapMs: reopening.rapidReturnThresholdMs,
    repeatedCheckGapMs: reopening.repeatedCheckGapMs,
    repeatedCheckVisitMs: reopening.repeatedCheckSessionMs,
  },
  L: {
    minimumSessions: continuousUsage.minimumSessionCount,
    maximumGapMs: continuousUsage.maximumSessionGapMs,
    extendedActiveMs: continuousUsage.extendedUsageThresholdMs,
    prolongedActiveMs: continuousUsage.prolongedUsageThresholdMs,
  },
  F: { briefVisitMs: BEHAVIOUR_CONFIG.session.briefSessionMs },
  B: {},
} as const;

export function calculateRiskIndicators(
  evidence: RiskEvidence,
  target?: DailyUsageTarget,
  config = defaultRiskConfig,
) {
  validateRiskConfig(config);
  const inputs = readIndicators(evidence, target, config);
  return Object.fromEntries(
    indicatorIds.map(id => [id, assessIndicator(id, inputs[id], config)]),
  ) as Record<RiskIndicator, ReturnType<typeof assessIndicator>>;
}

export type RiskIndicatorResult = ReturnType<typeof assessIndicator>;
