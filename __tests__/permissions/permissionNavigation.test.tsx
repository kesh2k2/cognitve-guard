import React from 'react';
import { AccessibilityInfo, AppState, DeviceEventEmitter, Linking, NativeModules, Platform, Text } from 'react-native';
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
import { getTodayUsageSnapshot } from '../../src/services/usage/usageService';
import type { UsageSnapshot } from '../../src/services/usage/usageService';
import * as appAnalytics from '../../src/services/usage/appAnalyticsService';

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
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  Stop: 'Stop',
  Rect: 'Rect',
}));

jest.mock('../../src/services/usage/usageService', () => ({
  ...jest.requireActual('../../src/services/usage/usageService'),
  getTodayUsageSnapshot: jest.fn(),
}));

jest.mock('../../src/services/usage/usageHistoryService', () => ({
  ...jest.requireActual('../../src/services/usage/usageHistoryService'),
  getUsageDayTotalsSnapshot: jest.fn().mockResolvedValue({
    records: [], localDate: '2026-03-08', todayCoverage: 'observed', snapshotAtMs: null,
  }),
}));

const appSettings = {
  hasCompletedOnboarding: jest.fn(),
  completeOnboarding: jest.fn(),
  getOnboardingStep: jest.fn(),
  saveOnboardingStep: jest.fn(),
  hasNotificationPermission: jest.fn(),
  openNotificationSettings: jest.fn(),
};
const accessibility = {
  hasAccessibilityPermission: jest.fn(),
  getContentPrivacyStatus: jest.fn(),
  getSupportedContentApps: jest.fn(),
  grantContentConsent: jest.fn(),
};
const usage = { hasUsageAccess: jest.fn(), configureUsageHistory: jest.fn() };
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

const observedUsage: UsageSnapshot = {
  status: 'observed',
  apps: [],
  appAttributedMs: 0,
  elapsedActiveMs: 0,
  hasOverlap: false,
};

