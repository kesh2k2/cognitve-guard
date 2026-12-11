import React from 'react';
import {Alert, NativeModules, Platform, Text} from 'react-native';
import {act, create} from 'react-test-renderer';
import type {ReactTestInstance, ReactTestRenderer} from 'react-test-renderer';
import ContentConsentScreen from '../../src/screens/content/ContentConsentScreen';
import {CONTENT_CONSENT_VERSION} from '../../src/services/content/contentPrivacyService';
import type {
  ContentPrivacyStatus,
  SupportedContentApp,
} from '../../src/services/content/contentPrivacyService';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
  Rect: 'Rect',
}));

const youtube: SupportedContentApp = {
  packageName: 'com.google.android.youtube',
  appName: 'YouTube',
  platform: 'YOUTUBE',
  isInstalled: true,
  isSelected: false,
};
const withoutConsent: ContentPrivacyStatus = {
  hasConsent: false,
  trackingEnabled: false,
  accessibilityEnabled: true,
  trackingAllowed: false,
  selectedPackages: [],
  featureVersion: '1.0.0',
  requiredConsentVersion: CONTENT_CONSENT_VERSION,
  grantedConsentVersion: null,
  eventProcessingEnabled: false,
};
const withCurrentConsent: ContentPrivacyStatus = {
  ...withoutConsent,
  hasConsent: true,
  grantedConsentVersion: CONTENT_CONSENT_VERSION,
  selectedPackages: [youtube.packageName],
};

const originalNativeModule = NativeModules.AccessibilityModule;
const native = {
  getContentPrivacyStatus: jest.fn(),
  getSupportedContentApps: jest.fn(),
  grantContentConsent: jest.fn(),
  setContentSelectedPackages: jest.fn(),
  setContentTrackingEnabled: jest.fn(),
};
let screen: ReactTestRenderer | undefined;

beforeEach(() => {
  Object.values(native).forEach(method => method.mockReset());
  jest.replaceProperty(Platform, 'OS', 'android');
  NativeModules.AccessibilityModule = native;
  native.getSupportedContentApps.mockResolvedValue([youtube]);
});

afterEach(async () => {
  await act(() => screen?.unmount());
  screen = undefined;
  NativeModules.AccessibilityModule = originalNativeModule;
  jest.restoreAllMocks();
});

async function renderScreen(
  status: ContentPrivacyStatus,
  navigation: React.ComponentProps<typeof ContentConsentScreen>['navigation'] = {goBack: jest.fn()},
) {
  native.getContentPrivacyStatus.mockResolvedValue(status);
  await act(() => {
    screen = create(<ContentConsentScreen navigation={navigation} />);
  });
  if (!screen) {
    throw new Error('Consent screen did not render');
  }
  return screen.root;
}

