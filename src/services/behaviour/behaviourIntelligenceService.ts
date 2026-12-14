
import {
  getBehaviourDataset,
  calculateBehaviourSummary,
  prepareBehaviourDataset,
} from './behaviourDataService';

import {
  calculateFragmentation,
} from './fragmentationService';

import {
  calculateRapidReopening,
} from './rapidReopeningService';

import {
  calculateAppSwitching,
} from './appSwitchingService';

import {
  calculateContinuousUsage,
} from './continuousUsageService';

import {
  calculateDailyBehaviourMetrics,
  getPersonalBehaviourBaseline,
  getBaselineQuery,
  calculatePersonalBaseline,
  calculateBehaviourComparisons,
} from './personalBaselineService';
import {getUsageRangeSnapshot, getUsageSnapshotGeneration, StaleUsageSnapshotError} from '../usage/usageRangeService';
import {observationCheck} from '../usage/usageObservation';
import {readUsageMetadata} from '../usage/usageMetadata';
import {dateOf, rangeOf} from '../recommendations/recommendationEvidenceHelpers';
import {recommendationAppIds, recommendFromSnapshot} from '../recommendations/recommendationEngine';

import {
  generateBehaviourInsights,
} from './behaviourInsightService';

import type {
  BehaviourQuery,
  BehaviourDataset,
  PersonalBehaviourBaseline,
  BehaviourIntelligenceResult,
} from './behaviourTypes';

/**
 * CognitiveGuard
 *
 * Central Behaviour Intelligence Service.
 *
 * Coordinates existing behavioural
 * algorithms and provides a unified
 * analysis result.
 *
 * All processing remains on-device.
 */

/**
 * Calculate a complete intelligence
 * result from prepared datasets.
 *
 * This function performs no database
 * queries and can be tested independently.
 *
 * The supplied historical baseline must
 * originate from the same analysis scope.
 */
export const calculateBehaviourIntelligence = (
  dataset: BehaviourDataset,
  personalBaseline:
    PersonalBehaviourBaseline | null = null,
  referenceTimestamp: number = Date.now(),
  isObservedDay?: (date: string) => boolean,
  isObservedTransition?: (startMs: number, endMs: number) => boolean,
): BehaviourIntelligenceResult => {
  /**
   * Validate the analysis reference time.
   */
  if (
    !Number.isFinite(referenceTimestamp) ||
    referenceTimestamp < 0 ||
    !Number.isFinite(
      new Date(referenceTimestamp).getTime(),
    )
  ) {
    throw new Error(
      'Invalid behaviour analysis reference timestamp.',
    );
  }

  /**
   * Prevent historical and current
   * analysis periods from overlapping.
   */
  if (
    personalBaseline !== null &&
    personalBaseline.endDate >=
      dataset.query.startDate
  ) {
    throw new Error(
      'Personal baseline must precede the selected analysis period.',
    );
  }

  /**
   * Step 01:
   * Calculate general usage summary.
   */
  const summary =
    calculateBehaviourSummary(
      dataset,
    );

  /**
   * Step 02:
   * Calculate usage fragmentation.
   */
  const fragmentation =
    calculateFragmentation(
      dataset,
    );

  /**
   * Step 03:
   * Calculate rapid reopening and
   * repeated checking behaviour.
   */
  const rapidReopening =
    calculateRapidReopening(
      dataset,
    );

  /**
   * Step 04:
   * Calculate application switching.
   *
   * The switching algorithm returns
   * null for application-specific scope.
   */
  const appSwitching =
    calculateAppSwitching(
      dataset,
      isObservedTransition,
    );

  /**
   * Step 05:
   * Calculate continuous active usage.
   */
  const continuousUsage =
    calculateContinuousUsage(
      dataset,
    );

  /**
   * Step 06:
   * Calculate calendar-day behaviour
   * measurements.
   */
  const dailyMetrics =
    calculateDailyBehaviourMetrics(
      dataset,
      isObservedTransition,
    );

  /**
   * Step 07:
   * Compare completed current days
   * with the historical baseline.
   *
   * Missing baselines must not be
   * interpreted as zero usage.
   */
  const comparisons =
    personalBaseline !== null
      ? calculateBehaviourComparisons(
          dataset,
          personalBaseline,
          referenceTimestamp,
          isObservedDay,
          isObservedTransition,
        )
      : [];

  /**
   * Step 08:
   * Construct the unified numerical
   * intelligence result.
   */
  const analysis = {
    query: {
      ...dataset.query,
    },

    generatedAt:
      referenceTimestamp,

    summary,

    dataQuality: {
      ...dataset.quality,
    },

    fragmentation,

    rapidReopening,

    appSwitching,

    continuousUsage,

    dailyMetrics,

    personalBaseline:
      personalBaseline !== null
        ? {...personalBaseline}
        : null,

    comparisons,
  };

  /**
   * Step 09:
   * Convert numerical measurements
   * into explainable insights.
   */
  const insights =
    generateBehaviourInsights(
      analysis,
    );

  /**
   * Step 10:
   * Return the complete result.
   */
  return {
    ...analysis,

    insights,
  };
};

