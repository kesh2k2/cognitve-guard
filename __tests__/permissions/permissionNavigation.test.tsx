import React from 'react';
import { AppState, Linking, NativeModules, Platform, Text } from 'react-native';
import type { AppStateStatus } from 'react-native';
import { act, create } from 'react-test-renderer';
import type { ReactTestRenderer } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import * as featureFlags from '../../src/config/featureFlags';
import AppNavigator from '../../src/navigation/AppNavigator';
import type { RootStackParamList } from '../../src/navigation/types';
import { CONTENT_CONSENT_VERSION } from '../../src/services/content/contentPrivacyService';
import * as behaviourIntelligence from '../../src/services/behaviour/behaviourIntelligenceService';
import type { BehaviourIntelligenceResult } from '../../src/services/behaviour/behaviourTypes';
import { getTodayUsage } from '../../src/services/usage/usageService';
import type { AppUsage } from '../../src/services/usage/usageService';

jest.mock('../../src/config/featureFlags', () => ({
  __esModule: true,
  ...jest.requireActual('../../src/config/featureFlags'),
}));

jest.mock('@react-navigation/native', () => {
  const navigation = jest.requireActual<typeof import('@react-navigation/native')>(
    '@react-navigation/native',
  );
  const react = jest.requireActual<typeof import('react')>('react');
  const testNavigationRef = navigation.createNavigationContainerRef<RootStackParamList>();
  const testUnhandledAction = jest.fn();

  return {
    ...navigation,
    testNavigationRef,
    testUnhandledAction,
    NavigationContainer: (
      props: React.ComponentProps<typeof navigation.NavigationContainer<RootStackParamList>>,
    ) =>
      react.createElement(navigation.NavigationContainer<RootStackParamList>, {
        ...props,
        ref: testNavigationRef,
        onUnhandledAction: testUnhandledAction,
      }),
  };
});

const {testNavigationRef, testUnhandledAction} = jest.requireMock<{
  testNavigationRef: NavigationContainerRefWithCurrent<RootStackParamList>;
  testUnhandledAction: jest.Mock;
}>('@react-navigation/native');

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
  Rect: 'Rect',
}));

jest.mock('../../src/services/usage/usageService', () => ({
  ...jest.requireActual('../../src/services/usage/usageService'),
  getTodayUsage: jest.fn().mockResolvedValue([]),
}));

jest.mock('../../src/services/usage/usageHistoryService', () => ({
  ...jest.requireActual('../../src/services/usage/usageHistoryService'),
  getUsageHistory: jest.fn().mockResolvedValue([]),
}));

const appSettings = {
  hasCompletedOnboarding: jest.fn(),
  completeOnboarding: jest.fn(),
  hasNotificationPermission: jest.fn(),
  openNotificationSettings: jest.fn(),
};
const accessibility = {
  hasAccessibilityPermission: jest.fn(),
  getContentPrivacyStatus: jest.fn(),
  getSupportedContentApps: jest.fn(),
  grantContentConsent: jest.fn(),
};
const usage = { hasUsageAccess: jest.fn() };
const overlay = { hasOverlayPermission: jest.fn() };
const modules = {
  AppSettingsModule: appSettings,
  AccessibilityModule: accessibility,
  UsageStatsModule: usage,
  OverlayModule: overlay,
};
const originalModules = Object.fromEntries(
  Object.keys(modules).map(name => [name, NativeModules[name]]),
);
const appStateListeners = new Set<(state: AppStateStatus) => void>();
const originalAppState = AppState.currentState;
let screen: ReactTestRenderer | undefined;

beforeEach(() => {
  jest.useFakeTimers({doNotFake: ['nextTick', 'setImmediate']});
  testUnhandledAction.mockClear();
  for (const client of Object.values(modules)) {
    Object.values(client).forEach(method => method.mockReset());
  }
  Object.assign(NativeModules, modules);
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((event, listener) => {
      if (event === 'change') {
        appStateListeners.add(listener);
      }
      return {
        remove: () => {
          appStateListeners.delete(listener);
        },
      };
    });
  jest.spyOn(Linking, 'sendIntent').mockClear().mockResolvedValue(undefined);
  appSettings.hasCompletedOnboarding.mockResolvedValue(false);
  appSettings.completeOnboarding.mockResolvedValue(true);
  appSettings.hasNotificationPermission.mockResolvedValue(false);
  appSettings.openNotificationSettings.mockResolvedValue(undefined);
  accessibility.hasAccessibilityPermission.mockResolvedValue(false);
  accessibility.getContentPrivacyStatus.mockResolvedValue({
    hasConsent: false,
    trackingEnabled: false,
    accessibilityEnabled: false,
    trackingAllowed: false,
    selectedPackages: [],
    featureVersion: '1.0.0',
    requiredConsentVersion: CONTENT_CONSENT_VERSION,
    grantedConsentVersion: null,
    eventProcessingEnabled: false,
  });
  accessibility.getSupportedContentApps.mockResolvedValue([]);
  usage.hasUsageAccess.mockResolvedValue(false);
  overlay.hasOverlayPermission.mockResolvedValue(false);
});

