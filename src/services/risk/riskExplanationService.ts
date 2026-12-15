import type { recommendationRegistry } from '../recommendations/recommendationRegistry';
import type { RiskIndicator, RiskReason } from './riskTypes';
export const indicatorExplanations = {
  U: [
    'Compares average completed foreground time with your daily target.',
    'A target reflects your preference. A lower score carries no guarantee of wellbeing.',
  ],
  N: [
    'Combines average recorded night-time minutes and the share of qualifying local-date night windows.',
    'These records cannot establish bedtime, sleep duration, sleep quality or a sleep disorder.',
  ],
  S: [
    'Combines app switches per active hour and the share of switches within 30 seconds.',
    'An app transition cannot establish cognitive task switching.',
  ],
  C: [
    'Combines repeated checks per active hour and their share of completed visits.',
    'Recorded returns cannot establish intention, compulsion or addiction.',
  ],
  L: [
    'Combines the longest continuous active block and the share of active time in extended blocks.',
    'Foreground activity cannot establish attention or cognitive health.',
  ],
  F: [
    'Measures the share of eligible visits lasting five minutes or less.',
    'Visit duration cannot establish attention span or cognitive impairment.',
  ],
  B: [
    'Compares completed elapsed foreground time over matched local dates.',
    'A change in observed time alone cannot establish a change in wellbeing.',
  ],
} as const;

export const recommendationCandidates = {
  U: ['usage-usual-rise'],
  N: ['night-recurring', 'night-share'],
  S: ['switch-quick-share', 'switch-hour'],
  C: ['checks-repeated'],
  L: ['continuous-prolonged', 'continuous-multiple'],
  F: ['brief-share'],
  B: ['usage-matched-rise', 'usage-matched-fall'],
} as const satisfies Record<
  RiskIndicator,
  readonly (keyof typeof recommendationRegistry)[]
>;

export const riskReasonExplanations: Readonly<Record<RiskReason, string>> = {
  INCOMPLETE_PERIOD: 'This local date is still in progress.',
  TARGET_NOT_CONFIGURED:
    'A daily usage target is required for usage intensity.',
  INVALID_TARGET: 'The daily target must be a positive finite duration.',
  INSUFFICIENT_SAMPLE:
    'There are too few eligible observations for this measurement.',
  INSUFFICIENT_COVERAGE:
    'Too little of the relevant window was reliably observed.',
  MISSING_EVIDENCE: 'The required observation evidence is unavailable.',
  LEGACY_ONLY:
    'Eligible completed usage cannot be recovered from daily aggregates alone.',
  INVALID_EVIDENCE: 'The source measurements failed an integrity check.',
  OVERLAPPING_RECORDS: 'Overlapping visits prevent a reliable measurement.',
  PROVISIONAL_EVIDENCE: 'An active record makes the window provisional.',
  NO_OBSERVED_ACTIVITY:
    'No completed activity was recorded in the fully observed cohort.',
  REDUCER_INELIGIBLE:
    'The existing behavioural measurement requires additional eligible events.',
  ZERO_DENOMINATOR: 'The measurement has no nonzero denominator.',
  ZERO_BASELINE:
    'Relative change is unavailable because the historical matched usage is zero.',
  INCOMPATIBLE_HISTORY:
    'The local historical windows could not be compared on the same basis.',
  INCOMPATIBLE_COHORT:
    'The required domains do not cover the same completed dates.',
  WEAK_DOMAIN_QUALITY: 'At least one domain has weak evidence quality.',
  REQUIRED_DOMAIN_UNAVAILABLE: 'At least one required domain is unavailable.',
  PERMISSION_UNAVAILABLE: 'Usage Access is required to assess local usage.',
  SOURCE_UNAVAILABLE: 'The authorised local usage source is unavailable.',
  STALE_ASSESSMENT: 'The usage or request context changed before publication.',
};
