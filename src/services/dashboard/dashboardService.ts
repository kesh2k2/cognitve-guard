import {prepareBehaviourDataset} from '../behaviour/behaviourDataService';
import {calculateBehaviourIntelligence} from '../behaviour/behaviourIntelligenceService';
import {createBehaviourSummary} from '../behaviour/behaviourSummaryService';
import type {SummaryMetricId} from '../behaviour/behaviourSummaryService';
import type {BehaviourIntelligenceResult, BehaviourQuery} from '../behaviour/behaviourTypes';
import {calculatePersonalBaseline, getBaselineQuery} from '../behaviour/personalBaselineService';
import {calculateHourlyUsageAnalytics, isNightTimeHour} from '../usage/hourlyAnalyticsService';
import {calculateNightTimeAnalytics} from '../usage/nightTimeAnalyticsService';
import {calculateSessionAnalytics, visitLocalHours} from '../usage/sessionAnalyticsService';
import {shiftLocalDate} from '../usage/usageComparisonService';
import type {UsageComparisonPeriod} from '../usage/usageComparisonService';
import {formatLocalDate} from '../usage/usageHistoryService';
import {getUsageSnapshotGeneration} from '../usage/usageRangeService';
import {agreesWithLocalClock, observationCheck} from '../usage/usageObservation';
import {readUsageMetadata, usagePermissionError} from '../usage/usageMetadata';
import type {UsageAppMetadata} from '../usage/usageMetadata';
import {buildSwitchingAnalytics} from '../behaviour/switchingAnalytics';
import type {UsageRangeSnapshot} from '../usage/usageRangeService';
import {getUsageIntelligenceSnapshot, summarizeUsageDays} from '../usage/usageSnapshotService';
import type {UsageIntelligenceSnapshot, UsageSnapshotDay} from '../usage/usageSnapshotService';
import type {DashboardBehaviour, DashboardCoverage, DashboardData, DashboardLoadResult, DashboardTrend} from './dashboardTypes';
import {combineRecommendationResults, recommendationAppIds, recommendFromSnapshot} from '../recommendations/recommendationEngine';

const COMPARISONS = ['today', 'rolling-7', 'rolling-30'] as const;

function coverageOf(observedMs: number, elapsedMs: number): DashboardCoverage | 'not-elapsed' {
  if (elapsedMs === 0) return 'not-elapsed';
  if (observedMs === 0) return 'missing';
  return observedMs >= elapsedMs ? 'observed' : 'partial';
}

function trend(days: UsageSnapshotDay[]): DashboardTrend {
  const completed = days.filter(day => day.completedMs !== null);
  return {
    startDate: days[0].date,
    endDate: days[days.length - 1].date,
    coverage: days.every(day => day.coverage === 'observed') ? 'observed'
      : days.every(day => day.coverage === 'missing') ? 'missing' : 'partial',
    days,
    recordedCompletedMs: completed.length ? completed.reduce((sum, day) => sum + (day.completedMs ?? 0), 0) : null,
    legacyAggregateMs: days.reduce((sum, day) => sum + day.legacyMs, 0),
  };
}

function behaviour(result: BehaviourIntelligenceResult): DashboardBehaviour {
  const summary = createBehaviourSummary(result);
  const {query, dataQuality, rapidReopening} = result;
  const value = (id: SummaryMetricId) => summary.metrics.find(metric => metric.id === id)?.value ?? null;
  const longestContinuousMs = value('long');
  const rapidReturnPercentage = value('returns');
  const appSwitches = value('switches');
  const fragmentationIndex = value('short');
  return {
    startDate: query.startDate,
    endDate: query.endDate,
    quality: dataQuality,
    status: summary.status,
    longestContinuousMs,
    longestContinuousSpanMs: longestContinuousMs === null ? null : result.continuousUsage.longestBlockDurationMs,
    rapidReturns: rapidReturnPercentage === null ? null : rapidReopening.rapidReturnCount,
    rapidReturnPercentage,
    repeatedChecks: value('checks'),
    appSwitches,
    switchesPerUsageHour: appSwitches === null ? null : result.appSwitching?.switchesPerUsageHour ?? null,
    fragmentationIndex,
    sessionsPerUsageHour: fragmentationIndex === null ? null : result.fragmentation.sessionsPerUsageHour,
    insights: dataQuality.hasRecordedSessions ? result.insights : [],
  };
}

function recordsFor(raw: UsageRangeSnapshot, startDate: string, endMs = raw.snapshotAtMs) {
  const startMs = new Date(`${startDate}T00:00:00`).getTime();
  return raw.sessions.filter(session => session.endTimestamp > startMs && session.startTimestamp < endMs);
}