afterEach(async () => {
  await act(() => screen?.unmount());
  screen = undefined;
  appStateListeners.clear();
  AppState.currentState = originalAppState;
  Object.assign(NativeModules, originalModules);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function launch() {
  await act(() => {
    screen = create(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 400, height: 800 },
          insets: { top: 0, right: 0, bottom: 0, left: 0 },
        }}
      >
        <AppNavigator />
      </SafeAreaProvider>,
    );
  });
}

function hasText(text: string) {
  return screen!.root
    .findAllByType(Text)
    .some(node => node.props.children === text);
}

function control(label: string) {
  const node = screen!.root
    .findAll(instance => typeof instance.props.onPress === 'function')
    .reverse()
    .find(
      instance =>
        instance.props.accessibilityLabel === label ||
        instance
          .findAllByType(Text)
          .some(text => text.props.children === label),
    );
  if (!node) {
    throw new Error(`Control not found: ${label}`);
  }
  return node;
}

async function press(label: string) {
  await act(() => {
    control(label).props.onPress();
  });
}

async function visitPermissionIntro() {
  await press('Get Started');
  await press('Continue');
  await press('Continue');
}

function setAppState(state: AppStateStatus) {
  AppState.currentState = state;
  appStateListeners.forEach(listener => listener(state));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(settle => {
    resolve = settle;
  });
  return { promise, resolve };
}

test('finishes onboarding without permissions and starts subsequent launches in Main', async () => {
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue(30);
  appSettings.completeOnboarding.mockImplementation(async () => {
    appSettings.hasCompletedOnboarding.mockResolvedValue(true);
    return true;
  });
  await launch();
  await visitPermissionIntro();

  expect(control('Continue to CognitiveGuard').props.disabled).toBe(false);
  expect(hasText('Accessibility Service')).toBe(false);
  expect(control('Enable Notifications').props.disabled).toBe(false);
  expect(control('Enable Display Over Other Apps').props.disabled).toBe(false);
  await press('Enable Notifications');
  expect(appSettings.openNotificationSettings).toHaveBeenCalledTimes(1);
  expect(control('Enable Notifications').props.disabled).toBe(false);
  await press('Continue to CognitiveGuard');

  expect(appSettings.completeOnboarding).toHaveBeenCalledTimes(1);
  expect(hasText('Dashboard')).toBe(true);
  expect(hasText('Get Started')).toBe(false);
  expect(Linking.sendIntent).not.toHaveBeenCalled();
  expect(accessibility.grantContentConsent).not.toHaveBeenCalled();

  await act(() => screen?.unmount());
  await launch();
  expect(hasText('Dashboard')).toBe(true);
  expect(hasText('Get Started')).toBe(false);
  expect(appSettings.completeOnboarding).toHaveBeenCalledTimes(1);
});

test('refreshes permission state on launch and when navigating to the permission screen', async () => {
  jest.replaceProperty(featureFlags, 'CONTENT_INTELLIGENCE_VISIBLE', true);
  await launch();
  expect(accessibility.hasAccessibilityPermission).toHaveBeenCalled();
  accessibility.hasAccessibilityPermission.mockResolvedValue(true);
  appSettings.hasNotificationPermission.mockResolvedValue(true);

  await visitPermissionIntro();

  expect(control('Accessibility Service: Enabled').props.disabled).toBe(true);
  expect(control('Notifications: Enabled').props.disabled).toBe(true);
  expect(control('Enable Display Over Other Apps').props.disabled).toBe(false);
});

test('refreshes after Android Settings and discards an older pending permission read', async () => {
  jest.replaceProperty(featureFlags, 'CONTENT_INTELLIGENCE_VISIBLE', true);
  await launch();
  await visitPermissionIntro();
  const oldRead = deferred<boolean>();
  accessibility.hasAccessibilityPermission.mockReturnValueOnce(oldRead.promise);

  await press('Enable Accessibility Service');
  expect(Linking.sendIntent).toHaveBeenCalledWith(
    'android.settings.ACCESSIBILITY_SETTINGS',
  );
  const readsBeforeResume =
    accessibility.hasAccessibilityPermission.mock.calls.length;
  accessibility.hasAccessibilityPermission.mockResolvedValue(true);
  await act(() => {
    setAppState('background');
    setAppState('active');
    setAppState('active');
  });

  expect(accessibility.hasAccessibilityPermission).toHaveBeenCalledTimes(
    readsBeforeResume + 1,
  );
  await act(() => {
    oldRead.resolve(false);
  });
  expect(control('Accessibility Service: Enabled').props.disabled).toBe(true);
});

