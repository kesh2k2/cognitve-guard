import { NativeModules } from 'react-native';
import {
  createRiskInsightService,
  readRetrospectiveRiskScenario,
} from '../../src/services/risk/riskInsightService';
import { defaultRiskConfig } from '../../src/services/risk/riskConfig';
import { readRiskHistoryPage } from '../../src/services/risk/riskHistoryRepository';
import {
  clearRiskTarget,
  readRiskTarget,
  setRiskTarget,
} from '../../src/services/risk/riskTargetService';
import { invalidateUsageSnapshots } from '../../src/services/usage/usageRangeService';
import { deleteLocalUsageHistory } from '../../src/services/usage/usageHistoryControlService';
import {
  day,
  midnight,
  minute,
  now,
  rawFixture,
  today,
  visit,
  withDailyObservationGaps,
} from '../../test-support/riskFixtures';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  NativeModules: {
    UsageStatsModule: {
      getUsageRangeSnapshot: jest.fn(),
      saveRiskCheckpoint: jest.fn(),
      getRiskCheckpointPage: jest.fn(),
      advanceRiskCheckpointGeneration: jest.fn(),
      deleteLocalUsageHistory: jest.fn(),
    },
    DigitalReportModule: { authorise: jest.fn(), recheck: jest.fn() },
    AppSettingsModule: {
      getLocalPreferences: jest.fn(),
      getRiskDailyTarget: jest.fn(),
      setRiskDailyTarget: jest.fn(),
      clearRiskDailyTarget: jest.fn(),
    },
  },
}));

const usage = NativeModules.UsageStatsModule;
const report = NativeModules.DigitalReportModule;
const settings = NativeModules.AppSettingsModule;

test.each(['week', 'month'] as const)(
  'calculates recorded %s activity on one read and writes only the strict checkpoint',
  async period => {
    const snapshot = withDailyObservationGaps(period);
    scope = snapshot.collectionStartMs;
    usage.getUsageRangeSnapshot.mockResolvedValue(snapshot);
    await setRiskTarget({ durationMs: 60 * minute });
    const result = await createRiskInsightService({ period }).refresh();
    expect(usage.getUsageRangeSnapshot).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('available');
    if (result.status !== 'available') throw new Error('Risk view unavailable');
    expect(result.assessment.model.version).toBe('1.1');
    expect(result.assessment.overall.score).toBeCloseTo(84.450549);
    expect(result.assessment.coverageAware).toMatchObject({
      limited: true,
      range: { lower: 55, upper: 95 },
    });
    expect(result.assessment.indicators.B.score).toBeNull();
    expect(result.checkpoint?.model.version).toBe('1.0');
    expect(result.checkpoint?.score).toBeNull();
    expect(result.history?.change?.absoluteChange ?? null).toBeNull();
    expect(usage.saveRiskCheckpoint).toHaveBeenCalledTimes(1);
  },
);

test('keeps night or day indicators independently available without a shared cohort', async () => {
  await setRiskTarget({ durationMs: 60 * minute });
  const source = createRiskInsightService({ period: 'week' });
  for (const [offset, available, missing] of [
    [4, 'U', 'N'],
    [9, 'N', 'U'],
  ] as const) {
    invalidateUsageSnapshots();
    const raw = withDailyObservationGaps('week', offset);
    // Removing daytime coverage from most days can leave eligible complete nights.
    if (offset === 9) {
      raw.observed = raw.observed.map((window, index) =>
        index === 0
          ? { ...window, endMs: window.endMs - 30 * minute }
          : { ...window, startMs: window.startMs + 30 * minute },
      );
    }
    usage.getUsageRangeSnapshot.mockResolvedValue(raw);
    const result = await source.refresh();
    if (result.status !== 'available') throw new Error('Risk view unavailable');
    expect(result.assessment.overall.score).toBeNull();
    expect(result.assessment.indicators[available].score).not.toBeNull();
    expect(result.assessment.indicators[missing].score).toBeNull();
  }
});
let persistedTarget: { durationMs: number | null; revision: number };
let generation: number;
let permitted: boolean;
let rows: Map<
  string,
  {
    id: string;
    referenceDate: string;
    version: number;
    payload: string;
    createdAtMs: number;
    updatedAtMs: number;
  }