/**
 * Retrieve and analyse recorded
 * application behaviour.
 *
 * This is the primary public API
 * for UI components and future
 * intelligence modules.
 *
 * Retrieval failures are propagated
 * rather than converted into
 * misleading empty usage results.
 */
export const getBehaviourIntelligence = async (
  query: BehaviourQuery,
  includeRecommendations = false,
): Promise<BehaviourIntelligenceResult> => {
  /**
   * Capture a consistent reference
   * timestamp for the analysis.
   */
  const referenceTimestamp =
    Date.now();

  /**
   * Preserve the requested scope
   * and date range.
   */
  const requestedQuery: BehaviourQuery = {
    ...query,
  };

  if (query.scope === 'overall' || includeRecommendations) {
    const generation = getUsageSnapshotGeneration();
    const baselineQuery = getBaselineQuery(requestedQuery);
    const raw = await getUsageRangeSnapshot(baselineQuery.startDate, query.endDate);
    if (raw) {
      const dataset = prepareBehaviourDataset(raw.sessions, requestedQuery);
      const historical = prepareBehaviourDataset(raw.sessions, baselineQuery);
      const observed = observationCheck(raw.observed);
      const observedDay = (date: string) => {
        const day = rangeOf(date, date, raw.snapshotAtMs);
        return date < dateOf(raw.snapshotAtMs) && observed(day.startMs, day.endMs);
      };
      const baseline = calculatePersonalBaseline(historical, raw.snapshotAtMs, observedDay, observed);
      const result = calculateBehaviourIntelligence(dataset, baseline, raw.snapshotAtMs, observedDay, observed);
      if (!includeRecommendations) return result;
      const recommendations = recommendFromSnapshot(raw, result);
      const metadata = await readUsageMetadata(recommendationAppIds(recommendations).filter(id => !recommendations.names.has(id)));
      if (generation !== getUsageSnapshotGeneration()) throw new StaleUsageSnapshotError();
      const names = new Map(recommendations.names);
      for (const [id, entry] of metadata) if (entry.appName) names.set(id, entry.appName);
      return {...result, recommendations: {...recommendations, names}};
    }
  }

  /**
   * Retrieve the current dataset.
   *
   * Existing query validation and
   * normalization are handled by
   * the Behaviour Data Service.
   */
  const dataset =
    await getBehaviourDataset(
      requestedQuery,
    );

  /**
   * Retrieve the historical baseline.
   *
   * The existing baseline service
   * selects the historical date range
   * and preserves the requested scope.
   */
  const personalBaseline =
    await getPersonalBehaviourBaseline(
      requestedQuery,
      referenceTimestamp,
    );

  /**
   * Generate the unified result.
   */
  return calculateBehaviourIntelligence(
    dataset,
    personalBaseline,
    referenceTimestamp,
  );
};
