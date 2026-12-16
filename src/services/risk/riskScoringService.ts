import {
  defaultRiskConfig,
  domainIds,
  interactionIds,
  scoreMaximum,
  validateRiskConfig,
} from './riskConfig';
import type { RiskModelConfig } from './riskConfig';
import type { RiskEvidence } from './riskEvidenceService';
import { riskReasonExplanations } from './riskExplanationService';
import { isNoObservedActivity, targetState } from './riskIndicatorMeasurements';
import { calculateRiskIndicators } from './riskIndicatorService';
import type { RiskIndicatorResult } from './riskIndicatorService';
import { classifyRisk, displayRiskScore } from './riskNormalisation';
import { classifyQuality } from './riskQualityService';
import { freezeRisk } from './riskTypes';
import type {
  DailyUsageTarget,
  RiskBand,
  RiskDomain,
  RiskIndicator,
  RiskReason,
} from './riskTypes';

type ScoringIndicator = Pick<
  RiskIndicatorResult,
  'score' | 'effectiveDates' | 'eligible' | 'reasons'
> & { quality: Pick<RiskIndicatorResult['quality'], 'score'> };

function sameDates(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((date, index) => date === b[index]);
}

function validScore(score: number | null): score is number {
  return (
    score !== null &&
    Number.isFinite(score) &&
    score >= 0 &&
    score <= scoreMaximum
  );
}

export function scoreRiskDomains(
  indicators: Readonly<Record<Exclude<RiskIndicator, 'B'>, ScoringIndicator>>,
  dates: readonly string[],
  config: RiskModelConfig = defaultRiskConfig,
  assessmentReasons: readonly RiskReason[] = [],
) {
  validateRiskConfig(config);
  const interactionComponents = interactionIds.map(id => {
    const { score, eligible } = indicators[id];
    const weight = config.interaction[id];
    return {
      id,
      score,
      weight,
      contribution: eligible && validScore(score) ? score * weight : null,
    };
  });
  const describe = (
    id: RiskDomain,
    ids: ReadonlyArray<Exclude<RiskIndicator, 'B'>>,
    rawScore: number | null,
  ) => {
    const sources = ids.map(key => indicators[key]);
    const compatible = sources.every(item =>
      sameDates(item.effectiveDates, sources[0].effectiveDates),
    );
    const eligible =
      compatible &&
      sources.every(item => item.eligible) &&
      validScore(rawScore);
    const score = eligible ? rawScore : null;
    const qualityScore = Math.min(
      ...sources.map(item =>
        validScore(item.quality.score) ? item.quality.score : 0,
      ),
    );
    const reasons: RiskReason[] = sources.flatMap(item => item.reasons);
    if (!compatible) reasons.push('INCOMPATIBLE_COHORT');
    if (sources.some(item => item.eligible && !validScore(item.score)))
      reasons.push('INVALID_EVIDENCE');
    return {
      id,
      eligible,
      score,
      classification: classifyRisk(score, config),
      quality: {
        score: qualityScore,
        classification: classifyQuality(qualityScore, config),
      },
      reasons: Array.from(new Set(reasons)),
      effectiveDates: compatible ? [...sources[0].effectiveDates] : [],
      weight: config.domains[id],
      contribution: score === null ? null : score * config.domains[id],
    };
  };
  const interactionScore = interactionComponents.some(
    item => item.contribution === null,
  )
    ? null
    : Math.min(
        scoreMaximum,
        interactionComponents.reduce(
          (sum, item) => sum + (item.contribution ?? 0),
          0,
        ),
      );
  const domains = {
    U: describe('U', ['U'], indicators.U.score),
    N: describe('N', ['N'], indicators.N.score),
    L: describe('L', ['L'], indicators.L.score),
    I: {
      ...describe('I', interactionIds, interactionScore),
      components: interactionComponents,
    },
  };
  const required = domainIds.map(id => domains[id]);
  const reasons: RiskReason[] = [...assessmentReasons];
  if (required.some(domain => !domain.eligible))
    reasons.push(
      'REQUIRED_DOMAIN_UNAVAILABLE',
      ...required.flatMap(domain => domain.reasons),
    );
  if (
    required.some(
      domain => domain.eligible && !sameDates(domain.effectiveDates, dates),
    )
  )
    reasons.push('INCOMPATIBLE_COHORT');
  if (
    required.some(
      domain => domain.eligible && domain.quality.classification === 'WEAK',
    )
  )
    reasons.push('WEAK_DOMAIN_QUALITY');
  const score =
    reasons.length === 0
      ? Math.min(
          scoreMaximum,
          required.reduce((sum, domain) => sum + (domain.contribution ?? 0), 0),
        )
      : null;
  const qualityScore = Math.min(
    ...required.map(domain => domain.quality.score),
  );
  return {
    domains,
    reasons: Array.from(new Set(reasons)),
    reasonExplanations: Array.from(
      new Set(reasons),
      reason => riskReasonExplanations[reason],
    ),
    score,
    classification: classifyRisk(score, config),
    displayScore: displayRiskScore(score, config),
    quality: {
      score: qualityScore,
      classification: classifyQuality(qualityScore, config),
    },
  };
}

export function assessRiskEvidence(
  evidence: RiskEvidence,
  target?: DailyUsageTarget,
  config = defaultRiskConfig,
) {
  const indicators = calculateRiskIndicators(evidence, target, config);
  const noActivity = isNoObservedActivity(evidence);
  const preliminary: RiskReason[] =
    evidence.period === 'today'
      ? ['INCOMPLETE_PERIOD']
      : noActivity
      ? ['NO_OBSERVED_ACTIVITY']
      : [];
  const overall = scoreRiskDomains(
    indicators,
    evidence.effectiveDates,
    config,
    preliminary,
  );
  const status =
    overall.score !== null
      ? 'available'
      : noActivity
      ? 'no-observed-activity'
      : evidence.period === 'today'
      ? 'descriptive'
      : 'unavailable';
  return freezeRisk({
    status,
    overall,
    indicators,
    behaviouralChange: indicators.B,
    evidence,
    model: {
      id: config.id,
      version: config.version,
      configurationIdentity: JSON.stringify(config),
    },
    target: targetState(target),
    effectivePeriod: {
      period: evidence.period,
      ...evidence.range,
      dates: evidence.effectiveDates,
    },
    authorisation: evidence.authorisation,
    snapshotAtMs: evidence.snapshotAtMs,
    timeZoneId: evidence.timeZoneId,
    interpretation:
      'PDBRI is an experimental engineering index for behavioural awareness. Higher scores indicate stronger measured patterns under these reference rules. The index has no clinical or probabilistic interpretation.',
  } as const);
}

export type RiskAssessment = ReturnType<typeof assessRiskEvidence> & {
  readonly coverageAware?: {
    readonly limited: boolean;
    readonly fullPeriod: boolean;
    readonly dailyDates: number;
    readonly nightDates: number;
    readonly integrity: boolean;
    readonly range: Readonly<{ lower: number; upper: number }> | null;
    readonly stableBand: RiskBand | null;
  };
};
