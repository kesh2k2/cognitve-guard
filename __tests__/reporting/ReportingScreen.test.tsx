import React from 'react';
import {
  AppState,
  DeviceEventEmitter,
  NativeModules,
  Platform,
  Switch,
  Text,
  TextInput,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { fixtureNow, reportFixture } from '../../scripts/reportFixture';
import ReportingScreen from '../../src/screens/reporting/ReportingScreen';
import { PermissionProvider } from '../../src/services/permissions/PermissionProvider';
import { PreferencesProvider } from '../../src/services/preferences/PreferencesProvider';
import { invalidateUsageSnapshots } from '../../src/services/usage/usageRangeService';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof React>('react').useEffect(effect, [effect]),
}));

const usage = {
  hasUsageAccess: jest.fn(),
  getUsageRangeSnapshot: jest.fn(),
  getUsageAppMetadata: jest.fn(),
};
const report = {
  authorise: jest.fn().mockResolvedValue('0'),
  recheck: jest.fn().mockResolvedValue(true),
  getTheme: jest.fn(),
  saveTheme: jest.fn(),
  getAppAnonymisation: jest.fn(),
  saveAppAnonymisation: jest.fn(),
  generate: jest.fn(),
  cancel: jest.fn(),
  discard: jest.fn(),
  savePdf: jest.fn(),
  sharePdf: jest.fn(),
  openPdf: jest.fn(),
};
const appearance = {
  getLocalPreferences: jest.fn(),
  saveAppearance: jest.fn(),
  hasNotificationPermission: jest.fn().mockResolvedValue(false),
};
const modules = {
  UsageStatsModule: usage,
  AppSettingsModule: appearance,
  DigitalReportModule: report,
  AccessibilityModule: {
    hasAccessibilityPermission: jest.fn().mockResolvedValue(false),
  },
  OverlayModule: { hasOverlayPermission: jest.fn().mockResolvedValue(false) },
};
const previous = Object.fromEntries(
  Object.keys(modules).map(key => [key, NativeModules[key]]),
);
const originalState = AppState.currentState;
let tree: ReactTestRenderer;

const hasText = (value: string) =>
  tree.root
    .findAllByType(Text)
    .some(node =>
      React.Children.toArray(node.props.children).join('').includes(value),
    );
const action = (label: string) =>
  tree.root
    .findAllByProps({ accessibilityLabel: label })
    .find(item => item.props.onPress);
