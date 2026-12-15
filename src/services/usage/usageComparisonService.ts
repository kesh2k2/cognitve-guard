import {formatLocalDate} from './usageHistoryService';
import {getUsageRangeSnapshot} from './usageRangeService';
import type {UsageRangeSnapshot, UsageWindow} from './usageRangeService';
import type {AppUsageSession} from './usageSessionService';
import {intersectUsageWindows, usageWindowDuration} from './usageIntervals';

export type UsageComparisonPeriod = 'today' | 'rolling-7' | 'rolling-30' | 'calendar-week' | 'calendar-month';
export type UsageChange = {
  currentMs: number;
  previousMs: number;
  differenceMs: number;
  percentChange: number | null;
  trend: 'increase' | 'decrease' | 'stable';
  baseline: 'positive' | 'zero';
};
type AppChange = UsageChange & {packageName: string};
export type UsageComparison = {
  period: UsageComparisonPeriod;
  snapshotAtMs: number;
  comparisonThroughMs: number;
  current: UsageWindow;
  previous: UsageWindow;
  coverage: 'complete' | 'partial' | 'insufficient';
  matchedMs: number;
  expectedMs: number;
  matchedDays: number;
  alignedToShorterDays: boolean;
  change: UsageChange | null;
  averageDaily: {currentMs: number; previousMs: number} | null;
  applications: AppChange[];
  mostIncreased: AppChange | null;
  mostDecreased: AppChange | null;
};

export function shiftLocalDate(base: Date, offset: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
}

function periodStarts(period: UsageComparisonPeriod, now: Date): [Date, Date] {
  if (period === 'calendar-month') {
    return [new Date(now.getFullYear(), now.getMonth(), 1),
      new Date(now.getFullYear(), now.getMonth() - 1, 1)];
  }
  if (period === 'calendar-week') {
    const monday = shiftLocalDate(now, -((now.getDay() + 6) % 7));
    return [monday, shiftLocalDate(monday, -7)];
  }
  const days = period === 'today' ? 1 : period === 'rolling-7' ? 7 : 30;
  return [shiftLocalDate(now, 1 - days), shiftLocalDate(now, 1 - 2 * days)];
}

function observedOffsets(observed: UsageWindow[], start: number, length: number): UsageWindow[] {
  return observed
    .filter(window => window.endMs > start && window.startMs < start + length)
    .map(window => ({startMs: Math.max(0, window.startMs - start), endMs: Math.min(length, window.endMs - start)}));
}

function sumByApp(sessions: AppUsageSession[], windows: UsageWindow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const session of sessions) {
    let low = 0;
    let high = windows.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (windows[mid].endMs <= session.startTimestamp) low = mid + 1;
      else high = mid;
    }
    for (let index = low; index < windows.length && windows[index].startMs < session.endTimestamp; index++) {
      const window = windows[index];
      const duration = Math.min(session.endTimestamp, window.endMs) - Math.max(session.startTimestamp, window.startMs);
      totals.set(session.packageName, (totals.get(session.packageName) ?? 0) + duration);
    }
  }
  return totals;
}

function toChange(currentMs: number, previousMs: number): UsageChange {
  const differenceMs = currentMs - previousMs;
  return {
    currentMs, previousMs, differenceMs,
    percentChange: previousMs > 0 ? differenceMs / previousMs * 100 : null,
    trend: differenceMs > 0 ? 'increase' : differenceMs < 0 ? 'decrease' : 'stable',
    baseline: previousMs > 0 ? 'positive' : 'zero',
  };
}

/** Compare completed app-attributed usage over the same observed elapsed portions of local days. */
export function compareUsagePeriods(data: UsageRangeSnapshot, period: UsageComparisonPeriod, packageName?: string): UsageComparison {
  const now = new Date(data.snapshotAtMs);
  const [currentStart, previousStart] = periodStarts(period, now);
  return {period, ...compareObservedUsage(data, currentStart, previousStart, data.snapshotAtMs, packageName)};
}

/** Compare equal-length, non-overlapping report ranges with the existing matched-offset reducer. */
export function compareReportUsage(data: UsageRangeSnapshot, startDate: string, endDate: string, earlierStart: string): Omit<UsageComparison, 'period'> {
  const day = (value: string) => new Date(`${value}T00:00:00`);
  return compareObservedUsage(data, day(startDate), day(earlierStart), shiftLocalDate(day(endDate), 1).getTime());
}

/** Opt-in projection for completed elapsed usage across already vetted local-date pairs. */
export function compareCompletedElapsedUsage(
  data: UsageRangeSnapshot,
  startDate: string,
  endDate: string,
  earlierStart: string,
  dates: ReadonlySet<string>,
  elapsed: readonly UsageWindow[],
): Omit<UsageComparison, 'period'> {
  const day = (value: string) => new Date(`${value}T00:00:00`);
  return compareObservedUsage(data, day(startDate), day(earlierStart),
    shiftLocalDate(day(endDate), 1).getTime(), undefined, {dates, elapsed});
}

