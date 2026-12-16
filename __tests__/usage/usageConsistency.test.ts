import {calculateAppAnalytics} from '../../src/services/usage/appAnalyticsService';
import {calculateSessionAnalytics} from '../../src/services/usage/sessionAnalyticsService';
import {calculateHourlyUsageAnalytics} from '../../src/services/usage/hourlyAnalyticsService';
import {calculateNightTimeAnalytics} from '../../src/services/usage/nightTimeAnalyticsService';
import {calculateHourlyHeatmap} from '../../src/services/usage/hourlyHeatmapService';
import {calculateSessionTimeline} from '../../src/services/usage/sessionTimelineService';
import {
  calculateBehaviourSummary,
  prepareBehaviourDataset,
} from '../../src/services/behaviour/behaviourDataService';
import type {AppUsageSession} from '../../src/services/usage/usageSessionService';
import type {HistoricalAppUsage} from '../../src/services/usage/usageHistoryService';

const packageName = 'com.example';
const date = '2026-03-08';
const midnight = new Date(`${date}T00:00:00`).getTime();
const hour = 3_600_000;

function visit(start: number, end: number, usageDate = date): AppUsageSession {
  return {packageName, usageDate, startTimestamp: start, endTimestamp: end, durationMs: end - start, source: 'usage-events'};
}

test('equivalent completed app metrics reconcile while night time stays a subset', () => {
  const visits = [
    visit(midnight - 0.25 * hour, midnight + 0.5 * hour, '2026-03-07'),
    visit(new Date(`${date}T05:45:00`).getTime(), new Date(`${date}T06:15:00`).getTime()),
    visit(midnight + 11 * hour, midnight + 11.25 * hour),
  ];
  const completedMs = 1.25 * hour;
  const row: HistoricalAppUsage = {
    usageDate: date, packageName, appName: null,
    firstTimeStamp: midnight, lastTimeStamp: midnight + 11.25 * hour,
    totalTimeInForeground: completedMs, source: 'usage-events',
  };
  const app = calculateAppAnalytics([row], packageName, 'today', new Date(midnight + 12 * hour), 'observed');
  const sessions = calculateSessionAnalytics(visits, date, date);
  const hourly = calculateHourlyUsageAnalytics(sessions);
  const heatmap = calculateHourlyHeatmap(sessions);
  const timeline = calculateSessionTimeline(sessions);
  const night = calculateNightTimeAnalytics(sessions);
  const behaviour = calculateBehaviourSummary(
    prepareBehaviourDataset(visits, {scope: 'application', packageName, startDate: date, endDate: date}),
  );
  expect(app.completedUsageMs).toBe(completedMs);
  expect(sessions.totalDurationMs).toBe(completedMs);
  expect(hourly.totalDurationMs).toBe(completedMs);
  expect(heatmap.totalDurationMs).toBe(completedMs);
  expect(timeline.totalDurationMs).toBe(completedMs);
  expect(behaviour.totalDurationMs).toBe(completedMs);
  expect(night.totalRecordedDurationMs).toBe(completedMs);
  expect(night.nightDurationMs).toBe(0.75 * hour);
});

test('a legacy-only day is shown separately and partial coverage cannot become zero usage', () => {
  const row: HistoricalAppUsage = {
    usageDate: '2026-03-07', packageName, appName: null, firstTimeStamp: midnight - hour,
    lastTimeStamp: midnight, totalTimeInForeground: hour, source: 'legacy-aggregate',
  };
  const now = new Date(midnight + hour);
  const week = calculateAppAnalytics([row], packageName, 'week', now, 'partial');
  expect(week.includesLegacy).toBe(true);
  expect(week.totalUsageMs).toBe(hour);
  expect(week.completedUsageMs).toBeNull();
  expect(calculateAppAnalytics([], packageName, 'today', now, 'partial').totalUsageMs).toBeNull();
  expect(calculateAppAnalytics([], packageName, 'today', now, 'observed').completedUsageMs).toBe(0);
});
