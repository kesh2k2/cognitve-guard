import { calculateBehaviourIntelligence } from '../behaviour/behaviourIntelligenceService';
import { prepareBehaviourDataset } from '../behaviour/behaviourDataService';
import {
  calculatePersonalBaseline,
  getBaselineQuery,
} from '../behaviour/personalBaselineService';
import { rangeOf } from '../recommendations/recommendationEvidenceHelpers';
import { recommendFromSnapshot } from '../recommendations/recommendationEngine';
import type { RecommendationFeedback } from '../recommendations/recommendationFeedback';
import { generalGuidance } from '../recommendations/recommendationKnowledgeBase';
import { actionTemplates } from '../recommendations/recommendationActions';
import { selectRecommendations } from '../recommendations/recommendationRankingService';
import type {
  Recommendation,
  RecommendationCategory,
  RecommendationDestination,
  RecommendationResult,
} from '../recommendations/recommendationTypes';
import { observationCheck } from '../usage/usageObservation';
import type { UsageRangeSnapshot } from '../usage/usageRangeService';
import { indicatorIds } from './riskConfig';
import { recommendationCandidates } from './riskExplanationService';
import { historyRules } from './riskHistoryTypes';
import type { RiskAssessment } from './riskScoringService';
import type { RiskIndicator } from './riskTypes';

const relatedCategories: Partial<
  Record<RecommendationCategory, RiskIndicator>
> = {
  activity: 'U',
  night: 'N',
  continuous: 'L',
  switching: 'S',
  connections: 'S',
  checking: 'C',
  fragmentation: 'F',
  history: 'B',
};
const destinations = new Set<RecommendationDestination>([
  'usage',
  'switching-map',
  'visits',
  'hourly',
  'night',
  'baseline',
  'fragmentation',
  'reopening',
  'checking',
  'switching',
  'continuous',
]);

/** Android's general alert advice is available. CognitiveGuard risk alert controls are deferred. */
export function supportsRiskRecommendation(item: Recommendation) {
  const app =
    item.targetApp ??
    item.evidence.find(reading => reading.apps.length > 0)?.apps[0];
  return (
    item.actionGroup !== actionTemplates.notifications.group ||
    app !== 'com.cognitiveguard'
  );
}

function related(item: Recommendation): RiskIndicator | undefined {
  return (
    indicatorIds.find(id =>
      (recommendationCandidates[id] as readonly string[]).some(
        candidate =>
          candidate === item.id || item.feedbackAliases?.includes(candidate),
      ),
    ) ?? relatedCategories[item.category]
  );
}

export function evaluateRiskActionEvidence(
  raw: UsageRangeSnapshot,
  assessment: RiskAssessment,
): RecommendationResult | null {
  const { evidence } = assessment;
  const endDate =
    evidence.period === 'today'
      ? evidence.range.endDate
      : evidence.days[evidence.days.length - 2].date;
  const request = {
    scope: 'overall' as const,
    startDate: evidence.range.startDate,
    endDate,
  };
  const dataset = prepareBehaviourDataset(raw.sessions, request);
  const observe = observationCheck(raw.observed);
  const observedDay = (date: string) => {
    const window = rangeOf(date, date, raw.snapshotAtMs);
    return date < raw.localDate && observe(window.startMs, window.endMs);
  };
  const prior = prepareBehaviourDataset(
    raw.sessions,
    getBaselineQuery(request),
  );
  const baseline = calculatePersonalBaseline(
    prior,
    raw.snapshotAtMs,
    observedDay,
    observe,
  );
  const behaviour = calculateBehaviourIntelligence(
    dataset,
    baseline,
    raw.snapshotAtMs,
    observedDay,
    observe,
  );
  return recommendFromSnapshot(raw, behaviour);
}

export function selectRiskActions(
  evaluated: Pick<
    RecommendationResult,
    'candidates' | 'names' | 'qualityNote'
  > | null,
  assessment: RiskAssessment,
  feedback: RecommendationFeedback,
) {
  const { evidence } = assessment;
  const endDate =
    evidence.period === 'today'
      ? evidence.range.endDate
      : evidence.days[evidence.days.length - 2].date;
  const from = evidence.days[0].startMs;
  const until =
    evidence.period === 'today'
      ? evidence.snapshotAtMs
      : evidence.days[evidence.days.length - 1].startMs;
  const periodMatches = (item: Recommendation) =>
    item.period.startDate === evidence.range.startDate &&
    item.period.endDate === endDate &&
    item.evidence.length > 0 &&
    item.evidence.every(
      reading =>
        reading.period.startMs >= from &&
        reading.period.endMs <= until &&
        reading.period.startMs < reading.period.endMs &&
        reading.generatedAt === evidence.snapshotAtMs,
    );
  const candidates = (evaluated?.candidates ?? []).filter(
    item =>
      related(item) && periodMatches(item) && supportsRiskRecommendation(item),
  );
  const ranked = selectRecommendations(candidates, feedback).map(item => {
    const indicator = related(item)!;
    const feedbackState =
      feedback[item.id] ??
      item.feedbackAliases?.map(id => feedback[id]).find(Boolean) ??
      null;
    const canNavigate =
      destinations.has(item.destination) &&
      (item.destination !== 'visits' ||
        Boolean(item.targetApp || item.evidence[0].apps[0]));
    const apps = [
      ...new Set(item.evidence.flatMap(reading => reading.apps)),
    ].map(packageName => ({
      packageName,
      displayName: evaluated?.names.get(packageName) ?? null,
    }));
    return {
      status: canNavigate
        ? ('available' as const)
        : ('destination-unavailable' as const),
      id: item.id,
      indicator,
      kind: 'personalised' as const,
      assessmentPeriod: evidence.period,
      evidencePeriod: item.period,
      recommendation: item,
      evidence: item.evidence,
      apps,
      destination: canNavigate ? item.destination : null,
      feedback: feedbackState,
      limitation: item.limitation,
      source: 'existing-recommendation-detectors' as const,
      cohortNote:
        'Recommendation evidence uses its own coverage and sample rules over the stated dates.',
    };
  });
  const available = ranked.filter(item => item.status === 'available');
  return {
    primary: available.slice(0, historyRules.primaryActions),
    additional: available.slice(historyRules.primaryActions),
    unavailable: ranked.filter(
      item => item.status === 'destination-unavailable',
    ),
    general: generalGuidance.map(item => ({
      ...item,
      kind: 'general' as const,
    })),
    qualityNote: evaluated?.qualityNote ?? null,
  };
}
