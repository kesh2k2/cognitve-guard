import { domainIds, interactionIds } from './riskConfig';
import { riskReasonExplanations } from './riskExplanationService';
import type { HistoryReason } from './riskHistoryTypes';
import type { RiskAssessment } from './riskScoringService';
import type { RiskHistoryAnalysis } from './riskTrendService';
import type { Immutable } from './riskTypes';

const domainLabels = {
  U: 'Usage intensity',
  N: 'Night-time usage',
  L: 'Continuous usage',
  I: 'Interaction patterns',
} as const;
const interactionLabels = {
  S: 'App switching',
  C: 'Repeated checking',
  F: 'Visit fragmentation',
} as const;
const points = (value: number) => value.toFixed(1);
const comparisonReasons: Record<HistoryReason, string> = {
  PERIOD_MISMATCH: 'The checkpoints use different assessment periods.',
  TIME_ZONE_MISMATCH:
    'The checkpoints use different local time-zone interpretations.',
  MODEL_MISMATCH: 'The model configuration differs between checkpoints.',
  MEASUREMENT_MISMATCH:
    'The measurement definitions differ between checkpoints.',
  TARGET_CHANGED: 'The daily usage target configuration changed.',
  HISTORY_SCOPE_CHANGED:
    'The checkpoints come from different retained history scopes.',
  RETROSPECTIVE_SCENARIO:
    'A retrospective scenario is separate from recorded history.',
  OVERLAPPING_PERIODS: 'The checkpoints cover overlapping local dates.',
  INSUFFICIENT_QUALITY:
    'At least one checkpoint has insufficient evidence quality.',
  INCOMPARABLE_EXPOSURE: 'The checkpoints have different observation exposure.',
  SCORE_UNAVAILABLE: 'At least one checkpoint has no eligible score.',
  INSUFFICIENT_HISTORY: 'There are too few comparable observations.',
  ZERO_PREVIOUS_SCORE:
    'A percentage change cannot be calculated from a previous score of zero.',
  INVALID_TIME_COORDINATES: 'The elapsed times are invalid or repeated.',
  CONTRIBUTIONS_UNAVAILABLE: 'Comparable domain contributions are unavailable.',
};

export function explainRiskInsight(
  assessment: RiskAssessment,
  history: Immutable<RiskHistoryAnalysis> | null,
) {
  const { overall, indicators } = assessment;
  const contributions =
    overall.score === null
      ? []
      : domainIds
          .flatMap(id => {
            const domain = overall.domains[id];
            return domain.score === null || domain.contribution === null
              ? []
              : [
                  {
                    id,
                    label: domainLabels[id],
                    score: domain.score,
                    weight: domain.weight,
                    points: domain.contribution,
                    effectiveDates: domain.effectiveDates,
                    quality: domain.quality,
                    supportingIndicators:
                      id === 'I'
                        ? interactionIds.map(key => indicators[key])
                        : [indicators[id]],
                    limitation:
                      'Contribution points describe the calculation under the configured rules.',
                  },
                ];
          })
          .sort((a, b) => b.points - a.points)
          .map((item, index) => ({ ...item, rank: index + 1 }));
  const interaction = [...overall.domains.I.components].sort(
    (a, b) => (b.contribution ?? -1) - (a.contribution ?? -1),
  )[0];
  const mainInteraction =
    overall.domains.I.eligible && interaction.contribution !== null
      ? {
          ...interaction,
          label: interactionLabels[interaction.id],
        }
      : null;
  const largest = contributions[0]?.points > 0 ? contributions[0] : null;
  const tied =
    largest &&
    contributions.filter(item => item.points === largest.points).length > 1;
  const change = history?.change;
  const targetChanges = history?.comparisons.filter(item =>
    item.compatibility.reasons.includes('TARGET_CHANGED'),
  );
  const incompatible =
    targetChanges?.find(
      item => !item.compatibility.reasons.includes('OVERLAPPING_PERIODS'),
    ) ?? targetChanges?.[0];
  const historicExplanation =
    change && change.absoluteChange !== null
      ? `The index changed by ${points(
          change.absoluteChange,
        )} points compared with the previous comparable checkpoint.`
      : history
      ? 'There is no compatible previous composite score in the records checked.'
      : null;
  return {
    score: overall.score,
    summary:
      overall.score === null
        ? assessment.status === 'no-observed-activity'
          ? riskReasonExplanations.NO_OBSERVED_ACTIVITY
          : 'The overall score is unavailable.'
        : `The recorded patterns produced an index score of ${overall.displayScore} out of 100.`,
    reasons: overall.reasonExplanations,
    quality: {
      ...overall.quality,
      text: `The weakest required domain had an evidence quality score of ${points(
        overall.quality.score,
      )} out of 100.`,
    },
    indicators: Object.values(indicators).map(item => ({
      id: item.id,
      score: item.score,
      classification: item.classification,
      quality: item.quality,
      metrics: item.metrics,
      components: item.components,
      effectiveDates: item.effectiveDates,
      explanation: item.explanation,
      unavailableReasons: item.reasonExplanations,
      qualityExplanation: `Evidence quality reflects observation coverage, sample adequacy and record integrity. This indicator scored ${points(
        item.quality.score,
      )} out of 100 for evidence quality.`,
      limitation: item.limitation,
    })),
    contributions,
    mainDomain: largest
      ? {
          id: largest.id,
          points: largest.points,
          tied,
          explanation: `${largest.label} contributed ${points(
            largest.points,
          )} points${
            tied ? ', tied for the most' : ', the most of any domain'
          }.`,
        }
      : null,
    mainInteraction,
    history: historicExplanation,
    relativeChangeLimitation: change?.relativeReason
      ? comparisonReasons[change.relativeReason]
      : null,
    targetChange: incompatible
      ? {
          referenceDate: incompatible.record.referenceDate,
          explanation:
            'The daily usage target configuration changed, so these checkpoints cannot be directly compared.',
        }
      : null,
    comparisonLimitations:
      history?.comparisons.map(({ record, compatibility }) => ({
        referenceDate: record.referenceDate,
        reasons: compatibility.reasons,
        explanations: compatibility.reasons.map(
          reason => comparisonReasons[reason],
        ),
      })) ?? [],
    persistence:
      history?.indicators.map(({ id, persistence }) => ({
        id,
        ...persistence,
        explanation:
          persistence.percentage === null
            ? 'There are too few eligible comparable observations for a persistence estimate.'
            : `${persistence.numerator} of ${persistence.denominator} comparable observations were elevated or high.`,
      })) ?? [],
    limitation: assessment.interpretation,
  };
}