>;
let scope: number;

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(now);
  jest.resetAllMocks();
  invalidateUsageSnapshots();
  generation = 0;
  permitted = true;
  persistedTarget = { durationMs: null, revision: 0 };
  rows = new Map();
  scope = rawFixture().collectionStartMs;
  settings.getRiskDailyTarget.mockImplementation(async () => persistedTarget);
  const changeTarget = async (durationMs: number | null) => {
    if (durationMs !== persistedTarget.durationMs)
      persistedTarget = { durationMs, revision: persistedTarget.revision + 1 };
    return persistedTarget;
  };
  settings.setRiskDailyTarget.mockImplementation(changeTarget);
  settings.clearRiskDailyTarget.mockImplementation(() => changeTarget(null));
  settings.getLocalPreferences.mockResolvedValue({
    recommendationFeedback: {},
  });
  report.authorise.mockImplementation(async () => {
    if (!permitted) throw { code: 'USAGE_ACCESS_REQUIRED' };
    return 'permit';
  });
  report.recheck.mockImplementation(async () => {
    if (!permitted) throw { code: 'USAGE_ACCESS_REVOKED' };
  });
  usage.advanceRiskCheckpointGeneration.mockImplementation(async () =>
    String(++generation),
  );
  usage.getUsageRangeSnapshot.mockImplementation(
    async (startDate: string, endDate: string) => {
      const raw = rawFixture('week', [
        visit(-8, 500, 30),
        visit(-2, 500, 40),
        visit(0, 300, 100),
      ]);
      const rangeEndMs = endDate === today ? raw.rangeEndMs : midnight(day(-1));
      return {
        ...raw,
        startDate,
        endDate,
        rangeStartMs: midnight(startDate),
        rangeEndMs,
        collectionStartMs: scope,
        observed:
          scope > rangeEndMs
            ? []
            : [
                {
                  startMs: Math.max(midnight(startDate), scope),
                  endMs: rangeEndMs,
                },
              ],
        sessions: raw.sessions.filter(row => row.startTimestamp < rangeEndMs),
      };
    },
  );
  usage.saveRiskCheckpoint.mockImplementation(
    async (
      _permit: string,
      targetRevision: number,
      expected: string,
      payload: string,
    ) => {
      if (!permitted) throw { code: 'USAGE_ACCESS_REVOKED' };
      if (
        targetRevision !== persistedTarget.revision ||
        expected !== String(generation)
      )
        throw { code: 'STALE_RISK_HISTORY' };
      const row = JSON.parse(payload);
      if (row.scopeStartMs !== scope) throw { code: 'STALE_RISK_HISTORY' };
      const prev = rows.get(row.id);
      const oldTimestamp = prev ? JSON.parse(prev.payload).snapshotAtMs : -1;
      if (oldTimestamp > row.snapshotAtMs) return 'superseded';
      if (oldTimestamp === row.snapshotAtMs) return 'unchanged';
      rows.set(row.id, {
        id: row.id,
        version: row.version,
        referenceDate: row.referenceDate,
        payload,
        createdAtMs: prev?.createdAtMs ?? now,
        updatedAtMs: now,
      });
      return 'saved';
    },
  );
  usage.getRiskCheckpointPage.mockImplementation(async () => {
    if (!permitted) throw { code: 'USAGE_ACCESS_REVOKED' };
    return { rows: [...rows.values()] };
  });
  usage.deleteLocalUsageHistory.mockImplementation(async () => {
    rows.clear();
    scope = now;
    generation++;
    return { importChoice: 'from-now', collectionStartMs: now };
  });
});
afterEach(() => jest.useRealTimers());

function pauseMethod(mock: jest.Mock) {
  const original = mock.getMockImplementation()!;
  let started!: () => void;
  let release!: () => void;
  const reached = new Promise<void>(resolve => {
    started = resolve;
  });
  mock.mockImplementationOnce(async (...args: unknown[]) => {
    await new Promise<void>(resolve => {
      release = resolve;
      started();
    });
    return original(...args);
  });
  return { reached, finish: () => release() };
}

