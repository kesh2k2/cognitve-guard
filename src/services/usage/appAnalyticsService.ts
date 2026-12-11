import {getUsageDayTotalsSnapshot, formatLocalDate} from './usageHistoryService';
import type {HistoricalAppUsage, UsageDayTotalsSnapshot} from './usageHistoryService';
import {compareUsagePeriods, comparisonDateRange} from './usageComparisonService';
import type {UsageComparison} from './usageComparisonService';
import {getUsageRangeSnapshot} from './usageRangeService';

export type AnalyticsPeriod = 'today' | 'week' | 'month';
export type DailyAnalytics = {
  date: string;
  usageMs: number | null;
  totalUsageMs: number | null;
  intensity: number | null;
  isToday: boolean;
  source?: HistoricalAppUsage['source'];
};

const DAY_MS = 86400000;
const PERIOD_DAYS: Record<AnalyticsPeriod, number> = {
  today: 1, week: 7, month: 30,
};

function dateAt(base: Date, offset: number): string {
  const date = new Date(base);
  date.setDate(date.getDate() + offset);
  return formatLocalDate(date);
}

function buildDays(
  records: HistoricalAppUsage[],
  dates: string[],
  packageName: string,
  today: string,
  todayCoverage?: UsageDayTotalsSnapshot['todayCoverage'],
): DailyAnalytics[] {
  const byDate = new Map<string, Map<string, HistoricalAppUsage>>();
  for (const record of records) {
    const duration = record.totalTimeInForeground;
    if (!record.packageName || !Number.isFinite(duration) || duration < 0) {
      throw new Error('Invalid usage history record.');
    }
    let apps = byDate.get(record.usageDate);
    if (!apps) {
      apps = new Map();
      byDate.set(record.usageDate, apps);
    }
    const previous = apps.get(record.packageName);
    if (!previous || duration > previous.totalTimeInForeground) apps.set(record.packageName, record);
  }
  const days = dates.map(date => {
    const apps = byDate.get(date);
    const selected = apps?.get(packageName);
    const observedZero = date === today && todayCoverage === 'observed';
    return {
      date,
      usageMs: selected?.totalTimeInForeground ?? (observedZero ? 0 : null),
      source: selected?.source ?? (observedZero ? 'usage-events' as const : undefined),
      totalUsageMs: apps ? Array.from(apps.values()).reduce((sum, app) => sum + app.totalTimeInForeground, 0)
        : observedZero ? 0 : null,
      intensity: null as number | null,
      isToday: date === today,
    };
  });
  const peak = Math.max(0, ...days.map(day => day.usageMs ?? 0));
  return days.map(day => ({...day, intensity: day.usageMs === null ? null : peak === 0 ? 0 : day.usageMs / peak}));
}

