import React from 'react';
import {
  AppState,
  DeviceEventEmitter,
  Modal,
  NativeModules,
  Platform,
  Text,
  TextInput,
} from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import SwitchingScreen from '../../src/screens/switching/SwitchingScreen';
import { formatLocalDate } from '../../src/services/usage/usageHistoryService';
import { PermissionProvider } from '../../src/services/permissions/PermissionProvider';
import {
  invalidateUsageSnapshots,
  type UsageRangeSnapshot,
} from '../../src/services/usage/usageRangeService';
import { readConnectedAppMetadata } from '../../src/services/usage/usageMetadata';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) => {
    const { useEffect } = jest.requireActual<typeof React>('react');
    useEffect(effect, [effect]);
  },
}));

const now = new Date(2026, 6, 20, 12).getTime();
const native = {
  hasUsageAccess: jest.fn(),
  getUsageRangeSnapshot: jest.fn(),
  getUsageAppMetadata: jest.fn(),
};
const previousUsage = NativeModules.UsageStatsModule;
const previousAccessibility = NativeModules.AccessibilityModule;
const previousOverlay = NativeModules.OverlayModule;
const previousAppState = AppState.currentState;
let screen: ReactTestRenderer | undefined;

function snapshot(
  from: string,
  to: string,
  prefix = 'app',
): UsageRangeSnapshot {
  const currentDay = new Date(`${to}T02:00:00`).getTime();
  const visits = (names: string[], epoch: number) =>
    names.map((name, index) => {
      const startTimestamp =
        epoch + (index < 3 ? index * 20_000 : 40_000 + (index - 2) * 60_000);
      return {
        packageName: `${prefix}.${name}`,
        usageDate: formatLocalDate(new Date(startTimestamp)),
        startTimestamp,
        endTimestamp: startTimestamp + 15_000,
        durationMs: 15_000,
      };
    });
  const start = new Date(`${from}T00:00:00`).getTime();
  const previousDay = new Date(2026, 6, 19, 2).getTime();
  const sessions = [
    ...(start <= previousDay ? visits(['historic', 'alpha'], previousDay) : []),
    ...visits(
      ['alpha', 'beta', 'alpha', 'gamma', 'delta', 'epsilon', 'zeta'],
      currentDay,
    ),
  ];
  return {
    startDate: from,
    endDate: to,
    localDate: to,
    timeZoneId: 'test',
    snapshotAtMs: now,
    rangeStartMs: start,
    rangeEndMs: now,
    collectionStartMs: 0,
    comparisonThroughMs: now,
    provisional: null,
    observed: [{ startMs: start, endMs: now }],
    sessions,
    records: [],
  };
}

const display = (id: string) =>
  id.endsWith('.alpha') || id.endsWith('.zeta')
    ? 'Shared Name'
    : id.split('.').at(-1)!;

async function mount() {
  await act(async () => {
    screen = create(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 360, height: 640 },
          insets: { top: 24, left: 0, right: 0, bottom: 12 },
        }}
      >
        <PermissionProvider>
          <SwitchingScreen
            route={{
              key: 'map',
              name: 'AppSwitchingPatterns',
              params: { period: 'today' },
            }}
            navigation={
              { goBack: jest.fn() } as unknown as React.ComponentProps<
                typeof SwitchingScreen
              >['navigation']
            }
          />
        </PermissionProvider>
      </SafeAreaProvider>,
    );
  });
}

function canvas() {
  return screen!.root.find(node =>
    Boolean(node.props.memory && node.props.layout && node.props.subset),
  );
}

function hasText(value: string) {
  return screen!.root
    .findAllByType(Text)
    .some(node =>
      React.Children.toArray(node.props.children).join('').includes(value),
    );
}

async function press(label: string) {
  const button = screen!.root
    .findAll(node => typeof node.props.onPress === 'function')
    .find(
      node =>
        node.props.accessibilityLabel === label ||
        node.props.label === label ||
        node.props.testID === label ||
        node.findAllByType(Text).some(value => value.props.children === label),
    );
  if (!button) throw new Error(`Missing button ${label}`);
  expect(button.props.disabled).not.toBe(true);
  await act(async () => {
    button.props.onPress();
  });
}

