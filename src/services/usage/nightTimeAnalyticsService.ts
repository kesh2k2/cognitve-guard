
import type {
  SessionAnalytics,
} from './sessionAnalyticsService';

import {
  calculateHourlyUsageAnalytics,
} from './hourlyAnalyticsService';

import type {
  HourlyUsageItem,
} from './hourlyAnalyticsService';

export const NIGHT_TIME_CONFIG = {
  startHour: 22,
  endHour: 6,
  midnightHour: 0,
} as const;

const NIGHT_HOURS = [
  22, 23, 0, 1, 2, 3, 4, 5,
];

export type NightTimeAnalytics = {
  startDate: string;
  endDate: string;

  totalRecordedDurationMs: number;

  nightDurationMs: number;
  afterMidnightDurationMs: number;
  beforeMidnightDurationMs: number;

  nightPercentage: number;
  nightSessionCount: number;

  activeNightHours: number;

  peakNightHour: HourlyUsageItem | null;
  peakNightHours: HourlyUsageItem[];

  lastNightActivityTimestamp: number | null;

  hours: HourlyUsageItem[];

  hasRecordedUsage: boolean;
  hasNightUsage: boolean;

  insight: string;
};

/**
 * Find the portions of a recorded session
 * that overlap with local night-time hours.
 *
 * Night-time: 22:00 - 06:00.
 */

function getNightSessionOverlap(
  startTimestamp: number,
  endTimestamp: number,
) {
  let cursor = startTimestamp;

  let durationMs = 0;

  let lastActivityTimestamp: number | null =
    null;

  while (cursor < endTimestamp) {
    const current = new Date(cursor);

    const hour = current.getHours();

    const nextBoundary = new Date(cursor);

    nextBoundary.setHours(
      hour + 1,
      0,
      0,
      0,
    );

    const boundaryTimestamp =
      nextBoundary.getTime();

    const segmentEnd = Math.min(
      endTimestamp,
      boundaryTimestamp,
    );

    if (segmentEnd <= cursor) {
      break;
    }

    const isNightTime =
      hour >= NIGHT_TIME_CONFIG.startHour ||
      hour < NIGHT_TIME_CONFIG.endHour;

    if (isNightTime) {
      durationMs += segmentEnd - cursor;

      lastActivityTimestamp = segmentEnd;
    }

    cursor = segmentEnd;
  }

  return {
    durationMs,
    lastActivityTimestamp,
  };
}

/**
 * Generate descriptive awareness messages.
 *
 * These messages do not diagnose sleep,
 * addiction or cognitive health conditions.
 */

function generateNightInsight(
  totalDurationMs: number,
  nightDurationMs: number,
  afterMidnightDurationMs: number,
): string {
  if (totalDurationMs <= 0) {
    return (
      'There are not enough recorded visits ' +
      'to describe your night-time activity.'
    );
  }

  if (nightDurationMs <= 0) {
    return (
      'No app usage was recorded during ' +
      'night-time hours in this period.'
    );
  }

  if (afterMidnightDurationMs > 0) {
    return (
      'Some of your recorded activity takes ' +
      'place after midnight. If these hours ' +
      'overlap with your intended sleep time, ' +
      'consider setting a personal wind-down routine.'
    );
  }

  return (
    'Some of your app usage takes place ' +
    'during late-night hours. Consider whether ' +
    'this activity fits your preferred evening routine.'
  );
}

/**
 * Calculate night-time intelligence from
 * existing session analytics.
 *
 * No additional database queries are required.
 * Original session records remain unchanged.
 */

export function calculateNightTimeAnalytics(
  analytics: SessionAnalytics,
): NightTimeAnalytics {
  const hourly =
    calculateHourlyUsageAnalytics(analytics);

  const hours = NIGHT_HOURS.map(
    hour => hourly.hours[hour],
  );

  const nightDurationMs = hours.reduce(
    (total, item) => total + item.durationMs,
    0,
  );

  const afterMidnightDurationMs = hours
    .filter(item => item.hour < 6)
    .reduce(
      (total, item) => total + item.durationMs,
      0,
    );

  const beforeMidnightDurationMs =
    nightDurationMs - afterMidnightDurationMs;

  const totalRecordedDurationMs =
    hourly.totalDurationMs;

  const nightPercentage =
    totalRecordedDurationMs > 0
      ? (
          nightDurationMs /
          totalRecordedDurationMs
        ) * 100
      : 0;

  const activeNightHours = hours.filter(
    item => item.durationMs > 0,
  ).length;

  const maxNightDuration = Math.max(
    0,
    ...hours.map(item => item.durationMs),
  );

  const peakNightHours =
    maxNightDuration > 0
      ? hours.filter(
          item =>
            item.durationMs === maxNightDuration,
        )
      : [];

  const peakNightHour =
    peakNightHours[0] ?? null;

  let nightSessionCount = 0;

  let lastNightActivityTimestamp:
    number | null = null;

  /**
   * Count each recorded visit once.
   *
   * Do not sum hourly session counts because
   * a single visit can touch several hours.
   */

  for (const session of analytics.recentSessions) {
    const overlap = getNightSessionOverlap(
      session.startTimestamp,
      session.endTimestamp,
    );

    if (overlap.durationMs <= 0) {
      continue;
    }

    nightSessionCount += 1;

    const lastActivity =
      overlap.lastActivityTimestamp;

    if (
      lastActivity !== null &&
      (
        lastNightActivityTimestamp === null ||
        lastActivity > lastNightActivityTimestamp
      )
    ) {
      lastNightActivityTimestamp = lastActivity;
    }
  }

  return {
    startDate: analytics.startDate,
    endDate: analytics.endDate,

    totalRecordedDurationMs,

    nightDurationMs,
    afterMidnightDurationMs,
    beforeMidnightDurationMs,

    nightPercentage,
    nightSessionCount,

    activeNightHours,

    peakNightHour,
    peakNightHours,

    lastNightActivityTimestamp,

    hours,

    hasRecordedUsage:
      totalRecordedDurationMs > 0,

    hasNightUsage:
      nightDurationMs > 0,

    insight: generateNightInsight(
      totalRecordedDurationMs,
      nightDurationMs,
      afterMidnightDurationMs,
    ),
  };
}