export function mapDashboardSnapshot(
  snapshot: UsageIntelligenceSnapshot,
  raw: UsageRangeSnapshot,
  metadata: ReadonlyMap<string, UsageAppMetadata> = new Map(),
): DashboardData {
  const date = snapshot.selectedRange.endDate;
  const now = new Date(snapshot.generatedAtMs);
  const midnight = shiftLocalDate(now, 0).getTime();
  const {daily} = summarizeUsageDays(raw, {startDate: formatLocalDate(shiftLocalDate(now, -29)), endDate: date});
  const week = daily.slice(-7);
  const weekQuery: BehaviourQuery = {scope: 'overall', startDate: week[0].date, endDate: date};
  const todayQuery: BehaviourQuery = {...weekQuery, startDate: date};
  const baselineQuery = getBaselineQuery(weekQuery);
  const baselineEnd = new Date(`${weekQuery.startDate}T00:00:00`).getTime();
  const observedDates = new Set(daily.filter(day => day.coverage === 'observed').map(day => day.date));
  const isObservedDay = (day: string) => observedDates.has(day);
  const observedTransition = observationCheck(raw.observed);
  const baseline = calculatePersonalBaseline(
    prepareBehaviourDataset(recordsFor(raw, baselineQuery.startDate, baselineEnd), baselineQuery),
    snapshot.generatedAtMs,
    isObservedDay,
    observedTransition,
  );
  const todayRecords = recordsFor(raw, date);
  const todayBehaviour = calculateBehaviourIntelligence(
    prepareBehaviourDataset(todayRecords, todayQuery), null, snapshot.generatedAtMs, undefined, observedTransition,
  );
  const weekBehaviour = calculateBehaviourIntelligence(
    prepareBehaviourDataset(recordsFor(raw, weekQuery.startDate), weekQuery),
    baseline, snapshot.generatedAtMs, isObservedDay, observedTransition,
  );
  const switches = buildSwitchingAnalytics(raw, 'today', {
    metrics: todayBehaviour.appSwitching, overlaps: todayBehaviour.dataQuality.hasOverlappingSessions,
  });
  const topPair = switches.pairs[0];
  const connectionApp = (id: string) => ({packageName: id, name: metadata.get(id)?.appName ?? switches.names.get(id) ?? id, iconUri: metadata.get(id)?.appIcon ?? null});

  const sessions = calculateSessionAnalytics(todayRecords, date, date);
  const hourly = calculateHourlyUsageAnalytics(sessions);
  const night = calculateNightTimeAnalytics(sessions, hourly);
  const expected = Array<number>(24).fill(0);
  const observed = Array<number>(24).fill(0);
  visitLocalHours(midnight, snapshot.generatedAtMs, (hour, duration) => { expected[hour] += duration; });
  for (const window of raw.observed) {
    visitLocalHours(Math.max(window.startMs, midnight), Math.min(window.endMs, snapshot.generatedAtMs),
      (hour, duration) => { observed[hour] += duration; });
  }
  const hours = hourly.hours.map(({hour, label, durationMs}) => {
    const coverage = coverageOf(observed[hour], expected[hour]);
    return {hour, label, coverage, completedMs: durationMs > 0 || coverage === 'observed' ? durationMs : null};
  });
  const nightMs = (values: number[]) => values.reduce((sum, value, hour) => sum + (isNightTimeHour(hour) ? value : 0), 0);
  const nightCoverage = coverageOf(nightMs(observed), nightMs(expected));
  const hasProvisionalUsage = snapshot.provisionalUsageMs > 0;
  const confirmedZero = snapshot.status === 'available' && snapshot.elapsedActiveMs === 0 && !hasProvisionalUsage;
  const comparison = (period: UsageComparisonPeriod) => {
    const result = snapshot.comparisons.find(item => item.period === period);
    if (!result) throw new Error('Dashboard comparison missing from usage snapshot.');
    return result;
  };
  const appTime = snapshot.appAttributedUsageMs ?? 0;
  return {
    permission: 'granted',
    date,
    timeZoneId: snapshot.timeZoneId,
    recommendations: combineRecommendationResults([
      recommendFromSnapshot(raw, todayBehaviour, comparison('today')),
      recommendFromSnapshot(raw, weekBehaviour),
    ]),
    quality: {
      availability: confirmedZero ? 'confirmed-zero' : snapshot.status,
      coverage: snapshot.daily[0].coverage,
      observedMs: snapshot.observedMs,
      elapsedDayMs: snapshot.selectedMs,
      generatedAtMs: snapshot.generatedAtMs,
      freshnessMs: snapshot.freshnessMs,
      collectionStartMs: snapshot.collectionStartMs,
      hasOverlappingSessions: todayBehaviour.dataQuality.hasOverlappingSessions ||
        (snapshot.elapsedActiveMs !== null && appTime > snapshot.elapsedActiveMs),
      hasProvisionalUsage,
      provenance: snapshot.provenance,
    },
    today: {
      screenTimeMs: snapshot.elapsedActiveMs,
      elapsedCompletedMs: snapshot.elapsedCompletedMs,
      completedAppTimeMs: snapshot.completedUsageMs,
      provisionalAppTimeMs: snapshot.provisionalUsageMs,
      completedSessionCount: snapshot.completedUsageMs === null ? null : snapshot.recordedSessionCount,
      averageSessionMs: snapshot.averageSessionDurationMs,
      longestSessionMs: snapshot.longestSessionDurationMs,
      mostUsedApps: snapshot.mostUsedApplications.filter(app => app.completedMs + app.provisionalMs > 0).map(app => {
        const details = metadata.get(app.packageName);
        const attributedMs = app.completedMs + app.provisionalMs;
        return {
          packageName: app.packageName,
          name: details?.appName ?? app.appName ?? app.packageName,
          iconUri: details?.appIcon ?? null,
          completedMs: app.completedMs,
          provisionalMs: app.provisionalMs,
          attributedMs,
          proportion: appTime > 0 ? attributedMs / appTime : 0,
        };
      }),
      hours,
      peakHours: hourly.peakHours.map(hour => hour.hour),
      night: {
        coverage: nightCoverage,
        completedMs: night.nightDurationMs > 0 || nightCoverage === 'observed' ? night.nightDurationMs : null,
      },
    },
    trends: {daily: trend(daily.slice(-1)), weekly: trend(week), monthly: trend(daily)},
    comparisons: {daily: comparison('today'), weekly: comparison('rolling-7'), monthly: comparison('rolling-30')},
    switching: {
      pair: topPair ? {a: connectionApp(topPair.a), b: connectionApp(topPair.b), total: topPair.total} : null,
      total: switches.total, tied: !!topPair && switches.pairs[1]?.total === topPair.total, sufficient: switches.sufficient,
    },
    behaviour: {
      today: behaviour(todayBehaviour),
      week: behaviour(weekBehaviour),
      personalBaseline: baseline,
      baselineComparisons: weekBehaviour.comparisons,
    },
  };
}