function compareObservedUsage(data: UsageRangeSnapshot, currentStart: Date, previousStart: Date, endMs: number,
  packageName?: string, completed?: {dates: ReadonlySet<string>; elapsed: readonly UsageWindow[]}): Omit<UsageComparison, 'period'> {
  const now = new Date(data.snapshotAtMs);
  const current = {startMs: currentStart.getTime(), endMs: currentStart.getTime()};
  const previous = {startMs: previousStart.getTime(), endMs: previousStart.getTime()};
  const currentWindows: UsageWindow[] = [];
  const previousWindows: UsageWindow[] = [];
  let expectedMs = 0;
  let matchedMs = 0;
  let matchedDays = 0;
  let alignedToShorterDays = false;
  const through = Math.min(data.comparisonThroughMs, data.snapshotAtMs, endMs);
  // Date boundaries must agree with the native snapshot.
  for (let offset = 0; offset < 31 && formatLocalDate(now) === data.localDate; offset++) {
    const day = shiftLocalDate(currentStart, offset).getTime();
    if (day >= through) break;
    const baselineDay = shiftLocalDate(previousStart, offset).getTime();
    if (completed && !completed.dates.has(formatLocalDate(new Date(day)))) continue;
    if (baselineDay >= current.startMs) {
      alignedToShorterDays = true;
      break;
    }
    const currentLength = Math.min(through, shiftLocalDate(currentStart, offset + 1).getTime()) - day;
    const previousLength = shiftLocalDate(previousStart, offset + 1).getTime() - baselineDay;
    const length = Math.min(currentLength, previousLength);
    if (length <= 0) continue;
    alignedToShorterDays ||= length < currentLength;
    expectedMs += length;
    current.endMs = day + length;
    previous.endMs = baselineDay + length;
    const matches = intersectUsageWindows(observedOffsets(data.observed, day, length),
      observedOffsets(data.observed, baselineDay, length));
    if (matches.length > 0) matchedDays++;
    for (const match of matches) {
      matchedMs += match.endMs - match.startMs;
      currentWindows.push({startMs: day + match.startMs, endMs: day + match.endMs});
      previousWindows.push({startMs: baselineDay + match.startMs, endMs: baselineDay + match.endMs});
    }
  }
  const coverage = matchedMs === 0 ? 'insufficient' : matchedMs === expectedMs ? 'complete' : 'partial';
  const currentApps = completed ? new Map<string, number>() : sumByApp(data.sessions, currentWindows);
  const previousApps = completed ? new Map<string, number>() : sumByApp(data.sessions, previousWindows);
  const total = (apps: Map<string, number>) => packageName === undefined
    ? Array.from(apps.values()).reduce((sum, value) => sum + value, 0)
    : apps.get(packageName) ?? 0;
  const change = coverage === 'insufficient' ? null : completed
    ? toChange(usageWindowDuration(intersectUsageWindows(completed.elapsed, currentWindows)),
      usageWindowDuration(intersectUsageWindows(completed.elapsed, previousWindows)))
    : toChange(total(currentApps), total(previousApps));
  const applications = Array.from(new Set([...currentApps.keys(), ...previousApps.keys()]), name => ({
    packageName: name, ...toChange(currentApps.get(name) ?? 0, previousApps.get(name) ?? 0),
  })).filter(app => packageName === undefined || app.packageName === packageName)
    .sort((a, b) => b.differenceMs - a.differenceMs || a.packageName.localeCompare(b.packageName));
  const least = applications[applications.length - 1];
  const rankApps = coverage === 'complete' && packageName === undefined;
  return {
    snapshotAtMs: data.snapshotAtMs, comparisonThroughMs: through, coverage,
    current, previous, expectedMs, matchedMs, matchedDays, alignedToShorterDays, change, applications,
    averageDaily: change && {currentMs: change.currentMs / matchedDays, previousMs: change.previousMs / matchedDays},
    mostIncreased: rankApps && applications[0]?.differenceMs > 0 ? applications[0] : null,
    mostDecreased: rankApps && least?.differenceMs < 0 ? least : null,
  };
}

const baselineLabels: Record<UsageComparisonPeriod, string> = {
  today: 'yesterday',
  'rolling-7': 'the previous seven days',
  'rolling-30': 'the previous 30 days',
  'calendar-week': 'the previous calendar week',
  'calendar-month': 'the previous calendar month',
};

export function usageComparisonCaption(comparison: UsageComparison | null): string {
  if (!comparison?.change) return 'Comparable completed usage is unavailable.';
  const {change, coverage, expectedMs, matchedMs, alignedToShorterDays, period} = comparison;
  const comparisonText = change.percentChange === null
    ? change.currentMs === 0 ? 'Zero completed use in both portions' : 'Previous portion recorded zero completed use'
    : change.trend === 'stable' ? 'Completed usage is unchanged'
      : `${Math.round(Math.abs(change.percentChange))}% ${change.trend === 'increase' ? 'higher' : 'lower'} than ${baselineLabels[period]}`;
  const matchedPercent = Math.floor(100 * matchedMs / expectedMs);
  const coverageText = coverage === 'partial'
    ? ` · matched ${matchedPercent < 1 ? '<1' : matchedPercent}% of equivalent time`
    : alignedToShorterDays ? ' · aligned to the shorter period' : ' · equivalent elapsed time';
  return comparisonText + coverageText;
}

export function comparisonDateRange(period: UsageComparisonPeriod, now = new Date()) {
  return {startDate: formatLocalDate(periodStarts(period, now)[1]), endDate: formatLocalDate(now)};
}

export async function getUsageComparison(period: UsageComparisonPeriod, packageName?: string): Promise<UsageComparison | null> {
  const {startDate, endDate} = comparisonDateRange(period);
  const data = await getUsageRangeSnapshot(startDate, endDate);
  return data && compareUsagePeriods(data, period, packageName);
}
