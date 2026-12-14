import {
  clamp01,
  recommendationConfig as config,
} from './recommendationConfig';
import { dateOf, localStart, order } from './recommendationEvidenceHelpers';
import type { RecommendationFeedback } from './recommendationFeedback';
import type {
  EvidenceRequirement,
  Recommendation,
  RecommendationEvidence,
} from './recommendationTypes';

function signal(
  evidence: RecommendationEvidence,
  requirement: EvidenceRequirement,
): number | null {
  const { operator } = requirement;
  if (
    operator === 'at-least' ||
    operator === 'at-most' ||
    operator === 'changed-hour'
  )
    return evidence.value;
  const baseline = evidence.comparison;
  if (!baseline) return null;
  if (operator === 'emerging')
    return baseline.value === 0 ? evidence.value : null;
  if (baseline.percentage === null) return null;
  const difference = baseline.difference;
  const direction = operator === 'increase' ? 1 : -1;
  return direction * baseline.percentage >=
    (requirement.minimumPercentChange ?? 0)
    ? direction * difference
    : null;
}

export function assessEvidence(
  evidence: RecommendationEvidence | undefined,
  requirement: EvidenceRequirement,
) {
  if (
    !evidence ||
    !Number.isFinite(evidence.value) ||
    evidence.value < 0 ||
    !Number.isFinite(evidence.coverage) ||
    evidence.coverage > 1 ||
    !Number.isFinite(evidence.eligibleRecords) ||
    evidence.coverage < requirement.minimumCoverage ||
    evidence.eligibleRecords < requirement.minimumRecords ||
    evidence.reliableDays < (requirement.minimumDays ?? 0) ||
    (requirement.minimumSupportingDays !== undefined &&
      (evidence.supportingDays ?? 0) < requirement.minimumSupportingDays) ||
    (requirement.minimumComparisonDays !== undefined &&
      (!evidence.comparison ||
        evidence.comparison.reliableDays < requirement.minimumComparisonDays))
  )
    return null;
  const value = signal(evidence, requirement);
  if (
    value === null ||
    !Number.isFinite(value) ||
    (requirement.operator === 'at-most'
      ? value > requirement.threshold
      : value < requirement.threshold)
  )
    return null;
  // Route one signal to one factor. A count/share threshold measures frequency,
  // a day count measures persistence, and changes measure magnitude.
  const strength = clamp01(
    requirement.operator === 'at-most'
      ? 1 - value / (2 * requirement.threshold)
      : value / (config.normalizationCeiling * requirement.threshold),
  );
  const sample = clamp01(
    evidence.eligibleRecords /
      (config.normalizationCeiling * requirement.minimumRecords),
  );
  const quality = evidence.coverage * (0.75 + 0.25 * sample);
  const isFrequency =
    requirement.operator === 'at-least' &&
    (evidence.unit === 'count' || evidence.unit === 'percent');
  const isDayCount =
    requirement.operator === 'at-least' && evidence.unit === 'days';
  const magnitude = isFrequency || isDayCount ? undefined : strength;
  const frequency = isFrequency ? strength : undefined;
  const persistence = isDayCount ? strength : undefined;
  const age = evidence.latestDate
    ? Math.max(
        0,
        Math.round(
          (localStart(dateOf(evidence.generatedAt)) -
            localStart(evidence.latestDate)) /
            (24 * 60 * 60 * 1000),
        ),
      )
    : undefined;
  const recency =
    age === undefined ? undefined : clamp01(1 - age / config.recencyDays);
  return { strength, magnitude, quality, frequency, persistence, recency };
}

export type Assessment = NonNullable<ReturnType<typeof assessEvidence>>;

