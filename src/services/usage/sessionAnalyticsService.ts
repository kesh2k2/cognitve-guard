
import {getCompletedUsageSnapshot} from './usageSessionService';

import type {
  AppUsageSession,
  CompletedUsageSnapshot,
} from './usageSessionService';

const MINUTE_MS = 60 * 1000;

export const SESSION_THRESHOLDS = {
  shortSessionMs: 5 * MINUTE_MS,
  mediumSessionMs: 15 * MINUTE_MS,
  longSessionMs: 30 * MINUTE_MS,
} as const;

export type SessionDistribution = {
  short: number;
  medium: number;
  extended: number;
  long: number;
};

export type DailySessionAnalytics = {
  date: string;
  sessionCount: number;
  totalDurationMs: number;
  hasRecordedSessions: boolean;
};

export type HourlySessionAnalytics = {
  hour: number;
  totalDurationMs: number;
  sessionCount: number;
};

export type SessionInsight = {
  id: string;
  title: string;
  description: string;
  type: 'information' | 'awareness';
};

export type SessionAnalytics = {
  startDate: string;
  endDate: string;

  sessionCount: number;
  totalDurationMs: number;
  averageSessionDurationMs: number;
  longestSessionDurationMs: number;

  shortSessionCount: number;
  longSessionCount: number;
  shortSessionPercentage: number;
  longSessionPercentage: number;

  recordedDays: number;
  periodDays: number;
  averageDailySessions: number;

  peakUsageHour: number | null;
  hasRecordedSessions: boolean;

  distribution: SessionDistribution;
  dailyAnalytics: DailySessionAnalytics[];
  hourlyAnalytics: HourlySessionAnalytics[];
  insights: SessionInsight[];
  recentSessions: ClippedSession[];
  snapshotAtMs?: number | null;
  todayCoverage?: CompletedUsageSnapshot['todayCoverage'];
};

type ClippedSession = {
  packageName: string;
  startTimestamp: number;
  endTimestamp: number;
  durationMs: number;
};

/**
 * Format a date using the device's local timezone.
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
 * Parse a valid local calendar date.
 */
const parseLocalDate = (value: string): Date => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Invalid date format.');
  }

  const date = new Date(`${value}T00:00:00`);

  if (
    !Number.isFinite(date.getTime()) ||
    formatLocalDate(date) !== value
  ) {
    throw new Error('Invalid calendar date.');
  }

  return date;
};

const addDays = (
  date: Date,
  days: number,
): Date => {
  const result = new Date(date.getTime());

  result.setDate(result.getDate() + days);

  return result;
};

const validateRange = (
  startDate: string,
  endDate: string,
) => {
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);

  if (start.getTime() > end.getTime()) {
    throw new Error('Invalid analytics date range.');
  }

  return {
    start,
    endExclusive: addDays(end, 1),
  };
};

/**
 * Generate all local dates within a period.
 */
const getDatesInRange = (
  startDate: string,
  endDate: string,
): string[] => {
  const {start, endExclusive} = validateRange(
    startDate,
    endDate,
  );

  const dates: string[] = [];

  let current = start;

  while (
    current.getTime() < endExclusive.getTime()
  ) {
    dates.push(formatLocalDate(current));

    current = addDays(current, 1);
  }

  return dates;
};

/**
 * Limit session durations to the selected period.
 *
 * Sessions crossing midnight retain only the
 * duration falling inside the selected range.
 */
const clipSessions = (
  sessions: AppUsageSession[],
  startDate: string,
  endDate: string,
): ClippedSession[] => {
  const {start, endExclusive} = validateRange(
    startDate,
    endDate,
  );

  const rangeStart = start.getTime();
  const rangeEnd = endExclusive.getTime();

  const result: ClippedSession[] = [];

  const seen = new Set<string>();

  for (const session of sessions) {
    const key = [
      session.packageName,
      session.startTimestamp,
      session.endTimestamp,
    ].join('|');

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    const startTimestamp = Math.max(
      session.startTimestamp,
      rangeStart,
    );

    const endTimestamp = Math.min(
      session.endTimestamp,
      rangeEnd,
    );

    if (endTimestamp <= startTimestamp) {
      continue;
    }

    result.push({
      packageName: session.packageName,
      startTimestamp,
      endTimestamp,
      durationMs: endTimestamp - startTimestamp,
    });
  }

  return result.sort(
    (a, b) => a.startTimestamp - b.startTimestamp,
  );
};

