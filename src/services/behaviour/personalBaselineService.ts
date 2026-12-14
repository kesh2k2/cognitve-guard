
import {
  BEHAVIOUR_CONFIG,
} from './behaviourConfig';

import {
  getBehaviourDataset,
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

import type {
  BehaviourQuery,
  BehaviourDataset,
  BehaviourSession,
  DailyBehaviourMetrics,
  PersonalBehaviourBaseline,
  BehaviourComparison,
  BehaviourTrendDirection,
} from './behaviourTypes';

/**
 * CognitiveGuard Digital Behaviour
 * Intelligence Engine
 *
 * Personal Behaviour Baseline.
 *
 * Builds descriptive personal
 * baselines from historical
 * recorded application sessions.
 *
 * These comparisons are not
 * clinical assessments or tests
 * of statistical significance.
 */

type DailyAnalysis = {
  metrics: DailyBehaviourMetrics;
  hasReliableData: boolean;
};

/**
 * Round a numeric result to
 * one decimal place.
 */
const roundMetric = (
  value: number,
): number => {
  return Math.round(value * 10) / 10;
};

/**
 * Format a local calendar date.
 */
const formatLocalDate = (
  date: Date,
): string => {
  const year = String(
    date.getFullYear(),
  ).padStart(4, '0');

  const month = String(
    date.getMonth() + 1,
  ).padStart(2, '0');

  const day = String(
    date.getDate(),
  ).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

/**
 * Parse and validate a local
 * calendar date.
 */
const parseLocalDate = (
  value: string,
): Date => {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    throw new Error(
      'Invalid behaviour date.',
    );
  }

  const date = new Date(
    `${value}T00:00:00`,
  );

  if (
    !Number.isFinite(date.getTime()) ||
    formatLocalDate(date) !== value
  ) {
    throw new Error(
      'Invalid behaviour date.',
    );
  }

  return date;
};

/**
 * Shift a calendar date without
 * assuming every day contains
 * exactly twenty-four hours.
 */
const shiftLocalDate = (
  value: string,
  days: number,
): string => {
  const date = parseLocalDate(value);

  date.setDate(
    date.getDate() + days,
  );

  return formatLocalDate(date);
};

/**
 * Calculate the arithmetic mean
 * when enough valid values exist.
 */
const calculateMean = (
  values: readonly number[],
  minimumCount: number,
): number | null => {
  if (
    values.length === 0 ||
    values.length < minimumCount
  ) {
    return null;
  }

  const total = values.reduce(
    (sum, value) => sum + value,
    0,
  );

  return total / values.length;
};

/**
 * Build the historical query.
 *
 * The baseline ends one day before
 * the current analysis starts.
 *
 * Preserve overall or application
 * scope from the current query.
 */
export const getBaselineQuery = (
  currentQuery: BehaviourQuery,
): BehaviourQuery => {
  const currentStart =
    parseLocalDate(
      currentQuery.startDate,
    );

  const currentEnd =
    parseLocalDate(
      currentQuery.endDate,
    );

  if (
    currentStart.getTime() >
    currentEnd.getTime()
  ) {
    throw new Error(
      'Invalid behaviour date range.',
    );
  }

  const historyDays =
    BEHAVIOUR_CONFIG.baseline
      .historyDays;

  const startDate = shiftLocalDate(
    currentQuery.startDate,
    -historyDays,
  );

  const endDate = shiftLocalDate(
    currentQuery.startDate,
    -1,
  );

  return {
    ...currentQuery,
    startDate,
    endDate,
  };
};

/**
 * Clip a normalized session
 * to an individual calendar day.
 *
 * Preserve the original session
 * boundaries and clipping flags.
 */
const clipSessionToDay = (
  session: BehaviourSession,
  dayStartTimestamp: number,
  dayEndTimestamp: number,
): BehaviourSession | null => {
  const startTimestamp = Math.max(
    session.startTimestamp,
    dayStartTimestamp,
  );

  const endTimestamp = Math.min(
    session.endTimestamp,
    dayEndTimestamp,
  );

  if (
    endTimestamp <= startTimestamp
  ) {
    return null;
  }

  return {
    ...session,

    startTimestamp,

    endTimestamp,

    durationMs:
      endTimestamp -
      startTimestamp,

    isStartClipped:
      session.isStartClipped ||
      startTimestamp >
        session.originalStartTimestamp,

    isEndClipped:
      session.isEndClipped ||
      endTimestamp <
        session.originalEndTimestamp,
  };
};

/**
 * Count overlapping intervals
 * in a sorted daily session list.
 */
const countOverlappingSessions = (
  sessions: readonly BehaviourSession[],
): number => {
  let latestEndTimestamp =
    Number.NEGATIVE_INFINITY;

  let overlappingSessionCount = 0;

  for (const session of sessions) {
    if (
      session.startTimestamp <
      latestEndTimestamp
    ) {
      overlappingSessionCount += 1;
    }

    latestEndTimestamp = Math.max(
      latestEndTimestamp,
      session.endTimestamp,
    );
  }

  return overlappingSessionCount;
};

/**
 * Construct a daily dataset
 * from an existing normalized
 * behaviour dataset.
 *
 * No additional native database
 * requests are required.
 */
const createDailyDataset = (
  dataset: BehaviourDataset,
  date: string,
): BehaviourDataset => {
  const dayStart =
    parseLocalDate(date);

  const dayEnd = new Date(
    dayStart.getTime(),
  );

  dayEnd.setDate(
    dayEnd.getDate() + 1,
  );

  const rangeStartTimestamp =
    dayStart.getTime();

  const rangeEndExclusiveTimestamp =
    dayEnd.getTime();

  const sessions: BehaviourSession[] =
    [];

  for (
    const session of dataset.sessions
  ) {
    const clipped =
      clipSessionToDay(
        session,
        rangeStartTimestamp,
        rangeEndExclusiveTimestamp,
      );

    if (clipped !== null) {
      sessions.push(clipped);
    }
  }

  sessions.sort(
    (a, b) =>
      a.startTimestamp -
        b.startTimestamp ||
      a.endTimestamp -
        b.endTimestamp ||
      a.packageName.localeCompare(
        b.packageName,
      ),
  );

  const overlappingSessionCount =
    countOverlappingSessions(
      sessions,
    );

  const clippedSessionCount =
    sessions.filter(
      session =>
        session.isStartClipped ||
        session.isEndClipped,
    ).length;

  const hasRecordedSessions =
    sessions.length > 0;

  return {
    query: {
      ...dataset.query,
      startDate: date,
      endDate: date,
    },

    rangeStartTimestamp,

    rangeEndExclusiveTimestamp,

    generatedAt:
      dataset.generatedAt,

    sessions,

    quality: {
      /**
       * These counts describe the
       * derived normalized daily
       * dataset, not raw DB records.
       */
      rawSessionCount:
        sessions.length,

      validSessionCount:
        sessions.length,

      duplicateSessionCount: 0,

      invalidSessionCount: 0,

      overlappingSessionCount,

      clippedSessionCount,

      recordedDays:
        hasRecordedSessions ? 1 : 0,

      periodDays: 1,

      hasRecordedSessions,

      hasOverlappingSessions:
        overlappingSessionCount > 0,
    },
  };
};

/**
 * Calculate daily metrics by
 * reusing the existing behaviour
 * intelligence algorithms.
 */
const analyseDailyDataset = (
  dataset: BehaviourDataset,
  isObservedTransition?: (startMs: number, endMs: number) => boolean,
): DailyAnalysis => {
  const fragmentation =
    calculateFragmentation(dataset);

  const rapidReopening =
    calculateRapidReopening(dataset);

  const appSwitching =
    calculateAppSwitching(dataset, isObservedTransition);

  const continuousUsage =
    calculateContinuousUsage(dataset);

  /**
   * Sum active block durations.
   *
   * Continuous usage already
   * applies interval union logic,
   * preventing overlapping time
   * from being counted twice.
   */
  const totalDurationMs =
    continuousUsage.blocks.reduce(
      (total, block) =>
        total +
        block.activeUsageDurationMs,
      0,
    );

  const hasReliableData =
    dataset.quality
      .hasRecordedSessions &&
    !dataset.quality
      .hasOverlappingSessions;

  return {
    hasReliableData,

    metrics: {
      date:
        dataset.query.startDate,

      totalDurationMs,

      sessionCount:
        dataset.sessions.length,

      fragmentationIndex:
        fragmentation.fragmentationIndex,

      rapidReturnCount:
        rapidReopening.rapidReturnCount,

      appSwitchCount:
        appSwitching?.totalSwitchCount ??
        0,

      longestContinuousUsageMs:
        continuousUsage
          .longestActiveUsageDurationMs,

      hasRecordedSessions:
        dataset.quality
          .hasRecordedSessions,
    },
  };
};

/**
 * Calculate daily analyses for
 * every calendar date in the
 * normalized dataset range.
 */
const analyseDays = (
  dataset: BehaviourDataset,
  isObservedTransition?: (startMs: number, endMs: number) => boolean,
): DailyAnalysis[] => {
  const results: DailyAnalysis[] =
    [];

  let date =
    dataset.query.startDate;

  const endDate =
    dataset.query.endDate;

  while (date <= endDate) {
    const dailyDataset =
      createDailyDataset(
        dataset,
        date,
      );

    results.push(
      analyseDailyDataset(
        dailyDataset,
        isObservedTransition,
      ),
    );

    date = shiftLocalDate(
      date,
      1,
    );
  }

  return results;
};

/**
 * Public daily metrics.
 *
 * Includes dates without records
 * so that the UI can distinguish
 * missing data from recorded data.
 */
export const calculateDailyBehaviourMetrics =
  (
    dataset: BehaviourDataset,
    isObservedTransition?: (startMs: number, endMs: number) => boolean,
  ): DailyBehaviourMetrics[] => {
    return analyseDays(dataset, isObservedTransition).map(
      day => day.metrics,
    );
  };

/**
 * Calculate historical personal
 * behaviour averages.
 *
 * Only completed, recorded and
 * non-overlapping days contribute
 * to baseline calculations.
 */
export const calculatePersonalBaseline =
  (
    dataset: BehaviourDataset,
    referenceTimestamp: number =
      Date.now(),
    isObservedDay?: (date: string) => boolean,
    isObservedTransition?: (startMs: number, endMs: number) => boolean,
  ): PersonalBehaviourBaseline => {
    const minimumDays =
      BEHAVIOUR_CONFIG.baseline
        .minimumRecordedDays;

    const today = formatLocalDate(
      new Date(referenceTimestamp),
    );

    const dailyAnalyses =
      analyseDays(dataset, isObservedTransition);

    const recordedDays =
      dailyAnalyses.filter(
        day =>
          day.metrics
            .hasRecordedSessions,
      ).length;

    const validDays =
      dailyAnalyses
        .filter(
          day =>
            day.hasReliableData &&
            day.metrics.date < today &&
            (isObservedDay?.(day.metrics.date) ?? true),
        )
        .map(day => day.metrics);

    /**
     * Fragmentation has its own
     * minimum-session requirement.
     *
     * Null values must not become
     * zero in the historical mean.
     */
    const validFragmentationValues =
      validDays
        .map(
          day =>
            day.fragmentationIndex,
        )
        .filter(
          (value): value is number =>
            value !== null,
        );

    const hasSufficientData =
      validDays.length >= minimumDays;

    const isOverallScope =
      dataset.query.scope ===
      'overall';

    return {
      startDate:
        dataset.query.startDate,

      endDate:
        dataset.query.endDate,

      recordedDays,

      periodDays:
        dailyAnalyses.length,

      averageDailyUsageMs:
        calculateMean(
          validDays.map(
            day =>
              day.totalDurationMs,
          ),
          minimumDays,
        ),

      averageDailySessions:
        calculateMean(
          validDays.map(
            day => day.sessionCount,
          ),
          minimumDays,
        ),

      averageFragmentationIndex:
        calculateMean(
          validFragmentationValues,
          minimumDays,
        ),

      averageDailyRapidReturns:
        calculateMean(
          validDays.map(
            day =>
              day.rapidReturnCount,
          ),
          minimumDays,
        ),

      /**
       * Single-app datasets cannot
       * measure overall switching.
       */
      averageDailyAppSwitches:
        isOverallScope
          ? calculateMean(
              validDays.map(
                day =>
                  day.appSwitchCount,
              ),
              minimumDays,
            )
          : null,

      averageLongestContinuousUsageMs:
        calculateMean(
          validDays.map(
            day =>
              day.longestContinuousUsageMs,
          ),
          minimumDays,
        ),

      hasSufficientData,
    };
  };

/**
 * Retrieve historical records
 * and calculate the baseline.
 *
 * Errors from the native data
 * service are allowed to propagate.
 */
export const getPersonalBehaviourBaseline =
  async (
    currentQuery: BehaviourQuery,
    referenceTimestamp: number =
      Date.now(),
  ): Promise<PersonalBehaviourBaseline> => {
    const baselineQuery =
      getBaselineQuery(currentQuery);

    const dataset =
      await getBehaviourDataset(
        baselineQuery,
      );

    return calculatePersonalBaseline(
      dataset,
      referenceTimestamp,
    );
  };

/**
 * Validate a non-negative
 * numeric behaviour metric.
 */
const isValidMetric = (
  value: number | null,
): value is number => {
  return (
    value !== null &&
    Number.isFinite(value) &&
    value >= 0
  );
};

/**
 * Compare a current metric with
 * its historical personal baseline.
 */
export const compareBehaviourMetric = (
  metric: string,
  currentValue: number | null,
  baselineValue: number | null,
): BehaviourComparison => {
  if (
    !isValidMetric(currentValue) ||
    !isValidMetric(baselineValue)
  ) {
    return {
      metric,

      currentValue:
        isValidMetric(currentValue)
          ? currentValue
          : null,

      baselineValue:
        isValidMetric(baselineValue)
          ? baselineValue
          : null,

      absoluteChange: null,

      percentageChange: null,

      direction:
        'insufficient-data',
    };
  }

  const absoluteChange =
    currentValue - baselineValue;

  /**
   * Percentage change from zero
   * is mathematically undefined.
   */
  if (baselineValue === 0) {
    return {
      metric,

      currentValue,

      baselineValue,

      absoluteChange,

      percentageChange: null,

      direction:
        currentValue === 0
          ? 'stable'
          : 'increased',
    };
  }

  const rawPercentageChange =
    (absoluteChange /
      baselineValue) *
    100;

  const threshold =
    BEHAVIOUR_CONFIG.baseline
      .significantChangePercentage;

  let direction:
    BehaviourTrendDirection =
      'stable';

  /**
   * Classify using the unrounded
   * relative change.
   *
   * Rounding is for presentation,
   * not threshold classification.
   */
  if (
    rawPercentageChange >= threshold
  ) {
    direction = 'increased';
  } else if (
    rawPercentageChange <= -threshold
  ) {
    direction = 'decreased';
  }

  return {
    metric,

    currentValue,

    baselineValue,

    absoluteChange,

    percentageChange:
      roundMetric(
        rawPercentageChange,
      ),

    direction,
  };
};

/**
 * Compare current completed-day
 * averages with historical averages.
 *
 * Today's incomplete records and
 * future dates are excluded.
 */
export const calculateBehaviourComparisons =
  (
    currentDataset: BehaviourDataset,
    baseline: PersonalBehaviourBaseline,
    referenceTimestamp: number =
      Date.now(),
    isObservedDay?: (date: string) => boolean,
    isObservedTransition?: (startMs: number, endMs: number) => boolean,
  ): BehaviourComparison[] => {
    const today = formatLocalDate(
      new Date(referenceTimestamp),
    );

    const validCurrentDays =
      analyseDays(currentDataset, isObservedTransition)
        .filter(
          day =>
            day.hasReliableData &&
            day.metrics.date < today &&
            (isObservedDay?.(day.metrics.date) ?? true),
        )
        .map(day => day.metrics);

    /**
     * Reject overlapping historical
     * and current analysis periods.
     */
    const hasValidBaseline =
      baseline.hasSufficientData &&
      baseline.endDate <
        currentDataset.query.startDate;

    const validFragmentationValues =
      validCurrentDays
        .map(
          day =>
            day.fragmentationIndex,
        )
        .filter(
          (value): value is number =>
            value !== null,
        );

    /**
     * A single completed current
     * day can be compared against
     * a sufficient historical mean.
     */
    const currentUsage =
      calculateMean(
        validCurrentDays.map(
          day => day.totalDurationMs,
        ),
        1,
      );

    const currentSessions =
      calculateMean(
        validCurrentDays.map(
          day => day.sessionCount,
        ),
        1,
      );

    const currentFragmentation =
      calculateMean(
        validFragmentationValues,
        1,
      );

    const currentRapidReturns =
      calculateMean(
        validCurrentDays.map(
          day => day.rapidReturnCount,
        ),
        1,
      );

    const currentAppSwitches =
      currentDataset.query.scope ===
      'overall'
        ? calculateMean(
            validCurrentDays.map(
              day => day.appSwitchCount,
            ),
            1,
          )
        : null;

    const currentContinuousUsage =
      calculateMean(
        validCurrentDays.map(
          day =>
            day.longestContinuousUsageMs,
        ),
        1,
      );

    return [
      compareBehaviourMetric(
        'averageDailyUsageMs',

        currentUsage,

        hasValidBaseline
          ? baseline.averageDailyUsageMs
          : null,
      ),

      compareBehaviourMetric(
        'averageDailySessions',

        currentSessions,

        hasValidBaseline
          ? baseline.averageDailySessions
          : null,
      ),

      compareBehaviourMetric(
        'averageFragmentationIndex',

        currentFragmentation,

        hasValidBaseline
          ? baseline.averageFragmentationIndex
          : null,
      ),

      compareBehaviourMetric(
        'averageDailyRapidReturns',

        currentRapidReturns,

        hasValidBaseline
          ? baseline.averageDailyRapidReturns
          : null,
      ),

      compareBehaviourMetric(
        'averageDailyAppSwitches',

        currentAppSwitches,

        hasValidBaseline
          ? baseline.averageDailyAppSwitches
          : null,
      ),

      compareBehaviourMetric(
        'averageLongestContinuousUsageMs',

        currentContinuousUsage,

        hasValidBaseline
          ? baseline.averageLongestContinuousUsageMs
          : null,
      ),
    ];
  };