export function createDashboardLoader() {
  return async (isCurrent: () => boolean): Promise<DashboardLoadResult> => {
    const date = formatLocalDate(new Date());
    const generation = getUsageSnapshotGeneration();
    const current = () => isCurrent() && generation === getUsageSnapshotGeneration();
    try {
      const snapshot = await getUsageIntelligenceSnapshot({
        startDate: date, endDate: date, comparisons: COMPARISONS, includeSource: true,
      });
      if (!current() || snapshot.status === 'stale') return {status: 'stale'};
      if (snapshot.status === 'unavailable') {
        if (snapshot.permission !== 'unknown') {
          return {status: 'permission', permission: snapshot.permission};
        }
        return {status: snapshot.reason === 'native-unavailable' ? 'unavailable' : 'error'};
      }
      const raw = snapshot.source;
      if (!raw) return {status: 'error'};
      if (!agreesWithLocalClock(raw, date)) return {status: 'clock-changed'};
      const data = mapDashboardSnapshot(snapshot, raw);
      const pair = data.switching.pair;
      const apps = [...data.today.mostUsedApps, ...(pair ? [pair.a, pair.b] : [])];
      const insightApps = recommendationAppIds(data.recommendations).filter(id => !data.recommendations.names.has(id));
      const details = await readUsageMetadata([...apps.map(app => app.packageName), ...insightApps]);
      if (!current()) return {status: 'stale'};
      for (const shown of apps) {
        const entry = details.get(shown.packageName);
        if (entry) {
          shown.name = entry.appName ?? shown.name;
          shown.iconUri = entry.appIcon;
        }
      }
      const names = new Map(data.recommendations.names);
      for (const [id, entry] of details) if (entry.appName) names.set(id, entry.appName);
      return {status: 'ready', data: {...data, recommendations: {...data.recommendations, names}}};
    } catch (error) {
      if (!current()) return {status: 'stale'};
      const permission = usagePermissionError(error);
      return permission ? {status: 'permission', permission} : {status: 'error'};
    }
  };
}
