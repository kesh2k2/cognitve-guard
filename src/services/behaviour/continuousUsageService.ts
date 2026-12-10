
import {
  BEHAVIOUR_CONFIG,
} from './behaviourConfig';

import type {
  BehaviourDataset,
  BehaviourSession,
  ContinuousUsageBlock,
  ContinuousUsageMetrics,
} from './behaviourTypes';

/**
 * CognitiveGuard Digital Behaviour
 * Intelligence Engine
 *
 * Continuous Usage Intelligence.
 *
 * Groups recorded sessions into
 * continuous usage blocks and
 * calculates active usage using
 * interval union logic.
 *
 * These metrics describe recorded
 * usage patterns. They do not
 * directly measure cognitive health.
 */

/**
 * Internal mutable block used
 * during sequential processing.
 */
type WorkingBlock = {
  startTimestamp: number;
  endTimestamp: number;
  activeUsageDurationMs: number;
  sessionCount: number;
  packageNames: Set<string>;
};

/**
 * Create a new continuous
 * usage block from a session.
 */
const createWorkingBlock = (
  session: BehaviourSession,
): WorkingBlock => {
  return {
    startTimestamp:
      session.startTimestamp,

    endTimestamp:
      session.endTimestamp,

    activeUsageDurationMs:
      session.durationMs,

    sessionCount: 1,

    packageNames: new Set([
      session.packageName,
    ]),
  };
};

/**
 * Merge a session into an existing
 * continuous usage block.
 *
 * Interval union logic prevents
 * overlapping time from being
 * counted more than once.
 *
 * Sessions must be processed in
 * chronological start-time order.
 */
const mergeSessionIntoBlock = (
  block: WorkingBlock,
  session: BehaviourSession,
): void => {
  /**
   * If the session overlaps an
   * existing interval, only count
   * the newly covered duration.
   *
   * If it starts after the block's
   * current end, count its full
   * duration without counting the gap.
   */
  const uncoveredStartTimestamp =
    Math.max(
      session.startTimestamp,
      block.endTimestamp,
    );

  const additionalActiveDurationMs =
    Math.max(
      0,

      session.endTimestamp -
        uncoveredStartTimestamp,
    );

  block.activeUsageDurationMs +=
    additionalActiveDurationMs;

  /**
   * Maintain the furthest end
   * timestamp of the current block.
   *
   * Nested sessions must not
   * shorten the existing block.
   */
  block.endTimestamp = Math.max(
    block.endTimestamp,
    session.endTimestamp,
  );

  block.sessionCount += 1;

  block.packageNames.add(
    session.packageName,
  );
};

/**
 * Convert an internal working
 * block into the public result.
 */
const finalizeBlock = (
  block: WorkingBlock,
): ContinuousUsageBlock => {
  const elapsedDurationMs =
    block.endTimestamp -
    block.startTimestamp;

  const isExtendedUsage =
    block.activeUsageDurationMs >=
    BEHAVIOUR_CONFIG.continuousUsage
      .extendedUsageThresholdMs;

  const packageNames = Array.from(
    block.packageNames,
  ).sort(
    (a, b) => a.localeCompare(b),
  );

  /**
   * Generate a deterministic
   * block identifier.
   */
  const id = JSON.stringify([
    block.startTimestamp,

    block.endTimestamp,

    packageNames,
  ]);

  return {
    id,

    startTimestamp:
      block.startTimestamp,

    endTimestamp:
      block.endTimestamp,

    elapsedDurationMs,

    activeUsageDurationMs:
      block.activeUsageDurationMs,

    sessionCount:
      block.sessionCount,

    packageNames,

    isExtendedUsage,
  };
};

/**
 * Calculate continuous usage
 * intelligence metrics.
 *
 * Boundary-clipped sessions are
 * included because the analysis
 * measures recorded time within
 * the selected date range.
 *
 * Overall scope represents blocks
 * across recorded applications.
 *
 * Application scope represents
 * blocks for the selected app only.
 */
export const calculateContinuousUsage = (
  dataset: BehaviourDataset,
): ContinuousUsageMetrics => {
  const config =
    BEHAVIOUR_CONFIG.continuousUsage;

  /**
   * Sort a copy to preserve the
   * original normalized dataset.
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

  const blocks: ContinuousUsageBlock[] =
    [];

  let currentBlock:
    | WorkingBlock
    | null = null;

  /**
   * Process each session once.
   */
  for (const session of sessions) {
    /**
     * Initialize the first block.
     */
    if (currentBlock === null) {
      currentBlock =
        createWorkingBlock(session);

      continue;
    }

    /**
     * Compare the next session
     * against the furthest end
     * of the current block.
     */
    const gapMs =
      session.startTimestamp -
      currentBlock.endTimestamp;

    /**
     * A negative gap represents
     * overlapping session intervals.
     *
     * Zero and short positive gaps
     * also belong to the same block.
     */
    const belongsToCurrentBlock =
      gapMs <=
      config.maximumSessionGapMs;

    if (belongsToCurrentBlock) {
      mergeSessionIntoBlock(
        currentBlock,
        session,
      );

      continue;
    }

    /**
     * A gap above the threshold
     * ends the current block.
     */
    blocks.push(
      finalizeBlock(currentBlock),
    );

    /**
     * Initialize a new block.
     */
    currentBlock =
      createWorkingBlock(session);
  }

  /**
   * Finalize the last remaining
   * block after processing all
   * recorded sessions.
   */
  if (currentBlock !== null) {
    blocks.push(
      finalizeBlock(currentBlock),
    );
  }

  /**
   * Calculate aggregate metrics.
   */
  let extendedBlockCount = 0;

  let longestBlockDurationMs = 0;

  let longestActiveUsageDurationMs = 0;

  let totalExtendedUsageDurationMs = 0;

  let totalElapsedDurationMs = 0;

  for (const block of blocks) {
    totalElapsedDurationMs +=
      block.elapsedDurationMs;

    longestBlockDurationMs =
      Math.max(
        longestBlockDurationMs,

        block.elapsedDurationMs,
      );

    longestActiveUsageDurationMs =
      Math.max(
        longestActiveUsageDurationMs,

        block.activeUsageDurationMs,
      );

    if (block.isExtendedUsage) {
      extendedBlockCount += 1;

      totalExtendedUsageDurationMs +=
        block.activeUsageDurationMs;
    }
  }

  const totalBlockCount =
    blocks.length;

  /**
   * Average elapsed duration
   * across all continuous blocks.
   */
  const averageBlockDurationMs =
    totalBlockCount > 0
      ? totalElapsedDurationMs /
        totalBlockCount
      : 0;

  /**
   * Interval union prevents
   * double-counting overlapping
   * time but cannot verify the
   * accuracy of the original data.
   *
   * Preserve descriptive metrics
   * while marking overlapping
   * datasets as insufficient for
   * reliable behavioural insights.
   */
  const hasSufficientData =
    sessions.length >=
      config.minimumSessionCount &&
    !dataset.quality
      .hasOverlappingSessions;

  return {
    totalBlockCount,

    extendedBlockCount,

    longestBlockDurationMs,

    longestActiveUsageDurationMs,

    totalExtendedUsageDurationMs,

    averageBlockDurationMs,

    blocks,

    hasSufficientData,
  };
};