async function press(label: string) {
  const button = action(label);
  if (!button) throw new Error(`Missing action ${label}`);
  expect(button.props.disabled).not.toBe(true);
  await act(async () => {
    button.props.onPress();
  });
}
async function change(label: string, value: string | boolean) {
  await act(async () => {
    if (typeof value === 'boolean') {
      tree.root
        .findAllByType(Switch)
        .find(node => node.props.accessibilityLabel === label)!
        .props.onValueChange(value);
    } else {
      tree.root
        .findAllByType(TextInput)
        .find(node => node.props.accessibilityLabel === label)!
        .props.onChangeText(value);
    }
  });
}
async function mount() {
  await act(async () => {
    tree = create(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 350, height: 640 },
          insets: { top: 15, left: 0, right: 0, bottom: 15 },
        }}
      >
        <PreferencesProvider>
          <PermissionProvider>
            <ReportingScreen
              route={{
                key: 'reports',
                name: 'DigitalReports',
                params: undefined,
              }}
              navigation={
                { goBack: jest.fn() } as unknown as React.ComponentProps<
                  typeof ReportingScreen
                >['navigation']
              }
            />
          </PermissionProvider>
        </PreferencesProvider>
      </SafeAreaProvider>,
    );
  });
}
async function prepare() {
  await press('Last 7 dates');
  await press('Prepare Preview');
  expect(hasText('Frozen snapshot')).toBe(true);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers().setSystemTime(fixtureNow);
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  Object.assign(NativeModules, modules);
  usage.hasUsageAccess.mockResolvedValue(true);
  usage.getUsageRangeSnapshot.mockImplementation(() =>
    Promise.resolve(reportFixture()),
  );
  usage.getUsageAppMetadata.mockResolvedValue([]);
  appearance.getLocalPreferences.mockResolvedValue({
    displayName: 'Private Profile',
    dashboardTheme: 'ocean',
    usageTheme: 'pastel',
  });
  report.getTheme.mockResolvedValue('amber');
  report.getAppAnonymisation.mockResolvedValue(false);
  report.saveAppAnonymisation.mockImplementation(async value => value);
  report.saveTheme.mockImplementation(async value => value);
  report.generate.mockResolvedValue({
    id: 'case-file',
    pages: 2,
    bytes: 2500,
    durationMs: 50,
  });
  report.openPdf.mockResolvedValue('opened');
  report.sharePdf.mockResolvedValue('opened');
  report.savePdf.mockResolvedValue('cancelled');
});
afterEach(async () => {
  await act(async () => {
    tree?.unmount();
  });
  Object.assign(NativeModules, previous);
  AppState.currentState = originalState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('preview, privacy, theme and exports share one authorised snapshot', async () => {
  await mount();
  expect(action('Golden Amber')?.props.accessibilityState.selected).toBe(true);
  await press('Detailed Digital Behaviour Report');
  await change('Anonymise application names', true);
  expect(report.saveAppAnonymisation).toHaveBeenCalledWith(true);
  await prepare();
  await press('Generate PDF');
  const first = JSON.parse(report.generate.mock.calls[0][0]);
  expect(first.title).toBe('Detailed Digital Behaviour Report');
  expect(first.theme.id).toBe('amber');
  expect(first.profileName).toBeUndefined();
  expect(report.generate.mock.calls[0][0]).not.toMatch(
    /Private App|Private Reader|synthetic\.secret/,
  );
  await press('Save PDF');
  expect(hasText('Save cancelled.')).toBe(true);
  await press('Open PDF');
  await press('Share PDF');
  expect(report.savePdf).toHaveBeenCalledWith('case-file');
  expect(report.openPdf).toHaveBeenCalledWith('case-file');
  expect(report.sharePdf).toHaveBeenCalledWith('case-file');
  await press('Black & White');
  expect(report.discard).toHaveBeenCalledWith('case-file');
  expect(action('Save PDF')?.props.disabled).toBe(true);
  expect(report.saveTheme).toHaveBeenLastCalledWith('monochrome');
  await press('Generate PDF');
  const second = JSON.parse(report.generate.mock.calls[1][0]);
  expect(second.blocks).toEqual(first.blocks);
  expect(second.theme.id).toBe('monochrome');
  await press('Reset Report Theme');
  expect(report.saveTheme).toHaveBeenLastCalledWith('emerald');
  expect(appearance.saveAppearance).not.toHaveBeenCalled();
  expect(usage.getUsageRangeSnapshot).toHaveBeenCalledTimes(1);
});

test('new reports use verified metadata and previously saved anonymisation is respected', async () => {
  usage.getUsageAppMetadata.mockImplementation(async (packages: string[]) =>
    packages.map(packageName => ({
      packageName,
      appName: packageName.endsWith('.000') ? 'Verified Reader' : null,
      appIcon: packageName.endsWith('.000')
        ? 'data:image/png;base64,iVBORw0KGgo='
        : null,
    })),
  );
  await mount();
  expect(hasText('The PDF will show actual app names')).toBe(true);
  await press('Detailed Digital Behaviour Report');
  await prepare();
  await press('Generate PDF');
  const named = JSON.parse(report.generate.mock.calls[0][0]);
  expect(named.appIdentity).toBe('named');
  expect(
    named.blocks.find((block: { kind: string }) => block.kind === 'network')
      .nodes,
  ).toContainEqual(
    expect.objectContaining({
      label: 'Verified Reader',
      icon: 'data:image/png;base64,iVBORw0KGgo=',
    }),
  );
  expect(usage.getUsageAppMetadata).toHaveBeenCalled();
  await change('Anonymise application names', true);
  expect(report.saveAppAnonymisation).toHaveBeenLastCalledWith(true);
  report.getAppAnonymisation.mockResolvedValue(true);
  await act(async () => {
    tree.unmount();
  });
  await mount();
  expect(hasText('The PDF will show anonymous app labels')).toBe(true);
  await prepare();
  await press('Generate PDF');
  expect(JSON.parse(report.generate.mock.calls.at(-1)![0]).appIdentity).toBe(
    'anonymous',
  );
  expect(report.generate.mock.calls.at(-1)![0]).not.toMatch(
    /Verified Reader|data:image|synthetic\.secret/,
  );
});

test('invalidating usage removes preview and discards a late PDF before it can be exported', async () => {
  await mount();
  await prepare();
  let complete!: (value: unknown) => void;
  report.generate.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  await press('Generate PDF');
  await act(async () => {
    invalidateUsageSnapshots();
  });
  expect(hasText('Frozen snapshot')).toBe(false);
  await act(async () => {
    complete({ id: 'stale', pages: 1, bytes: 1000 });
  });
  expect(report.discard).toHaveBeenCalledWith('stale');
  expect(action('Share PDF')?.props.disabled).toBe(true);
  usage.hasUsageAccess.mockResolvedValue(false);
  await act(async () => {
    DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged');
  });
  expect(hasText('Usage Access required')).toBe(true);
  usage.hasUsageAccess.mockResolvedValue(true);
  await act(async () => {
    DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged');
  });
  expect(action('Generate PDF')?.props.disabled).toBe(true);
});

test('checks custom dates before querying and hides PDF after section changes', async () => {
  await mount();
  await press('Custom');
  await press('Use last 14 dates');
  await change('Earlier comparison start', '2026-06-14');
  await press('Prepare Preview');
  expect(hasText('do not overlap')).toBe(true);
  expect(usage.getUsageRangeSnapshot).toHaveBeenCalledTimes(0);
  await change('Earlier comparison start', '');
  await prepare();
  await press('Generate PDF');
  await change('Recommendations', false);
  expect(action('Share PDF')?.props.disabled).toBe(true);
  await press('Generate PDF');
  expect(
    JSON.parse(report.generate.mock.calls[1][0]).blocks.some(
      (block: { title: string }) => block.title === 'General wellbeing tips',
    ),
  ).toBe(false);
});
