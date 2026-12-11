import {
  Linking,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';

import {
  checkAllPermissions,
  checkNotificationPermission,
  checkUsageAccessPermission,
  PermissionStatus,
} from './permissionStatus';

/**
 * Open Android Usage Access settings.
 *
 * Usage Access is a special Android permission,
 * so the user must enable it from Android Settings.
 */
export const requestUsageAccess =
  async (): Promise<void> => {
    if (Platform.OS !== 'android') {
      return;
    }

    try {
      await Linking.sendIntent(
        'android.settings.USAGE_ACCESS_SETTINGS',
      );
    } catch (error) {
      console.error(
        'Failed to open Usage Access settings:',
        error,
      );
    }
  };

/**
 * Request notification permission.
 *
 * Android 13+ requires POST_NOTIFICATIONS.
 * Earlier versions manage app notifications through Android Settings.
 */
export const requestNotificationPermission =
  async (): Promise<boolean> => {
    if (Platform.OS !== 'android') {
      return false;
    }

    try {
      if (Platform.Version < 33) {
        await NativeModules.AppSettingsModule.openNotificationSettings();
        return false;
      }

      const result =
        await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );

      if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        await NativeModules.AppSettingsModule.openNotificationSettings();
      }
      return result === PermissionsAndroid.RESULTS.GRANTED;
    } catch (error) {
      console.error(
        'Failed to request notification permission:',
        error,
      );

      return false;
    }
  };

/**
 * Open CognitiveGuard Accessibility Service settings.
 *
 * The user must manually enable the service
 * from Android Settings.
 */
export const requestAccessibilityPermission =
  async (): Promise<void> => {
    if (Platform.OS !== 'android') {
      return;
    }

    try {
      await Linking.sendIntent(
        'android.settings.ACCESSIBILITY_SETTINGS',
      );
    } catch (error) {
      console.error(
        'Failed to open Accessibility settings:',
        error,
      );
    }
  };

/**
 * Open Android Overlay permission settings.
 *
 * The user must manually allow CognitiveGuard
 * to display content over other apps.
 */
export const requestOverlayPermission =
  async (): Promise<void> => {
    if (Platform.OS !== 'android') {
      return;
    }

    try {
      await Linking.sendIntent(
        'android.settings.action.MANAGE_OVERLAY_PERMISSION',
      );
    } catch (error) {
      console.error(
        'Failed to open Overlay settings:',
        error,
      );

      // Fallback to general application settings.
      try {
        await Linking.openSettings();
      } catch (fallbackError) {
        console.error(
          'Failed to open application settings:',
          fallbackError,
        );
      }
    }
  };

/**
 * Check all CognitiveGuard permissions.
 */
export const getPermissionStatus =
  async (): Promise<PermissionStatus> => {
    return checkAllPermissions();
  };

/**
 * Usage Access is the only permission required by usage analytics.
 */
export const areRequiredPermissionsGranted =
  checkUsageAccessPermission;

/**
 * Request notification permission only.
 *
 * This is separated from the special Android
 * permissions because notification permission
 * can be requested directly.
 */
export const requestNotifications =
  async (): Promise<boolean> => {
    const alreadyGranted =
      await checkNotificationPermission();

    if (alreadyGranted) {
      return true;
    }

    return requestNotificationPermission();
  };