async function write(label: string, value: string) {
  await act(async () => {
    screen!.root
      .findAllByType(TextInput)
      .find(input => input.props.accessibilityLabel === label)!
      .props.onChangeText(value);
  });
}

beforeEach(() => {
  jest
    .useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
    .setSystemTime(now);
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  NativeModules.UsageStatsModule = native;
  NativeModules.AccessibilityModule = {
    hasAccessibilityPermission: jest.fn().mockResolvedValue(false),
  };
  NativeModules.OverlayModule = {
    hasOverlayPermission: jest.fn().mockResolvedValue(false),
  };
  native.hasUsageAccess.mockReset().mockResolvedValue(true);
  native.getUsageRangeSnapshot
    .mockReset()
    .mockImplementation((from, to) => snapshot(from, to));
  native.getUsageAppMetadata
    .mockReset()
    .mockImplementation(async (ids: string[]) =>
      ids.map(id => ({ packageName: id, appName: display(id), appIcon: null })),
    );
});

afterEach(async () => {
  await act(async () => {
    screen?.unmount();
  });
  screen = undefined;
  AppState.currentState = previousAppState;
  NativeModules.UsageStatsModule = previousUsage;
  NativeModules.AccessibilityModule = previousAccessibility;
  NativeModules.OverlayModule = previousOverlay;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('switches modes and searches every package, applies measured filters, and highlights a low-frequency list pair', async () => {
  await mount();
  expect(hasText('Most Frequent App Pairs')).toBe(true);
  expect(hasText('Complete Connections List')).toBe(false);
  await press('All Connections');
  expect(hasText('Complete graph · 6 apps · 5 pairs · 6 app switches')).toBe(
    true,
  );
  await write('Search Apps', 'sHaReD');
  expect(hasText('app.alpha')).toBe(true);
  expect(hasText('app.zeta')).toBe(true);
  await press('Shared Name, app.zeta');
  expect(hasText('1 incoming · 0 outgoing')).toBe(true);
  await press('Focus on App');
  expect(hasText('Map and list · 2 apps · 1 pair · 1 app switch')).toBe(true);
  await press('Show All Apps');
  await press('Connection Filters');
  await press('Outgoing');
  expect(hasText('No recorded pairs match this view.')).toBe(true);
  await press('Incoming');
  expect(hasText('1 incoming switch')).toBe(true);
  await press('Quick Switches');
  expect(hasText('2 quick switches')).toBe(true);
  await write('Minimum quick switches per pair', '3');
  expect(hasText('No recorded pairs match this view.')).toBe(true);
  await write('Search Apps', 'delta');
  await press('delta, app.delta');
  expect(hasText('Filters cleared to show this app')).toBe(true);
  await press('Sort by App Name');
  await press('complete-pair-["app.epsilon","app.zeta"]');
  expect(hasText('Selected Pair')).toBe(true);
  expect(hasText('Recorded Switch History')).toBe(true);
  expect(canvas().props.selection).toEqual({
    kind: 'pair',
    id: '["app.epsilon","app.zeta"]',
  });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(1);
  await press('Top Connections');
  expect(hasText('Most Frequent App Pairs')).toBe(true);
});

test('retains app selection across periods when the package remains eligible and clears a historical-only selection', async () => {
  await mount();
  await press('All Connections');
  await write('Search Apps', 'shared');
  await press('Shared Name, app.alpha');
  await press('Switching period Week');
  expect(canvas().props.selection).toEqual({
    kind: 'app',
    id: 'app.alpha',
  });
  await write('Search Apps', 'historic');
  await press('historic, app.historic');
  expect(hasText('Selected app')).toBe(true);
  await press('Switching period Month');
  expect(canvas().props.selection.id).toBe('app.historic');
  await press('Switching period Today');
  expect(canvas().props.selection).toBeNull();
  expect(native.getUsageRangeSnapshot.mock.calls.map(([from]) => from)).toEqual(
    ['2026-07-20', '2026-07-14', '2026-06-21', '2026-07-20'],
  );
});

test('shares camera and selected app with the full-screen view and handles Android back without a range read', async () => {
  await mount();
  await press('All Connections');
  const measure = async () => {
    const view = screen!.root
      .findAllByProps({ testID: 'all-connections-canvas' })
      .find(node => node.props.onLayout)!;
    await act(async () => {
      view.props.onLayout({
        nativeEvent: { layout: { width: 300, height: 250 } },
      });
    });
  };
  await measure();
  const memory = canvas().props.memory;
  expect(memory.current.camera).toBeUndefined();
  await press('Zoom in');
  const zoomed = memory.current.camera;
  expect(zoomed.scale).toBeGreaterThan(0);
  const layer = screen!.root
    .findAllByProps({ testID: 'all-connections-gestures' })
    .find(node => node.props.onResponderGrant)!;
  const event = (x: number, y: number, other?: number) => ({
    nativeEvent: {
      pageX: x,
      pageY: y,
      locationX: x,
      locationY: y,
      touches: [
        { pageX: x, pageY: y },
        ...(other === undefined ? [] : [{ pageX: other, pageY: y }]),
      ],
    },
  });
  await act(async () => {
    layer.props.onResponderGrant(event(100, 120));
    layer.props.onResponderStart(event(100, 120, 150));
    layer.props.onResponderMove(event(75, 135, 190));
    layer.props.onResponderRelease(event(75, 135, 190));
  });
  expect(memory.current.camera.scale).toBeGreaterThan(zoomed.scale);
  expect(canvas().props.selection).toBeNull();
  await press('Fit Map');
  const fitted = memory.current.camera;
  await press('Open Full-Screen Map');
  await measure();
  expect(screen!.root.findByType(Modal).props.visible).toBe(true);
  expect(hasText('Today · 2026-07-20 to 2026-07-20')).toBe(true);
  expect(canvas().props.memory.current.camera).toEqual(fitted);
  await write('Search Apps', 'shared');
  await press('Shared Name, app.alpha');
  await act(async () => {
    screen!.root.findByType(Modal).props.onRequestClose();
  });
  expect(screen!.root.findAllByType(Modal)).toHaveLength(0);
  expect(canvas().props.selection.id).toBe('app.alpha');
  await measure();
  await press('Reset View');
  expect(memory.current.camera).toBeUndefined();
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(1);
});

test('invalidates an open modal on history change or access loss and ignores late protected responses', async () => {
  await mount();
  await press('All Connections');
  await press('Open Full-Screen Map');
  await act(async () => {
    invalidateUsageSnapshots();
  });
  expect(screen!.root.findAllByType(Modal)).toHaveLength(0);
  expect(hasText('Shared Name')).toBe(false);

  await act(async () => {
    DeviceEventEmitter.emit('CognitiveGuardUsageHistoryChanged');
  });
  await press('Open Full-Screen Map');
  let finish!: () => void;
  native.getUsageRangeSnapshot.mockImplementationOnce(
    (from, to) =>
      new Promise(resolve => {
        finish = () => resolve(snapshot(from, to, 'stale'));
      }),
  );
  await act(async () => {
    jest.advanceTimersByTime(30_000);
  });
  native.hasUsageAccess.mockResolvedValue(false);
  await act(async () => {
    DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged');
  });
  expect(screen!.root.findAllByType(Modal)).toHaveLength(0);
  expect(hasText('Usage Access required')).toBe(true);
  await act(async () => {
    finish();
  });
  expect(hasText('Shared Name')).toBe(false);
  native.hasUsageAccess.mockResolvedValue(true);
  native.getUsageRangeSnapshot.mockImplementation((from, to) =>
    snapshot(from, to, 'restored'),
  );
  await act(async () => {
    DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged');
  });
  await write('Search Apps', 'shared');
  expect(hasText('restored.alpha')).toBe(true);
  expect(hasText('stale.alpha')).toBe(false);
});

test('batches metadata across the native limit and discards a generation invalidated during a batch', async () => {
  invalidateUsageSnapshots();
  const ids = Array.from({ length: 100 }, (_, index) => `fixture.${index}`);
  const metadata = await readConnectedAppMetadata(ids);
  expect(
    native.getUsageAppMetadata.mock.calls.map(([batch]) => batch.length),
  ).toEqual([32, 32, 32, 4]);
  expect([...metadata.keys()]).toEqual(ids);
  invalidateUsageSnapshots();
  native.getUsageAppMetadata.mockImplementationOnce(async () => {
    invalidateUsageSnapshots();
    return [];
  });
  await expect(readConnectedAppMetadata(ids)).rejects.toThrow();
  expect(native.getUsageAppMetadata).toHaveBeenCalledTimes(5);
});
