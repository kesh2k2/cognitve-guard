import { freezeRisk } from './riskTypes';
import { riskReferences } from './riskReferences';
import type { RiskReferenceId } from './riskReferences';
import type {
  AssessmentPeriod,
  RiskDomain,
  RiskIndicator,
  SampleId,
  SampleRequirement,
  ScoreComponentRule,
} from './riskTypes';

export type RiskModelConfig = Readonly<{
  id: string;
  version: string;
  periods: Readonly<
    Record<
      AssessmentPeriod,
      Readonly<{
        dates: number;
        days: SampleRequirement;
        nights: SampleRequirement;
      }>
    >
  >;
  samples: Readonly<
    Record<Exclude<SampleId, 'days' | 'nights'>, SampleRequirement>
  >;
  components: Readonly<Record<RiskIndicator, readonly ScoreComponentRule[]>>;
  interaction: Readonly<Record<'S' | 'C' | 'F', number>>;
  domains: Readonly<Record<RiskDomain, number>>;
  coverage: Readonly<{ minimum: number; strong: number }>;
  bands: readonly [number, number, number];
  qualifyingNightMinutes: number;
  definitions: Readonly<Record<RiskIndicator, string>>;
  references: Readonly<Record<RiskIndicator, readonly RiskReferenceId[]>>;
}>;

export const weightTolerance = 1e-9;
export const scoreMaximum = 100;
export const indicatorIds = ['U', 'N', 'S', 'C', 'L', 'F', 'B'] as const;
export const domainIds = ['U', 'N', 'L', 'I'] as const;
export const interactionIds = ['S', 'C', 'F'] as const;
const sampleIds = [
  'switches',
  'switchActiveMinutes',
  'checkingVisits',
  'checkingActiveMinutes',
  'fragmentationVisits',
  'historicalPairs',
] as const;
const component = (
  lower: number,
  upper: number,
  weight = 1,
): ScoreComponentRule => ({ lower, upper, weight });
const sample = (minimum: number, target: number): SampleRequirement => ({
  minimum,
  target,
});

export const defaultRiskConfig: RiskModelConfig = freezeRisk({
  id: 'PDBRI',
  version: '1.0',
  periods: {
    week: { dates: 7, days: sample(3, 6), nights: sample(3, 6) },
    month: { dates: 30, days: sample(7, 21), nights: sample(7, 21) },
  },
  samples: {
    switches: sample(10, 30),
    switchActiveMinutes: sample(60, 180),
    checkingVisits: sample(20, 60),
    checkingActiveMinutes: sample(60, 180),
    fragmentationVisits: sample(10, 30),
    historicalPairs: sample(3, 6),
  },
  components: {
    U: [component(1, 2)],
    N: [component(15, 120, 0.7), component(0, 1, 0.3)],
    S: [component(5, 30, 0.6), component(0.2, 0.8, 0.4)],
    C: [component(2, 15, 0.6), component(0.1, 0.6, 0.4)],
    L: [component(30, 120, 0.6), component(0.1, 0.6, 0.4)],
    F: [component(30, 85)],
    B: [component(10, 100)],
  },
  interaction: { S: 1 / 3, C: 1 / 3, F: 1 / 3 },
  domains: { U: 0.25, N: 0.25, L: 0.25, I: 0.25 },
  coverage: { minimum: 0.7, strong: 0.85 },
  bands: [25, 50, 75],
  qualifyingNightMinutes: 15,
  definitions: {
    U: 'completed-foreground-union-v1',
    N: 'calendar-date-night-union-v1',
    S: 'consecutive-app-switch-v1',
    C: 'repeated-app-return-v1',
    L: 'continuous-foreground-active-v1',
    F: 'brief-completed-visit-share-v1',
    B: 'matched-completed-foreground-union-v1',
  },
  references: {
    U: ['RYDING_2020', 'HARRIS_2020', 'DETERS_SCHOEDEL_2024'],
    N: ['CARTER_2016', 'DETERS_SCHOEDEL_2024'],
    S: ['DETERS_SCHOEDEL_2024'],
    C: ['OULASVIRTA_2012', 'EXECUTIVE_FUNCTIONS_2023'],
    L: ['RYDING_2020'],
    F: ['DETERS_SCHOEDEL_2024', 'EXECUTIVE_FUNCTIONS_2023'],
    B: ['RYDING_2020', 'DETERS_SCHOEDEL_2024'],
  },
});

export class InvalidRiskConfigurationError extends Error {}

export function validateRiskConfig(config: RiskModelConfig): void {
  const fail = () => {
    throw new InvalidRiskConfigurationError(
      'Invalid PDBRI model configuration.',
    );
  };
  const proportion = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
  const weights = (values: number[]) =>
    values.every(proportion) &&
    Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) <=
      weightTolerance;
  const validSample = ({ minimum, target }: SampleRequirement) =>
    Number.isSafeInteger(minimum) &&
    minimum > 0 &&
    Number.isSafeInteger(target) &&
    target >= minimum;
  const { minimum, strong } = config.coverage;
  const [moderate, elevated, high] = config.bands;
  if (
    !config.id.trim() ||
    !config.version.trim() ||
    !proportion(minimum) ||
    !proportion(strong) ||
    minimum <= 0 ||
    minimum >= strong ||
    config.bands.length !== 3 ||
    !(
      moderate > 0 &&
      moderate < elevated &&
      elevated < high &&
      high < scoreMaximum
    ) ||
    !Number.isFinite(config.qualifyingNightMinutes) ||
    config.qualifyingNightMinutes <= 0 ||
    !weights(domainIds.map(id => config.domains[id])) ||
    !weights(interactionIds.map(id => config.interaction[id]))
  )
    fail();
  for (const period of ['week', 'month'] as const) {
    const { dates, days, nights } = config.periods[period];
    if (
      dates !== defaultRiskConfig.periods[period].dates ||
      !validSample(days) ||
      !validSample(nights) ||
      Math.max(days.target, nights.target) >= dates
    )
      fail();
  }
  for (const id of sampleIds) if (!validSample(config.samples[id])) fail();
  for (const id of indicatorIds) {
    const rules = config.components[id];
    const size = id === 'U' || id === 'F' || id === 'B' ? 1 : 2;
    if (
      rules.length !== size ||
      !weights(rules.map(rule => rule.weight)) ||
      rules.some(
        ({ lower, upper }, index) =>
          !Number.isFinite(lower) ||
          !Number.isFinite(upper) ||
          lower < 0 ||
          upper <= lower ||
          (index === 1 && upper > 1) ||
          (id === 'F' && upper > scoreMaximum),
      ) ||
      !config.definitions[id].trim() ||
      config.references[id].length === 0 ||
      config.references[id].some(
        reference =>
          !Object.prototype.hasOwnProperty.call(riskReferences, reference),
      )
    )
      fail();
  }
}
