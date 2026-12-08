
import type {
  SessionAnalytics,
} from './sessionAnalyticsService';

export type HourlyUsageItem = {
  hour: number;
  label: string;
  rangeLabel: string;
  durationMs: number;
  sessionCount: number;
  percentage: number;
  intensity: number;
  isNightTime: boolean;
};

export type HourlyUsageAnalytics = {
  startDate: string;
  endDate: string;
  hours: HourlyUsageItem[];
  totalDurationMs: number;
  peakHour: HourlyUsageItem | null;
  peakHours: HourlyUsageItem[];
  activeHours: number;
  maxHourlyDurationMs: number;
  hasRecordedUsage: boolean;
  isSingleDay: boolean;
  insight: string;
};

/**
 * Format an hour using the 12-hour clock.
 */
export const formatHour = (hour: number): string => {
  const normalized = ((hour % 24) + 24) % 24;
  const period = normalized < 12 ? 'AM' : 'PM';
  const value = normalized % 12 || 12;

  return `${value} ${period}`;
};

/**
 * Generate an understandable hourly range.
 */
export const formatHourRange = (
  hour: number,
): string => {
  return `${formatHour(hour)} – ${formatHour(hour + 1)}`;
};

/**
 * Format recorded duration without losing seconds.
 */
export const formatHourlyDuration = (
  durationMs: number,
): string => {
  const seconds = Math.floor(
    Math.max(0, durationMs) / 1000,
  );

  if (durationMs > 0 && seconds === 0) {
    return '<1s';
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainingSeconds = seconds % 60;

  return [
    hours > 0 ? `${hours}h` : '',
    minutes > 0 ? `${minutes}m` : '',
    remainingSeconds > 0
      ? `${remainingSeconds}s`
      : '',
  ]
    .filter(Boolean)
    .join(' ') || '0s';
};

/**
 * Descriptive night-time window.
 * This is not a measurement of sleep.
 *
 * Default: 10 PM to 6 AM.
 */
export const isNightTimeHour = (
  hour: number,
): boolean => {
  return hour >= 22 || hour < 6;
};

const generateHourlyInsight = (
  peakHours: HourlyUsageItem[],
  isSingleDay: boolean,
): string => {
  if (peakHours.length === 0) {
    return (
      'There is not enough recorded activity ' +
      'to identify your busiest hour yet.'
    );
  }

  const peak = peakHours[0];

  if (peakHours.length > 1) {
    return (
      `${peakHours.length} hourly periods share ` +
      'your highest recorded usage, with ' +
      `${formatHourlyDuration(peak.durationMs)} ` +
      'recorded in each. Explore the chart ' +
      'to see your activity throughout the day.'
    );
  }

  const periodText = isSingleDay
    ? 'on this date'
    : 'across the selected dates';

  return (
    'Your highest recorded app usage ' +
    `${periodText} was between ${peak.rangeLabel}. ` +
    `You recorded ${formatHourlyDuration(peak.durationMs)} ` +
    'during this hourly period. ' +
    'If this overlaps with an important daily activity, ' +
    'consider planning some distraction-free time.'
  );
};

/**
 * Build hourly usage intelligence from the
 * existing session analytics snapshot.
 *
 * No additional database requests.
 * No modification of original session records.
 */
export const calculateHourlyUsageAnalytics = (
  analytics: SessionAnalytics,
): HourlyUsageAnalytics => {
  const source = new Map(
    analytics.hourlyAnalytics.map(
      item => [item.hour, item],
    ),
  );

  const rawHours = Array.from(
    {length: 24},
    (_, hour) => {
      const item = source.get(hour);

      return {
        hour,
        durationMs: item?.totalDurationMs ?? 0,
        sessionCount: item?.sessionCount ?? 0,
      };
    },
  );

  const totalDurationMs = rawHours.reduce(
    (total, item) => total + item.durationMs,
    0,
  );

  const maxHourlyDurationMs = Math.max(
    0,
    ...rawHours.map(item => item.durationMs),
  );

  const hours: HourlyUsageItem[] = rawHours.map(
    item => ({
      hour: item.hour,

      label: formatHour(item.hour),

      rangeLabel: formatHourRange(item.hour),

      durationMs: item.durationMs,

      sessionCount: item.sessionCount,

      percentage:
        totalDurationMs > 0
          ? (item.durationMs / totalDurationMs) * 100
          : 0,

      intensity:
        maxHourlyDurationMs > 0
          ? item.durationMs / maxHourlyDurationMs
          : 0,

      isNightTime: isNightTimeHour(item.hour),
    }),
  );

  const peakHours = hours.filter(
    item =>
      item.durationMs > 0 &&
      item.durationMs === maxHourlyDurationMs,
  );

  const peakHour = peakHours[0] ?? null;

  const activeHours = hours.filter(
    item => item.durationMs > 0,
  ).length;

  const isSingleDay =
    analytics.startDate === analytics.endDate;

  return {
    startDate: analytics.startDate,
    endDate: analytics.endDate,

    hours,
    totalDurationMs,
    peakHour,
    peakHours,
    activeHours,
    maxHourlyDurationMs,

    hasRecordedUsage: totalDurationMs > 0,

    isSingleDay,

    insight: generateHourlyInsight(
      peakHours,
      isSingleDay,
    ),
  };
};
