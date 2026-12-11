import {
  NativeModules,
  Platform,
} from 'react-native';

export type PermissionStatus = {
  usageAccess: boolean;
  notifications: boolean;
  accessibility: boolean;
  overlay: boolean;
};

/**
 * Initial permission state
 */
export const getInitialPermissionStatus =
  (): PermissionStatus => {
    return {
      usageAccess: false,
      notifications: false,
      accessibility: false,
      overlay: false,
    };
  };

/**
 * Check Android notification permission.
 *
 * App-level notifications can also be disabled on Android 12 and earlier.
 */
export const checkNotificationPermission =
  async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }

    try {
      return (await NativeModules.AppSettingsModule?.hasNotificationPermission()) === true;
    } catch (error) {
      console.error(
        'Failed to check notification permission:',
        error,
      );

      return false;
    }
  };

/**
 * Check Usage Access permission.
 *
 * Uses the native UsageStatsModule.
 */
export const checkUsageAccessPermission =
  async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }

    try {
      const {UsageStatsModule} = NativeModules;
      if (!UsageStatsModule) {
        console.error(
          'UsageStatsModule is not available.',
        );

        return false;
      }

      const granted =
        await UsageStatsModule.hasUsageAccess();

      return Boolean(granted);
    } catch (error) {
      console.error(
        'Failed to check Usage Access permission:',
        error,
      );

      return false;
    }
  };

/**
 * Check Accessibility Service permission.
 *
 * Uses the native AccessibilityModule.
 */
export const checkAccessibilityPermission =
  async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }

    try {
      const {AccessibilityModule} = NativeModules;
      if (!AccessibilityModule) {
        console.error(
          'AccessibilityModule is not available.',
        );

        return false;
      }

      const granted =
        await AccessibilityModule.hasAccessibilityPermission();

      return Boolean(granted);
    } catch (error) {
      console.error(
        'Failed to check Accessibility Service status:',
        error,
      );

      return false;
    }
  };

/**
 * Check Display Over Other Apps permission.
 *
 * Uses the native OverlayModule.
 */
export const checkOverlayPermission =
  async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }

    try {
      const {OverlayModule} = NativeModules;
      if (!OverlayModule) {
        console.error(
          'OverlayModule is not available.',
        );

        return false;
      }

      const granted =
        await OverlayModule.hasOverlayPermission();

      return Boolean(granted);
    } catch (error) {
      console.error(
        'Failed to check Display Over Other Apps permission:',
        error,
      );

      return false;
    }
  };

/**
 * Check all CognitiveGuard permissions.
 */
export const checkAllPermissions =
  async (): Promise<PermissionStatus> => {
    const [
      usageAccess,
      notifications,
      accessibility,
      overlay,
    ] = await Promise.all([
      checkUsageAccessPermission(),
      checkNotificationPermission(),
      checkAccessibilityPermission(),
      checkOverlayPermission(),
    ]);

    return {
      usageAccess,
      notifications,
      accessibility,
      overlay,
    };
  };
