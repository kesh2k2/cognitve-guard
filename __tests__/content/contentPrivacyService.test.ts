import {NativeModules, Platform} from 'react-native';
import {
  CONTENT_CONSENT_VERSION,
  getContentPrivacyStatus,
  getSupportedContentApps,
  grantContentConsent,
  pauseContentTracking,
  resumeContentTracking,
  revokeContentConsent,
  setContentSelectedPackages,
  setContentTrackingEnabled,
} from '../../src/services/content/contentPrivacyService';
import type {
  ContentPrivacyStatus,
  SupportedContentApp,
} from '../../src/services/content/contentPrivacyService';

const youtube = 'com.google.android.youtube';
const instagram = 'com.instagram.android';
const originalNativeModule = NativeModules.AccessibilityModule;
const native = {
  getContentPrivacyStatus: jest.fn(),
  getSupportedContentApps: jest.fn(),
  grantContentConsent: jest.fn(),
  revokeContentConsent: jest.fn(),
  setContentSelectedPackages: jest.fn(),
  setContentTrackingEnabled: jest.fn(),
};

beforeEach(() => {
  Object.values(native).forEach(method => method.mockReset());
  jest.replaceProperty(Platform, 'OS', 'android');
  NativeModules.AccessibilityModule = native;
});

afterEach(() => {
  NativeModules.AccessibilityModule = originalNativeModule;
  jest.restoreAllMocks();
});

test('reads the native privacy status including disabled processing and stale consent', async () => {
  const status: ContentPrivacyStatus = {
    hasConsent: false,
    trackingEnabled: false,
    accessibilityEnabled: true,
    trackingAllowed: false,
    selectedPackages: [],
    featureVersion: '1.0.0',
    requiredConsentVersion: CONTENT_CONSENT_VERSION,
    grantedConsentVersion: '1.0',
    eventProcessingEnabled: false,
  };
  native.getContentPrivacyStatus.mockResolvedValue(status);

  await expect(getContentPrivacyStatus()).resolves.toEqual(status);
  expect(native.getContentPrivacyStatus).toHaveBeenCalledTimes(1);
  expect(native.grantContentConsent).not.toHaveBeenCalled();
  expect(native.setContentTrackingEnabled).not.toHaveBeenCalled();
});

test('reads installed supported applications from native', async () => {
  const apps: SupportedContentApp[] = [
    {
      packageName: youtube,
      appName: 'YouTube',
      platform: 'YOUTUBE',
      isInstalled: true,
      isSelected: true,
    },
  ];
  native.getSupportedContentApps.mockResolvedValue(apps);

  await expect(getSupportedContentApps()).resolves.toEqual(apps);
  expect(native.getSupportedContentApps).toHaveBeenCalledTimes(1);
});

test('forwards the current metadata disclosure version when granting consent', async () => {
  native.grantContentConsent.mockResolvedValue(true);

  await expect(grantContentConsent()).resolves.toBe(true);
  expect(native.grantContentConsent).toHaveBeenCalledTimes(1);
  expect(native.grantContentConsent).toHaveBeenCalledWith(CONTENT_CONSENT_VERSION);
  expect(native.setContentTrackingEnabled).not.toHaveBeenCalled();
});

test('deduplicates selections in input order and forwards an empty selection', async () => {
  native.setContentSelectedPackages.mockResolvedValue(true);
  const selected = [instagram, youtube, instagram, youtube];

  await expect(setContentSelectedPackages(selected)).resolves.toBe(true);
  await expect(setContentSelectedPackages([])).resolves.toBe(true);
  expect(native.setContentSelectedPackages.mock.calls).toEqual([
    [[instagram, youtube]],
    [[]],
  ]);
  expect(selected).toEqual([instagram, youtube, instagram, youtube]);
});

test('pause disables the native preference and resume enables it using the existing configuration', async () => {
  native.setContentTrackingEnabled.mockResolvedValue(true);

  await expect(pauseContentTracking()).resolves.toBe(true);
  await expect(resumeContentTracking()).resolves.toBe(true);
  expect(native.setContentTrackingEnabled.mock.calls).toEqual([[false], [true]]);
  expect(native.revokeContentConsent).not.toHaveBeenCalled();
  expect(native.grantContentConsent).not.toHaveBeenCalled();
  expect(native.setContentSelectedPackages).not.toHaveBeenCalled();
});

test('revocation is sent as a single native operation', async () => {
  native.revokeContentConsent.mockResolvedValue(true);

  await expect(revokeContentConsent()).resolves.toBe(true);
  expect(native.revokeContentConsent.mock.calls).toEqual([[]]);
  expect(native.setContentTrackingEnabled).not.toHaveBeenCalled();
  expect(native.setContentSelectedPackages).not.toHaveBeenCalled();
});

test.each([
  ['read status', getContentPrivacyStatus, native.getContentPrivacyStatus],
  ['read apps', getSupportedContentApps, native.getSupportedContentApps],
  ['grant', grantContentConsent, native.grantContentConsent],
  ['revoke', revokeContentConsent, native.revokeContentConsent],
  ['select apps', () => setContentSelectedPackages([youtube]), native.setContentSelectedPackages],
  ['pause', pauseContentTracking, native.setContentTrackingEnabled],
  ['resume', resumeContentTracking, native.setContentTrackingEnabled],
] as const)('propagates a native promise rejection for %s', async (_, operation, nativeMethod) => {
  const failure = new Error('Native privacy operation rejected');
  nativeMethod.mockRejectedValue(failure);

  await expect(operation()).rejects.toBe(failure);
  expect(nativeMethod).toHaveBeenCalledTimes(1);
});

test('returns a native operation refusal without treating it as success', async () => {
  native.setContentTrackingEnabled.mockResolvedValue(false);

  await expect(setContentTrackingEnabled(true)).resolves.toBe(false);
  expect(native.setContentTrackingEnabled).toHaveBeenCalledWith(true);
});

test.each([undefined, {}])('fails closed when the native module is absent or incomplete (%p)', async module => {
  NativeModules.AccessibilityModule = module;

  await expect(getContentPrivacyStatus()).rejects.toThrow('native module is unavailable');
  await expect(grantContentConsent()).rejects.toThrow('native module is unavailable');
});

test.each(['ios', 'web'] as const)('rejects the unsupported %s platform before calling native', async os => {
  jest.replaceProperty(Platform, 'OS', os);

  await expect(getContentPrivacyStatus()).rejects.toThrow('available only on Android');
  await expect(resumeContentTracking()).rejects.toThrow('available only on Android');
  expect(native.getContentPrivacyStatus).not.toHaveBeenCalled();
  expect(native.setContentTrackingEnabled).not.toHaveBeenCalled();
});
