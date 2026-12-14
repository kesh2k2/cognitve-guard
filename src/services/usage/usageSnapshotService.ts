import {calculateBehaviourSummary, prepareBehaviourDataset} from '../behaviour/behaviourDataService';
import type {BehaviourDataQuality, BehaviourQuery, BehaviourSummary} from '../behaviour/behaviourTypes';
import {compareUsagePeriods, comparisonDateRange, shiftLocalDate} from './usageComparisonService';
import type {UsageComparison, UsageComparisonPeriod} from './usageComparisonService';
import {formatLocalDate} from './usageHistoryService';
import {
  getUsageRangeSnapshot,
  getUsageSnapshotGeneration,
  StaleUsageSnapshotError,
} from './usageRangeService';
import type {UsageRangeSnapshot, UsageWindow} from './usageRangeService';

export type UsageSnapshotRequest = {
  startDate: string;
  endDate: string;
  packageName?: string;
  comparisons?: readonly UsageComparisonPeriod[];
  includeSource?: boolean;
};

export type UsageSnapshotApplication = {
  packageName: string;
  appName: string | null;
  completedMs: number;
  provisionalMs: number;
  legacyMs: number;
  recordedMs: number;
};

export type UsageSnapshotDay = {
  date: string;
  recordedMs: number | null;
  completedMs: number | null;
  legacyMs: number;
  coverage: 'observed' | 'partial' | 'missing';
};

export type UsageIntelligenceSnapshot = {
  status: 'available' | 'partial' | 'insufficient';
  permission: 'granted';
  selectedRange: UsageSnapshotRequest;
  timeZoneId: string;
  generatedAtMs: number;
  collectionStartMs: number;
  freshnessMs: number;
  observedMs: number;
  selectedMs: number;
  recordedUsageMs: number | null;
  completedUsageMs: number | null;
  provisionalUsageMs: number;
  appAttributedUsageMs: number | null;
  elapsedCompletedMs: number | null;
  elapsedActiveMs: number | null;
  averageDailyUsageMs: number | null;
  recordedDays: number;
  applications: UsageSnapshotApplication[];
  mostUsedApplications: UsageSnapshotApplication[];
  daily: UsageSnapshotDay[];
  recordedSessionCount: number;
  averageSessionDurationMs: number | null;
  longestSessionDurationMs: number | null;
  behaviour: {summary: BehaviourSummary; quality: BehaviourDataQuality} | null;
  comparisons: UsageComparison[];
  /** Opt-in for consumers that apply additional reducers to the same local read. */
  source?: UsageRangeSnapshot;
  provenance: {
    usesAndroidEvents: boolean;
    includesSavedSessions: boolean;
    includesLegacyAggregates: boolean;
  };
};

export type UsageSnapshotResult = UsageIntelligenceSnapshot | {
  status: 'unavailable';
  selectedRange: UsageSnapshotRequest;
  permission: 'denied' | 'revoked' | 'unknown';
  reason: 'permission' | 'native-unavailable' | 'read-error' | 'invalid-range';
} | {
  status: 'stale';
  selectedRange: UsageSnapshotRequest;
  permission: 'unknown';
  reason: 'lifecycle-changed';
};

function parseDay(date: string): Date {
  return new Date(`${date}T12:00:00`);
}

function overlap(window: UsageWindow, start: number, end: number): number {
  return Math.max(0, Math.min(end, window.endMs) - Math.max(start, window.startMs));
}

function elapsed(windows: UsageWindow[]): number {
  let duration = 0;
  let end = 0;
  for (const window of [...windows].sort((a, b) => a.startMs - b.startMs)) {
    duration += Math.max(0, window.endMs - Math.max(end, window.startMs));
    end = Math.max(end, window.endMs);
  }
  return duration;
}