test('target persists across consumers, advances only on change and clears without a default', async () => {
  await expect(readRiskTarget()).resolves.toMatchObject({
    durationMs: null,
    revision: 0,
  });
  const target = await setRiskTarget({ durationMs: 240 * minute });
  expect(await readRiskTarget()).toEqual(target);
  expect(await setRiskTarget({ durationMs: 240 * minute })).toEqual(target);
  expect(await clearRiskTarget()).toMatchObject({
    durationMs: null,
    revision: 2,
  });
  expect(await readRiskTarget()).toMatchObject({
    durationMs: null,
    revision: 2,
  });
  await expect(setRiskTarget({ durationMs: 86_400_001 })).rejects.toThrow(
    RangeError,
  );
  await expect(setRiskTarget({ durationMs: 6.5 })).rejects.toThrow(RangeError);
  await expect(setRiskTarget({ durationMs: Infinity })).rejects.toThrow(
    RangeError,
  );
});

test('persists one checkpoint across repeated refreshes and preserves old target identity', async () => {
  const service = createRiskInsightService({ period: 'week' });
  await setRiskTarget({ durationMs: 240 * minute });
  await expect(service.refresh()).resolves.toMatchObject({
    status: 'available',
    write: 'saved',
  });
  expect(usage.getUsageRangeSnapshot).toHaveBeenCalledTimes(1);
  const firstId = [...rows.keys()][0];
  await expect(service.refresh()).resolves.toMatchObject({
    status: 'available',
    write: 'unchanged',
  });
  expect(rows.size).toBe(1);
  await setRiskTarget({ durationMs: 360 * minute });
  await expect(service.refresh()).resolves.toMatchObject({
    status: 'available',
    write: 'saved',
  });
  expect(rows.size).toBe(2);
  expect(JSON.parse(rows.get(firstId)!.payload).target.durationMs).toBe(
    240 * minute,
  );
  expect(report.recheck).toHaveBeenCalled();
});

test('Today remains descriptive and never writes a completed checkpoint', async () => {
  const result = await createRiskInsightService({ period: 'today' }).refresh();
  expect(result).toMatchObject({
    status: 'available',
    assessment: { status: 'descriptive' },
    checkpoint: null,
  });
  expect(usage.saveRiskCheckpoint).not.toHaveBeenCalled();
  expect(rows.size).toBe(0);
});

test('reads a bounded page and counts malformed stored records', async () => {
  await createRiskInsightService({ period: 'week' }).refresh();
  usage.getRiskCheckpointPage.mockResolvedValueOnce({
    rows: [...rows.values(), { version: 99 }],
  });
  const page = await readRiskHistoryPage(
    'week',
    { id: 'older', referenceDate: today },
    2,
  );
  expect(page).toMatchObject({ status: 'available', invalidRecords: 1 });
  expect(usage.getRiskCheckpointPage).toHaveBeenLastCalledWith(
    'permit',
    'week',
    today,
    'older',
    2,
  );
  await expect(
    readRiskHistoryPage('week', undefined, 61),
  ).resolves.toMatchObject({ status: 'unavailable' });
});

test('an older native checkpoint cannot be returned over a newer authoritative result', async () => {
  usage.saveRiskCheckpoint.mockResolvedValueOnce('superseded');
  await expect(
    createRiskInsightService({ period: 'week' }).refresh(),
  ).resolves.toMatchObject({ status: 'stale' });
});

test.each([
  'permission',
  'deletion',
  'target',
  'period',
  'model',
  'date',
] as const)(
  'drops a concurrent checkpoint when %s is invalidated before persistence',
  async event => {
    const service = createRiskInsightService({ period: 'week' });
    const pending = pauseMethod(usage.saveRiskCheckpoint);
    const result = service.refresh();
    await pending.reached;
    if (event === 'permission') permitted = false;
    if (event === 'deletion') await deleteLocalUsageHistory();
    if (event === 'target') await setRiskTarget({ durationMs: 240 * minute });
    if (event === 'period') service.setRequest({ period: 'today' });
    if (event === 'model')
      service.setRequest({
        period: 'week',
        config: { ...defaultRiskConfig, version: 'changed' },
      });
    if (event === 'date') {
      jest.setSystemTime(now + 86_400_000);
      usage.saveRiskCheckpoint.mockImplementation(async () => {
        throw { code: 'STALE_RISK_HISTORY' };
      });
      // The native bridge also checks the local date before committing.
      generation++;
    }
    pending.finish();
    const completed = await result;
    expect(completed).toHaveProperty('reasons');
    expect(completed).not.toHaveProperty('assessment');
    expect(rows.size).toBe(0);
  },
);

