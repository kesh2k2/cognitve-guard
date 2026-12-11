import {NativeModules, Platform} from 'react-native';
import {getTodayUsage, getTodayUsageSnapshot} from '../../src/services/usage/usageService';

jest.mock('react-native', () => ({
  Platform: {OS: 'android'},
  NativeModules: {
    UsageStatsModule: {
      getTodayUsage: jest.fn(),
      getTodayUsageSnapshot: jest.fn(),
    },
  },
}));

const native = NativeModules.UsageStatsModule;
const empty = {
  apps: [],
  appAttributedMs: 0,
  elapsedActiveMs: 0,
  hasOverlap: false,
};

beforeEach(() => {
  jest.resetAllMocks();
});

test.each(['observed', 'partial', 'unavailable'])('distinguishes an empty %s snapshot', async coverage => {
  native.getTodayUsageSnapshot.mockResolvedValue({...empty, coverage});
  await expect(getTodayUsageSnapshot()).resolves.toEqual({...empty, status: coverage});
});

test('preserves separate attributed, elapsed, completed and provisional durations', async () => {
  const row = {
    packageName: 'com.example',
    appName: ' Example ',
    firstTimeStamp: 1_000,
    lastTimeStamp: 6_000,
    totalTimeInForeground: 5_000,
    completedMs: 3_000,
    provisionalMs: 2_000,
  };
  const overlappingRow = {
    packageName: 'com.overlap',
    firstTimeStamp: 1_000,
    lastTimeStamp: 2_000,
    totalTimeInForeground: 1_000,
    completedMs: 1_000,
    provisionalMs: 0,
  };
  native.getTodayUsageSnapshot.mockResolvedValue({
    coverage: 'partial',
    apps: [row, overlappingRow],
    appAttributedMs: 6_000,
    elapsedActiveMs: 5_000,
    hasOverlap: true,
  });
  await expect(getTodayUsageSnapshot()).resolves.toEqual({
    status: 'partial',
    apps: [{...row, appName: 'Example'}, overlappingRow],
    appAttributedMs: 6_000,
    elapsedActiveMs: 5_000,
    hasOverlap: true,
  });
});

test.each([
  ['USAGE_ACCESS_REQUIRED', 'permission-denied'],
  ['USAGE_ACCESS_REVOKED', 'permission-revoked'],
  ['USAGE_DATA_ERROR', 'error'],
])('preserves native failure %s', async (code, status) => {
  native.getTodayUsageSnapshot.mockRejectedValue({code});
  await expect(getTodayUsageSnapshot()).resolves.toEqual({status});
});

test('a malformed bridge result is an error', async () => {
  native.getTodayUsageSnapshot.mockResolvedValue({coverage: 'observed', apps: []});
  await expect(getTodayUsageSnapshot()).resolves.toEqual({status: 'error'});
});

test('invalid usage rows cannot turn into an observed zero', async () => {
  native.getTodayUsageSnapshot.mockResolvedValue({
    ...empty,
    coverage: 'observed',
    apps: [{packageName: 'com.invalid', totalTimeInForeground: -1}],
  });
  await expect(getTodayUsageSnapshot()).resolves.toEqual({status: 'error'});
});

test('the array API still works for older callers', async () => {
  const row = {
    packageName: 'com.example',
    firstTimeStamp: 1_000,
    lastTimeStamp: 6_000,
    totalTimeInForeground: 5_000,
  };
  native.getTodayUsage.mockResolvedValue([row]);
  await expect(getTodayUsage()).resolves.toEqual([row]);
  expect(native.getTodayUsageSnapshot).not.toHaveBeenCalled();
});

test('unsupported platforms report unavailable without querying native usage', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  try {
    await expect(getTodayUsageSnapshot()).resolves.toEqual({...empty, status: 'unavailable'});
    expect(native.getTodayUsageSnapshot).not.toHaveBeenCalled();
  } finally {
    platform.restore();
  }
});

test('an older native bridge uses a permission-checked attributed estimate', async () => {
  const snapshotMethod = native.getTodayUsageSnapshot;
  native.getTodayUsageSnapshot = undefined;
  native.hasUsageAccess = jest.fn().mockResolvedValue(true);
  native.getTodayUsage.mockResolvedValue([{
    packageName: 'com.example', firstTimeStamp: 1_000, lastTimeStamp: 3_000, totalTimeInForeground: 2_000,
  }]);
  try {
    await expect(getTodayUsageSnapshot()).resolves.toMatchObject({
      status: 'partial', source: 'legacy-live-estimate', appAttributedMs: 2_000, elapsedActiveMs: null,
    });
    expect(native.hasUsageAccess).toHaveBeenCalledTimes(2);
    native.hasUsageAccess.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(getTodayUsageSnapshot()).resolves.toEqual({status: 'permission-revoked'});
  } finally {
    native.getTodayUsageSnapshot = snapshotMethod;
    delete native.hasUsageAccess;
  }
});

test('polling asks Android to omit known icon payloads and restores the cached icons', async () => {
  const app = {
    packageName: 'com.example',
    totalTimeInForeground: 2_000, firstTimeStamp: 1_000, lastTimeStamp: 3_000,
    completedMs: 2_000, provisionalMs: 0,
  };
  const cached = new Map([[app.packageName, 'data:image/png;base64,fixture']]);
  native.getTodayUsageSnapshotWithKnownIcons = jest.fn().mockResolvedValue({
    coverage: 'observed', apps: [app], elapsedActiveMs: 2_000, appAttributedMs: 2_000, hasOverlap: false,
  });
  try {
    await expect(getTodayUsageSnapshot(cached)).resolves.toMatchObject({
      apps: [{...app, appIcon: cached.get(app.packageName)}],
    });
    expect(native.getTodayUsageSnapshotWithKnownIcons).toHaveBeenCalledWith([app.packageName]);
    expect(native.getTodayUsageSnapshot).not.toHaveBeenCalled();
    await getTodayUsageSnapshot();
    expect(native.getTodayUsageSnapshotWithKnownIcons).toHaveBeenLastCalledWith([]);
  } finally {
    delete native.getTodayUsageSnapshotWithKnownIcons;
  }
});
