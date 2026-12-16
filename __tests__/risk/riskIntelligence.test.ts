import { NativeModules } from 'react-native';
import { createRiskIntelligenceService } from '../../src/services/risk/riskIntelligenceService';
import { defaultRiskConfig } from '../../src/services/risk/riskConfig';
import { deleteLocalUsageHistory } from '../../src/services/usage/usageHistoryControlService';
import { invalidateUsageSnapshots } from '../../src/services/usage/usageRangeService';
import {
  day,
  eligibleRawFixture,
  minute,
  now,
  rawFixture,
  today,
} from '../../test-support/riskFixtures';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: {
    UsageStatsModule: {
      getUsageRangeSnapshot: jest.fn(),
      deleteLocalUsageHistory: jest.fn(),
    },
    DigitalReportModule: { authorise: jest.fn(), recheck: jest.fn() },
  },
}));
const native = NativeModules.UsageStatsModule;
const permit = NativeModules.DigitalReportModule;

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(now);
  jest.resetAllMocks();
  invalidateUsageSnapshots();
  native.getUsageRangeSnapshot.mockImplementation(async () => rawFixture());
  permit.authorise.mockResolvedValue('30');
  permit.recheck.mockResolvedValue(undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('reads both ranges once and revalidates the native permit before publishing', async () => {
  const result = await createRiskIntelligenceService({
    period: 'week',
  }).assess();
  expect(result).toMatchObject({
    status: 'no-observed-activity',
    authorisation: { permissionGeneration: '30' },
  });
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(1);
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledWith(
    day(-13),
    today,
    true,
  );
  expect(permit.recheck).toHaveBeenCalledWith('30');
});

test('authorises each selected period and evaluates its own rolling local dates', async () => {
  const service = createRiskIntelligenceService({ period: 'today' });
  native.getUsageRangeSnapshot.mockResolvedValueOnce(rawFixture('today'));
  const current = await service.assess();
  expect(current).toMatchObject({
    status: 'descriptive',
    effectivePeriod: { startDate: today, endDate: today, dates: [] },
  });
  expect(native.getUsageRangeSnapshot).toHaveBeenLastCalledWith(
    today,
    today,
    true,
  );

  for (const [period, earlierStart, startDate, completed] of [
    ['week', -13, -6, 6],
    ['month', -59, -29, 29],
  ] as const) {
    native.getUsageRangeSnapshot.mockResolvedValueOnce(
      eligibleRawFixture(period),
    );
    service.setRequest({ period, target: { durationMs: 60 * minute } });
    const result = await service.assess();
    expect(native.getUsageRangeSnapshot).toHaveBeenLastCalledWith(
      day(earlierStart),
      today,
      true,
    );
    expect(result).toMatchObject({
      status: 'available',
      overall: { score: expect.any(Number) },
      effectivePeriod: {
        startDate: day(startDate),
        endDate: today,
        dates: Array.from({ length: completed }, (_, index) =>
          day(startDate + index),
        ),
      },
    });
  }
  expect(permit.authorise).toHaveBeenCalledTimes(3);
  expect(permit.recheck).toHaveBeenCalledTimes(3);
});

function holdRecheck() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  let reached!: () => void;
  const started = new Promise<void>(finish => {
    reached = finish;
  });
  permit.recheck.mockImplementationOnce(() => {
    reached();
    return new Promise<void>((finish, fail) => {
      resolve = finish;
      reject = fail;
    });
  });
  return {
    started,
    resolve: () => resolve(),
    reject: (error: unknown) => reject(error),
  };
}

test('discard protected results when access is revoked before publication', async () => {
  const check = holdRecheck();
  const assessment = createRiskIntelligenceService({ period: 'week' }).assess();
  await check.started;
  check.reject({ code: 'USAGE_ACCESS_REQUIRED' });
  await expect(assessment).resolves.toEqual({
    status: 'unavailable',
    period: 'week',
    reasons: ['PERMISSION_UNAVAILABLE'],
  });
});

test('discard protected results after local history deletion', async () => {
  const check = holdRecheck();
  const assessment = createRiskIntelligenceService({ period: 'week' }).assess();
  await check.started;
  native.deleteLocalUsageHistory.mockResolvedValue({
    importChoice: 'from-now',
    collectionStartMs: now,
  });
  await deleteLocalUsageHistory();
  check.resolve();
  await expect(assessment).resolves.toEqual({
    status: 'stale',
    period: 'week',
    reasons: ['STALE_ASSESSMENT'],
  });
});

test.each([
  { period: 'month' } as const,
  { period: 'week', target: { durationMs: 60 * minute } } as const,
  {
    period: 'week',
    config: { ...defaultRiskConfig, version: 'test-model' },
  } as const,
])('discards a pending result after the request changes to %j', async next => {
  const service = createRiskIntelligenceService({ period: 'week' });
  const check = holdRecheck();
  const result = service.assess();
  await check.started;
  service.setRequest(next);
  check.resolve();
  await expect(result).resolves.toMatchObject({ status: 'stale' });
});

test('rejects a queued result after the local date changes', async () => {
  const check = holdRecheck();
  const assessment = createRiskIntelligenceService({ period: 'week' }).assess();
  await check.started;
  jest.setSystemTime(now + 24 * 60 * minute);
  check.resolve();
  await expect(assessment).resolves.toMatchObject({ status: 'stale' });
});

test('rejects a queued result when the time zone changes on the same local date', async () => {
  const check = holdRecheck();
  const assessment = createRiskIntelligenceService({ period: 'week' }).assess();
  await check.started;
  const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
  const alternateZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Colombo'
      ? 'UTC'
      : 'Asia/Colombo';
  jest
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...resolvedOptions.call(this), timeZone: alternateZone };
    });
  check.resolve();
  await expect(assessment).resolves.toMatchObject({ status: 'stale' });
});

test('rejects mismatched Android local context and malformed records', async () => {
  const service = createRiskIntelligenceService({ period: 'week' });
  native.getUsageRangeSnapshot.mockResolvedValueOnce({
    ...rawFixture(),
    localDate: day(-1),
  });
  await expect(service.assess()).resolves.toMatchObject({ status: 'stale' });
  native.getUsageRangeSnapshot.mockResolvedValueOnce({
    ...rawFixture(),
    sessions: [{}],
  });
  await expect(service.assess()).resolves.toMatchObject({
    status: 'unavailable',
    reasons: ['INVALID_EVIDENCE'],
  });
});
