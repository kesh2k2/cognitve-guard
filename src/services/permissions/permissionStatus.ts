import {
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';

export type PermissionStatus = {
  usageAccess: boolean;
  notifications: boolean;
  accessibility: boolean;
  overlay: boolean;
};

/**
 * Native Android modules
 */
const {
  UsageStatsModule,
  AccessibilityModule,
  OverlayModule,
} = NativeModules;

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
 * Android 13+ requires POST_NOTIFICATIONS.
 * Android 12 and below do not require
 * this runtime permission.
 */
export const checkNotificationPermission =
  async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }

    if (Platform.Version < 33) {
      return true;
    }

    try {
      const result = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );

      return result;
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