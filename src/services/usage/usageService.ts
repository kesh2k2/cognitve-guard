
import {NativeModules, Platform} from 'react-native';

export type AppUsage = {
  packageName: string;
  appName?: string;
  appIcon?: string;
  totalTimeInForeground: number;
  firstTimeStamp: number;
  lastTimeStamp: number;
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

/**
 * Get today's application usage from Android.
 *
 * The data is:
 * - filtered
 * - sorted by usage time
 * - limited to meaningful foreground usage
 * - enriched with application names and icons
 */
export const getTodayUsage =
  async (): Promise<AppUsage[]> => {
    if (Platform.OS !== 'android') {
      return [];
    }

    try {
      if (!UsageStatsModule) {
        console.error(
          'UsageStatsModule is not available.',
        );

        return [];
      }

      const usageData =
        await UsageStatsModule.getTodayUsage();

      if (!Array.isArray(usageData)) {
        console.error(
          'Invalid usage data received from Android.',
        );

        return [];
      }

      const cleanedUsage: AppUsage[] =
        usageData
          .filter((app: AppUsage) => {
            if (!app || !app.packageName) {
              return false;
            }

            if (
              EXCLUDED_PACKAGES.has(
                app.packageName,
              )
            ) {
              return false;
            }

            return (
              app.totalTimeInForeground > 0
            );
          })
          .map((app: AppUsage) => ({
            packageName: app.packageName,

            appName:
              typeof app.appName === 'string' &&
              app.appName.trim().length > 0
                ? app.appName.trim()
                : undefined,

            appIcon:
              typeof app.appIcon === 'string' &&
              app.appIcon.trim().length > 0
                ? app.appIcon
                : undefined,

            totalTimeInForeground:
              Number(
                app.totalTimeInForeground,
              ),
            firstTimeStamp:
              Number(app.firstTimeStamp),
            lastTimeStamp:
              Number(app.lastTimeStamp),
          }))
          .filter(
            app =>
              app.totalTimeInForeground > 0,
          )
          .sort(
            (a, b) =>
              b.totalTimeInForeground -
              a.totalTimeInForeground,
          );

      return cleanedUsage;
    } catch (error: unknown) {
      console.error(
        "Failed to get today's app usage:",
        error,
      );

      return [];
    }
  };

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