beforeEach(() => {
  jest.mocked(getTodayUsageSnapshot).mockReset().mockResolvedValue(observedUsage);
  jest.useFakeTimers({doNotFake: ['nextTick', 'setImmediate']});
  testUnhandledAction.mockClear();
  for (const client of Object.values(modules)) {
    Object.values(client).forEach(method => method.mockReset());
  }
  Object.assign(NativeModules, modules);
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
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
  appSettings.getOnboardingStep.mockResolvedValue('Welcome');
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
  usage.configureUsageHistory.mockImplementation(async importChoice => ({
    importChoice,
    collectionStartMs: importChoice === 'import' ? 0 : 42,
  }));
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
  await act(async () => {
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
  await act(async () => {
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
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Welcome');
  await visitPermissionIntro();
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('PermissionIntro');
  expect(control('Continue to CognitiveGuard').props.disabled).toBe(true);
  await press('Start from now');

  expect(control('Continue to CognitiveGuard').props.disabled).toBe(false);
  expect(hasText('Accessibility Service')).toBe(false);
  expect(control('Enable Notifications').props.disabled).toBe(false);
  expect(control('Enable Display Over Other Apps').props.disabled).toBe(false);
  await press('Enable Notifications');
  expect(appSettings.openNotificationSettings).toHaveBeenCalledTimes(1);
  expect(control('Enable Notifications').props.disabled).toBe(false);
  await press('Continue to CognitiveGuard');
  expect(usage.configureUsageHistory).toHaveBeenCalledWith('from-now');

  expect(appSettings.completeOnboarding).toHaveBeenCalledTimes(1);
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Dashboard');
  expect(hasText('Dashboard')).toBe(true);
  expect(hasText('Get Started')).toBe(false);
  expect(Linking.sendIntent).not.toHaveBeenCalled();
  expect(accessibility.grantContentConsent).not.toHaveBeenCalled();

  await act(() => screen?.unmount());
  await launch();
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Dashboard');
  expect(hasText('Dashboard')).toBe(true);
  expect(hasText('Get Started')).toBe(false);
  expect(appSettings.completeOnboarding).toHaveBeenCalledTimes(1);
});

test('fresh setup can choose to import available usage before completion', async () => {
  await launch();
  await visitPermissionIntro();
  await press('Import available history');
  await press('Continue to CognitiveGuard');
  expect(usage.configureUsageHistory).toHaveBeenCalledWith('import');
  expect(usage.configureUsageHistory.mock.invocationCallOrder[0])
    .toBeLessThan(appSettings.completeOnboarding.mock.invocationCallOrder[0]);
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Dashboard');
});

test('setup completion shows the branded handoff before exposing Dashboard', async () => {
  await launch();
  await visitPermissionIntro();
  await press('Start from now');
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  await press('Continue to CognitiveGuard');

  expect(hasText('Preparing your experience…')).toBe(true);
  expect(hasText('Welcome back!')).toBe(false);
  await act(async () => { jest.advanceTimersByTime(400); });
  expect(hasText('Setup complete')).toBe(true);
  expect(hasText("You're ready to go")).toBe(true);
  await act(async () => { jest.advanceTimersByTime(600); });
  await act(async () => { jest.advanceTimersByTime(400); });
  expect(hasText('Setup complete')).toBe(false);
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Dashboard');
  expect(usage.configureUsageHistory).toHaveBeenCalledWith('from-now');
});

test('resumes unfinished setup with the preceding screens on the back stack', async () => {
  appSettings.getOnboardingStep.mockResolvedValue('PrivacyFirst');
  await launch();
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('PrivacyFirst');
  await act(async () => testNavigationRef.goBack());
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('HowItWorks');
  expect(appSettings.saveOnboardingStep).toHaveBeenCalledWith('HowItWorks');
  expect(appSettings.completeOnboarding).not.toHaveBeenCalled();
});

test('a cold start selects Dashboard and a warm foreground return preserves Usage', async () => {
  appSettings.hasCompletedOnboarding.mockResolvedValue(true);
  await launch();
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Dashboard');
  await press('Usage');
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Usage');
  await act(async () => {
    setAppState('background');
    setAppState('active');
  });
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Usage');
  expect(hasText('Welcome back!')).toBe(false);
  expect(appSettings.hasCompletedOnboarding).toHaveBeenCalledTimes(1);
  expect(appSettings.completeOnboarding).not.toHaveBeenCalled();
});

test('the cold-start welcome uses the saved state and opens Dashboard while optional checks are pending', async () => {
  const setup = deferred<boolean>();
  const optional = deferred<boolean>();
  appSettings.hasCompletedOnboarding.mockReturnValueOnce(setup.promise);
  overlay.hasOverlayPermission.mockReturnValue(optional.promise);
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  await launch();
  expect(hasText('Mindful technology. Healthier habits.')).toBe(true);
  expect(hasText('Preparing your experience…')).toBe(true);
  expect(testNavigationRef.isReady()).toBe(false);

  await act(async () => setup.resolve(true));
  expect(hasText('Welcome back!')).toBe(false);
  await act(async () => { jest.advanceTimersByTime(3500); });
  await act(async () => { jest.advanceTimersByTime(800); });
  expect(hasText('Welcome back!')).toBe(true);
  expect(hasText('A healthier digital life starts with awareness.')).toBe(true);
  expect(hasText("You're ready to go")).toBe(true);

  await act(async () => { jest.advanceTimersByTime(1750); });
  await act(async () => { jest.advanceTimersByTime(800); });
  expect(hasText('Welcome back!')).toBe(true);
  await act(async () => { jest.advanceTimersByTime(1750); });
  expect(hasText('Welcome back!')).toBe(false);
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Dashboard');
  await press('Usage');
  expect(hasText('Usage Access required')).toBe(true);
});

test('a timed-out startup can retry without accepting the previous storage result', async () => {
  const previous = deferred<boolean>();
  appSettings.hasCompletedOnboarding.mockReturnValueOnce(previous.promise).mockResolvedValue(true);
  await launch();
  await act(async () => { jest.advanceTimersByTime(8_000); });
  expect(hasText('CognitiveGuard couldn’t finish starting.')).toBe(true);
  await press('Try again');
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Dashboard');

  await act(async () => previous.resolve(false));
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Dashboard');
  expect(appSettings.getOnboardingStep).not.toHaveBeenCalled();
});

test('permission revocation during startup keeps Dashboard available and guards Usage', async () => {
  const setup = deferred<boolean>();
  const previousGrant = deferred<boolean>();
  appSettings.hasCompletedOnboarding.mockReturnValueOnce(setup.promise);
  usage.hasUsageAccess.mockReturnValueOnce(previousGrant.promise).mockResolvedValue(false);
  await launch();

  await act(async () => DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'));
  await act(async () => previousGrant.resolve(true));
  await act(async () => setup.resolve(true));

  expect(testNavigationRef.getCurrentRoute()?.name).toBe('Dashboard');
  await press('Usage');
  expect(hasText('Usage Access required')).toBe(true);
  expect(hasText('Welcome back!')).toBe(false);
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
  const pendingUsage = deferred<UsageSnapshot>();
  const pendingAnalysis = deferred<BehaviourIntelligenceResult>();
  jest.mocked(getTodayUsageSnapshot).mockReturnValueOnce(pendingUsage.promise);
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
  await act(() => { pendingUsage.resolve(observedUsage); });
  await press('Overall Behaviour Intelligence');
  expect(testNavigationRef.getCurrentRoute()?.name).toBe('BehaviourIntelligence');
  expect(hasText('Digital behaviour analysis')).toBe(true);
  await press('Get My Summary');
  expect(hasText('Your Digital Story')).toBe(true);
});

test('revoking permissions on resume blocks only usage-dependent views and keeps Main open', async () => {
  const pendingUsage = deferred<UsageSnapshot>();
  jest.mocked(getTodayUsageSnapshot).mockReturnValueOnce(pendingUsage.promise);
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
  await act(async () => {
    setAppState('background');
    setAppState('active');
  });
  expect(hasText("Today's Usage")).toBe(true);
  expect(hasText('Get Started')).toBe(false);

  usage.hasUsageAccess.mockResolvedValue(false);
  await act(async () => {
    setAppState('background');
    setAppState('active');
  });
  expect(hasText('Usage Access required')).toBe(true);
  await act(() => { pendingUsage.resolve(observedUsage); });
  expect(hasText("Today's Usage")).toBe(false);
  expect(hasText('Get Started')).toBe(false);
  expect(appSettings.completeOnboarding).not.toHaveBeenCalled();
});


test('ignores a pre-background Usage response after a new foreground snapshot', async () => {
  const staleUsage = deferred<UsageSnapshot>();
  jest.mocked(getTodayUsageSnapshot).mockReturnValueOnce(staleUsage.promise);
  appSettings.hasCompletedOnboarding.mockResolvedValue(true);
  usage.hasUsageAccess.mockResolvedValue(true);
  await launch();
  await press('Usage');

  await act(async () => {
    setAppState('background');
    setAppState('active');
  });

  await act(async () => {
    staleUsage.resolve({
      ...observedUsage,
      apps: [{
        packageName: 'com.stale',
        appName: 'Stale Usage App',
        totalTimeInForeground: 1_000,
        firstTimeStamp: 1_000,
        lastTimeStamp: 2_000,
      }],
      elapsedActiveMs: 1_000,
      appAttributedMs: 1_000,
    });
  });
  expect(hasText('No usage recorded today')).toBe(true);
  expect(hasText('Stale Usage App')).toBe(false);
});

test('polls Usage once every five seconds while focused and resumes with an immediate read', async () => {
  appSettings.hasCompletedOnboarding.mockResolvedValue(true);
  usage.hasUsageAccess.mockResolvedValue(true);
  await launch();
  await press('Usage');
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(1);
  await act(async () => { jest.advanceTimersByTime(4_999); });
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(1);
  await act(async () => { jest.advanceTimersByTime(1); });
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(2);
  await act(async () => setAppState('background'));
  await act(async () => { jest.advanceTimersByTime(15_000); });
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(2);
  await act(async () => setAppState('active'));
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(3);
  await press('Dashboard');
  await act(async () => { jest.advanceTimersByTime(10_000); });
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(3);
});

test('App Intelligence refreshes the Today period without polling the covered Usage screen', async () => {
  const app = {
    packageName: 'com.fixture',
    appName: 'Fixture',
    totalTimeInForeground: 2_000,
    firstTimeStamp: 1_000,
    lastTimeStamp: 3_000,
    completedMs: 2_000,
    provisionalMs: 0,
  };
  const today = new Date();
  const analytics = appAnalytics.calculateAppAnalytics([], app.packageName, 'today', today, 'observed');
  const getAppAnalytics = jest.spyOn(appAnalytics, 'getAppAnalytics').mockResolvedValue(analytics);
  jest.mocked(getTodayUsageSnapshot).mockResolvedValue({
    ...observedUsage,
    apps: [app],
    elapsedActiveMs: 2_000,
    appAttributedMs: 2_000,
  });
  appSettings.hasCompletedOnboarding.mockResolvedValue(true);
  usage.hasUsageAccess.mockResolvedValue(true);
  await launch();
  await press('Usage');
  await press('View analytics for Fixture');
  expect(hasText('App Intelligence')).toBe(true);
  expect(getAppAnalytics).toHaveBeenCalledWith(app.packageName, 'today');
  const usageCalls = jest.mocked(getTodayUsageSnapshot).mock.calls.length;
  await act(async () => { jest.advanceTimersByTime(5_000); });
  expect(getAppAnalytics).toHaveBeenCalledTimes(2);
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(usageCalls);
});

test('Usage Access revocation waits for neither optional permissions nor an older analytics response', async () => {
  const old = deferred<UsageSnapshot>();
  const optional = deferred<boolean>();
  jest.mocked(getTodayUsageSnapshot).mockReturnValueOnce(old.promise);
  appSettings.hasCompletedOnboarding.mockResolvedValue(true);
  usage.hasUsageAccess.mockResolvedValue(true);
  overlay.hasOverlayPermission.mockReturnValue(optional.promise);
  await launch();
  await press('Usage');
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(1);
  await act(async () => { jest.advanceTimersByTime(15_000); });
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(1);

  usage.hasUsageAccess.mockResolvedValue(false);
  await act(async () => DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'));
  expect(hasText('Usage Access required')).toBe(true);
  await press('Open Usage Access settings');
  expect(Linking.sendIntent).toHaveBeenCalledWith('android.settings.USAGE_ACCESS_SETTINGS');
  await act(async () => old.resolve(observedUsage));
  expect(hasText('No usage recorded today')).toBe(false);

  usage.hasUsageAccess.mockResolvedValue(true);
  await act(async () => {
    setAppState('background');
    setAppState('active');
  });
  expect(hasText('No usage recorded today')).toBe(true);
  expect(getTodayUsageSnapshot).toHaveBeenCalledTimes(2);
  expect(appSettings.completeOnboarding).not.toHaveBeenCalled();
});
