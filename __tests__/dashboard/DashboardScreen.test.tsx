import React from 'react';
import {ActivityIndicator, AppState, DeviceEventEmitter, Dimensions, Image, NativeModules, Platform, RefreshControl, Text} from 'react-native';
import type {AppStateStatus} from 'react-native';
import {act, create} from 'react-test-renderer';
import type {ReactTestRenderer} from 'react-test-renderer';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {Circle, Path, Rect} from 'react-native-svg';
import {DASHBOARD_REFRESH_MS} from '../../src/hooks/useDashboard';
import DashboardScreen from '../../src/screens/dashboard/DashboardScreen';
import {RecommendationCard} from '../../src/screens/usage/behaviour/RecommendationCards';
import {PermissionProvider} from '../../src/services/permissions/PermissionProvider';
import type {UsageRangeSnapshot} from '../../src/services/usage/usageRangeService';

let mockFocused = true;
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: mockNavigate}),
  useFocusEffect: (effect: () => void) => {
    const {useEffect} = jest.requireActual<typeof React>('react');
    const focused = mockFocused;
    useEffect(() => focused ? effect() : undefined, [effect, focused]);
  },
}));

const native = {getUsageRangeSnapshot: jest.fn(), getUsageAppMetadata: jest.fn(), hasUsageAccess: jest.fn()};
const modules = {
  UsageStatsModule: native,
  AccessibilityModule: {hasAccessibilityPermission: jest.fn().mockResolvedValue(false)},
  OverlayModule: {hasOverlayPermission: jest.fn().mockResolvedValue(false)},
};
const originalModules = Object.fromEntries(Object.keys(modules).map(name => [name, NativeModules[name]]));
const initial = new Date(2026, 5, 18, 3).getTime();
const listeners = new Set<(state: AppStateStatus) => void>();
const originalAppState = AppState.currentState;
let screen: ReactTestRenderer;

function snapshot(from: string, to: string, packageName?: string): UsageRangeSnapshot {
  const now = Date.now();
  const start = new Date(`${from}T00:00:00`).getTime();
  return {
    startDate: from, endDate: to, localDate: to, timeZoneId: 'test',
    snapshotAtMs: now, rangeStartMs: start, rangeEndMs: now, collectionStartMs: 0,
    comparisonThroughMs: now, provisional: null, observed: [{startMs: start, endMs: now}],
    sessions: packageName ? [{
      packageName, usageDate: to, source: 'usage-events',
      startTimestamp: now - 80_000, endTimestamp: now - 20_000, durationMs: 60_000,
    }] : [],
    records: packageName ? [{
      packageName, appName: packageName, usageDate: to, source: 'usage-events',
      firstTimeStamp: now - 80_000, lastTimeStamp: now - 20_000, totalTimeInForeground: 60_000,
    }] : [],
  };
}

function pendingRead() {
  let finish!: () => void;
  native.getUsageRangeSnapshot.mockImplementationOnce((from, to) => {
    const old = snapshot(from, to, 'Queued app');
    return new Promise(resolve => { finish = () => resolve(old); });
  });
  return () => finish();
}

function tree() {
  return (
    <SafeAreaProvider initialMetrics={{
      frame: {x: 0, y: 0, width: 400, height: 800}, insets: {top: 0, right: 0, bottom: 0, left: 0},
    }}>
      <PermissionProvider><DashboardScreen /></PermissionProvider>
    </SafeAreaProvider>
  );
}

function hasText(value: string) {
  return screen.root.findAllByType(Text).some(node => node.props.children === value);
}

async function pressTestId(testID: string) {
  const button = screen.root.findAllByProps({testID}).find(node => typeof node.props.onPress === 'function');
  if (!button) throw new Error(`Missing control ${testID}`);
  await act(async () => { button.props.onPress(); });
}

async function pressLabel(accessibilityLabel: string) {
  const button = screen.root.findAllByProps({accessibilityLabel}).find(node => typeof node.props.onPress === 'function');
  if (!button) throw new Error(`Missing action ${accessibilityLabel}`);
  await act(async () => { button.props.onPress(); });
}

