import {compareUsagePeriods, comparisonDateRange, shiftLocalDate} from '../../src/services/usage/usageComparisonService';
import {formatLocalDate} from '../../src/services/usage/usageHistoryService';
import type {AppUsageSession} from '../../src/services/usage/usageSessionService';
import type {UsageRangeSnapshot} from '../../src/services/usage/usageRangeService';

const hour = 3_600_000;
const now = new Date(2026, 2, 18, 12);
const today = shiftLocalDate(now, 0).getTime();
const yesterday = shiftLocalDate(now, -1).getTime();

function session(packageName: string, startTimestamp: number, endTimestamp: number): AppUsageSession {
  return {packageName, startTimestamp, endTimestamp, durationMs: endTimestamp - startTimestamp,
    usageDate: formatLocalDate(new Date(startTimestamp))};
}

function fixture(at = now, data: Partial<UsageRangeSnapshot> = {}): UsageRangeSnapshot {
  return {
    startDate: '2026-01-01', endDate: formatLocalDate(at), localDate: formatLocalDate(at), timeZoneId: 'local',
    snapshotAtMs: at.getTime(), rangeStartMs: shiftLocalDate(at, -90).getTime(), rangeEndMs: at.getTime(),
    collectionStartMs: 0, comparisonThroughMs: at.getTime(), provisional: null,
    sessions: [], observed: [{startMs: shiftLocalDate(at, -90).getTime(), endMs: at.getTime()}], ...data,
  };
}

test('yesterday uses the same elapsed cutoff and excludes provisional usage', () => {
  const data = fixture(now, {
    sessions: [
      session('a', yesterday, yesterday + hour),
      session('a', yesterday + 15 * hour, yesterday + 18 * hour),
      session('a', today, today + 2 * hour),
    ],
    comparisonThroughMs: today + 11 * hour,
    provisional: {packageName: 'a', startMs: today + 11 * hour, endMs: now.getTime()},
  });
  const comparison = compareUsagePeriods(data, 'today', 'a');
  expect(comparison.previous.endMs).toBe(yesterday + 11 * hour);
  expect(comparison.change).toMatchObject({currentMs: 2 * hour, previousMs: hour, percentChange: 100, trend: 'increase'});
  expect(comparison.averageDaily).toEqual({currentMs: 2 * hour, previousMs: hour});
});

test('only matched observed time counts and missing windows cannot become zero usage', () => {
  const result = compareUsagePeriods(fixture(now, {
    observed: [{startMs: yesterday + hour, endMs: yesterday + 3 * hour},
      {startMs: today, endMs: today + 2 * hour}],
    sessions: [session('a', today, today + 2 * hour)],
  }), 'today');
  expect(result).toMatchObject({coverage: 'partial', matchedMs: hour, mostIncreased: null});
  expect(result.change).toMatchObject({currentMs: hour, previousMs: 0, percentChange: null, baseline: 'zero'});
  expect(compareUsagePeriods(fixture(now, {observed: []}), 'today').change).toBeNull();
  expect(compareUsagePeriods(fixture(), 'today').change).toMatchObject({
    currentMs: 0, previousMs: 0, percentChange: null, trend: 'stable',
  });
});

test('ranks changes by absolute minutes in sufficient comparable windows', () => {
  const result = compareUsagePeriods(fixture(now, {
    sessions: [
      session('a', yesterday, yesterday + hour),
      session('b', yesterday + hour, yesterday + 3 * hour),
      session('a', today, today + 3 * hour),
      session('new', today + 4 * hour, today + 5 * hour),
    ],
  }), 'today');
  expect(result.mostIncreased?.packageName).toBe('a');
  expect(result.mostDecreased?.packageName).toBe('b');
  expect(result.applications.find(app => app.packageName === 'new')?.percentChange).toBeNull();
});

test('calendar periods align by local day and exclude days missing from a shorter month', () => {
  const at = new Date(2026, 2, 31, 10);
  expect(comparisonDateRange('calendar-week', at)).toEqual({startDate: '2026-03-23', endDate: '2026-03-31'});
  expect(comparisonDateRange('rolling-7', at)).toEqual({startDate: '2026-03-18', endDate: '2026-03-31'});
  expect(comparisonDateRange('rolling-30', at)).toEqual({startDate: '2026-01-31', endDate: '2026-03-31'});
  const month = compareUsagePeriods(fixture(at), 'calendar-month');
  expect(month).toMatchObject({coverage: 'complete', matchedDays: 28, alignedToShorterDays: true});
  expect(new Date(month.current.endMs).getDate()).toBe(29);
  expect(new Date(month.previous.endMs).getMonth()).toBe(2);
});

test('uses actual elapsed local-day time when comparing a daylight-saving transition', () => {
  const at = new Date(2026, 2, 8, 12);
  const result = compareUsagePeriods(fixture(at), 'today');
  const elapsed = at.getTime() - shiftLocalDate(at, 0).getTime();
  expect(result.expectedMs).toBe(elapsed);
  expect(result.previous.endMs - result.previous.startMs).toBe(elapsed);
  if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/New_York') {
    expect(elapsed).toBe(11 * hour);
  }
});