const calculateDistribution = (
  sessions: ClippedSession[],
): SessionDistribution => {
  const distribution: SessionDistribution = {
    short: 0,
    medium: 0,
    extended: 0,
    long: 0,
  };

  for (const session of sessions) {
    const duration = session.durationMs;

    if (
      duration <= SESSION_THRESHOLDS.shortSessionMs
    ) {
      distribution.short += 1;
    } else if (
      duration < SESSION_THRESHOLDS.mediumSessionMs
    ) {
      distribution.medium += 1;
    } else if (
      duration < SESSION_THRESHOLDS.longSessionMs
    ) {
      distribution.extended += 1;
    } else {
      distribution.long += 1;
    }
  }

  return distribution;
};

/**
 * Split usage duration across local calendar days.
 *
 * A session crossing midnight contributes duration
 * to both dates, but is counted only once.
 */
const calculateDailyAnalytics = (
  sessions: ClippedSession[],
  startDate: string,
  endDate: string,
): DailySessionAnalytics[] => {
  const dates = getDatesInRange(
    startDate,
    endDate,
  );

  const dailyMap = new Map<
    string,
    DailySessionAnalytics
  >();

  for (const date of dates) {
    dailyMap.set(date, {
      date,
      sessionCount: 0,
      totalDurationMs: 0,
      hasRecordedSessions: false,
    });
  }

  for (const session of sessions) {
    const sessionDate = formatLocalDate(
      new Date(session.startTimestamp),
    );

    const startingDay = dailyMap.get(sessionDate);

    if (startingDay) {
      startingDay.sessionCount += 1;
    }

    let cursor = session.startTimestamp;

    while (cursor < session.endTimestamp) {
      const currentDate = new Date(cursor);

      const dateKey = formatLocalDate(
        currentDate,
      );

      const nextMidnight = new Date(cursor);

      nextMidnight.setHours(0, 0, 0, 0);

      nextMidnight.setDate(
        nextMidnight.getDate() + 1,
      );

      const segmentEnd = Math.min(
        session.endTimestamp,
        nextMidnight.getTime(),
      );

      if (segmentEnd <= cursor) {
        break;
      }

      const dailyRecord = dailyMap.get(dateKey);

      if (dailyRecord) {
        dailyRecord.totalDurationMs +=
          segmentEnd - cursor;

        dailyRecord.hasRecordedSessions = true;
      }

      cursor = segmentEnd;
    }
  }

  return Array.from(dailyMap.values());
};

/** Visit the local clock hours crossed by a half-open time interval. */
export function visitLocalHours(
  startMs: number,
  endMs: number,
  visit: (hour: number, durationMs: number) => void,
): void {
  for (let cursor = startMs; cursor < endMs;) {
    const current = new Date(cursor);
    const elapsedWithinHour = current.getMinutes() * MINUTE_MS +
      current.getSeconds() * 1000 + current.getMilliseconds();
    const segmentEnd = Math.min(endMs, cursor + 60 * MINUTE_MS - elapsedWithinHour);
    visit(current.getHours(), segmentEnd - cursor);
    cursor = segmentEnd;
  }
}

/**
 * Split recorded durations into 24 hourly buckets.
 *
 * Session count represents sessions touching
 * each hourly bucket, not unique daily sessions.
 */
const calculateHourlyAnalytics = (
  sessions: ClippedSession[],
): HourlySessionAnalytics[] => {
  const hourly = Array.from(
    {length: 24},
    (_, hour) => ({
      hour,
      totalDurationMs: 0,
      sessionCount: 0,
    }),
  );

  for (const session of sessions) {
    const visitedHours = new Set<number>();
    visitLocalHours(session.startTimestamp, session.endTimestamp, (hour, durationMs) => {
      hourly[hour].totalDurationMs += durationMs;
      if (!visitedHours.has(hour)) {
        hourly[hour].sessionCount += 1;
        visitedHours.add(hour);
      }
    });
  }

  return hourly;
};

const calculatePeakHour = (
  hourly: HourlySessionAnalytics[],
): number | null => {
  let peakHour: number | null = null;

  let maximumDuration = 0;

  for (const item of hourly) {
    if (item.totalDurationMs > maximumDuration) {
      maximumDuration = item.totalDurationMs;
      peakHour = item.hour;
    }
  }

  return peakHour;
};

const percentage = (
  count: number,
  total: number,
): number => {
  if (total <= 0) {
    return 0;
  }

  return Math.round((count / total) * 1000) / 10;
};

/**
 * Generate descriptive observations.
 *
 * These are not medical diagnoses or
 * validated cognitive impairment scores.
 */
