
import type {
  SessionAnalytics,
} from './sessionAnalyticsService';

const HOUR_MS = 60 * 60 * 1000;

export type HourlyHeatmapCell = {
  date: string;
  hour: number;

  durationMs: number;
  sessionCount: number;

  intensity: number;
  percentage: number;

  isNightTime: boolean;
  hasRecordedUsage: boolean;
};

export type HourlyHeatmapDay = {
  date: string;
  dayLabel: string;
  dateLabel: string;

  totalDurationMs: number;
  sessionCount: number;

  hasRecordedUsage: boolean;
  isToday: boolean;

  hours: HourlyHeatmapCell[];
};

export type HourlyHeatmapAnalytics = {
  startDate: string;
  endDate: string;

  days: HourlyHeatmapDay[];

  totalDurationMs: number;
  maxCellDurationMs: number;

  totalCells: number;
  activeCells: number;

  recordedDays: number;
  periodDays: number;

  peakCell: HourlyHeatmapCell | null;
  peakCells: HourlyHeatmapCell[];

  hasRecordedUsage: boolean;

  insight: string;
};

/**
 * Format a timestamp using the device's
 * local calendar date.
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

/**
 * Format an hour using a 12-hour clock.
 */

export function formatHeatmapHour(
  hour: number,
): string {
  const normalized =
    ((hour % 24) + 24) % 24;

  const displayHour =
    normalized % 12 || 12;

  const suffix =
    normalized < 12 ? 'AM' : 'PM';

  return `${displayHour} ${suffix}`;
}

export function formatHeatmapHourRange(
  hour: number,
): string {
  return (
    `${formatHeatmapHour(hour)} – ` +
    formatHeatmapHour(hour + 1)
  );
}

/**
 * Generate descriptive insights without
 * making cognitive or medical claims.
 */

function generateHeatmapInsight(
  peakCells: HourlyHeatmapCell[],
  totalDurationMs: number,
): string {
  if (
    totalDurationMs <= 0 ||
    peakCells.length === 0
  ) {
    return (
      'There is not enough recorded activity ' +
      'to identify an hourly usage pattern.'
    );
  }

  if (peakCells.length > 1) {
    return (
      `${peakCells.length} hourly periods ` +
      'share the highest recorded usage ' +
      'in your selected date range.'
    );
  }

  const peak = peakCells[0];

  const date = new Date(
    `${peak.date}T00:00:00`,
  );

  const day = date.toLocaleDateString(
    'en-GB',
    {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    },
  );

  return (
    `Your highest recorded hourly activity ` +
    `was on ${day}, between ` +
    `${formatHeatmapHourRange(peak.hour)}. ` +
    'Consider how this activity fits into ' +
    'your daily routine.'
  );
}

/**
 * Calculate a date-by-hour heatmap using
 * existing completed usage sessions.
 *
 * Original session records are not modified.
 * No additional database queries are needed.
 */