export function calculateAppAnalytics(
  records: HistoricalAppUsage[],
  packageName: string,
  period: AnalyticsPeriod,
  now = new Date(),
  todayCoverage?: UsageDayTotalsSnapshot['todayCoverage'],
  comparison: UsageComparison | null = null,
) {
  if (!packageName.trim()) throw new Error('Package name is required.');
  const count = PERIOD_DAYS[period];
  const today = formatLocalDate(now);
  const dates = Array.from({length: count}, (_,i) => dateAt(now, i-count+1));
  const daily = buildDays(records, dates, packageName, today, todayCoverage);
  const recorded = daily.filter(day => day.usageMs !== null);
  const totalUsageMs = recorded.reduce((sum,day) => sum+(day.usageMs ?? 0),0);
  const completedDays = recorded.filter(day => day.source === 'usage-events' || day.source === 'saved-sessions');
  const includesLegacy = recorded.some(day => day.source === 'legacy-aggregate');
  const allAppsUsageMs = recorded.reduce((sum,day) => sum+(day.totalUsageMs ?? 0),0);
  const averageDailyMs = recorded.length ? totalUsageMs / recorded.length : null;
  const highestDay = recorded.reduce<DailyAnalytics | null>((best,day) => (day.usageMs ?? 0) > (best?.usageMs ?? 0) ? day : best, null);
  const growthPercent = comparison?.coverage === 'complete' ? comparison.change?.percentChange ?? null : null;
  // Projection uses the last seven completed calendar days, independently of selected period.
  const projectionDates = Array.from({length: 7}, (_,i) => dateAt(now,i-7));
  const projectionDays = buildDays(records,projectionDates,packageName,today);
  const projectionReady = projectionDays.every(day => day.usageMs !== null);
  const annualProjectionMs = projectionReady ? projectionDays.reduce((sum,day) => sum+(day.usageMs ?? 0),0)/7*365 : null;
  const usageSharePercent = allAppsUsageMs > 0 ? totalUsageMs/allAppsUsageMs*100 : null;
  const insights: string[] = [];
  if (recorded.length === 0) {
    insights.push('No usage records are available for this period.');
  } else {
    if (usageSharePercent !== null) insights.push(`This app accounts for ${usageSharePercent.toFixed(1)}% of recorded app usage in this period.`);
    if (highestDay) insights.push(`Your highest recorded usage in this period was on ${highestDay.date}.`);
    if (growthPercent !== null) insights.push(`Usage across comparable recorded days ${growthPercent === 0 ? 'was unchanged' : `${growthPercent > 0 ? 'increased' : 'decreased'} by ${Math.abs(growthPercent).toFixed(1)}%`}.`);
    if (annualProjectionMs !== null) insights.push(`If your recent usage rate continues, it would equal ${(annualProjectionMs/DAY_MS).toFixed(1)} full days per year.`);
    if (recorded.length < count) insights.push('Some dates have no records. Totals may be incomplete.');
  }
  return {
    packageName, period, startDate: dates[0], endDate: today,
    daily, totalUsageMs: recorded.length ? totalUsageMs : null,
    completedUsageMs: completedDays.length ? completedDays.reduce((sum, day) => sum + (day.usageMs ?? 0), 0) : null,
    includesLegacy, todayCoverage,
    allAppsUsageMs: recorded.length ? allAppsUsageMs : null,
    averageDailyMs, highestDay, usageSharePercent, growthPercent,
    annualProjectionMs, annualProjectionDays: annualProjectionMs === null ? null : annualProjectionMs/DAY_MS,
    studySessionEquivalent: recorded.length ? Math.floor(totalUsageMs/1800000) : null,
    recordedDays: recorded.length, expectedDays: count, missingDays: count-recorded.length,
    activeDays: recorded.filter(day => (day.usageMs ?? 0)>0).length,
    comparisonDays: comparison?.matchedDays ?? 0, comparison,
    insights,
  };
}

export type AppAnalytics = ReturnType<typeof calculateAppAnalytics> & {snapshotAtMs?: number | null};

export async function getAppAnalytics(packageName: string, period: AnalyticsPeriod): Promise<AppAnalytics> {
  const lookback = Math.max(7, PERIOD_DAYS[period] * 2 - 1);
  const now = new Date();
  const comparisonPeriod = period === 'today' ? 'today' : period === 'week' ? 'rolling-7' : 'rolling-30';
  const rangeAt = (date: Date) => {
    const comparison = comparisonDateRange(comparisonPeriod, date);
    const projectionStart = dateAt(date, -lookback);
    return {...comparison, startDate: projectionStart < comparison.startDate ? projectionStart : comparison.startDate};
  };
  const range = rangeAt(now);
  let canonical = await getUsageRangeSnapshot(range.startDate, range.endDate, true);
  if (canonical && canonical.localDate !== range.endDate) {
    const next = rangeAt(new Date(canonical.snapshotAtMs));
    canonical = await getUsageRangeSnapshot(next.startDate, next.endDate, true);
  }
  if (canonical?.records) {
    return {
      ...calculateAppAnalytics(canonical.records, packageName, period, new Date(canonical.snapshotAtMs),
        canonical.todayCoverage, compareUsagePeriods(canonical, comparisonPeriod, packageName)),
      snapshotAtMs: canonical.snapshotAtMs,
    };
  }
  let snapshot = await getUsageDayTotalsSnapshot(dateAt(now, -lookback), formatLocalDate(now));
  if (snapshot.snapshotAtMs !== null && snapshot.localDate !== formatLocalDate(now)) {
    const at = new Date(snapshot.snapshotAtMs);
    snapshot = await getUsageDayTotalsSnapshot(dateAt(at, -lookback), formatLocalDate(at));
  }
  const at = snapshot.snapshotAtMs === null ? now : new Date(snapshot.snapshotAtMs);
  return {
    ...calculateAppAnalytics(snapshot.records, packageName, period, at, snapshot.todayCoverage),
    snapshotAtMs: snapshot.snapshotAtMs,
  };
}
