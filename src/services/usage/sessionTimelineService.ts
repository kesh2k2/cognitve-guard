
import {
  SESSION_THRESHOLDS,
} from './sessionAnalyticsService';

import type {
  SessionAnalytics,
} from './sessionAnalyticsService';

const MINUTE_MS = 60 * 1000;

export const TIMELINE_CONFIG = {
  rapidReturnThresholdMs: 5 * MINUTE_MS,
} as const;

export type TimelineVisitType =
  | 'brief'
  | 'regular'
  | 'extended'
  | 'long';

export type TimelineSession = {
  id: string;
  packageName: string;
  date: string;

  startTimestamp: number;
  endTimestamp: number;
  durationMs: number;

  startPosition: number;
  widthPercentage: number;

  visitType: TimelineVisitType;

  gapBeforeMs: number | null;
  gapAfterMs: number | null;

  isRapidReturn: boolean;
  isLongestVisit: boolean;

  continuesFromPreviousDay: boolean;
  continuesToNextDay: boolean;
};

export type TimelineDay = {
  date: string;

  dayLabel: string;
  dateLabel: string;

  isToday: boolean;

  sessionCount: number;
  totalDurationMs: number;

  averageSessionDurationMs: number;
  longestSessionDurationMs: number;

  briefVisitCount: number;
  regularVisitCount: number;
  extendedVisitCount: number;
  longVisitCount: number;

  rapidReturnCount: number;

  averageGapMs: number | null;
  shortestGapMs: number | null;
  longestGapMs: number | null;

  firstActivityTimestamp: number | null;
  lastActivityTimestamp: number | null;

  hasRecordedUsage: boolean;

  sessions: TimelineSession[];

  insight: string;
};

export type SessionTimelineAnalytics = {
  startDate: string;
  endDate: string;

  days: TimelineDay[];

  totalDurationMs: number;
  totalSessionCount: number;

  totalRapidReturns: number;

  recordedDays: number;
  periodDays: number;

  hasRecordedUsage: boolean;
};

/**
 * Format a local calendar date.
 */

function formatLocalDate(
  date: Date,
): string {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1,
  ).padStart(2, '0');

  const day = String(
    date.getDate(),
  ).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function parseLocalDate(
  value: string,
): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(
      'Invalid timeline date format.',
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
      'Invalid timeline calendar date.',
    );
  }

  return date;
}

/**
 * Format a timestamp for timeline cards.
 */

