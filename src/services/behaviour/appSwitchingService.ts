
import {
  BEHAVIOUR_CONFIG,
  BEHAVIOUR_TIME,
} from './behaviourConfig';

import {
  getEligibleBehaviourSessions,
} from './behaviourDataService';

import type {
  BehaviourDataset,
  BehaviourSession,
  AppSwitchEvent,
  AppSwitchPair,
  AppSwitchingMetrics,
} from './behaviourTypes';

/**
 * CognitiveGuard Digital Behaviour
 * Intelligence Engine
 *
 * Application Switching Intelligence.
 *
 * Analyses transitions between
 * recorded application sessions.
 *
 * These metrics describe usage
 * behaviour and do not directly
 * measure cognitive impairment,
 * distraction or attention span.
 */

/**
 * Round numeric metrics to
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
 * Create a collision-safe key for
 * a directional application pair.
 */
const createPairKey = (
  fromPackageName: string,
  toPackageName: string,
): string => {
  return JSON.stringify([
    fromPackageName,
    toPackageName,
  ]);
};

/**
 * Calculate application switching
 * intelligence metrics.
 *
 * Application switching requires
 * overall usage data because an
 * application-specific dataset does
 * not contain other applications.
 */
export const calculateAppSwitching = (
  dataset: BehaviourDataset,
  isObserved?: (startMs: number, endMs: number) => boolean,
): AppSwitchingMetrics | null => {
  /**
   * Prevent misleading switching
   * metrics from single-app data.
   */
  if (dataset.query.scope !== 'overall') {
    return null;
  }

  const config =
    BEHAVIOUR_CONFIG.appSwitching;

  /**
   * Sort a copy of the complete
   * normalized session list.
   *
   * Do not remove clipped sessions
   * before comparing transitions.
   * Removing them could create
   * artificial adjacency.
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
   * Eligible sessions are used for
   * the active usage denominator
   * and unique application count.
   */
  const eligibleSessions =
    getEligibleBehaviourSessions(
      dataset,
    );

  const uniqueApplications =
    new Set<string>();

  let totalUsageDurationMs = 0;

  for (
    const session of eligibleSessions
  ) {
    uniqueApplications.add(
      session.packageName,
    );

    totalUsageDurationMs +=
      session.durationMs;
  }

  /**
   * Store individual switching
   * events for future UI and
   * behavioural insight generation.
   */
  const events: AppSwitchEvent[] = [];

  /**
   * Track directional switching
   * pair frequencies.
   */
  const pairCounts =
    new Map<string, AppSwitchPair>();

  let eligibleTransitionCount = 0;

  let totalSwitchCount = 0;

  let rapidSwitchCount = 0;

  let totalSwitchGapMs = 0;

  /**
   * Compare chronologically
   * consecutive recorded sessions.
   */
  for (
    let index = 1;
    index < sessions.length;
    index += 1
  ) {
    const previousSession =
      sessions[index - 1];

    const currentSession =
      sessions[index];

    /**
     * Both sessions must be
     * eligible for visit analysis.
     */
    if (
      !isEligibleSession(
        previousSession,
      ) ||
      !isEligibleSession(
        currentSession,
      )
    ) {
      continue;
    }

    /**
     * Calculate the transition gap.
     */
    const gapMs =
      currentSession.startTimestamp -
      previousSession.endTimestamp;

    /**
     * Reject overlapping sessions
     * and long gaps.
     *
     * A zero gap is valid because
     * direct application switches
     * can have identical timestamps
     * at the session boundary.
     */
    if (
      gapMs < 0 ||
      gapMs >
        config.maximumTransitionGapMs ||
      (isObserved && !isObserved(previousSession.endTimestamp, currentSession.startTimestamp))
    ) {
      continue;
    }

    /**
     * Count eligible transitions
     * before checking package names.
     *
     * Same-app transitions contribute
     * to the eligible transition
     * sample but are not switches.
     */
    eligibleTransitionCount += 1;

    /**
     * A transition within the same
     * application is not an
     * application switch.
     */
    if (
      previousSession.packageName ===
      currentSession.packageName
    ) {
      continue;
    }

    totalSwitchCount += 1;

    totalSwitchGapMs += gapMs;

    /**
     * Identify rapid switches.
     */
    const isRapidSwitch =
      gapMs <=
      config.rapidSwitchThresholdMs;

    if (isRapidSwitch) {
      rapidSwitchCount += 1;
    }

    /**
     * Create a directional
     * application switching event.
     */
    events.push({
      fromPackageName:
        previousSession.packageName,

      toPackageName:
        currentSession.packageName,

      fromSessionId:
        previousSession.id,

      toSessionId:
        currentSession.id,

      timestamp:
        currentSession.startTimestamp,

      gapMs,

      isRapidSwitch,
    });

    /**
     * Generate a unique directional
     * key for this application pair.
     */
    const pairKey = createPairKey(
      previousSession.packageName,
      currentSession.packageName,
    );

    const existingPair =
      pairCounts.get(pairKey);

    if (existingPair) {
      existingPair.switchCount += 1;
    } else {
      pairCounts.set(pairKey, {
        fromPackageName:
          previousSession.packageName,

        toPackageName:
          currentSession.packageName,

        switchCount: 1,
      });
    }
  }

  /**
   * Sort pairs by descending
   * switching frequency.
   *
   * Package-name ordering provides
   * deterministic results when
   * multiple pairs have equal counts.
   */
  const switchPairs = Array.from(
    pairCounts.values(),
  ).sort(
    (a, b) =>
      b.switchCount -
        a.switchCount ||
      a.fromPackageName.localeCompare(
        b.fromPackageName,
      ) ||
      a.toPackageName.localeCompare(
        b.toPackageName,
      ),
  );

  const mostFrequentSwitchPair =
    switchPairs.length > 0
      ? switchPairs[0]
      : null;

  /**
   * Overlapping records make
   * chronological switching and
   * active usage calculations
   * unreliable.
   */
  const hasReliableData =
    !dataset.quality
      .hasOverlappingSessions;

  /**
   * Require a minimum number of
   * eligible transitions before
   * publishing switching frequency.
   */
  const hasSufficientData =
    eligibleTransitionCount >=
      config.minimumEligibleTransitions &&
    hasReliableData;

  /**
   * Convert milliseconds to
   * active usage hours.
   */
  const totalUsageHours =
    totalUsageDurationMs /
    BEHAVIOUR_TIME.hourMs;

  /**
   * Calculate application switches
   * per active usage hour.
   */
  const switchesPerUsageHour =
    hasSufficientData &&
    totalUsageHours > 0
      ? roundMetric(
          totalSwitchCount /
            totalUsageHours,
        )
      : null;

  /**
   * Average switch gap remains
   * available for smaller samples
   * when the data is reliable.
   */
  const averageSwitchGapMs =
    totalSwitchCount > 0 &&
    hasReliableData
      ? totalSwitchGapMs /
        totalSwitchCount
      : null;

  return {
    eligibleTransitionCount,

    totalSwitchCount,

    rapidSwitchCount,

    uniqueApplicationCount:
      uniqueApplications.size,

    switchesPerUsageHour,

    averageSwitchGapMs,

    mostFrequentSwitchPair,

    switchPairs,

    events,

    hasSufficientData,
  };
};
