import {buildSwitchingAnalytics, busiestSwitchingHours, leadingApp, switchingReadings, switchingRange} from '../../src/services/behaviour/switchingAnalytics';
import {calculateAppSwitching} from '../../src/services/behaviour/appSwitchingService';
import {prepareBehaviourDataset} from '../../src/services/behaviour/behaviourDataService';
import {observationCheck} from '../../src/services/usage/usageObservation';
import type {UsageRangeSnapshot} from '../../src/services/usage/usageRangeService';
import type {AppUsageSession} from '../../src/services/usage/usageSessionService';
import {formatLocalDate} from '../../src/services/usage/usageHistoryService';
import {connectionLayout} from '../../src/screens/switching/connectionLayout';

const midnight = new Date(2026, 5, 18).getTime();
const hour = 3_600_000;
const start = midnight + hour;
const now = midnight + 3 * hour;

function visit(packageName: string, offset: number, duration = 100_000, origin = start): AppUsageSession {
  const startTimestamp = origin + offset;
  return {packageName, usageDate: formatLocalDate(new Date(startTimestamp)),
    startTimestamp, endTimestamp: startTimestamp + duration, durationMs: duration};
}

function raw(sessions: AppUsageSession[], observed: UsageRangeSnapshot['observed'] = [{startMs: midnight, endMs: now}]): UsageRangeSnapshot {
  const range = switchingRange('month', new Date(now));
  return {...range, localDate: range.endDate, timeZoneId: 'test', snapshotAtMs: now,
    rangeStartMs: new Date(`${range.startDate}T00:00:00`).getTime(), rangeEndMs: now,
    collectionStartMs: 0, comparisonThroughMs: now, sessions, observed, provisional: null};
}

const sequence = [visit('a', 0), visit('b', 110_000), visit('a', 250_000), visit('c', 350_000), visit('a', 470_000), visit('b', 610_000)];

test('reconciles directions, pairs, gaps and incoming and outgoing counts with the existing reducer', () => {
  const source = raw(sequence);
  const model = buildSwitchingAnalytics(source, 'today');
  const exact = calculateAppSwitching(prepareBehaviourDataset(sequence, {...switchingRange('today', new Date(now)), scope: 'overall'}),
    observationCheck(source.observed))!;
  expect(model).toMatchObject({total: exact.totalSwitchCount, quick: exact.rapidSwitchCount, directedCount: 4, averageGapMs: 22_000});
  expect(model.pairs.map(pair => [pair.a, pair.b, pair.total, pair.aToB, pair.bToA, pair.quick, pair.share]))
    .toEqual([['a', 'b', 3, 2, 1, 1, 0.6], ['a', 'c', 2, 1, 1, 2, 0.4]]);
  expect(model.pairs.reduce((sum, pair) => sum + pair.aToB + pair.bToA, 0)).toBe(model.total);
  expect(model.nodes[0]).toMatchObject({id: 'a', incoming: 2, outgoing: 3, total: 5});
  expect(leadingApp(model.nodes[0].destinations)).toBe('b');
  expect(leadingApp(model.nodes[0].origins)).toBe('b');
  expect(busiestSwitchingHours(model.counts.hours)).toEqual([1]);
});

test('rejects gaps in coverage and never creates adjacency by filtering to a pair', () => {
  const split = raw([visit('a', 0), visit('b', 110_000), visit('c', 220_000)], [
    {startMs: midnight, endMs: start + 105_000}, {startMs: start + 107_000, endMs: now},
  ]);
  const data = buildSwitchingAnalytics(split, 'today');
  expect(data.coverage).toBe('partial');
  expect(data.pairs.map(pair => [pair.a, pair.b])).toEqual([['b', 'c']]);
  expect(data.status).toBe('insufficient');
});

test('separates zero, missing and overlapping data, and excludes invalid and duplicate visits', () => {
  expect(buildSwitchingAnalytics(raw([]), 'today')).toMatchObject({status: 'zero', total: 0, pairs: []});
  expect(buildSwitchingAnalytics(raw(sequence, []), 'today')).toMatchObject({status: 'missing', total: null, pairs: []});
  const row = visit('a', 0);
  const invalid = {...visit('bogus', 10_000), startTimestamp: NaN};
  expect(buildSwitchingAnalytics(raw([row, row, invalid, visit('b', 100_000)]), 'today').total).toBe(1);
  expect(buildSwitchingAnalytics(raw([row, visit('b', 1_000), visit('c', 100_000)]), 'today'))
    .toMatchObject({status: 'overlap', total: null, pairs: []});
});

test('uses local days, excludes clipped visits and keeps historical coverage and tied hours', () => {
  const before = new Date(2026, 5, 17).getTime();
  const sessions = [visit('z', -40_000, 70_000, midnight), visit('x', 30_000, 50_000, midnight),
    visit('a', 0, 100_000, before + 2 * hour), visit('b', 101_000, 100_000, before + 2 * hour),
    visit('a', 0), visit('b', 101_000)];
  const source = raw(sessions, [{startMs: before, endMs: now}]);
  const today = buildSwitchingAnalytics(source, 'today');
  expect(today.pairs.map(pair => pair.id)).toEqual(['["a","b"]']);
  const week = buildSwitchingAnalytics(source, 'week');
  expect(busiestSwitchingHours(week.pairs[0].hours)).toEqual([1, 2]);
  const pair = week.pairs.find(item => item.a === 'a')!;
  expect(switchingReadings(week.daily, pair.days).slice(-3).map(reading => reading.count)).toEqual([null, 1, 1]);
  expect(switchingReadings(today.hourly, today.counts.hours).slice(0, 4).map(reading => reading.count)).toEqual([0, 1, 0, null]);
});

test('ranks ties deterministically and maps only real pairs with widths proportional to counts', () => {
  const tied = buildSwitchingAnalytics(raw([visit('a', 0), visit('c', 100_000), visit('b', 200_000)]), 'today');
  expect(tied.pairs.map(pair => pair.id)).toEqual(['["a","c"]', '["b","c"]']);
  const data = buildSwitchingAnalytics(raw(sequence), 'today');
  const map = connectionLayout(data, false);
  expect(map.nodes.map(item => item.node.id)).toEqual(['a', 'b', 'c']);
  expect(map.edges.map(item => item.pair)).toEqual(data.pairs);
  expect(map.edges[0].width).toBeGreaterThan(map.edges[1].width);
  expect(connectionLayout(buildSwitchingAnalytics(raw([]), 'today'), false).edges).toHaveLength(0);
});