export function formatTimelineTime(
  timestamp: number,
): string {
  return new Date(
    timestamp,
  ).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

/**
 * Reuse existing session thresholds.
 */

export function getTimelineVisitType(
  durationMs: number,
): TimelineVisitType {
  if (
    durationMs <=
    SESSION_THRESHOLDS.shortSessionMs
  ) {
    return 'brief';
  }

  if (
    durationMs <
    SESSION_THRESHOLDS.mediumSessionMs
  ) {
    return 'regular';
  }

  if (
    durationMs <
    SESSION_THRESHOLDS.longSessionMs
  ) {
    return 'extended';
  }

  return 'long';
}

export function getTimelineVisitLabel(
  type: TimelineVisitType,
): string {
  switch (type) {
    case 'brief':
      return 'Brief visit';

    case 'regular':
      return 'Regular visit';

    case 'extended':
      return 'Extended visit';

    case 'long':
      return 'Long visit';
  }
}

/**
 * Generate descriptive observations.
 *
 * These observations do not measure
 * attention, addiction or cognitive health.
 */

function generateDayInsight(
  day: TimelineDay,
): string {
  if (!day.hasRecordedUsage) {
    return (
      'No completed usage sessions were ' +
      'recorded for this date. This does ' +
      'not necessarily mean there was ' +
      'no activity.'
    );
  }

  if (day.rapidReturnCount > 0) {
    return (
      `You returned to this app within ` +
      `five minutes of a previous recorded ` +
      `visit ${day.rapidReturnCount} ` +
      `${day.rapidReturnCount === 1
        ? 'time'
        : 'times'}. ` +
      'Consider whether grouping your visits ' +
      'would better suit your daily routine.'
    );
  }

  if (day.longVisitCount > 0) {
    return (
      `${day.longVisitCount} recorded ` +
      `${day.longVisitCount === 1
        ? 'visit lasted'
        : 'visits lasted'} ` +
      'at least 30 minutes within this date. ' +
      'Consider taking breaks when appropriate.'
    );
  }

  if (
    day.sessionCount >= 5 &&
    day.briefVisitCount /
      day.sessionCount >= 0.6
  ) {
    return (
      'Most of your recorded visits ' +
      'were brief. Explore the timeline ' +
      'to understand how these visits ' +
      'fit into your daily activities.'
    );
  }

  return (
    'Explore the timing and duration ' +
    'of your recorded visits to better ' +
    'understand your daily app usage.'
  );
}

/**
 * Calculate a daily timeline from
 * existing clipped session records.
 *
 * Intended for individual app analytics.
 * No additional database queries.
 */

export function calculateSessionTimeline(
  analytics: SessionAnalytics,
): SessionTimelineAnalytics {
  const start = parseLocalDate(
    analytics.startDate,
  );

  const end = parseLocalDate(
    analytics.endDate,
  );

  if (start.getTime() > end.getTime()) {
    throw new Error(
      'Invalid timeline date range.',
    );
  }

  const endExclusive = new Date(end);

  endExclusive.setDate(
    endExclusive.getDate() + 1,
  );

  const today = formatLocalDate(
    new Date(),
  );

  const days: TimelineDay[] = [];

  const dayMap = new Map<
    string,
    TimelineDay
  >();

  const dateCursor = new Date(start);

  /**
   * Initialize every calendar date,
   * including dates without records.
   */

  while (
    dateCursor.getTime() <
    endExclusive.getTime()
  ) {
    const date =
      formatLocalDate(dateCursor);

    const day: TimelineDay = {
      date,

      dayLabel:
        dateCursor.toLocaleDateString(
          'en-GB',
          {weekday: 'short'},
        ),

      dateLabel:
        dateCursor.toLocaleDateString(
          'en-GB',
          {
            day: 'numeric',
            month: 'short',
          },
        ),

      isToday: date === today,

      sessionCount: 0,
      totalDurationMs: 0,

      averageSessionDurationMs: 0,
      longestSessionDurationMs: 0,

      briefVisitCount: 0,
      regularVisitCount: 0,
      extendedVisitCount: 0,
      longVisitCount: 0,

      rapidReturnCount: 0,

      averageGapMs: null,
      shortestGapMs: null,
      longestGapMs: null,

      firstActivityTimestamp: null,
      lastActivityTimestamp: null,

      hasRecordedUsage: false,

      sessions: [],

      insight: '',
    };

    days.push(day);

    dayMap.set(date, day);

    dateCursor.setDate(
      dateCursor.getDate() + 1,
    );
  }

  /**
   * Sort a copy of the records.
   * Never mutate the original analytics.
   */

  const sessions = [
    ...analytics.recentSessions,
  ].sort(
    (a, b) =>
      a.startTimestamp -
        b.startTimestamp ||
      a.endTimestamp -
        b.endTimestamp,
  );

  const packages = new Set(
    sessions.map(
      session => session.packageName,
    ),
  );

  if (packages.size > 1) {
    throw new Error(
      'Timeline requires individual app analytics.',
    );
  }

  let totalSessionCount = 0;

  const seen = new Set<string>();

  /**
   * Split sessions at midnight.
   *
   * Daily segments retain only the
   * duration belonging to that date.
   */

  for (const session of sessions) {
    const sessionStart = Math.max(
      session.startTimestamp,
      start.getTime(),
    );

    const sessionEnd = Math.min(
      session.endTimestamp,
      endExclusive.getTime(),
    );

    if (
      !Number.isFinite(sessionStart) ||
      !Number.isFinite(sessionEnd) ||
      sessionEnd <= sessionStart
    ) {
      continue;
    }

    const sessionKey = [
      session.packageName,
      session.startTimestamp,
      session.endTimestamp,
    ].join('|');

    if (seen.has(sessionKey)) {
      continue;
    }

    seen.add(sessionKey);

    totalSessionCount += 1;

    let cursor = sessionStart;

    while (cursor < sessionEnd) {
      const current = new Date(cursor);

      const date =
        formatLocalDate(current);

      const day = dayMap.get(date);

      const midnight = new Date(current);

      midnight.setHours(0, 0, 0, 0);

      const nextMidnight =
        new Date(midnight);

      nextMidnight.setDate(
        nextMidnight.getDate() + 1,
      );

      const dayStart =
        midnight.getTime();

      const dayEnd =
        nextMidnight.getTime();

      const dayDuration =
        dayEnd - dayStart;

      const segmentEnd = Math.min(
        sessionEnd,
        dayEnd,
      );

      if (
        segmentEnd <= cursor ||
        dayDuration <= 0
      ) {
        break;
      }

      if (day) {
        const durationMs =
          segmentEnd - cursor;

        const startPosition =
          ((cursor - dayStart) /
            dayDuration) * 100;

        const widthPercentage =
          (durationMs /
            dayDuration) * 100;

        const item: TimelineSession = {
          id: `${sessionKey}|${date}`,

          packageName:
            session.packageName,

          date,

          startTimestamp: cursor,
          endTimestamp: segmentEnd,

          durationMs,

          startPosition,
          widthPercentage,

          visitType:
            getTimelineVisitType(
              durationMs,
            ),

          gapBeforeMs: null,
          gapAfterMs: null,

          isRapidReturn: false,
          isLongestVisit: false,

          continuesFromPreviousDay:
            cursor >
            session.startTimestamp,

          continuesToNextDay:
            segmentEnd <
            session.endTimestamp,
        };

        day.sessions.push(item);
      }

      cursor = segmentEnd;
    }
  }

  /**
   * Calculate daily session metrics,
   * gaps and rapid returns.
   */

  for (const day of days) {
    day.sessions.sort(
      (a, b) =>
        a.startTimestamp -
          b.startTimestamp ||
        a.endTimestamp -
          b.endTimestamp,
    );

    day.sessionCount =
      day.sessions.length;

    day.hasRecordedUsage =
      day.sessionCount > 0;

    const gaps: number[] = [];

    let previousEnd: number | null =
      null;

    let previousSession:
      TimelineSession | null = null;

    for (const session of day.sessions) {
      day.totalDurationMs +=
        session.durationMs;

      day.longestSessionDurationMs =
        Math.max(
          day.longestSessionDurationMs,
          session.durationMs,
        );

      switch (session.visitType) {
        case 'brief':
          day.briefVisitCount += 1;
          break;

        case 'regular':
          day.regularVisitCount += 1;
          break;

        case 'extended':
          day.extendedVisitCount += 1;
          break;

        case 'long':
          day.longVisitCount += 1;
          break;
      }

      if (
        previousEnd !== null &&
        previousSession !== null &&
        session.startTimestamp >=
          previousEnd
      ) {
        const gap =
          session.startTimestamp -
          previousEnd;

        session.gapBeforeMs = gap;

        previousSession.gapAfterMs =
          gap;

        gaps.push(gap);

        if (
          gap > 0 &&
          gap <=
            TIMELINE_CONFIG
              .rapidReturnThresholdMs &&
          !session.continuesFromPreviousDay
        ) {
          session.isRapidReturn = true;

          day.rapidReturnCount += 1;
        }
      }

      if (
        previousEnd === null ||
        session.endTimestamp >=
          previousEnd
      ) {
        previousEnd =
          session.endTimestamp;

        previousSession = session;
      }
    }

    day.averageSessionDurationMs =
      day.sessionCount > 0
        ? day.totalDurationMs /
          day.sessionCount
        : 0;

    if (gaps.length > 0) {
      day.averageGapMs =
        gaps.reduce(
          (total, gap) =>
            total + gap,
          0,
        ) / gaps.length;

      day.shortestGapMs =
        gaps.reduce(
          (minimum, gap) =>
            Math.min(minimum, gap),
          Infinity,
        );

      day.longestGapMs =
        gaps.reduce(
          (maximum, gap) =>
            Math.max(maximum, gap),
          0,
        );
    }

    if (day.hasRecordedUsage) {
      day.firstActivityTimestamp =
        day.sessions[0].startTimestamp;

      day.lastActivityTimestamp =
        previousEnd;
    }

    for (const session of day.sessions) {
      session.isLongestVisit =
        session.durationMs ===
        day.longestSessionDurationMs;
    }

    day.insight =
      generateDayInsight(day);
  }

  const totalDurationMs = days.reduce(
    (total, day) =>
      total + day.totalDurationMs,
    0,
  );

  const totalRapidReturns = days.reduce(
    (total, day) =>
      total + day.rapidReturnCount,
    0,
  );

  const recordedDays = days.filter(
    day => day.hasRecordedUsage,
  ).length;

  return {
    startDate: analytics.startDate,
    endDate: analytics.endDate,

    days,

    totalDurationMs,
    totalSessionCount,

    totalRapidReturns,

    recordedDays,
    periodDays: days.length,

    hasRecordedUsage:
      totalSessionCount > 0,
  };
}
