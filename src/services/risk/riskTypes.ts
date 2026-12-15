export type RiskPeriod = 'today' | 'week' | 'month';
export type AssessmentPeriod = Exclude<RiskPeriod, 'today'>;
export type RiskIndicator = 'U' | 'N' | 'S' | 'C' | 'L' | 'F' | 'B';
export type RiskDomain = 'U' | 'N' | 'L' | 'I';
export type RiskBand = 'LOWER' | 'MODERATE' | 'ELEVATED' | 'HIGH';
export type QualityBand = 'WEAK' | 'LIMITED' | 'STRONG';
export type RiskReason =
  | 'INCOMPLETE_PERIOD'
  | 'TARGET_NOT_CONFIGURED'
  | 'INVALID_TARGET'
  | 'INSUFFICIENT_SAMPLE'
  | 'INSUFFICIENT_COVERAGE'
  | 'MISSING_EVIDENCE'
  | 'LEGACY_ONLY'
  | 'INVALID_EVIDENCE'
  | 'OVERLAPPING_RECORDS'
  | 'PROVISIONAL_EVIDENCE'
  | 'NO_OBSERVED_ACTIVITY'
  | 'REDUCER_INELIGIBLE'
  | 'ZERO_DENOMINATOR'
  | 'ZERO_BASELINE'
  | 'INCOMPATIBLE_HISTORY'
  | 'INCOMPATIBLE_COHORT'
  | 'WEAK_DOMAIN_QUALITY'
  | 'REQUIRED_DOMAIN_UNAVAILABLE'
  | 'PERMISSION_UNAVAILABLE'
  | 'SOURCE_UNAVAILABLE'
  | 'STALE_ASSESSMENT';

export type DailyUsageTarget = Readonly<{ durationMs: number }>;
export type SampleRequirement = Readonly<{ minimum: number; target: number }>;
export type ScoreComponentRule = Readonly<{
  lower: number;
  upper: number;
  weight: number;
}>;
export type SampleId =
  | 'days'
  | 'nights'
  | 'switches'
  | 'switchActiveMinutes'
  | 'checkingVisits'
  | 'checkingActiveMinutes'
  | 'fragmentationVisits'
  | 'historicalPairs';

export type Immutable<T> = T extends object
  ? { readonly [K in keyof T]: Immutable<T[K]> }
  : T;

/** Only called on owned result trees containing plain objects and arrays. */
export function freezeRisk<T>(value: T): Immutable<T> {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeRisk);
    Object.freeze(value);
  }
  return value as Immutable<T>;
}
