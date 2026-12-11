import {NativeModules, Platform} from 'react-native';

export const CONTENT_CONSENT_VERSION = '2.0';

/**
 * Supported social media platforms.
 */
export type ContentPlatform =
  | 'YOUTUBE'
  | 'FACEBOOK'
  | 'INSTAGRAM'
  | 'TIKTOK';

/**
 * Current native content privacy configuration.
 */
export type ContentPrivacyStatus = {
  hasConsent: boolean;
  trackingEnabled: boolean;
  accessibilityEnabled: boolean;
  trackingAllowed: boolean;
  selectedPackages: string[];
  featureVersion: string;

  requiredConsentVersion: string;
  grantedConsentVersion: string | null;
  eventProcessingEnabled: boolean;
};

/**
 * Supported application installed on the device.
 */
export type SupportedContentApp = {
  packageName: string;
  appName: string;
  platform: ContentPlatform;
  isInstalled: boolean;
  isSelected: boolean;
};

/**
 * Native Accessibility Module contract.
 */
type ContentPrivacyNativeModule = {
  getContentPrivacyStatus(): Promise<ContentPrivacyStatus>;

  getSupportedContentApps(): Promise<
    SupportedContentApp[]
  >;

  grantContentConsent(
    consentVersion: string,
  ): Promise<boolean>;

  revokeContentConsent(): Promise<boolean>;

  setContentSelectedPackages(
    packages: string[],
  ): Promise<boolean>;

  setContentTrackingEnabled(
    enabled: boolean,
  ): Promise<boolean>;
};

/**
 * Obtain the native module.
 *
 * Fail explicitly when the feature is unavailable.
 */
const getNativeModule =
  (): ContentPrivacyNativeModule => {
    if (Platform.OS !== 'android') {
      throw new Error(
        'Content Intelligence is currently available only on Android.',
      );
    }

    const module =
      NativeModules.AccessibilityModule;

    if (
      !module ||
      typeof module.getContentPrivacyStatus !==
        'function'
    ) {
      throw new Error(
        'Content Intelligence native module is unavailable. Please rebuild the application.',
      );
    }

    return module as ContentPrivacyNativeModule;
  };

/**
 * Read the current privacy configuration.
 */
export const getContentPrivacyStatus =
  async (): Promise<ContentPrivacyStatus> => {
    return getNativeModule()
      .getContentPrivacyStatus();
  };

/**
 * Retrieve installed supported applications.
 */
export const getSupportedContentApps =
  async (): Promise<SupportedContentApp[]> => {
    return getNativeModule()
      .getSupportedContentApps();
  };

/**
 * Record explicit consent for the current
 * metadata-only privacy disclosure.
 *
 * Call only after affirmative user action.
 */
export const grantContentConsent =
  async (): Promise<boolean> => {
    return getNativeModule()
      .grantContentConsent(
        CONTENT_CONSENT_VERSION,
      );
  };

/**
 * Revoke consent and disable tracking.
 */
export const revokeContentConsent =
  async (): Promise<boolean> => {
    return getNativeModule()
      .revokeContentConsent();
  };

/**
 * Save applications selected by the user.
 */
export const setContentSelectedPackages =
  async (
    packages: string[],
  ): Promise<boolean> => {
    const uniquePackages = [
      ...new Set(packages),
    ];

    return getNativeModule()
      .setContentSelectedPackages(
        uniquePackages,
      );
  };

/**
 * Enable or pause content tracking.
 */
export const setContentTrackingEnabled =
  async (
    enabled: boolean,
  ): Promise<boolean> => {
    return getNativeModule()
      .setContentTrackingEnabled(enabled);
  };

/**
 * Pause content tracking without revoking consent.
 */
export const pauseContentTracking =
  async (): Promise<boolean> => {
    return setContentTrackingEnabled(false);
  };

/**
 * Resume tracking using existing consent
 * and application selections.
 */
export const resumeContentTracking =
  async (): Promise<boolean> => {
    return setContentTrackingEnabled(true);
  };
