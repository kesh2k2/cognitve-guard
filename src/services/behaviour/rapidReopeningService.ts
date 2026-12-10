
import {
  BEHAVIOUR_CONFIG,
} from './behaviourConfig';

import type {
  BehaviourDataset,
  BehaviourSession,
  ReopeningEvent,
  RapidReopeningMetrics,
} from './behaviourTypes';

/**
 * CognitiveGuard Digital Behaviour
 * Intelligence Engine
 *
 * Rapid Reopening and Repeated
 * Checking Intelligence Service.
 *
 * Analyses recorded returns to the
 * same application.
 *
 * These metrics describe usage
 * behaviour and do not diagnose
 * addiction or cognitive impairment.
 */

/**
 * Round a numeric metric to
 * one decimal place.
 */
const roundMetric = (
  value: number,
): number => {
  return Math.round(value * 10) / 10;
};

/**
 * Determine whether a session is
 * eligible for visit-based analysis.
 */
const isEligibleSession = (
  session: BehaviourSession,
): boolean => {
  if (
    !BEHAVIOUR_CONFIG.data
      .excludeBoundaryClippedSessionsFromVisitMetrics
  ) {
    return true;
  }

  return (
    !session.isStartClipped &&
    !session.isEndClipped
  );
};

/**
 * Calculate rapid reopening and
 * repeated checking metrics.
 */
export const calculateRapidReopening = (
  dataset: BehaviourDataset,
): RapidReopeningMetrics => {
  const config =
    BEHAVIOUR_CONFIG.reopening;

  /**
   * Sort a copy to avoid modifying
   * the original dataset.
   */
  const sessions = [
    ...dataset.sessions,
  ].sort(
    (a, b) =>
      a.startTimestamp -
        b.startTimestamp ||
      a.endTimestamp -
        b.endTimestamp ||
      a.packageName.localeCompare(
        b.packageName,
      ),
  );

  /**
   * Store the most recent session
   * separately for every application.
   *
   * This allows same-app returns to
   * be detected even when another
   * application is used in between.
   */
  const previousSessions =
    new Map<string, BehaviourSession>();

  const events: ReopeningEvent[] = [];

  let rapidReturnCount = 0;

  let repeatedCheckCount = 0;

  let totalReturnGapMs = 0;

  let shortestReturnGapMs:
    | number
    | null = null;

  for (const currentSession of sessions) {
    const previousSession =
      previousSessions.get(
        currentSession.packageName,
      );

    /**
     * Evaluate only consecutive
     * recorded sessions of the
     * same application.
     */
    if (
      previousSession &&
      isEligibleSession(
        previousSession,
      ) &&
      isEligibleSession(
        currentSession,
      )
    ) {
      const gapMs =
        currentSession.startTimestamp -
        previousSession.endTimestamp;

      /**
       * Zero gaps and overlapping
       * sessions are not considered
       * distinct return events.
       */
      if (gapMs > 0) {
        const isRapidReturn =
          gapMs <=
          config.rapidReturnThresholdMs;

        const isRepeatedCheck =
          isRapidReturn &&
          gapMs <=
            config.repeatedCheckGapMs &&
          currentSession.durationMs <=
            config.repeatedCheckSessionMs;

        if (isRapidReturn) {
          rapidReturnCount += 1;
        }

        if (isRepeatedCheck) {
          repeatedCheckCount += 1;
        }

        totalReturnGapMs += gapMs;

        if (
          shortestReturnGapMs === null ||
          gapMs < shortestReturnGapMs
        ) {
          shortestReturnGapMs = gapMs;
        }

        events.push({
          packageName:
            currentSession.packageName,

          previousSessionId:
            previousSession.id,

          currentSessionId:
            currentSession.id,

          previousEndTimestamp:
            previousSession.endTimestamp,

          currentStartTimestamp:
            currentSession.startTimestamp,

          gapMs,

          isRapidReturn,

          isRepeatedCheck,
        });
      }
    }

    /**
     * Update the previous session
     * even when it is not eligible.
     *
     * This prevents a later session
     * from incorrectly skipping over
     * an excluded session.
     *
     * Retain the session with the
     * latest end when records overlap.
     */
    if (
      !previousSession ||
      currentSession.endTimestamp >=
        previousSession.endTimestamp
    ) {
      previousSessions.set(
        currentSession.packageName,
        currentSession,
      );
    }
  }

  const eligibleReturnCount =
    events.length;

  /**
   * Require a minimum number of
   * eligible returns and no detected
   * overlapping records.
   */
  const hasSufficientData =
    eligibleReturnCount >=
      config.minimumEligibleReturns &&
    !dataset.quality
      .hasOverlappingSessions;

  /**
   * Publish the percentage only
   * when the data-quality and
   * sample requirements are met.
   */
  const rapidReturnPercentage =
    hasSufficientData
      ? roundMetric(
          (
            rapidReturnCount /
            eligibleReturnCount
          ) * 100,
        )
      : null;

  /**
   * Gap statistics remain available
   * for smaller samples, provided
   * no overlaps were detected.
   */
  const averageReturnGapMs =
    eligibleReturnCount > 0 &&
    !dataset.quality
      .hasOverlappingSessions
      ? totalReturnGapMs /
        eligibleReturnCount
      : null;

  const reliableShortestReturnGapMs =
    dataset.quality
      .hasOverlappingSessions
      ? null
      : shortestReturnGapMs;

  return {
    eligibleReturnCount,

    rapidReturnCount,

    repeatedCheckCount,

    rapidReturnPercentage,

    averageReturnGapMs,

    shortestReturnGapMs:
      reliableShortestReturnGapMs,

    events,

    hasSufficientData,
  };
};