const generateInsights = (
  sessionCount: number,
  shortPercentage: number,
  longCount: number,
  longestDurationMs: number,
): SessionInsight[] => {
  const insights: SessionInsight[] = [];

  if (sessionCount === 0) {
    return [
      {
        id: 'no-recorded-sessions',
        title: 'No recorded sessions',
        description:
          'There are no completed session records ' +
          'available for this period. This does not ' +
          'necessarily mean there was no usage.',
        type: 'information',
      },
    ];
  }

  if (sessionCount >= 10 && shortPercentage >= 60) {
    insights.push({
      id: 'short-session-pattern',
      title: 'Most visits are brief',
      description:
        `${Math.round(shortPercentage)}% of recorded ` +
        'session durations were five minutes or less. ' +
        'If you want fewer interruptions, try grouping your visits.',
      type: 'awareness',
    });
  }

  if (longCount > 0) {
    insights.push({
      id: 'long-session-pattern',
      title: 'Longer visits',
      description:
        `${longCount} recorded sessions lasted ` +
        '30 minutes or more within this period. ' +
        'Consider taking breaks when appropriate.',
      type: 'awareness',
    });
  }

  if (longestDurationMs >= 60 * MINUTE_MS) {
    insights.push({
      id: 'continuous-usage',
      title: 'Your longest visit',
      description:
        'Your longest recorded session duration ' +
        'was at least one hour within this period.',
      type: 'information',
    });
  }

  if (insights.length === 0) {
    insights.push({
      id: 'usage-overview',
      title: 'Your usage at a glance',
      description:
        'See how often you use the app ' +
        'and how long you stay to understand ' +
        'your digital habits.',
      type: 'information',
    });
  }

  return insights;
};

/**
 * Main reusable session analytics engine.
 */
export const calculateSessionAnalytics = (
  records: AppUsageSession[],
  startDate: string,
  endDate: string,
): SessionAnalytics => {
  const sessions = clipSessions(
    records,
    startDate,
    endDate,
  );

  const sessionCount = sessions.length;

  const totalDurationMs = sessions.reduce(
    (total, session) =>
      total + session.durationMs,
    0,
  );

  const averageSessionDurationMs =
    sessionCount > 0
      ? totalDurationMs / sessionCount
      : 0;

  const longestSessionDurationMs = sessions.reduce(
    (longest, session) =>
      Math.max(longest, session.durationMs),
    0,
  );

  const distribution =
    calculateDistribution(sessions);

  const dailyAnalytics = calculateDailyAnalytics(
    sessions,
    startDate,
    endDate,
  );

  const hourlyAnalytics =
    calculateHourlyAnalytics(sessions);

  const recordedDays = dailyAnalytics.filter(
    day => day.hasRecordedSessions,
  ).length;

  const shortSessionPercentage = percentage(
    distribution.short,
    sessionCount,
  );

  const longSessionPercentage = percentage(
    distribution.long,
    sessionCount,
  );

  return {
    startDate,
    endDate,

    sessionCount,
    totalDurationMs,
    averageSessionDurationMs,
    longestSessionDurationMs,

    shortSessionCount: distribution.short,
    longSessionCount: distribution.long,

    shortSessionPercentage,
    longSessionPercentage,

    recordedDays,
    periodDays: dailyAnalytics.length,

    averageDailySessions:
      recordedDays > 0
        ? sessionCount / recordedDays
        : 0,

    peakUsageHour:
      calculatePeakHour(hourlyAnalytics),

    hasRecordedSessions: sessionCount > 0,

    distribution,
    dailyAnalytics,
    hourlyAnalytics,

    recentSessions: [...sessions].reverse(),
    insights: generateInsights(
      sessionCount,
      shortSessionPercentage,
      distribution.long,
      longestSessionDurationMs,
    ),
  };
};

/**
 * Load individual app analytics.
 *
 * Request the previous day as well to capture
 * sessions crossing into the selected period.
 */
export const getAppSessionAnalytics = async (
  packageName: string,
  startDate: string,
  endDate: string,
): Promise<SessionAnalytics> => {
  validateRange(startDate, endDate);

  const queryStartDate = formatLocalDate(
    addDays(parseLocalDate(startDate), -1),
  );

  const snapshot = await getCompletedUsageSnapshot(queryStartDate, endDate, packageName);
  return {
    ...calculateSessionAnalytics(snapshot.sessions, startDate, endDate),
    snapshotAtMs: snapshot.snapshotAtMs,
    todayCoverage: snapshot.todayCoverage,
  };
};

/**
 * Load analytics for all recorded applications.
 */
export const getOverallSessionAnalytics = async (
  startDate: string,
  endDate: string,
): Promise<SessionAnalytics> => {
  validateRange(startDate, endDate);

  const queryStartDate = formatLocalDate(
    addDays(parseLocalDate(startDate), -1),
  );

  const snapshot = await getCompletedUsageSnapshot(queryStartDate, endDate);
  return {
    ...calculateSessionAnalytics(snapshot.sessions, startDate, endDate),
    snapshotAtMs: snapshot.snapshotAtMs,
    todayCoverage: snapshot.todayCoverage,
  };
};