export function rankRecommendation(
  actionability: number,
  assessments: Assessment[],
  contextFit: number,
) {
  const weakest = (name: 'strength' | 'quality') =>
    Math.min(...assessments.map(item => item[name]));
  const [primary] = assessments;
  const weights = config.weights;
  // Missing optional factors contribute the neutral lower midpoint, capped by magnitude.
  // Combined evidence uses the weakest contributing observation: adding a correlated signal cannot raise relevance.
  const floor = weakest('strength');
  const optional = Math.min(0.4, floor);
  const factor = (key: 'magnitude' | 'frequency' | 'persistence' | 'recency') =>
    primary[key] === undefined ? optional : Math.min(primary[key], floor);
  const relevance =
    weights.magnitude * factor('magnitude') +
    weights.frequency * factor('frequency') +
    weights.persistence * factor('persistence') +
    weights.recency * (primary.recency ?? optional) +
    weights.actionability * actionability;
  const contextualRelevance =
    relevance * (1 - config.contextualWeight) +
    contextFit * config.contextualWeight;
  return Math.round(contextualRelevance * weakest('quality') * 1000) / 1000;
}

export function selectRecommendations(
  candidates: readonly Recommendation[],
  feedback: RecommendationFeedback = {},
): Recommendation[] {
  const preferenceFor = (item: Recommendation) =>
    feedback[item.id] ??
    item.feedbackAliases?.map(id => feedback[id]).find(Boolean);
  const visible = candidates.filter(
    item => preferenceFor(item) !== 'dismissed',
  );
  const priority = (item: Recommendation) => {
    const preference = preferenceFor(item);
    return (
      item.priority +
      (preference === 'helpful'
        ? config.feedback.helpfulBoost
        : preference === 'not-relevant'
        ? -config.feedback.notRelevantPenalty
        : 0)
    );
  };
  // Use a bounded preference for a supported combination competing with its own component.
  const combinedOverrides = new Set(
    visible.filter(
      item =>
        item.category === 'combined' &&
        visible.some(
          other =>
            other.category !== 'combined' &&
            priority(other) > priority(item) &&
            priority(other) - priority(item) < config.combinedPreference &&
            other.groups.some(group => item.groups.includes(group)) &&
            other.evidence.some(reading =>
              item.evidence.some(
                component =>
                  reading.metric === component.metric &&
                  reading.period.startMs === component.period.startMs &&
                  reading.period.endMs === component.period.endMs,
              ),
            ),
        ),
    ),
  );
  const effective = (item: Recommendation) =>
    priority(item) +
    (combinedOverrides.has(item) ? config.combinedPreference : 0);
  const stableOrder = (a: Recommendation, b: Recommendation) =>
    effective(b) - effective(a) ||
    order(a.id, b.id) ||
    order(b.period.endDate, a.period.endDate) ||
    order(a.period.startDate, b.period.startDate);
  const ranked = visible.sort(stableOrder);
  const selected: Recommendation[] = [];
  const usedGroups = new Set<string>();
  const usedActions = new Set<string>();
  const usedIds = new Set<string>();
  const usedApps = new Set<string>();
  const seenCategories = new Set<Recommendation['category']>();
  const eligible = (item: Recommendation) =>
    !usedIds.has(item.id) &&
    !usedActions.has(item.actionGroup ?? item.action) &&
    !(item.targetApp && usedApps.has(item.targetApp)) &&
    !(item.conflicts ?? []).some(group => usedGroups.has(group)) &&
    !item.groups.some(group => usedGroups.has(group));
  while (ranked.length) {
    const first = ranked.findIndex(eligible);
    if (first < 0) break;
    const best = ranked[first];
    // Keep the best lead. Diversity has a bounded effect only among close alternatives.
    const diverse =
      selected.length && seenCategories.has(best.category)
        ? ranked.findIndex(
            item =>
              effective(best) - effective(item) <= config.diversityTolerance &&
              !seenCategories.has(item.category) &&
              eligible(item),
          )
        : -1;
    const [item] = ranked.splice(diverse >= 0 ? diverse : first, 1);
    selected.push(item);
    seenCategories.add(item.category);
    usedIds.add(item.id);
    if (item.targetApp) usedApps.add(item.targetApp);
    item.groups.forEach(group => usedGroups.add(group));
    item.conflicts?.forEach(group => usedGroups.add(group));
    usedActions.add(item.actionGroup ?? item.action);
  }
  return selected;
}
