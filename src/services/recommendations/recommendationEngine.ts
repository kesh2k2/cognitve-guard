import type { BehaviourIntelligenceResult } from '../behaviour/behaviourTypes';
import type { UsageComparison } from '../usage/usageComparisonService';
import type { UsageRangeSnapshot } from '../usage/usageRangeService';
import { extractRecommendationEvidence } from './recommendationEvidenceService';
import { selectRecommendations } from './recommendationRankingService';
import { recommendationKnowledgeBase } from './recommendationKnowledgeBase';
import { detectBehaviour, matchRecommendation } from './recommendationMatching';
import type {
  EvidenceSnapshot,
  Recommendation,
  RecommendationResult,
} from './recommendationTypes';

export function evaluateRecommendationEvidence(
  snapshot: EvidenceSnapshot,
): RecommendationResult {
  const detected = detectBehaviour(snapshot);
  const candidates: Recommendation[] = recommendationKnowledgeBase
    .map(entry => matchRecommendation(entry, detected, snapshot))
    .filter(item => item !== null);
  const ids = new Set(
    candidates.flatMap(item => item.evidence.flatMap(reading => reading.apps)),
  );
  const names = new Map([...snapshot.names].filter(([id]) => ids.has(id)));
  return {
    items: selectRecommendations(candidates),
    candidates,
    names,
    qualityNote: snapshot.qualityNote,
  };
}

export function recommendFromSnapshot(
  raw: UsageRangeSnapshot,
  analysis: BehaviourIntelligenceResult,
  matchedToday?: UsageComparison,
): RecommendationResult {
  return evaluateRecommendationEvidence(
    extractRecommendationEvidence(raw, analysis, matchedToday),
  );
}

export function combineRecommendationResults(
  results: readonly RecommendationResult[],
): RecommendationResult {
  const names = new Map<string, string>();
  for (const result of results)
    for (const [id, name] of result.names) names.set(id, name);
  const candidates = results.flatMap(result => result.candidates);
  return {
    items: selectRecommendations(candidates),
    candidates,
    names,
    qualityNote: results.find(result => result.qualityNote)?.qualityNote,
  };
}

export function recommendationAppIds(result: RecommendationResult): string[] {
  return [
    ...new Set(
      [...result.items, ...result.candidates].flatMap(item =>
        item.evidence.flatMap(reading => reading.apps),
      ),
    ),
  ];
}