function manualRefresh() {
  screen.root.findByType(RefreshControl).props.onRefresh();
}

function appState(state: AppStateStatus) {
  AppState.currentState = state;
  for (const listener of listeners) listener(state);
}

beforeEach(() => {
  jest.useFakeTimers({doNotFake: ['nextTick', 'setImmediate']}).setSystemTime(initial);
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    listeners.add(listener);
    return {remove: () => { listeners.delete(listener); }};
  });
  mockFocused = true;
  mockNavigate.mockClear();
  Object.assign(NativeModules, modules);
  native.hasUsageAccess.mockReset().mockResolvedValue(true);
  native.getUsageRangeSnapshot.mockReset().mockImplementation((from, to) => snapshot(from, to, 'Reader'));
  native.getUsageAppMetadata.mockReset().mockResolvedValue([]);
});

afterEach(async () => {
  await act(() => screen?.unmount());
  expect(listeners.size).toBe(0);
  AppState.currentState = originalAppState;
  Object.assign(NativeModules, originalModules);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('renders loading, confirmed zero and recoverable errors', async () => {
  const finish = pendingRead();
  await act(async () => { screen = create(tree()); });
  expect(screen.root.findAllByType(ActivityIndicator).some(node => node.props.accessibilityLabel === 'Loading dashboard')).toBe(true);
  await act(async () => { finish(); });
  expect(hasText('Queued app')).toBe(true);

  native.getUsageRangeSnapshot.mockRejectedValueOnce(new Error('Read failed'));
  await act(async () => { manualRefresh(); });
  expect(hasText('Queued app')).toBe(true);
  expect(hasText('Could not refresh. Showing the last available snapshot.')).toBe(true);

  native.getUsageRangeSnapshot.mockRejectedValueOnce(new Error('Read failed'));
  await act(async () => { DeviceEventEmitter.emit('CognitiveGuardUsageHistoryChanged'); });
  expect(hasText('Queued app')).toBe(false);
  expect(hasText('Could not load the dashboard.')).toBe(true);

  native.getUsageRangeSnapshot.mockImplementationOnce((from, to) => snapshot(from, to));
  await act(async () => { manualRefresh(); });
  expect(hasText('No phone use recorded today.')).toBe(true);
});

test('permission events hide data immediately and discard an in-flight response before restoration', async () => {
  await act(async () => { screen = create(tree()); });
  expect(hasText('Reader')).toBe(true);
  const finish = pendingRead();
  await act(async () => { manualRefresh(); });
  native.hasUsageAccess.mockResolvedValue(false);
  await act(async () => { DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'); });
  expect(hasText('Usage Access required')).toBe(true);
  expect(hasText('Reader')).toBe(false);
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(2);

  native.hasUsageAccess.mockResolvedValue(true);
  await act(async () => { DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'); });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(2);
  native.getUsageRangeSnapshot.mockImplementationOnce((from, to) => snapshot(from, to, 'Restored app'));
  await act(async () => { finish(); });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(3);
  expect(hasText('Restored app')).toBe(true);
  expect(hasText('Queued app')).toBe(false);
});

test('serializes repeated refreshes, polls only when focused and resumes from Android Settings', async () => {
  const finish = pendingRead();
  await act(async () => { screen = create(tree()); });
  await act(async () => {
    manualRefresh();
    manualRefresh();
    jest.advanceTimersByTime(DASHBOARD_REFRESH_MS * 2);
  });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(1);
  await act(async () => { finish(); });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(2);
  expect(hasText('Reader')).toBe(true);

  mockFocused = false;
  await act(async () => { screen.update(tree()); });
  await act(async () => { jest.advanceTimersByTime(DASHBOARD_REFRESH_MS * 2); });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(2);
  mockFocused = true;
  await act(async () => { screen.update(tree()); });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(3);
  await act(async () => { appState('background'); });
  await act(async () => { jest.advanceTimersByTime(DASHBOARD_REFRESH_MS * 2); });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(3);
  expect(hasText('Reader')).toBe(false);
  await act(async () => { appState('active'); });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(4);
  expect(hasText('Reader')).toBe(true);
});

test('local date rollover and history revisions replace stale in-flight readings', async () => {
  await act(async () => { screen = create(tree()); });
  const finish = pendingRead();
  await act(async () => { manualRefresh(); });
  jest.setSystemTime(new Date(2026, 5, 19, 3));
  await act(async () => { finish(); });
  expect(hasText('Queued app')).toBe(false);
  expect(hasText('Reader')).toBe(false);
  await act(async () => { jest.advanceTimersByTime(DASHBOARD_REFRESH_MS); });
  expect(native.getUsageRangeSnapshot).toHaveBeenLastCalledWith('2026-04-21', '2026-06-19', true);
  expect(hasText('Reader')).toBe(true);

  const priorHistory = pendingRead();
  await act(async () => { manualRefresh(); });
  await act(async () => { DeviceEventEmitter.emit('CognitiveGuardUsageHistoryChanged'); });
  expect(hasText('Reader')).toBe(false);
  native.getUsageRangeSnapshot.mockImplementationOnce((from, to) => snapshot(from, to));
  await act(async () => { priorHistory(); });
  expect(hasText('Queued app')).toBe(false);
  expect(hasText('No phone use recorded today.')).toBe(true);
});

test('a timezone change invalidates the queued response even on the same local date', async () => {
  const actual = Intl.DateTimeFormat().resolvedOptions();
  const zone = jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...actual, timeZone: 'Asia/Colombo',
  });
  await act(async () => { screen = create(tree()); });
  const finish = pendingRead();
  await act(async () => { manualRefresh(); });
  zone.mockReturnValue({...actual, timeZone: 'Asia/Kolkata'});
  await act(async () => { finish(); });
  expect(hasText('Reader')).toBe(false);
  expect(hasText('Queued app')).toBe(false);
  await act(async () => { jest.advanceTimersByTime(DASHBOARD_REFRESH_MS); });
  expect(native.getUsageRangeSnapshot).toHaveBeenLastCalledWith('2026-04-20', '2026-06-18', true);
  expect(hasText('Reader')).toBe(true);
});

test('an unobserved day shows insufficient coverage without a zero-use message', async () => {
  native.getUsageRangeSnapshot.mockImplementation((from, to) => ({...snapshot(from, to), observed: []}));
  await act(async () => { screen = create(tree()); });
  expect(hasText('There is too little observed activity to show today’s usage.')).toBe(true);
  expect(hasText('No phone use recorded today.')).toBe(false);
});

test('renders actual app metadata, counts, date and greeting, with a link to the app analytics', async () => {
  const iconUri = 'data:image/png;base64,AAAA';
  native.getUsageAppMetadata.mockResolvedValueOnce([
    {packageName: 'Reader', appName: 'Reading App', appIcon: iconUri},
  ]);
  await act(async () => { screen = create(tree()); });
  expect(hasText('Good morning!')).toBe(true);
  expect(hasText(new Date(initial).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}))).toBe(true);
  expect(screen.root.findAllByProps({accessibilityLabel: 'App Visits, 1, Completed visits'}).length).toBeGreaterThan(0);
  expect(screen.root.findAllByType(Image).some(node => node.props.source.uri === iconUri)).toBe(true);
  const app = screen.root.findAllByProps({accessibilityHint: 'Opens app analytics'}).find(node => typeof node.props.onPress === 'function');
  await act(async () => { app?.props.onPress(); });
  expect(mockNavigate).toHaveBeenCalledWith('AppAnalytics', {
    packageName: 'Reader', appName: 'Reading App', appIcon: iconUri, initialPeriod: 'today',
  });
  const viewAll = screen.root.findAllByProps({accessibilityLabel: 'View all apps'}).find(node => typeof node.props.onPress === 'function');
  await act(async () => { viewAll?.props.onPress(); });
  expect(mockNavigate).toHaveBeenCalledWith('Usage', {period: 'Today'});
});

test('shows provisional usage and a labelled matched comparison only for supported data', async () => {
  await act(async () => { screen = create(tree()); });
  await pressTestId('dashboard-period-Day');
  expect(hasText('Live usage estimate included')).toBe(false);
  expect(screen.root.findAllByType(Text).some(node => String(node.props.children).includes('higher than yesterday'))).toBe(false);
  native.getUsageRangeSnapshot.mockImplementationOnce((from, to) => {
    const reading = snapshot(from, to, 'Reader');
    const yesterday = new Date(2026, 5, 17, 1).getTime();
    return {
      ...reading,
      observed: [
        {startMs: reading.rangeStartMs, endMs: new Date(2026, 5, 18).getTime()},
        {startMs: new Date(2026, 5, 18, 1).getTime(), endMs: initial},
      ],
      comparisonThroughMs: initial - 10_000,
      provisional: {packageName: 'Reader', startMs: initial - 10_000, endMs: initial},
      sessions: [
        ...reading.sessions,
        {packageName: 'Reader', usageDate: '2026-06-17', source: 'saved-sessions',
          startTimestamp: yesterday, endTimestamp: yesterday + 30_000, durationMs: 30_000},
      ],
    };
  });
  await act(async () => { manualRefresh(); });
  expect(hasText('Partial tracking · Live usage estimate included')).toBe(true);
  expect(hasText('100% higher than yesterday · matched 66% of equivalent time')).toBe(true);
  expect(screen.root.findAllByProps({accessibilityLabel: 'Time on Your Phone, 1m 10s'}).length).toBeGreaterThan(0);
});

test('selects chart points, leaves gaps for missing days and changes between hourly and daily measurement periods', async () => {
  native.getUsageRangeSnapshot.mockImplementation((from, to) => {
    const reading = snapshot(from, to, 'Reader');
    const day = (date: number) => new Date(2026, 5, date).getTime();
    return {
      ...reading,
      observed: [{startMs: day(12), endMs: day(13)}, {startMs: day(17), endMs: initial}],
      records: [...reading.records!, {
        packageName: 'Reader', usageDate: '2026-06-17', source: 'saved-sessions',
        firstTimeStamp: day(17), lastTimeStamp: day(17) + 120_000, totalTimeInForeground: 120_000, appName: 'Reader',
      }],
    };
  });
  await act(async () => { screen = create(tree()); });
  expect(hasText('Completed app use · Last 7 days')).toBe(true);
  const plot = screen.root.findAllByProps({testID: 'dashboard-trend-plot'}).find(node => typeof node.props.onLayout === 'function');
  await act(async () => { plot?.props.onLayout({nativeEvent: {layout: {width: 240}}}); });
  const plottedPoints = screen.root.findAllByType(Circle).filter(node => node.props.testID === 'dashboard-trend-point');
  expect(plottedPoints).toHaveLength(3);
  expect(plottedPoints[0].props.cy).toBeGreaterThan(plottedPoints[2].props.cy);
  const segments = screen.root.findAllByType(Path).filter(node => node.props.testID === 'dashboard-trend-segment');
  expect(segments).toHaveLength(1);
  expect(segments[0].props.strokeDasharray).toBe('5 4');
  expect(hasText('Gaps indicate missing records. Open points show partial days.')).toBe(true);
  await pressTestId('dashboard-reading-2026-06-12');
  expect(hasText('Confirmed zero')).toBe(true);
  await pressTestId('dashboard-reading-2026-06-13');
  expect(hasText('No tracking record')).toBe(true);
  await pressTestId('dashboard-period-Day');
  expect(hasText('Completed app use · Today by hour')).toBe(true);
  expect(screen.root.findAllByType(Rect).some(node => node.props.testID === 'dashboard-trend-bar')).toBe(true);
  await pressTestId('dashboard-reading-2');
  const tooltip = screen.root.findAllByProps({testID: 'dashboard-reading-tooltip'}).at(-1)!;
  expect(tooltip.findAllByType(Text).map(node => node.props.children)).toContain('1m');
  await pressTestId('dashboard-reading-6');
  expect(hasText('Hour not yet measured')).toBe(true);
  await pressTestId('dashboard-period-Month');
  expect(hasText('Completed app use · Last 30 days')).toBe(true);
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(1);
  await act(async () => { manualRefresh(); });
  expect(hasText('Completed app use · Last 30 days')).toBe(true);
  native.hasUsageAccess.mockResolvedValue(false);
  await act(async () => { DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'); });
  expect(hasText('Completed app use · Last 30 days')).toBe(false);
  native.hasUsageAccess.mockResolvedValue(true);
  await act(async () => { DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'); });
  expect(hasText('Completed app use · Last 30 days')).toBe(true);
});

test('uses separate info and navigation controls and explains the configured rules', async () => {
  await act(async () => { screen = create(tree()); });
  await pressLabel('About Quick App Reopens');
  expect(hasText('How we measure it')).toBe(true);
  expect(screen.root.findAllByType(Text).some(node =>
    typeof node.props.children === 'string' && node.props.children.includes('within 5 minutes'))).toBe(true);
  expect(hasText('What to keep in mind')).toBe(true);
  expect(mockNavigate).not.toHaveBeenCalled();
  await pressLabel('Close explanation');
  await pressLabel('Quick App Reopens, unavailable, Insufficient evidence');
  expect(mockNavigate).toHaveBeenCalledWith('BehaviourIntelligence', {scope: 'overall', section: 'reopening'});
  await pressLabel('App Visits, 1, Completed visits');
  expect(mockNavigate).toHaveBeenCalledWith('Usage', {period: 'Today', appFeature: 'visits'});
  await pressLabel('Night-time Usage, 1m, 10 PM–6 AM');
  expect(mockNavigate).toHaveBeenCalledWith('Usage', {period: 'Today', appFeature: 'night'});
});

test('uses two metric columns on a narrow phone and reflows on a wide screen', async () => {
  const originalWindow = Dimensions.get('window');
  const originalScreen = Dimensions.get('screen');
  const resize = (width: number) => Dimensions.set({
    window: {...originalWindow, width, fontScale: 1},
    screen: {...originalScreen, width},
  });
  const metricRows = () => screen.root.findAllByProps({testID: 'dashboard-metric-grid'}).at(-1)!.children.length;
  try {
    resize(320);
    await act(async () => { screen = create(tree()); });
    expect(metricRows()).toBe(2);
    await act(async () => { resize(760); });
    expect(metricRows()).toBe(1);
  } finally {
    await act(async () => { Dimensions.set({window: originalWindow, screen: originalScreen}); });
  }
});

test('the compact insights panel opens the shared Personal Insights screen', async () => {
  await act(async () => { screen = create(tree()); });
  expect(hasText('More recorded activity is needed for a personal insight.')).toBe(true);
  await pressLabel('View All Insights');
  expect(mockNavigate).toHaveBeenCalledWith('BehaviourIntelligence', {
    scope: 'overall', period: 'week', openSummary: true,
  });
});

test('history and permission revisions remove already rendered recommendation cards', async () => {
  const lengthy = (from: string, to: string) => {
    const recorded = snapshot(from, to, 'Reader');
    const [visit] = recorded.sessions;
    visit.startTimestamp = visit.endTimestamp - 65 * 60_000;
    visit.durationMs = 65 * 60_000;
    return recorded;
  };
  native.getUsageRangeSnapshot.mockImplementation(lengthy);
  await act(async () => { screen = create(tree()); });
  expect(screen.root.findAllByType(RecommendationCard).length).toBeGreaterThan(0);

  native.getUsageRangeSnapshot.mockImplementationOnce((from, to) => snapshot(from, to));
  await act(async () => { DeviceEventEmitter.emit('CognitiveGuardUsageHistoryChanged'); });
  expect(screen.root.findAllByType(RecommendationCard)).toHaveLength(0);
  await act(async () => { manualRefresh(); });
  expect(screen.root.findAllByType(RecommendationCard).length).toBeGreaterThan(0);

  native.hasUsageAccess.mockResolvedValue(false);
  await act(async () => { DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'); });
  expect(screen.root.findAllByType(RecommendationCard)).toHaveLength(0);
  native.hasUsageAccess.mockResolvedValue(true);
  native.getUsageRangeSnapshot.mockImplementation((from, to) => snapshot(from, to));
  await act(async () => { DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'); });
  expect(screen.root.findAllByType(RecommendationCard)).toHaveLength(0);
});
