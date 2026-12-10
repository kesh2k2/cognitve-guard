
import {
  BEHAVIOUR_CONFIG,
  BEHAVIOUR_TIME,
} from './behaviourConfig';

import {
  getEligibleBehaviourSessions,
} from './behaviourDataService';

import type {
  BehaviourDataset,
  FragmentationMetrics,
} from './behaviourTypes';

/**
 * CognitiveGuard Digital Behaviour Intelligence Engine
 *
 * Fragmentation Intelligence Service
 *
 * Analyses how recorded application usage is
 * distributed across completed visits.
 *
 * These metrics describe usage patterns.
 * They do not measure cognitive impairment
 * or provide medical diagnoses.
 */

export type FragmentationSessionType =
  | 'brief'
  | 'regular'
  | 'extended'
  | 'long';

/**
 * Round a numeric metric to one decimal place.
 */
const roundMetric = (
  value: number,
): number => {
  return Math.round(value * 10) / 10;
};

/**
 * Classify a completed session using the
 * centralized behaviour configuration.
 */
export const classifyFragmentationSession = (
  durationMs: number,
): FragmentationSessionType => {
  if (
    !Number.isFinite(durationMs) ||
    durationMs <= 0
  ) {
    throw new Error(
      'Invalid session duration.',
    );
  }

  const config =
    BEHAVIOUR_CONFIG.session;

  if (
    durationMs <=
    config.briefSessionMs
  ) {
    return 'brief';
  }

  if (
    durationMs <
    config.regularSessionUpperMs
  ) {
    return 'regular';
  }

  if (
    durationMs <
    config.longSessionMs
  ) {
    return 'extended';
  }

  return 'long';
};

/**
 * Calculate the median session duration.
 *
 * The original array is not modified.
 */
const calculateMedian = (
  durations: readonly number[],
): number => {
  if (durations.length === 0) {
    return 0;
  }

  const sorted = [...durations].sort(
    (a, b) => a - b,
  );

  const middle = Math.floor(
    sorted.length / 2,
  );

  if (sorted.length % 2 === 0) {
    return (
      (
        sorted[middle - 1] +
        sorted[middle]
      ) / 2
    );
  }

  return sorted[middle];
};

/**
 * Calculate fragmentation metrics from a
 * normalized behavioural dataset.
 *
 * Boundary-clipped sessions are excluded
 * according to the central configuration.
 *
 * Overlapping records remain available for
 * descriptive statistics, but the fragmentation
 * index is withheld when overlaps are present.
 */
export const calculateFragmentation = (
  dataset: BehaviourDataset,
): FragmentationMetrics => {
  const sessions =
    getEligibleBehaviourSessions(
      dataset,
    );

  const eligibleSessionCount =
    sessions.length;

  let briefSessionCount = 0;

  let regularSessionCount = 0;

  let extendedSessionCount = 0;

  let longSessionCount = 0;

  let totalDurationMs = 0;

  const durations: number[] = [];

  for (const session of sessions) {
    const durationMs =
      session.durationMs;

    totalDurationMs += durationMs;

    durations.push(durationMs);

    const sessionType =
      classifyFragmentationSession(
        durationMs,
      );

    switch (sessionType) {
      case 'brief':
        briefSessionCount += 1;
        break;

      case 'regular':
        regularSessionCount += 1;
        break;

      case 'extended':
        extendedSessionCount += 1;
        break;

      case 'long':
        longSessionCount += 1;
        break;
    }
  }

  /**
   * Descriptive percentage of brief visits.
   */
  const briefSessionPercentage =
    eligibleSessionCount > 0
      ? roundMetric(
          (
            briefSessionCount /
            eligibleSessionCount
          ) * 100,
        )
      : 0;

  /**
   * Require a minimum sample and no detected
   * overlaps before publishing the index.
   */
  const hasSufficientData =
    eligibleSessionCount >=
      BEHAVIOUR_CONFIG.fragmentation
        .minimumSessionCount &&
    !dataset.quality
      .hasOverlappingSessions;

  /**
   * Null represents an unavailable index,
   * rather than an artificially low score.
   */
  const fragmentationIndex =
    hasSufficientData
      ? briefSessionPercentage
      : null;

  /**
   * Use only eligible session durations
   * for the visit frequency calculation.
   *
   * Withhold the rate if overlapping
   * records make the duration ambiguous.
   */
  const sessionsPerUsageHour =
    totalDurationMs > 0 &&
    !dataset.quality
      .hasOverlappingSessions
      ? roundMetric(
          eligibleSessionCount /
            (
              totalDurationMs /
              BEHAVIOUR_TIME.hourMs
            ),
        )
      : null;

  const averageSessionDurationMs =
    eligibleSessionCount > 0
      ? totalDurationMs /
        eligibleSessionCount
      : 0;

  const medianSessionDurationMs =
    calculateMedian(durations);

  return {
    eligibleSessionCount,

    briefSessionCount,

    regularSessionCount,

    extendedSessionCount,

    longSessionCount,

    briefSessionPercentage,

    fragmentationIndex,

    sessionsPerUsageHour,

    averageSessionDurationMs,

    medianSessionDurationMs,

    hasSufficientData,
  };
};
