import {NativeModules} from 'react-native';
import {getUsageRangeSnapshot, invalidateUsageSnapshots, StaleUsageSnapshotError} from '../../src/services/usage/usageRangeService';
import type {UsageRangeSnapshot} from '../../src/services/usage/usageRangeService';
import {getUsageIntelligenceSnapshot, summarizeUsageSnapshot} from '../../src/services/usage/usageSnapshotService';
import {deleteLocalUsageHistory} from '../../src/services/usage/usageHistoryControlService';

jest.mock('react-native', () => ({
  Platform: {OS: 'android'},
  NativeModules: {UsageStatsModule: {getUsageRangeSnapshot: jest.fn(), deleteLocalUsageHistory: jest.fn()}},
}));

const native = NativeModules.UsageStatsModule.getUsageRangeSnapshot as jest.Mock;
const today = '2026-03-18';
const previous = '2026-03-17';
const start = new Date(2026, 2, 18).getTime();
const now = start + 10_000;
const query = {startDate: today, endDate: today};

function fixture(from = today): UsageRangeSnapshot {
  return {
    startDate: from, endDate: today, localDate: today, timeZoneId: 'local', snapshotAtMs: now,
    rangeStartMs: new Date(`${from}T00:00:00`).getTime(), rangeEndMs: now, collectionStartMs: start,
    comparisonThroughMs: now - 2_000, observed: [{startMs: start, endMs: now}],
    provisional: {packageName: 'a', startMs: start + 8_000, endMs: now},
    sessions: [
      {packageName: 'a', usageDate: today, startTimestamp: start, endTimestamp: start + 6_000,
        durationMs: 6_000, source: 'usage-events'},
      {packageName: 'b', usageDate: today, startTimestamp: start + 3_000, endTimestamp: start + 8_000,
        durationMs: 5_000, source: 'usage-events'},
    ],
    records: [
      {packageName: 'a', appName: 'App A', usageDate: today, totalTimeInForeground: 6_000,
        firstTimeStamp: start, lastTimeStamp: start + 6_000, source: 'usage-events'},
      {packageName: 'b', appName: null, usageDate: today, totalTimeInForeground: 5_000,
        firstTimeStamp: start + 3_000, lastTimeStamp: start + 8_000, source: 'usage-events'},
    ],
  };
}

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(now);
  native.mockReset();
  invalidateUsageSnapshots();
});
afterEach(() => jest.useRealTimers());

test('shares one timestamp and preserves attributed, elapsed, provisional and behavioural definitions', () => {
  const snapshot = summarizeUsageSnapshot(fixture(), query, now + 500);
  expect(snapshot).toMatchObject({
    status: 'available', generatedAtMs: now, freshnessMs: 500, selectedMs: 10_000, observedMs: 10_000,
    recordedUsageMs: 11_000, completedUsageMs: 11_000, provisionalUsageMs: 2_000,
    appAttributedUsageMs: 13_000, elapsedCompletedMs: 8_000, elapsedActiveMs: 10_000,
    averageDailyUsageMs: 11_000, recordedSessionCount: 2, averageSessionDurationMs: 5_500,
    longestSessionDurationMs: 6_000, behaviour: {quality: {hasOverlappingSessions: true}},
  });
  expect(snapshot.mostUsedApplications.map(app => app.packageName)).toEqual(['a', 'b']);
  expect(summarizeUsageSnapshot(fixture(), {...query, packageName: 'b'})).toMatchObject({
    completedUsageMs: 5_000, provisionalUsageMs: 0, recordedSessionCount: 1,
  });
});

test('coalesces compatible reads and invalidates a pending snapshot before replacement data is used', async () => {
  let resolve!: (data: UsageRangeSnapshot) => void;
  native.mockReturnValueOnce(new Promise<UsageRangeSnapshot>(finish => {resolve = finish;}));
  const broad = getUsageRangeSnapshot(previous, today, true);
  expect(getUsageRangeSnapshot(today, today)).toBe(broad);
  const stale = broad.then(() => null, error => error);
  invalidateUsageSnapshots();
  native.mockResolvedValueOnce(fixture());
  await expect(getUsageRangeSnapshot(today, today, true)).resolves.toMatchObject({startDate: today});
  resolve(fixture(previous));
  expect(await stale).toBeInstanceOf(StaleUsageSnapshotError);
  expect(native).toHaveBeenCalledTimes(2);
});

test('identical derived requests share the result and report missing coverage and permission explicitly', async () => {
  native.mockResolvedValueOnce({...fixture(), observed: [], sessions: [], provisional: null, records: []});
  const snapshot = getUsageIntelligenceSnapshot(query);
  expect(getUsageIntelligenceSnapshot(query)).toBe(snapshot);
  await expect(snapshot).resolves.toMatchObject({
    status: 'insufficient', permission: 'granted', recordedUsageMs: null, completedUsageMs: null,
  });
  native.mockRejectedValueOnce({code: 'USAGE_ACCESS_REVOKED'});
  await expect(getUsageIntelligenceSnapshot(query)).resolves.toMatchObject({
    status: 'unavailable', permission: 'revoked', reason: 'permission',
  });
});

test('deleting local history invalidates a queued frontend snapshot before it can reappear', async () => {
  let resolve!: (data: UsageRangeSnapshot) => void;
  native.mockReturnValueOnce(new Promise<UsageRangeSnapshot>(finish => {resolve = finish;}));
  NativeModules.UsageStatsModule.deleteLocalUsageHistory.mockResolvedValueOnce({
    importChoice: 'import', collectionStartMs: now,
  });
  const pending = getUsageIntelligenceSnapshot(query);
  await expect(deleteLocalUsageHistory()).resolves.toMatchObject({collectionStartMs: now});
  resolve(fixture());
  await expect(pending).resolves.toMatchObject({status: 'stale', reason: 'lifecycle-changed'});
  native.mockResolvedValueOnce({...fixture(), collectionStartMs: now, sessions: [], observed: [], provisional: null, records: []});
  await expect(getUsageIntelligenceSnapshot(query)).resolves.toMatchObject({status: 'insufficient', recordedUsageMs: null});
});
