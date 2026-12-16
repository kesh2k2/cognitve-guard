import {
  candidatePolicy,
  evaluateCoverageAwareRisk as evaluateCoverage,
  passesCoverage,
} from '../src/services/risk/riskCoverageAssessment';
import { assessRiskEvidence } from '../src/services/risk/riskScoringService';
import type { DailyUsageTarget } from '../src/services/risk/riskTypes';
import type { UsageRangeSnapshot } from '../src/services/usage/usageRangeService';
import { evidenceFor } from './riskFixtures';

export { candidatePolicy, passesCoverage };
export const dailyThresholds = [90, 95, 97, 98, 99, 100] as const;

export function evaluateCoverageAwareRisk(
  raw: UsageRangeSnapshot,
  period: 'week' | 'month',
  target?: DailyUsageTarget,
  policy = candidatePolicy,
) {
  const evidence = evidenceFor(raw, period);
  return {
    ...evaluateCoverage(raw, evidence, target, policy),
    strict: assessRiskEvidence(evidence, target),
  };
}
