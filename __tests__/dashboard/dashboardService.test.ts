import {NativeModules, Platform} from 'react-native';
import {calculateBehaviourIntelligence} from '../../src/services/behaviour/behaviourIntelligenceService';
import {prepareBehaviourDataset} from '../../src/services/behaviour/behaviourDataService';
import {createBehaviourSummary} from '../../src/services/behaviour/behaviourSummaryService';
import {createDashboardLoader} from '../../src/services/dashboard/dashboardService';
import {personalisedInsights} from '../../src/services/dashboard/personalisedInsights';
import {buildSwitchingAnalytics} from '../../src/services/behaviour/switchingAnalytics';
import {calculateHourlyUsageAnalytics} from '../../src/services/usage/hourlyAnalyticsService';
import {calculateNightTimeAnalytics} from '../../src/services/usage/nightTimeAnalyticsService';
import {calculateSessionAnalytics} from '../../src/services/usage/sessionAnalyticsService';
import {formatLocalDate} from '../../src/services/usage/usageHistoryService';
import {invalidateUsageSnapshots} from '../../src/services/usage/usageRangeService';
import type {UsageRangeSnapshot} from '../../src/services/usage/usageRangeService';
import type {AppUsageSession} from '../../src/services/usage/usageSessionService';

const native = {getUsageRangeSnapshot: jest.fn(), getUsageAppMetadata: jest.fn()};
const originalModule = NativeModules.UsageStatsModule;
const date = '2026-06-18';
const now = new Date(2026, 5, 18, 5, 0).getTime();
const minute = 60_000;

function session(day: number, hour: number, startMinute: number, length: number, packageName = 'app.reader'): AppUsageSession {
  const startTimestamp = new Date(2026, 5, day, hour, startMinute).getTime();
  return {
    packageName, usageDate: formatLocalDate(new Date(startTimestamp)), startTimestamp,
    endTimestamp: startTimestamp + length * minute, durationMs: length * minute,
    source: day === 18 ? 'usage-events' : 'saved-sessions',
  };
}

function usage(from: string, to: string, sessions: AppUsageSession[] = []): UsageRangeSnapshot {
  const rangeStartMs = new Date(`${from}T00:00:00`).getTime();
  return {
    startDate: from, endDate: to, localDate: to, timeZoneId: 'test',
    snapshotAtMs: now, rangeStartMs, rangeEndMs: now, collectionStartMs: 0,
    comparisonThroughMs: now, observed: [{startMs: rangeStartMs, endMs: now}], provisional: null, sessions,
    records: sessions.map(s => ({
      packageName: s.packageName, usageDate: s.usageDate, totalTimeInForeground: s.durationMs,
      firstTimeStamp: s.startTimestamp, lastTimeStamp: s.endTimestamp, source: s.source, appName: null,
    })),
  };
}

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(now);
  jest.replaceProperty(Platform, 'OS', 'android');
  NativeModules.UsageStatsModule = native;
  for (const method of Object.values(native)) method.mockReset();
  invalidateUsageSnapshots();
});

