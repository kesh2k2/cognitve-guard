
import {NativeModules, Platform} from 'react-native';

export type AppUsage = {
  packageName: string;
  appName?: string;
  appIcon?: string;
  totalTimeInForeground: number;
  firstTimeStamp: number;
  lastTimeStamp: number;
  completedMs?: number;
  provisionalMs?: number;
};

const {UsageStatsModule} = NativeModules;

/**
 * System components that should not appear
 * in the user's meaningful usage list.
 */
const EXCLUDED_PACKAGES = new Set([
  // Android system components
  'com.android.systemui',
  'com.android.permissioncontroller',
  'com.google.android.permissioncontroller',

  // Android launchers
  'com.android.launcher',
  'com.android.launcher2',
  'com.android.launcher3',
  'com.google.android.apps.nexuslauncher',
  'com.sec.android.app.launcher',

  // Android screensavers
  'com.android.dreams.basic',
  'com.android.dreams.phototable',

  // Samsung accessibility component
  'com.samsung.accessibility',
]);

export type UsageSnapshot =
  | {
      status: 'observed' | 'partial' | 'unavailable';
      apps: AppUsage[];
      appAttributedMs: number;
      elapsedActiveMs: number | null;
      hasOverlap: boolean;
      snapshotAtMs?: number;
      localDate?: string;
      source?: 'usage-events' | 'legacy-live-estimate';
    }
  | {status: 'permission-denied' | 'permission-revoked' | 'error'};

function cleanUsage(data: AppUsage[]): AppUsage[] {
  return data
    .filter(
      app =>
        app?.packageName &&
        !EXCLUDED_PACKAGES.has(app.packageName) &&
        Number.isFinite(Number(app.totalTimeInForeground)) &&
        Number(app.totalTimeInForeground) > 0,
    )
    .map(app => ({
      packageName: app.packageName,
      appName:
        typeof app.appName === 'string' ? app.appName.trim() || undefined : undefined,
      appIcon:
        typeof app.appIcon === 'string' && app.appIcon.trim() ? app.appIcon : undefined,
      totalTimeInForeground: Number(app.totalTimeInForeground),
      firstTimeStamp: Number(app.firstTimeStamp),
      lastTimeStamp: Number(app.lastTimeStamp),
      ...(typeof app.completedMs === 'number' && {completedMs: app.completedMs}),
      ...(typeof app.provisionalMs === 'number' && {provisionalMs: app.provisionalMs}),
    }))
    .sort((a, b) => b.totalTimeInForeground - a.totalTimeInForeground);
}

function isDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isSnapshotApp(value: unknown): value is AppUsage {
  if (typeof value !== 'object' || value === null) return false;
  const app = value as Partial<AppUsage>;
  return (
    typeof app.packageName === 'string' &&
    app.packageName.trim().length > 0 &&
    !EXCLUDED_PACKAGES.has(app.packageName) &&
    isDuration(app.firstTimeStamp) &&
    isDuration(app.lastTimeStamp) &&
    isDuration(app.totalTimeInForeground) &&
    app.totalTimeInForeground > 0 &&
    app.lastTimeStamp - app.firstTimeStamp >= app.totalTimeInForeground &&
    isDuration(app.completedMs) &&
    isDuration(app.provisionalMs) &&
    app.completedMs + app.provisionalMs === app.totalTimeInForeground
  );
}

/** Read today's coverage and usage from the same event snapshot. */
export async function getTodayUsageSnapshot(knownIcons?: ReadonlyMap<string, string>): Promise<UsageSnapshot> {
  const unavailable: UsageSnapshot = {
    status: 'unavailable', apps: [], appAttributedMs: 0, elapsedActiveMs: 0, hasOverlap: false,
  };
  if (Platform.OS !== 'android' || !UsageStatsModule) {
    return unavailable;
  }
  try {
    const supportsIconReuse = typeof UsageStatsModule.getTodayUsageSnapshotWithKnownIcons === 'function';
    if (!supportsIconReuse && typeof UsageStatsModule.getTodayUsageSnapshot !== 'function') {
      if (typeof UsageStatsModule.getTodayUsage !== 'function' ||
          typeof UsageStatsModule.hasUsageAccess !== 'function') return unavailable;
      if (await UsageStatsModule.hasUsageAccess() !== true) return {status: 'permission-denied'};
      const rows = await UsageStatsModule.getTodayUsage();
      if (await UsageStatsModule.hasUsageAccess() !== true) return {status: 'permission-revoked'};
      if (!Array.isArray(rows)) return {status: 'error'};
      const apps = cleanUsage(rows);
      const total = getTotalUsageTime(apps);
      return {
        status: apps.length ? 'partial' : 'unavailable',
        apps, appAttributedMs: total, elapsedActiveMs: null, hasOverlap: false,
        source: 'legacy-live-estimate',
      };
    }
    const knownPackages = supportsIconReuse && knownIcons ? Array.from(knownIcons.keys()).slice(0, 128) : [];
    const result = supportsIconReuse
      ? await UsageStatsModule.getTodayUsageSnapshotWithKnownIcons(knownPackages)
      : await UsageStatsModule.getTodayUsageSnapshot();
    const status = result?.coverage;
    if (
      (status !== 'observed' && status !== 'partial' && status !== 'unavailable') ||
      !Array.isArray(result.apps) ||
      !result.apps.every(isSnapshotApp) ||
      !isDuration(result.appAttributedMs) ||
      !isDuration(result.elapsedActiveMs) ||
      result.elapsedActiveMs > result.appAttributedMs ||
      getTotalUsageTime(result.apps) !== result.appAttributedMs ||
      typeof result.hasOverlap !== 'boolean'
    ) {
      return {status: 'error'};
    }
    const returnedIcons = new Set(knownPackages);
    const apps = cleanUsage(result.apps).map(app => returnedIcons.has(app.packageName) && !app.appIcon
      ? {...app, appIcon: knownIcons?.get(app.packageName)}
      : app);
    return {
      status,
      apps,
      appAttributedMs: result.appAttributedMs,
      elapsedActiveMs: result.elapsedActiveMs,
      hasOverlap: result.hasOverlap,
      ...(isDuration(result.snapshotAtMs) && {snapshotAtMs: result.snapshotAtMs, source: 'usage-events' as const}),
      ...(typeof result.localDate === 'string' && {localDate: result.localDate}),
    };
  } catch (error) {
    const code = (error as {code?: string} | null)?.code;
    if (code === 'USAGE_ACCESS_REQUIRED') return {status: 'permission-denied'};
    if (code === 'USAGE_ACCESS_REVOKED') return {status: 'permission-revoked'};
    return {status: 'error'};
  }
}

/** Legacy array interface for clients that only consume the list of apps. */
export async function getTodayUsage(): Promise<AppUsage[]> {
  if (Platform.OS !== 'android' || !UsageStatsModule) return [];
  try {
    const usage = await UsageStatsModule.getTodayUsage();
    return Array.isArray(usage) ? cleanUsage(usage) : [];
  } catch {
    return [];
  }
}

/**
 * Calculate total foreground usage
 * from today's application usage.
 */
export const getTotalUsageTime = (
  usage: AppUsage[],
): number => {
  return usage.reduce(
    (total, app) =>
      total + app.totalTimeInForeground,
    0,
  );
};
