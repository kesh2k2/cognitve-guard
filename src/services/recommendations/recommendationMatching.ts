import type { KnowledgeEntry } from './recommendationKnowledgeBase';
import { dateOf } from './recommendationEvidenceHelpers';
import {
  assessEvidence,
  rankRecommendation,
} from './recommendationRankingService';
import type { Assessment } from './recommendationRankingService';
import { recommendationReferences } from './recommendationReferences';
import { recommendationRegistry } from './recommendationRegistry';
import type { BehaviourRuleId } from './recommendationRegistry';
import type {
  EvidenceSnapshot,
  InsightPeriod,
  Recommendation,
  RecommendationEvidence,
} from './recommendationTypes';

type Detection = {
  evidence: RecommendationEvidence[];
  assessments: Assessment[];
};

export function detectBehaviour(
  snapshot: EvidenceSnapshot,
): ReadonlyMap<BehaviourRuleId, Detection> {
  const results = new Map<BehaviourRuleId, Detection>();
  const ids = Object.keys(recommendationRegistry) as BehaviourRuleId[];
  for (const id of ids) {
    const evidence: RecommendationEvidence[] = [];
    const assessments: Assessment[] = [];
    const requirements = recommendationRegistry[id];
    for (const requirement of requirements) {
      const reading = snapshot.metrics[requirement.metric];
      const assessment = assessEvidence(reading, requirement);
      if (!reading || !assessment) break;
      evidence.push(reading);
      assessments.push(assessment);
    }
    if (evidence.length === requirements.length)
      results.set(id, { evidence, assessments });
  }
  return results;
}

function periodKind(snapshot: EvidenceSnapshot): InsightPeriod {
  const { startDate, endDate } = snapshot.period;
  if (startDate === endDate) return 'today';
  const start = new Date(`${startDate}T00:00:00Z`).getTime();
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  return end - start <= 6 * 86_400_000 ? 'week' : 'month';
}

export function matchRecommendation(
  entry: KnowledgeEntry,
  detected: ReadonlyMap<BehaviourRuleId, Detection>,
  snapshot: EvidenceSnapshot,
): Recommendation | null {
  const { context } = entry;
  if (context.periods && !context.periods.includes(periodKind(snapshot)))
    return null;
  const sources = entry.referenceIds.map(id => recommendationReferences[id]);
  if (
    !sources.length ||
    sources.some(source => !source) ||
    ((entry.support === 'direct research' ||
      entry.support === 'professional guidance') &&
      !sources.some(
        source =>
          source.classification === entry.support &&
          source.supports === 'action',
      ))
  )
    return null;
  let best: Recommendation | null = null;
  for (const id of entry.ruleIds) {
    const detection = detected.get(id);
    if (!detection) continue;
    const { evidence, assessments } = detection;
    const find = (metric: RecommendationEvidence['metric']) =>
      evidence.find(item => item.metric === metric);
    const appEvidence = evidence.find(
      item => item.apps.length >= Math.max(1, context.minimumApps),
    );
    if (context.minimumApps && !appEvidence) continue;
    if (context.requiresHour && !evidence.some(item => item.hour !== undefined))
      continue;
    const sameApp = context.sameApp?.map(find);
    if (
      sameApp &&
      !sameApp[0]?.apps.some(app => sameApp[1]?.apps.includes(app))
    )
      continue;
    const sameHour = context.sameHour?.map(find);
    if (
      sameHour &&
      (sameHour[0]?.hour === undefined ||
        sameHour[0].hour !== sameHour[1]?.hour)
    )
      continue;
    if (
      sameApp &&
      (sameApp[0]?.period.startMs !== sameApp[1]?.period.startMs ||
        sameApp[0]?.period.endMs !== sameApp[1]?.period.endMs)
    )
      continue;
    if (
      context.historical &&
      !evidence.some(
        item =>
          item.comparison &&
          item.comparison.period.endMs <= item.period.startMs,
      )
    )
      continue;

    // Match specificity only. Magnitude, count, repeat frequency and age stay in behavioural scoring.
    const fit = Math.min(
      1,
      0.45 +
        (context.minimumApps ? 0.15 : 0) +
        (context.requiresHour || context.night ? 0.15 : 0) +
        (context.historical ? 0.15 : 0) +
        (sameApp ||
        sameHour ||
        evidence.some(
          item =>
            item.metric === 'quickInBlock' ||
            item.metric === 'transitionsInBlock',
        )
          ? 0.25
          : 0),
    );
    const priority = rankRecommendation(entry.actionability, assessments, fit);
    const optional =
      context.optionalMetric && snapshot.metrics[context.optionalMetric];
    const supporting =
      optional &&
      optional.coverage >= 0.85 &&
      optional.eligibleRecords >= 3 &&
      optional.latestDate !== undefined &&
      optional.latestDate <= dateOf(snapshot.generatedAt) &&
      optional.period.startMs >= snapshot.period.startMs &&
      optional.period.endMs <= snapshot.period.endMs
        ? [...evidence, optional]
        : evidence;
    const candidate: Recommendation = {
      id: entry.id,
      category: entry.category,
      title: entry.title,
      observation: entry.observation,
      action: entry.action,
      why: entry.why,
      actionGroup: entry.actionGroup,
      groups: entry.groups,
      destination: entry.destination,
      referenceIds: entry.referenceIds,
      support: entry.support,
      restrictions: context.restrictions,
      conflicts: context.conflicts,
      supportingActions: context.supportingActions,
      feedbackAliases: context.feedbackAliases,
      evidence: supporting,
      period: snapshot.period,
      priority,
      targetApp: context.minimumApps === 1 ? appEvidence?.apps[0] : undefined,
      limitation:
        'These records show app activity. The reason for a visit or switch is unknown.',
    };
    if (!best || priority > best.priority) best = candidate;
  }
  return best;
}