export function summarizeUsageDays(
  raw: UsageRangeSnapshot,
  {startDate, endDate, packageName}: UsageSnapshotRequest,
): {daily: UsageSnapshotDay[]; observedMs: number} {
  const recordsByDay = new Map<string, {completedMs: number; legacyMs: number}>();
  for (const row of raw.records ?? []) {
    if (row.usageDate < startDate || row.usageDate > endDate ||
        (packageName !== undefined && row.packageName !== packageName)) continue;
    const day = recordsByDay.get(row.usageDate) ?? {completedMs: 0, legacyMs: 0};
    if (row.source === 'legacy-aggregate') day.legacyMs += row.totalTimeInForeground;
    else day.completedMs += row.totalTimeInForeground;
    recordsByDay.set(row.usageDate, day);
  }

  const daily: UsageSnapshotDay[] = [];
  let observedMs = 0;
  let firstWindow = 0;
  for (let day = shiftLocalDate(parseDay(startDate), 0); formatLocalDate(day) <= endDate; day = shiftLocalDate(day, 1)) {
    const date = formatLocalDate(day);
    const startOfDay = day.getTime();
    const endOfDay = Math.min(raw.snapshotAtMs, shiftLocalDate(day, 1).getTime());
    const duration = Math.max(0, endOfDay - startOfDay);
    while (firstWindow < raw.observed.length && raw.observed[firstWindow].endMs <= startOfDay) firstWindow++;
    let known = 0;
    for (let index = firstWindow; index < raw.observed.length && raw.observed[index].startMs < endOfDay; index++) {
      known += overlap(raw.observed[index], startOfDay, endOfDay);
    }
    observedMs += known;
    const row = recordsByDay.get(date);
    const coverage = known === 0 ? 'missing' : known >= duration ? 'observed' : 'partial';
    const completedMs = row?.completedMs || (coverage === 'observed' ? 0 : null);
    const legacyMs = row?.legacyMs ?? 0;
    daily.push({date, coverage, completedMs, legacyMs,
      recordedMs: legacyMs > 0 || completedMs !== null ? (completedMs ?? 0) + legacyMs : null});
  }
  return {daily, observedMs};
}

/** Build dashboard/report inputs from one canonical read and the existing behaviour reducer. */
export function summarizeUsageSnapshot(
  raw: UsageRangeSnapshot,
  request: UsageSnapshotRequest,
  receivedAtMs = Date.now(),
): UsageIntelligenceSnapshot {
  const {startDate, endDate, packageName} = request;
  const rangeStart = shiftLocalDate(parseDay(startDate), 0);
  const end = Math.min(raw.snapshotAtMs, shiftLocalDate(parseDay(endDate), 1).getTime());
  const selectedMs = Math.max(0, end - rangeStart.getTime());
  const scoped = {startDate, endDate};
  const query: BehaviourQuery = packageName === undefined ? {...scoped, scope: 'overall'}
    : {...scoped, scope: 'application', packageName};
  const dataset = prepareBehaviourDataset(raw.sessions, query);
  const summary = calculateBehaviourSummary(dataset);
  const applications = new Map<string, UsageSnapshotApplication>();
  const appFor = (name: string) => {
    const item = applications.get(name) ?? {
      packageName: name, appName: null, completedMs: 0, provisionalMs: 0, legacyMs: 0, recordedMs: 0,
    };
    applications.set(name, item);
    return item;
  };
  for (const row of raw.records ?? []) {
    if (row.usageDate < startDate || row.usageDate > endDate ||
        (packageName !== undefined && row.packageName !== packageName)) continue;
    const app = appFor(row.packageName);
    app.appName ??= row.appName;
    if (row.source === 'legacy-aggregate') app.legacyMs += row.totalTimeInForeground;
  }
  for (const session of dataset.sessions) appFor(session.packageName).completedMs += session.durationMs;

  const active = raw.provisional;
  const provisionalUsageMs = active && (packageName === undefined || active.packageName === packageName)
    ? overlap(active, rangeStart.getTime(), end) : 0;
  if (active && provisionalUsageMs > 0) appFor(active.packageName).provisionalMs = provisionalUsageMs;

  const {daily, observedMs} = summarizeUsageDays(raw, request);
  const allApps = Array.from(applications.values(), app => ({...app, recordedMs: app.completedMs + app.legacyMs}))
    .sort((a, b) => (b.recordedMs + b.provisionalMs) - (a.recordedMs + a.provisionalMs));
  const complete = selectedMs > 0 && observedMs >= selectedMs;
  const hasCompletedData = complete || dataset.sessions.length > 0;
  const completedUsageMs = hasCompletedData ? summary.totalDurationMs : null;
  const recordedDays = daily.filter(day => day.recordedMs !== null).length;
  const recordedUsageMs = recordedDays > 0
    ? daily.reduce((sum, day) => sum + (day.recordedMs ?? 0), 0) : completedUsageMs;
  const completedWindows = dataset.sessions.map(session => ({startMs: session.startTimestamp, endMs: session.endTimestamp}));
  const elapsedCompletedMs = hasCompletedData ? elapsed(completedWindows) : null;
  const activeWindow = active && provisionalUsageMs > 0
    ? {startMs: Math.max(active.startMs, rangeStart.getTime()), endMs: Math.min(active.endMs, end)} : null;
  const comparisons = (request.comparisons ?? []).map(period => compareUsagePeriods(raw, period, packageName));
  const selectedSources = raw.sessions.filter(session => session.startTimestamp < end &&
    session.endTimestamp > rangeStart.getTime() && (packageName === undefined || session.packageName === packageName));
  return {
    status: complete ? 'available' : recordedUsageMs !== null || observedMs > 0 || provisionalUsageMs > 0
      ? 'partial' : 'insufficient',
    permission: 'granted', selectedRange: request, timeZoneId: raw.timeZoneId,
    generatedAtMs: raw.snapshotAtMs, collectionStartMs: raw.collectionStartMs,
    freshnessMs: Math.max(0, receivedAtMs - raw.snapshotAtMs),
    observedMs, selectedMs, recordedUsageMs, completedUsageMs, provisionalUsageMs,
    appAttributedUsageMs: completedUsageMs !== null || provisionalUsageMs > 0
      ? (completedUsageMs ?? 0) + provisionalUsageMs : null,
    elapsedCompletedMs, elapsedActiveMs: activeWindow
      ? elapsed([...completedWindows, activeWindow]) : elapsedCompletedMs,
    averageDailyUsageMs: recordedUsageMs !== null && recordedDays > 0 ? recordedUsageMs / recordedDays : null,
    recordedDays, applications: allApps, mostUsedApplications: allApps.slice(0, 5), daily,
    recordedSessionCount: dataset.sessions.length,
    averageSessionDurationMs: summary.hasRecordedSessions ? summary.averageSessionDurationMs : null,
    longestSessionDurationMs: summary.hasRecordedSessions ? summary.longestSessionDurationMs : null,
    behaviour: hasCompletedData ? {summary, quality: dataset.quality} : null,
    comparisons,
    ...(request.includeSource && {source: raw}),
    provenance: {
      usesAndroidEvents: selectedSources.some(row => row.source === 'usage-events') || provisionalUsageMs > 0,
      includesSavedSessions: selectedSources.some(row => row.source === 'saved-sessions'),
      includesLegacyAggregates: allApps.some(app => app.legacyMs > 0),
    },
  };
}

