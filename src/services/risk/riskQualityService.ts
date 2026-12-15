import { scoreMaximum } from './riskConfig';
import type { RiskModelConfig } from './riskConfig';
import type { QualityBand, SampleId, SampleRequirement } from './riskTypes';

export type RiskCoverage = Readonly<{ observedMs: number; expectedMs: number }>;
export type RiskSample = SampleRequirement &
  Readonly<{ id: SampleId; observed: number }>;

export function classifyQuality(
  score: number,
  config: RiskModelConfig,
): QualityBand {
  return score >= scoreMaximum * config.coverage.strong
    ? 'STRONG'
    : score >= scoreMaximum * config.coverage.minimum
    ? 'LIMITED'
    : 'WEAK';
}

export function calculateRiskQuality(
  coverage: RiskCoverage,
  samples: readonly RiskSample[],
  provenanceEligible: boolean,
  config: RiskModelConfig,
) {
  const { observedMs, expectedMs } = coverage;
  const validCoverage =
    Number.isFinite(expectedMs) &&
    Number.isFinite(observedMs) &&
    expectedMs >= 0 &&
    observedMs >= 0 &&
    observedMs <= expectedMs;
  const coverageRatio =
    validCoverage && expectedMs > 0 ? observedMs / expectedMs : 0;
  const sampleAdequacies = samples.map(sample => ({
    ...sample,
    adequacy:
      Number.isFinite(sample.observed) &&
      sample.observed >= 0 &&
      sample.target > 0
        ? Math.min(1, sample.observed / sample.target)
        : 0,
  }));
  const sampleAdequacy = Math.min(
    1,
    ...sampleAdequacies.map(sample => sample.adequacy),
  );
  const provenance = validCoverage && provenanceEligible ? 1 : 0;
  const score =
    scoreMaximum * Math.min(coverageRatio, sampleAdequacy, provenance);
  return {
    score,
    classification: classifyQuality(score, config),
    coverage: {
      ...coverage,
      ratio: coverageRatio,
      minimum: config.coverage.minimum,
      strong: config.coverage.strong,
    },
    samples: sampleAdequacies,
    sampleAdequacy,
    provenance,
    validCoverage,
  };
}

export type RiskQuality = ReturnType<typeof calculateRiskQuality>;
