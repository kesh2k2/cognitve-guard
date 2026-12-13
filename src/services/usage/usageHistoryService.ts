
import {NativeModules, Platform} from 'react-native';

export type HistoricalAppUsage = {
  usageDate: string;
  coverage?: 'unverified' | 'observed' | 'partial' | 'unavailable';
  source?: 'usage-events' | 'saved-sessions' | 'legacy-aggregate';
  packageName: string;
  appName: string | null;
  totalTimeInForeground: number;
  firstTimeStamp: number;
  lastTimeStamp: number;
};

export type DailyUsageSummary = {
  usageDate: string;
  coverage?: 'unverified';
  totalUsageMs: number;
  appCount: number;
};

export type UsageDayTotalsSnapshot = {
  records: HistoricalAppUsage[];
  localDate: string;
  todayCoverage: 'observed' | 'partial' | 'unavailable';
  snapshotAtMs: number | null;
};

const {UsageStatsModule} = NativeModules;

/**
 * Validate native module availability.
 */
const getNativeModule = () => {
  if (Platform.OS !== 'android') {
    throw new Error(
      'Usage history is only supported on Android.',
    );
  }

  if (!UsageStatsModule) {
    throw new Error(
      'UsageStatsModule is not available.',
    );
  }

  return UsageStatsModule;
};

/**
 * Execute a native history request.
 */
const requestHistory = async <T>(
  method: string,
  ...args: string[]
): Promise<T[]> => {
  const nativeModule = getNativeModule();

  if (typeof nativeModule[method] !== 'function') {
    throw new Error(
      `Native history method ${method} is unavailable.`,
    );
  }

  const result = await nativeModule[method](...args);

  if (!Array.isArray(result)) {
    throw new Error('Invalid usage history response.');
  }

  return result as T[];
};

/**
 * Get application usage for a specific date.
 * Date format: yyyy-MM-dd
 */
export const getDailyUsage = async (
  date: string,
): Promise<HistoricalAppUsage[]> => {
  return requestHistory<HistoricalAppUsage>(
    'getDailyUsage',
    date,
  );
};

/**
 * Get usage history within an inclusive date range.
 */
export const getUsageHistory = async (
  startDate: string,
  endDate: string,
): Promise<HistoricalAppUsage[]> => {
  return requestHistory<HistoricalAppUsage>(
    'getUsageHistory',
    startDate,
    endDate,
  );
};

/** Read completed daily totals. Older aggregate-only rows are identified in the payload. */
export async function getUsageDayTotalsSnapshot(startDate: string, endDate: string): Promise<UsageDayTotalsSnapshot> {
  const native = getNativeModule();
  if (typeof native.getUsageDayTotalsSnapshot !== 'function') {
    const records = await getUsageHistory(startDate, endDate);
    return {
      records: records.map(row => ({...row, source: 'legacy-aggregate', coverage: 'unverified'})),
      localDate: formatLocalDate(new Date()),
      todayCoverage: 'unavailable',
      snapshotAtMs: null,
    };
  }
  const snapshot = await native.getUsageDayTotalsSnapshot(startDate, endDate);
  if (!Array.isArray(snapshot?.records) || typeof snapshot.localDate !== 'string' ||
      !Number.isSafeInteger(snapshot.snapshotAtMs) ||
      !['observed', 'partial', 'unavailable'].includes(snapshot.todayCoverage)) {
    throw new Error('Invalid completed usage response.');
  }
  return snapshot;
}

/**
 * Get usage for the last 7 days, including today.
 */
export const getWeeklyUsage =
  async (): Promise<HistoricalAppUsage[]> => {
    return requestHistory<HistoricalAppUsage>(
      'getWeeklyUsage',
    );
  };

/**
 * Get usage for the last 30 days, including today.
 */
export const getMonthlyUsage =
  async (): Promise<HistoricalAppUsage[]> => {
    return requestHistory<HistoricalAppUsage>(
      'getMonthlyUsage',
    );
  };

/**
 * Get daily totals and application counts.
 * Used by historical charts.
 */
export const getDailyUsageSummary = async (
  startDate: string,
  endDate: string,
): Promise<DailyUsageSummary[]> => {
  return requestHistory<DailyUsageSummary>(
    'getDailyUsageSummary',
    startDate,
    endDate,
  );
};

/**
 * Calculate total recorded usage duration.
 */
export const getHistoricalTotalUsage = (
  records: HistoricalAppUsage[],
): number => {
  return records.reduce(
    (total, record) =>
      total + record.totalTimeInForeground,
    0,
  );
};

/**
 * Format a date using the device's local timezone.
 */
export const formatLocalDate = (
  date: Date,
): string => {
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
 * Generate an inclusive rolling date range.
 */
export const getRecentDateRange = (
  days: number,
): {
  startDate: string;
  endDate: string;
} => {
  if (!Number.isInteger(days) || days < 1) {
    throw new Error('Invalid number of days.');
  }

  const end = new Date();
  const start = new Date(end);

  start.setDate(
    start.getDate() - (days - 1),
  );

  return {
    startDate: formatLocalDate(start),
    endDate: formatLocalDate(end),
  };
};
