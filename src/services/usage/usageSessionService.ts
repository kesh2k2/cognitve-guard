
import {NativeModules, Platform} from 'react-native';

/**
 * A completed foreground application session.
 * All timestamps and durations are in milliseconds.
 */
export type AppUsageSession = {
  packageName: string;
  usageDate: string;
  startTimestamp: number;
  endTimestamp: number;
  durationMs: number;
  source?: 'usage-events' | 'saved-sessions';
};

export type CompletedUsageSnapshot = {
  snapshotAtMs: number | null;
  todayCoverage: 'observed' | 'partial' | 'unavailable';
  sessions: AppUsageSession[];
};

/**
 * Application-specific recorded session statistics.
 */
export type AppSessionSummary = {
  packageName: string;
  startDate: string;
  endDate: string;
  sessionCount: number;
  totalDurationMs: number;
  averageDurationMs: number;
  longestDurationMs: number;
  hasRecordedSessions: boolean;
};

const {UsageStatsModule} = NativeModules;

/**
 * Access the Android native usage module.
 */
const getNativeModule = () => {
  if (Platform.OS !== 'android') {
    throw new Error(
      'Session tracking is only supported on Android.',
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
 * Validate a local calendar date.
 */
const validateDate = (date: string): void => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Invalid date format.');
  }

  const parsed = new Date(`${date}T00:00:00Z`);

  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new Error('Invalid calendar date.');
  }
};

/**
 * Validate an inclusive date range.
 */
const validateDateRange = (
  startDate: string,
  endDate: string,
): void => {
  validateDate(startDate);
  validateDate(endDate);

  if (startDate > endDate) {
    throw new Error(
      'Start date must not be after end date.',
    );
  }
};

const validatePackageName = (
  packageName: string,
): void => {
  if (
    typeof packageName !== 'string' ||
    !packageName.trim()
  ) {
    throw new Error('Invalid package name.');
  }
};

/**
 * Validate a session returned by the native module.
 */
export const isValidSession = (
  value: unknown,
): value is AppUsageSession => {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const session = value as AppUsageSession;

  if (
    typeof session.packageName !== 'string' ||
    !session.packageName.trim() ||
    typeof session.usageDate !== 'string'
  ) {
    return false;
  }

  try {
    validateDate(session.usageDate);
  } catch {
    return false;
  }

  return (
    Number.isSafeInteger(session.startTimestamp) &&
    Number.isSafeInteger(session.endTimestamp) &&
    Number.isSafeInteger(session.durationMs) &&
    session.startTimestamp >= 0 &&
    session.endTimestamp > session.startTimestamp &&
    session.durationMs > 0 &&
    session.durationMs ===
      session.endTimestamp - session.startTimestamp
  );
};

/**
 * Request and validate native session records.
 */
const requestSessions = async (
  method: string,
  ...args: string[]
): Promise<AppUsageSession[]> => {
  const nativeModule = getNativeModule();

  if (typeof nativeModule[method] !== 'function') {
    throw new Error(
      `Native session method ${method} is unavailable.`,
    );
  }

  const result = await nativeModule[method](...args);

  if (
    !Array.isArray(result) ||
    !result.every(isValidSession)
  ) {
    throw new Error(
      'Invalid native session response.',
    );
  }

  return [...result].sort(
    (a, b) => a.startTimestamp - b.startTimestamp,
  );
};

/**
 * Get sessions for a selected date.
 */
export const getDailySessions = async (
  date: string,
): Promise<AppUsageSession[]> => {
  validateDate(date);

  return requestSessions(
    'getDailySessions',
    date,
  );
};

/**
 * Get sessions within an inclusive date range.
 */
export const getUsageSessions = async (
  startDate: string,
  endDate: string,
): Promise<AppUsageSession[]> => {
  validateDateRange(startDate, endDate);

  return requestSessions(
    'getUsageSessions',
    startDate,
    endDate,
  );
};

/**
 * Get individual application sessions.
 */
export const getAppSessions = async (
  packageName: string,
  startDate: string,
  endDate: string,
): Promise<AppUsageSession[]> => {
  validatePackageName(packageName);
  validateDateRange(startDate, endDate);

  return requestSessions(
    'getAppSessions',
    packageName,
    startDate,
    endDate,
  );
};

/** Same completed intervals as the array APIs, with snapshot time and coverage. */
export async function getCompletedUsageSnapshot(
  startDate: string,
  endDate: string,
  packageName?: string,
): Promise<CompletedUsageSnapshot> {
  validateDateRange(startDate, endDate);
  if (packageName !== undefined) validatePackageName(packageName);
  const native = getNativeModule();
  if (typeof native.getCompletedUsageSnapshot !== 'function') {
    const sessions = packageName === undefined
      ? await getUsageSessions(startDate, endDate)
      : await getAppSessions(packageName, startDate, endDate);
    return {sessions, snapshotAtMs: null, todayCoverage: 'unavailable'};
  }
  const result = await native.getCompletedUsageSnapshot(startDate, endDate, packageName ?? null);
  if (!Number.isSafeInteger(result?.snapshotAtMs) ||
      !['observed', 'partial', 'unavailable'].includes(result?.todayCoverage) ||
      !Array.isArray(result?.sessions) || !result.sessions.every(isValidSession)) {
    throw new Error('Invalid completed session snapshot.');
  }
  return result;
}

/**
 * Get application-specific session statistics.
 */
export const getAppSessionSummary = async (
  packageName: string,
  startDate: string,
  endDate: string,
): Promise<AppSessionSummary> => {
  validatePackageName(packageName);
  validateDateRange(startDate, endDate);

  const nativeModule = getNativeModule();

  if (
    typeof nativeModule.getAppSessionSummary !==
    'function'
  ) {
    throw new Error(
      'Native session summary API is unavailable.',
    );
  }

  const result =
    await nativeModule.getAppSessionSummary(
      packageName,
      startDate,
      endDate,
    );

  if (
    !result ||
    result.packageName !== packageName ||
    result.startDate !== startDate ||
    result.endDate !== endDate ||
    !Number.isSafeInteger(result.sessionCount) ||
    result.sessionCount < 0 ||
    typeof result.hasRecordedSessions !== 'boolean' ||
    result.hasRecordedSessions !==
      (result.sessionCount > 0) ||
    !Number.isFinite(result.totalDurationMs) ||
    !Number.isFinite(result.averageDurationMs) ||
    !Number.isFinite(result.longestDurationMs) ||
    result.totalDurationMs < 0 ||
    result.averageDurationMs < 0 ||
    result.longestDurationMs < 0
  ) {
    throw new Error(
      'Invalid native session summary response.',
    );
  }

  return result as AppSessionSummary;
};