export function calculateHourlyHeatmap(
  analytics: SessionAnalytics,
): HourlyHeatmapAnalytics {
  const start = new Date(
    `${analytics.startDate}T00:00:00`,
  );

  const end = new Date(
    `${analytics.endDate}T00:00:00`,
  );

  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    formatLocalDate(start) !==
      analytics.startDate ||
    formatLocalDate(end) !==
      analytics.endDate ||
    start.getTime() > end.getTime()
  ) {
    throw new Error(
      'Invalid heatmap date range.',
    );
  }

  const endExclusive = new Date(end);

  endExclusive.setDate(
    endExclusive.getDate() + 1,
  );

  const rangeStart = start.getTime();

  const rangeEnd =
    endExclusive.getTime();

  const today = formatLocalDate(
    new Date(),
  );

  const days: HourlyHeatmapDay[] = [];

  const dayMap = new Map<
    string,
    HourlyHeatmapDay
  >();

  /**
   * Initialize all dates and their
   * 24 hourly cells.
   */

  const cursorDate = new Date(start);

  while (
    cursorDate.getTime() < rangeEnd
  ) {
    const date =
      formatLocalDate(cursorDate);

    const dayLabel =
      cursorDate.toLocaleDateString(
        'en-GB',
        {
          weekday: 'short',
        },
      );

    const dateLabel =
      cursorDate.toLocaleDateString(
        'en-GB',
        {
          day: 'numeric',
          month: 'short',
        },
      );

    const hours: HourlyHeatmapCell[] =
      Array.from(
        {length: 24},
        (_, hour) => ({
          date,
          hour,

          durationMs: 0,
          sessionCount: 0,

          intensity: 0,
          percentage: 0,

          isNightTime:
            hour >= 22 || hour < 6,

          hasRecordedUsage: false,
        }),
      );

    const day: HourlyHeatmapDay = {
      date,
      dayLabel,
      dateLabel,

      totalDurationMs: 0,
      sessionCount: 0,

      hasRecordedUsage: false,

      isToday: date === today,

      hours,
    };

    days.push(day);

    dayMap.set(date, day);

    cursorDate.setDate(
      cursorDate.getDate() + 1,
    );
  }

  /**
   * Split sessions across hourly and
   * calendar-date boundaries.
   */

  for (
    const session of analytics.recentSessions
  ) {
    const sessionStart = Math.max(
      session.startTimestamp,
      rangeStart,
    );

    const sessionEnd = Math.min(
      session.endTimestamp,
      rangeEnd,
    );

    if (
      !Number.isFinite(sessionStart) ||
      !Number.isFinite(sessionEnd) ||
      sessionEnd <= sessionStart
    ) {
      continue;
    }

    let cursor = sessionStart;

    const visitedCells =
      new Set<string>();

    const visitedDays =
      new Set<string>();

    while (cursor < sessionEnd) {
      const current = new Date(cursor);

      const date =
        formatLocalDate(current);

      const hour = current.getHours();

      const elapsedWithinHour =
        current.getMinutes() * 60000 +
        current.getSeconds() * 1000 +
        current.getMilliseconds();

      const nextHourTimestamp =
        cursor +
        (HOUR_MS - elapsedWithinHour);

      const segmentEnd = Math.min(
        sessionEnd,
        nextHourTimestamp,
      );

      if (segmentEnd <= cursor) {
        break;
      }

      const day = dayMap.get(date);

      if (day) {
        const cell = day.hours[hour];

        const durationMs =
          segmentEnd - cursor;

        cell.durationMs += durationMs;

        day.totalDurationMs += durationMs;

        cell.hasRecordedUsage = true;

        day.hasRecordedUsage = true;

        const cellKey =
          `${date}:${hour}`;

        /**
         * Count each session once
         * within each hourly cell.
         */

        if (!visitedCells.has(cellKey)) {
          cell.sessionCount += 1;

          visitedCells.add(cellKey);
        }

        /**
         * Count each session once
         * within each calendar date.
         */

        if (!visitedDays.has(date)) {
          day.sessionCount += 1;

          visitedDays.add(date);
        }
      }

      cursor = segmentEnd;
    }
  }

  /**
   * Calculate heatmap summary metrics.
   */

  const allCells = days.flatMap(
    day => day.hours,
  );

  const totalDurationMs =
    allCells.reduce(
      (total, cell) =>
        total + cell.durationMs,
      0,
    );

  const maxCellDurationMs =
    allCells.reduce(
      (maximum, cell) =>
        Math.max(
          maximum,
          cell.durationMs,
        ),
      0,
    );

  /**
   * Normalize colour intensity against
   * the highest recorded hourly duration.
   */

  for (const cell of allCells) {
    cell.intensity =
      maxCellDurationMs > 0
        ? cell.durationMs /
          maxCellDurationMs
        : 0;

    cell.percentage =
      totalDurationMs > 0
        ? (
            cell.durationMs /
            totalDurationMs
          ) * 100
        : 0;
  }

  const activeCells = allCells.filter(
    cell => cell.durationMs > 0,
  ).length;

  const recordedDays = days.filter(
    day => day.hasRecordedUsage,
  ).length;

  const peakCells =
    maxCellDurationMs > 0
      ? allCells.filter(
          cell =>
            cell.durationMs ===
            maxCellDurationMs,
        )
      : [];

  const peakCell =
    peakCells[0] ?? null;

  return {
    startDate: analytics.startDate,
    endDate: analytics.endDate,

    days,

    totalDurationMs,
    maxCellDurationMs,

    totalCells: allCells.length,
    activeCells,

    recordedDays,
    periodDays: days.length,

    peakCell,
    peakCells,

    hasRecordedUsage:
      totalDurationMs > 0,

    insight: generateHeatmapInsight(
      peakCells,
      totalDurationMs,
    ),
  };
}