test('ignores duplicate permission requests and a response after unmount', async () => {
  jest.replaceProperty(featureFlags, 'CONTENT_INTELLIGENCE_VISIBLE', true);
  const settings = deferred<void>();
  jest.mocked(Linking.sendIntent).mockReturnValue(settings.promise);
  await launch();
  await visitPermissionIntro();
  const enable = control('Enable Accessibility Service');
  await act(() => {
    enable.props.onPress();
    enable.props.onPress();
  });
  expect(Linking.sendIntent).toHaveBeenCalledTimes(1);
  const readsBeforeUnmount =
    accessibility.hasAccessibilityPermission.mock.calls.length;

  await act(() => screen?.unmount());
  screen = undefined;
  await act(() => {
    settings.resolve();
  });
  expect(accessibility.hasAccessibilityPermission).toHaveBeenCalledTimes(
    readsBeforeUnmount,
  );
  expect(appStateListeners.size).toBe(0);
});

test('restoring Content Intelligence still lets users open it without Usage Access', async () => {
  jest.replaceProperty(featureFlags, 'CONTENT_INTELLIGENCE_VISIBLE', true);
  appSettings.hasCompletedOnboarding.mockResolvedValue(true);
  await launch();
  await press('Usage');
  expect(hasText('Usage Access required')).toBe(true);
  await press('Overall Behaviour Intelligence');
  expect(hasText('Usage Access required')).toBe(true);
  await press('Go back');

  await press('Short-form Content Intelligence');
  expect(hasText('Content Intelligence')).toBe(true);
  expect(hasText('Your privacy comes first')).toBe(true);
  expect(hasText('Permission not enabled')).toBe(true);
  expect(accessibility.grantContentConsent).not.toHaveBeenCalled();
});

test('blocks direct Content Intelligence navigation and keeps usage, history, behaviour and summary accessible', async () => {
  const pendingUsage = deferred<AppUsage[]>();
  const pendingAnalysis = deferred<BehaviourIntelligenceResult>();
  jest.mocked(getTodayUsage).mockReturnValueOnce(pendingUsage.promise);
  jest.spyOn(behaviourIntelligence, 'getBehaviourIntelligence')
    .mockReturnValue(pendingAnalysis.promise);
  appSettings.hasCompletedOnboarding.mockResolvedValue(true);
  usage.hasUsageAccess.mockResolvedValue(true);

  await launch();
  await press('Usage');
  expect(hasText("Today's Usage")).toBe(true);
  expect(hasText('Content Intelligence')).toBe(false);
  expect(screen!.root.findAllByProps({accessibilityLabel: 'Short-form Content Intelligence'})).toHaveLength(0);
  expect(testNavigationRef.getRootState()?.routeNames).not.toContain('ContentConsent');

  await act(() => { testNavigationRef.navigate('ContentConsent'); });
  expect(testUnhandledAction).toHaveBeenCalledTimes(1);
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Usage');
  expect(accessibility.getContentPrivacyStatus).not.toHaveBeenCalled();

  await press('Week');
  expect(hasText('Usage History')).toBe(true);
  await act(() => { pendingUsage.resolve([]); });
  await press('Overall Behaviour Intelligence');
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('BehaviourIntelligence');
  expect(hasText('Digital behaviour analysis')).toBe(true);
  await press('Get My Summary');
  expect(hasText('Your Digital Story')).toBe(true);
});

test('revoking permissions on resume blocks only usage-dependent views and keeps Main open', async () => {
  const pendingUsage = deferred<AppUsage[]>();
  jest.mocked(getTodayUsage).mockReturnValueOnce(pendingUsage.promise);
  appSettings.hasCompletedOnboarding.mockResolvedValue(true);
  usage.hasUsageAccess.mockResolvedValue(true);
  appSettings.hasNotificationPermission.mockResolvedValue(true);
  accessibility.hasAccessibilityPermission.mockResolvedValue(true);
  overlay.hasOverlayPermission.mockResolvedValue(true);
  await launch();
  await press('Usage');
  expect(hasText("Today's Usage")).toBe(true);

  appSettings.hasNotificationPermission.mockResolvedValue(false);
  accessibility.hasAccessibilityPermission.mockResolvedValue(false);
  overlay.hasOverlayPermission.mockResolvedValue(false);
  await act(() => {
    setAppState('background');
    setAppState('active');
  });
  expect(hasText("Today's Usage")).toBe(true);
  expect(hasText('Get Started')).toBe(false);

  usage.hasUsageAccess.mockResolvedValue(false);
  await act(() => {
    setAppState('background');
    setAppState('active');
  });
  expect(hasText('Usage Access required')).toBe(true);
  await act(() => { pendingUsage.resolve([]); });
  expect(hasText("Today's Usage")).toBe(false);
  expect(hasText('Get Started')).toBe(false);
  expect(appSettings.completeOnboarding).not.toHaveBeenCalled();
});
