
import {
  getAppSessions,
  getUsageSessions,
} from '../usage/usageSessionService';

import type {
  AppUsageSession,
} from '../usage/usageSessionService';

import {
  BEHAVIOUR_CONFIG,
} from './behaviourConfig';

import type {
  BehaviourQuery,
  BehaviourSession,
  BehaviourDataset,
  BehaviourSummary,
} from './behaviourTypes';

/**
 * CognitiveGuard Digital Behaviour Intelligence Engine
 *
 * Shared data preparation layer.
 *
 * All processing is performed locally using
 * existing completed application session records.
 */

type BehaviourRange = {
  startTimestamp: number;
  endExclusiveTimestamp: number;
  periodDays: number;
  queryStartDate: string;
};

/**
 * Format a date in the device's local timezone.
 */
const formatLocalDate = (date: Date): string => {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1,
  ).padStart(2, '0');

  const day = String(
    date.getDate(),
  ).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

/**
 * Parse and validate a local calendar date.
 */
const parseLocalDate = (value: string): Date => {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    throw new Error(
      'Invalid behaviour analysis date format.',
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
      'Invalid behaviour analysis calendar date.',
    );
  }

  return date;
};

/**
 * Add local calendar days.
 */
const addDays = (
  date: Date,
  days: number,
): Date => {
  const result = new Date(date.getTime());

  result.setDate(
    result.getDate() + days,
  );

  return result;
};

/**
 * Validate query scope and date range.
 */
const validateQuery = (
  query: BehaviourQuery,
): BehaviourRange => {
  if (
    query.scope !== 'overall' &&
    query.scope !== 'application'
  ) {
    throw new Error(
      'Invalid behaviour analysis scope.',
    );
  }

  if (
    query.scope === 'application' &&
    (
      typeof query.packageName !== 'string' ||
      !query.packageName.trim()
    )
  ) {
    throw new Error(
      'Invalid application package name.',
    );
  }

  const start = parseLocalDate(
    query.startDate,
  );

  const end = parseLocalDate(
    query.endDate,
  );

  if (start.getTime() > end.getTime()) {
    throw new Error(
      'Invalid behaviour analysis date range.',
    );
  }

  const endExclusive = addDays(end, 1);

  let periodDays = 0;

  let cursor = new Date(
    start.getTime(),
  );

  while (
    cursor.getTime() <
    endExclusive.getTime()
  ) {
    periodDays += 1;

    if (
      periodDays >
      BEHAVIOUR_CONFIG.data.maxAnalysisDays
    ) {
      throw new Error(
        `Behaviour analysis supports a maximum of ${
          BEHAVIOUR_CONFIG.data.maxAnalysisDays
        } days.`,
      );
    }

    cursor = addDays(cursor, 1);
  }

  const queryStart = addDays(
    start,
    -BEHAVIOUR_CONFIG.data.lookbackDays,
  );

  return {
    startTimestamp: start.getTime(),

    endExclusiveTimestamp:
      endExclusive.getTime(),

    periodDays,

    queryStartDate:
      formatLocalDate(queryStart),
  };
};

/**
 * Validate individual session records.
 *
 * This provides an additional validation layer
 * for reusable dataset preparation.
 */
const isValidRecord = (
  value: unknown,
): value is AppUsageSession => {
  if (
    !value ||
    typeof value !== 'object'
  ) {
    return false;
  }

  const record = value as AppUsageSession;

  if (
    typeof record.packageName !== 'string' ||
    !record.packageName.trim() ||
    typeof record.usageDate !== 'string'
  ) {
    return false;
  }

  try {
    parseLocalDate(record.usageDate);
  } catch {
    return false;
  }

  return (
    Number.isSafeInteger(
      record.startTimestamp,
    ) &&
    Number.isSafeInteger(
      record.endTimestamp,
    ) &&
    Number.isSafeInteger(
      record.durationMs,
    ) &&
    record.startTimestamp >= 0 &&
    record.endTimestamp >
      record.startTimestamp &&
    record.durationMs > 0 &&
    record.durationMs ===
      record.endTimestamp -
        record.startTimestamp &&
    Number.isFinite(
      new Date(
        record.startTimestamp,
      ).getTime(),
    ) &&
    Number.isFinite(
      new Date(
        record.endTimestamp,
      ).getTime(),
    )
  );
};

/**
 * Generate a stable session identifier.
 *
 * Uses original session boundaries so that
 * clipping does not change session identity.
 */
const createSessionId = (
  record: AppUsageSession,
): string => {
  return JSON.stringify([
    record.packageName,
    record.startTimestamp,
    record.endTimestamp,
  ]);
};

/**
 * Normalize a session within the analysis period.
 *
 * Original timestamps are preserved.
 */
const normalizeSession = (
  record: AppUsageSession,
  range: BehaviourRange,
): BehaviourSession | null => {
  const startTimestamp = Math.max(
    record.startTimestamp,
    range.startTimestamp,
  );

  const endTimestamp = Math.min(
    record.endTimestamp,
    range.endExclusiveTimestamp,
  );

  if (endTimestamp <= startTimestamp) {
    return null;
  }

  return {
    id: createSessionId(record),

    packageName: record.packageName,

    usageDate: record.usageDate,

    originalStartTimestamp:
      record.startTimestamp,

    originalEndTimestamp:
      record.endTimestamp,

    startTimestamp,

    endTimestamp,

    durationMs:
      endTimestamp - startTimestamp,

    isStartClipped:
      startTimestamp >
      record.startTimestamp,

    isEndClipped:
      endTimestamp <
      record.endTimestamp,
  };
};

/**
 * Count records that overlap an earlier record.
 *
 * Sessions must be sorted chronologically.
 *
 * Both same-app and cross-app overlaps
 * are detected.
 *
 * Records are not silently deleted or modified.
 */