test('refreshes revocation on focus while retaining consent and the saved application', async () => {
  const unsubscribe = jest.fn();
  const addListener = jest.fn<() => void, ['focus', () => void]>(() => unsubscribe);
  const root = await renderScreen(withCurrentConsent, {goBack: jest.fn(), addListener});
  native.getContentPrivacyStatus.mockResolvedValue({
    ...withCurrentConsent,
    accessibilityEnabled: false,
  });

  const [, focus] = addListener.mock.calls[0];
  await act(() => { focus(); focus(); });

  expect(native.getContentPrivacyStatus).toHaveBeenCalledTimes(2);
  expect(hasText(root, 'Permission not enabled')).toBe(true);
  expect(control(root, youtube.appName).props.accessibilityState.checked).toBe(true);
  expect(control(root, 'Resume monitoring').props.disabled).toBe(true);
  expect(control(root, 'Revoke content consent').props.disabled).toBe(false);
  expectNoPrivacyWrites();
  await act(() => screen?.unmount());
  screen = undefined;
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

function hasText(root: ReactTestInstance, value: string) {
  return root.findAllByType(Text).some(({props}) => {
    const children = Array.isArray(props.children) ? props.children : [props.children];
    return children.join('').includes(value);
  });
}

function pressables(root: ReactTestInstance) {
  return root.findAll(node => typeof node.props.onPress === 'function');
}

function control(root: ReactTestInstance, label: string) {
  const button = pressables(root).find(node => {
    return node.props.accessibilityLabel === label || hasText(node, label);
  });
  if (!button) {
    throw new Error(`Consent screen control not found: ${label}`);
  }
  return button;
}

function expectNoPrivacyWrites() {
  expect(native.grantContentConsent).not.toHaveBeenCalled();
  expect(native.setContentSelectedPackages).not.toHaveBeenCalled();
  expect(native.setContentTrackingEnabled).not.toHaveBeenCalled();
}

test('accepts current consent and shows the configured controls while event processing is disabled', async () => {
  const root = await renderScreen(withCurrentConsent);

  expect(hasText(root, 'Settings unavailable')).toBe(false);
  expect(hasText(root, 'Event processing is disabled in this build.')).toBe(true);
  expect(control(root, 'Resume monitoring').props.accessibilityState.disabled).toBe(false);
  expect(control(root, youtube.appName).props.accessibilityState.checked).toBe(true);
  expectNoPrivacyWrites();
});

test.each([
  ['incompatible required disclosure', {...withoutConsent, requiredConsentVersion: 'unrecognized'}],
  ['outdated granted disclosure', {...withCurrentConsent, grantedConsentVersion: '1.0'}],
  ['missing granted disclosure', {...withCurrentConsent, grantedConsentVersion: null}],
] as const)('hides privacy controls for %s', async (_, status) => {
  const root = await renderScreen(status);

  expect(hasText(root, 'Settings unavailable')).toBe(true);
  expect(hasText(root, 'Unable to read compatible privacy settings.')).toBe(true);
  expect(hasText(root, 'Resume monitoring')).toBe(false);
  expect(hasText(root, 'Enable metadata prototype')).toBe(false);
  expect(pressables(root).some(node => node.props.accessibilityRole === 'checkbox')).toBe(false);
  expectNoPrivacyWrites();
});

test('requires fresh affirmative consent for an older saved version and stops when the grant is refused', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  native.grantContentConsent.mockResolvedValue(false);
  const root = await renderScreen({...withoutConsent, grantedConsentVersion: '1.0'});

  await act(() => control(root, youtube.appName).props.onPress());
  expect(control(root, 'Enable metadata prototype').props.disabled).toBe(true);
  expectNoPrivacyWrites();

  await act(() => control(root, 'I understand the information above').props.onPress());
  expect(control(root, 'Enable metadata prototype').props.disabled).toBe(false);
  await act(() => control(root, 'Enable metadata prototype').props.onPress());

  expect(native.grantContentConsent).toHaveBeenCalledWith(CONTENT_CONSENT_VERSION);
  expect(native.setContentSelectedPackages).not.toHaveBeenCalled();
  expect(native.setContentTrackingEnabled).not.toHaveBeenCalled();
  expect(alert).toHaveBeenCalledWith('Unable to complete action', expect.any(String));
});

test('discards draft agreement and app selection after an incompatible refresh', async () => {
  const root = await renderScreen(withoutConsent);
  const disclosure = 'I understand the information above';

  await act(() => {
    control(root, youtube.appName).props.onPress();
    control(root, disclosure).props.onPress();
  });
  expect(control(root, 'Enable metadata prototype').props.disabled).toBe(false);

  native.getContentPrivacyStatus.mockResolvedValueOnce({...withCurrentConsent, grantedConsentVersion: '1.0'});
  await act(() => control(root, 'Refresh settings').props.onPress());
  expect(hasText(root, 'Settings unavailable')).toBe(true);

  await act(() => control(root, 'Try again').props.onPress());
  expect(hasText(root, 'Settings unavailable')).toBe(false);
  expect(control(root, youtube.appName).props.accessibilityState.checked).toBe(false);
  expect(control(root, disclosure).props.accessibilityState.checked).toBe(false);
  expect(control(root, 'Enable metadata prototype').props.disabled).toBe(true);
  expectNoPrivacyWrites();
});