test('does not publish a protected page revoked during its read', async () => {
  await createRiskInsightService({ period: 'week' }).refresh();
  const pending = pauseMethod(usage.getRiskCheckpointPage);
  const page = readRiskHistoryPage('week');
  await pending.reached;
  permitted = false;
  pending.finish();
  await expect(page).resolves.toEqual({
    status: 'unavailable',
    period: 'week',
    reasons: ['PERMISSION_UNAVAILABLE'],
  });
});

test('does not republish or reconstruct the deleted scope', async () => {
  await createRiskInsightService({ period: 'week' }).refresh();
  await deleteLocalUsageHistory();
  await expect(readRiskHistoryPage('week')).resolves.toMatchObject({
    status: 'available',
    records: [],
  });
  await expect(
    readRetrospectiveRiskScenario('week', day(-2), { useCurrentTarget: false }),
  ).resolves.toMatchObject({
    status: 'unavailable',
    reasons: ['INCOMPATIBLE_HISTORY'],
  });
});

test('retrospective results end at the historical midnight and are never persisted', async () => {
  await setRiskTarget({ durationMs: 240 * minute });
  const scenario = await readRetrospectiveRiskScenario('week', day(-1), {
    useCurrentTarget: true,
  });
  expect(scenario).toMatchObject({
    status: 'retrospective-scenario',
    targetBasis: 'current-configuration',
    checkpoint: {
      origin: 'retrospective-scenario',
      referenceDate: day(-1),
      endDate: day(-2),
      snapshotAtMs: midnight(day(-1)),
      completedElapsedMs: 40 * minute,
    },
  });
  expect(usage.saveRiskCheckpoint).not.toHaveBeenCalled();
  const unknown = await readRetrospectiveRiskScenario('week', day(-1), {
    useCurrentTarget: false,
  });
  expect(unknown).toMatchObject({
    checkpoint: { target: { durationMs: null } },
    targetBasis: 'historical-target-unknown',
  });
});

test.each(['completed', 'provisional'] as const)(
  'rejects %s retrospective sessions spanning the historical cutoff',
  async source => {
    const session = visit(-2, 23 * 60 + 55, 10);
    const raw = rawFixture('week', source === 'completed' ? [session] : []);
    if (source === 'provisional') {
      raw.provisional = {
        packageName: session.packageName,
        startMs: session.startTimestamp,
        endMs: now,
      };
    }
    usage.getUsageRangeSnapshot.mockImplementationOnce(
      async (startDate: string, endDate: string) => ({
        ...raw,
        startDate,
        endDate,
        rangeStartMs: midnight(startDate),
      }),
    );
    await expect(
      readRetrospectiveRiskScenario('week', day(-1), {
        useCurrentTarget: true,
      }),
    ).resolves.toMatchObject({
      status: 'unavailable',
      reasons: ['INCOMPATIBLE_HISTORY'],
    });
    expect(usage.saveRiskCheckpoint).not.toHaveBeenCalled();
  },
);

test('a newer refresh supersedes an in-flight write and saves one checkpoint', async () => {
  const service = createRiskInsightService({ period: 'week' });
  const paused = pauseMethod(usage.saveRiskCheckpoint);
  const first = service.refresh();
  await paused.reached;
  await expect(service.refresh()).resolves.toMatchObject({
    status: 'available',
    write: 'saved',
  });
  paused.finish();
  await expect(first).resolves.toMatchObject({ status: 'stale' });
  expect(rows.size).toBe(1);
});

test('a local write failure leaves the reauthorised current assessment available', async () => {
  usage.saveRiskCheckpoint.mockRejectedValueOnce({
    code: 'RISK_HISTORY_ERROR',
  });
  const outcome = await createRiskInsightService({ period: 'week' }).refresh();
  expect(outcome).toMatchObject({
    status: 'available',
    history: null,
    write: null,
    historyPage: { reason: 'SOURCE_UNAVAILABLE' },
  });
  expect(outcome).toHaveProperty('assessment');
  expect(rows.size).toBe(0);
});
