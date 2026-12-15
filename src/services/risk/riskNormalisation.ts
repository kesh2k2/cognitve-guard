import { scoreMaximum } from './riskConfig';
import type { RiskModelConfig } from './riskConfig';
import type { RiskBand } from './riskTypes';

export function normaliseRisk(
  value: number,
  lower: number,
  upper: number,
): number | null {
  const width = upper - lower;
  if (![value, lower, upper, width].every(Number.isFinite) || width <= 0)
    return null;
  if (value <= lower) return 0;
  if (value >= upper) return scoreMaximum;
  return scoreMaximum * ((value - lower) / width);
}

export function classifyRisk(
  score: number | null,
  config: RiskModelConfig,
): RiskBand | null {
  if (
    score === null ||
    !Number.isFinite(score) ||
    score < 0 ||
    score > scoreMaximum
  )
    return null;
  const [moderate, elevated, high] = config.bands;
  return score < moderate
    ? 'LOWER'
    : score < elevated
    ? 'MODERATE'
    : score < high
    ? 'ELEVATED'
    : 'HIGH';
}

/** Floor at one decimal so an available score never displays in the next band. */
export function displayRiskScore(
  score: number | null,
  config: RiskModelConfig,
): number | null {
  if (score === null || classifyRisk(score, config) === null) return null;
  const shown = Math.floor(score * 10) / 10;
  return classifyRisk(shown, config) === classifyRisk(score, config)
    ? shown
    : score;
}