const countOverlappingSessions = (
  sessions: BehaviourSession[],
): number => {
  let overlappingCount = 0;

  let latestEndTimestamp = -1;

  for (const session of sessions) {
    if (
      session.startTimestamp <
      latestEndTimestamp
    ) {
      overlappingCount += 1;
    }

    latestEndTimestamp = Math.max(
      latestEndTimestamp,
      session.endTimestamp,
    );
  }

  return overlappingCount;
};

/**
 * Count calendar days containing recorded usage.
 *
 * Sessions crossing midnight contribute
 * to each date they touch.
 */
const countRecordedDays = (
  sessions: BehaviourSession[],
): number => {
  const recordedDates = new Set<string>();

  for (const session of sessions) {
    let cursor = session.startTimestamp;

    while (
      cursor < session.endTimestamp
    ) {
      const currentDate = new Date(cursor);

      recordedDates.add(
        formatLocalDate(currentDate),
      );

      const nextMidnight = new Date(
        cursor,
      );

      nextMidnight.setHours(
        0,
        0,
        0,
        0,
      );

      nextMidnight.setDate(
        nextMidnight.getDate() + 1,
      );

      const nextTimestamp =
        nextMidnight.getTime();

      if (nextTimestamp <= cursor) {
        break;
      }

      cursor = nextTimestamp;
    }
  }

  return recordedDates.size;
};

/**
 * Prepare a normalized behavioural dataset.
 *
 * Pure calculation function that can also
 * be used with synthetic test records.
 */
export const prepareBehaviourDataset = (
  records: readonly AppUsageSession[],
  query: BehaviourQuery,
): BehaviourDataset => {
  const range = validateQuery(query);

  const sessions: BehaviourSession[] = [];

  const seen = new Set<string>();

  let invalidSessionCount = 0;

  let duplicateSessionCount = 0;

  let clippedSessionCount = 0;

  for (const record of records) {
    if (!isValidRecord(record)) {
      invalidSessionCount += 1;

      continue;
    }

    if (
      query.scope === 'application' &&
      record.packageName !==
        query.packageName
    ) {
      continue;
    }

    const normalized = normalizeSession(
      record,
      range,
    );

    if (!normalized) {
      continue;
    }

    if (seen.has(normalized.id)) {
      duplicateSessionCount += 1;

      continue;
    }

    seen.add(normalized.id);

    if (
      normalized.isStartClipped ||
      normalized.isEndClipped
    ) {
      clippedSessionCount += 1;
    }

    sessions.push(normalized);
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
    countOverlappingSessions(sessions);

  const recordedDays =
    countRecordedDays(sessions);

  return {
    query: {...query},

    rangeStartTimestamp:
      range.startTimestamp,

    rangeEndExclusiveTimestamp:
      range.endExclusiveTimestamp,

    generatedAt: Date.now(),

    sessions,

    quality: {
      rawSessionCount: records.length,

      validSessionCount: sessions.length,

      duplicateSessionCount,

      invalidSessionCount,

      overlappingSessionCount,

      clippedSessionCount,

      recordedDays,

      periodDays: range.periodDays,

      hasRecordedSessions:
        sessions.length > 0,

      hasOverlappingSessions:
        overlappingSessionCount > 0,
    },
  };
};

/**
 * Load existing completed sessions.
 *
 * A previous-day lookback helps capture
 * sessions crossing into the selected period.
 *
 * Native retrieval errors are propagated
 * instead of being treated as zero usage.
 */
export const getBehaviourDataset = async (
  query: BehaviourQuery,
): Promise<BehaviourDataset> => {
  const range = validateQuery(query);

  const records =
    query.scope === 'application'
      ? await getAppSessions(
          query.packageName,
          range.queryStartDate,
          query.endDate,
        )
      : await getUsageSessions(
          range.queryStartDate,
          query.endDate,
        );

  return prepareBehaviourDataset(
    records,
    query,
  );
};

/**
 * Get eligible complete visits.
 *
 * Boundary-clipped sessions can be excluded
 * from visit-based behavioural calculations.
 */
export const getEligibleBehaviourSessions = (
  dataset: BehaviourDataset,
): BehaviourSession[] => {
  if (
    !BEHAVIOUR_CONFIG.data
      .excludeBoundaryClippedSessionsFromVisitMetrics
  ) {
    return [...dataset.sessions];
  }

  return dataset.sessions.filter(
    session =>
      !session.isStartClipped &&
      !session.isEndClipped,
  );
};

/**
 * Calculate basic recorded usage statistics.
 *
 * Total duration is the sum of recorded
 * session durations, not necessarily unique
 * screen-active time when overlaps exist.
 */
export const calculateBehaviourSummary = (
  dataset: BehaviourDataset,
): BehaviourSummary => {
  const {sessions, quality} = dataset;

  const sessionCount = sessions.length;

  let totalDurationMs = 0;

  let longestSessionDurationMs = 0;

  const applications = new Set<string>();

  for (const session of sessions) {
    totalDurationMs += session.durationMs;

    longestSessionDurationMs = Math.max(
      longestSessionDurationMs,
      session.durationMs,
    );

    applications.add(
      session.packageName,
    );
  }

  return {
    totalDurationMs,

    sessionCount,

    uniqueApplicationCount:
      applications.size,

    averageSessionDurationMs:
      sessionCount > 0
        ? totalDurationMs / sessionCount
        : 0,

    longestSessionDurationMs,

    recordedDays:
      quality.recordedDays,

    periodDays:
      quality.periodDays,

    averageSessionsPerRecordedDay:
      quality.recordedDays > 0
        ? sessionCount /
          quality.recordedDays
        : 0,

    hasRecordedSessions:
      sessionCount > 0,
  };
};