afterEach(() => {
  NativeModules.UsageStatsModule = originalModule;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const current = () => true;

test('maps one snapshot to existing Usage and Behaviour metrics, matched trends and cached app metadata', async () => {
  const visits = [
    ...[5, 6, 7, 8, 9, 10, 11, 12, 13, 17].map(day => session(day, 3, 15, 20)),
    session(18, 3, 40, 10), session(18, 3, 51, 1, 'app.notes'),
    session(18, 3, 53, 7), session(18, 4, 1, 5, 'app.notes'),
  ];
  const icon = 'data:image/png;base64,AAAA';
  native.getUsageAppMetadata.mockResolvedValue([
    {packageName: 'app.reader', appName: 'Reader', appIcon: icon},
    {packageName: 'app.notes', appName: 'Notes', appIcon: null},
  ]);
  native.getUsageRangeSnapshot.mockImplementation((from, to) => usage(from, to, visits));
  const load = createDashboardLoader();
  const result = await load(current);
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledTimes(1);
  expect(native.getUsageRangeSnapshot).toHaveBeenCalledWith('2026-04-20', date, true);
  expect(result.status).toBe('ready');
  if (result.status !== 'ready') throw new Error('Expected Dashboard data');
  const {today, behaviour, trends, comparisons, quality} = result.data;

  const sessionAnalysis = calculateSessionAnalytics(visits, date, date);
  const hourly = calculateHourlyUsageAnalytics(sessionAnalysis);
  const intelligence = calculateBehaviourIntelligence(prepareBehaviourDataset(visits, {
    scope: 'overall', startDate: '2026-06-12', endDate: date,
  }), behaviour.personalBaseline, now);
  const summary = createBehaviourSummary(intelligence);
  expect(today).toMatchObject({
    screenTimeMs: 23 * minute, completedAppTimeMs: 23 * minute, completedSessionCount: sessionAnalysis.sessionCount,
    averageSessionMs: sessionAnalysis.averageSessionDurationMs, longestSessionMs: sessionAnalysis.longestSessionDurationMs,
    peakHours: hourly.peakHours.map(hour => hour.hour),
    night: {completedMs: calculateNightTimeAnalytics(sessionAnalysis).nightDurationMs, coverage: 'observed'},
  });
  expect(today.hours[3].completedMs).toBe(hourly.hours[3].durationMs);
  expect(today.mostUsedApps).toMatchObject([
    {name: 'Reader', iconUri: icon, completedMs: 17 * minute, proportion: 17 / 23},
    {name: 'Notes', iconUri: null, completedMs: 6 * minute, proportion: 6 / 23},
  ]);
  expect(behaviour.week).toMatchObject({
    fragmentationIndex: summary.metrics.find(metric => metric.id === 'short')?.value,
    insights: intelligence.insights,
    recommendations: summary.suggestions,
  });
  expect(behaviour.personalBaseline).toMatchObject({hasSufficientData: true, averageDailyUsageMs: 20 * minute});
  expect(behaviour.baselineComparisons).toContainEqual(expect.objectContaining({
    metric: 'averageDailyUsageMs', currentValue: 20 * minute, baselineValue: 20 * minute, percentageChange: 0,
  }));
  expect([trends.daily.days.length, trends.weekly.days.length, trends.monthly.days.length]).toEqual([1, 7, 30]);
  expect(comparisons.daily).toMatchObject({coverage: 'complete', change: {previousMs: 20 * minute, currentMs: 23 * minute}});
  expect(quality).toMatchObject({coverage: 'observed', freshnessMs: 0, availability: 'available'});
  const switching = buildSwitchingAnalytics(usage('2026-06-18', date, visits), 'today');
  expect(result.data.switching.pair?.total).toBe(switching.pairs[0].total);
  const insight = personalisedInsights(result.data, ms => `${ms / minute}m`);
  expect(insight.find(item => item.id === 'night')).toMatchObject({measurement: '23m', period: `Today · ${date}`});
  expect(insight.some(item => item.id === 'pair')).toBe(false);
  await load(current);
  expect(native.getUsageAppMetadata).toHaveBeenCalledTimes(1);
});

test('confirmed zero requires observation, and a zero comparison baseline has no percentage', async () => {
  native.getUsageRangeSnapshot.mockImplementation((from, to) => usage(from, to));
  await expect(createDashboardLoader()(current)).resolves.toMatchObject({
    status: 'ready', data: {
      quality: {availability: 'confirmed-zero'}, today: {screenTimeMs: 0, completedSessionCount: 0},
      comparisons: {daily: {coverage: 'complete', change: {previousMs: 0, percentChange: null}}},
      behaviour: {week: {recommendations: []}, personalBaseline: {hasSufficientData: false}},
    },
  });
  expect(native.getUsageAppMetadata).not.toHaveBeenCalled();
  const data = await createDashboardLoader()(current);
  if (data.status !== 'ready') throw new Error('Expected measured zero');
  expect(personalisedInsights(data.data, String)).toEqual([]);
});

test('partial observation retains provisional time and keeps missing hours, days and comparisons unknown', async () => {
  native.getUsageRangeSnapshot.mockImplementation((from, to) => ({
    ...usage(from, to),
    observed: [{startMs: now - 2 * minute, endMs: now}],
    provisional: {packageName: 'app.reader', startMs: now - 2 * minute, endMs: now},
    comparisonThroughMs: now - 2 * minute,
  }));
  native.getUsageAppMetadata.mockResolvedValue([]);
  const result = await createDashboardLoader()(current);
  if (result.status !== 'ready') throw new Error('Expected Dashboard data');
  expect(result.data).toMatchObject({
    quality: {availability: 'partial', coverage: 'partial', hasProvisionalUsage: true},
    today: {
      screenTimeMs: 2 * minute, elapsedCompletedMs: null, completedSessionCount: null,
      provisionalAppTimeMs: 2 * minute, peakHours: [], night: {completedMs: null, coverage: 'partial'},
    },
    trends: {weekly: {coverage: 'partial', recordedCompletedMs: null}},
    comparisons: {daily: {coverage: 'insufficient', change: null}},
  });
  expect(result.data.today.hours[3]).toMatchObject({coverage: 'missing', completedMs: null});
  expect(result.data.today.hours[5]).toMatchObject({coverage: 'not-elapsed', completedMs: null});
  expect(result.data.trends.weekly.days[0]).toMatchObject({coverage: 'missing', completedMs: null, recordedMs: null});
});

test('legacy aggregates do not become completed sessions or qualify unobserved days for a personal baseline', async () => {
  const records = [5, 6, 7, 8].map(day => session(day, 4, 0, 10));
  native.getUsageRangeSnapshot.mockImplementation((from, to) => {
    const range = usage(from, to, records);
    return {
      ...range, observed: [],
      records: [...range.records!, {
        usageDate: '2026-06-17', packageName: 'app.legacy', appName: 'Legacy', totalTimeInForeground: minute,
        firstTimeStamp: now - 86_400_000, lastTimeStamp: now - 86_400_000 + minute, source: 'legacy-aggregate',
      }],
    };
  });
  await expect(createDashboardLoader()(current)).resolves.toMatchObject({
    status: 'ready', data: {
      quality: {availability: 'insufficient', coverage: 'missing'},
      today: {screenTimeMs: null, completedSessionCount: null},
      trends: {weekly: {legacyAggregateMs: minute, recordedCompletedMs: null}},
      behaviour: {personalBaseline: {recordedDays: 4, hasSufficientData: false, averageDailyUsageMs: null}},
    },
  });
});

test('permission revoked between the analytics and metadata reads rejects the entire snapshot', async () => {
  native.getUsageRangeSnapshot.mockImplementation((from, to) => usage(from, to, [session(18, 3, 40, 10)]));
  native.getUsageAppMetadata.mockRejectedValue({code: 'USAGE_ACCESS_REVOKED'});
  await expect(createDashboardLoader()(current)).resolves.toEqual({status: 'permission', permission: 'revoked'});
});

test('rejects a snapshot when Android and JavaScript disagree on the local day boundary', async () => {
  native.getUsageRangeSnapshot.mockImplementation((from, to) => ({
    ...usage(from, to), localDayStartMs: now - 4 * 60 * minute,
  }));
  await expect(createDashboardLoader()(current)).resolves.toEqual({status: 'clock-changed'});
  expect(native.getUsageAppMetadata).not.toHaveBeenCalled();
});