const summaries = new Map<string, Promise<UsageSnapshotResult>>();

function failure(selectedRange: UsageSnapshotRequest, error?: unknown): UsageSnapshotResult {
  if (error instanceof StaleUsageSnapshotError) {
    return {status: 'stale', selectedRange, permission: 'unknown', reason: 'lifecycle-changed'};
  }
  const code = (error as {code?: string} | null)?.code;
  if (code === 'USAGE_ACCESS_REQUIRED' || code === 'USAGE_ACCESS_REVOKED') {
    return {status: 'unavailable', selectedRange, reason: 'permission',
      permission: code === 'USAGE_ACCESS_REQUIRED' ? 'denied' : 'revoked'};
  }
  return {status: 'unavailable', selectedRange, permission: 'unknown', reason: error ? 'read-error' : 'native-unavailable'};
}

export function getUsageIntelligenceSnapshot(request: UsageSnapshotRequest): Promise<UsageSnapshotResult> {
  const now = new Date();
  const today = formatLocalDate(now);
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && formatLocalDate(parseDay(date)) === date;
  if (!valid(request.startDate) || !valid(request.endDate) || request.startDate > request.endDate ||
      request.endDate > today || request.startDate < formatLocalDate(shiftLocalDate(parseDay(request.endDate), -61)) ||
      (request.comparisons?.length && request.endDate !== today) ||
      (request.packageName !== undefined && request.packageName.trim() === '')) {
    return Promise.resolve({status: 'unavailable', selectedRange: request, permission: 'unknown', reason: 'invalid-range'});
  }
  const comparisons = Array.from(new Set(request.comparisons)).sort();
  const selectedRange = {...request, comparisons};
  const key = JSON.stringify([getUsageSnapshotGeneration(), request.startDate, request.endDate,
    request.packageName, comparisons, request.includeSource === true]);
  const pending = summaries.get(key);
  if (pending) return pending;
  const from = comparisons.reduce((earliest, period) => {
    const candidate = comparisonDateRange(period, now).startDate;
    return candidate < earliest ? candidate : earliest;
  }, request.startDate);
  const summary = getUsageRangeSnapshot(from, request.endDate, true)
    .then(data => data ? summarizeUsageSnapshot(data, selectedRange) : failure(selectedRange))
    .catch(error => failure(selectedRange, error))
    .finally(() => summaries.delete(key));
  summaries.set(key, summary);
  return summary;
}
