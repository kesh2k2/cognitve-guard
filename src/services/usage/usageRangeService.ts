import {NativeModules, Platform} from 'react-native';
import {isValidSession} from './usageSessionService';
import type {AppUsageSession} from './usageSessionService';
import type {HistoricalAppUsage} from './usageHistoryService';
import {formatLocalDate} from './usageHistoryService';

export type UsageWindow = {startMs: number; endMs: number};
export type UsageRangeSnapshot = {
  startDate: string;
  endDate: string;
  localDate: string;
  localDayStartMs?: number;
  timeZoneId: string;
  todayCoverage?: 'observed' | 'partial' | 'unavailable';
  snapshotAtMs: number;
  rangeStartMs: number;
  rangeEndMs: number;
  collectionStartMs: number;
  comparisonThroughMs: number;
  sessions: AppUsageSession[];
  observed: UsageWindow[];
  provisional: (UsageWindow & {packageName: string}) | null;
  records?: HistoricalAppUsage[];
};

function isTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isWindow(value: UsageWindow): boolean {
  return value != null && isTime(value.startMs) && isTime(value.endMs) && value.startMs < value.endMs;
}

async function readUsageRangeSnapshot(
  startDate: string,
  endDate: string,
  includeDaily = false,
): Promise<UsageRangeSnapshot | null> {
  const native = NativeModules.UsageStatsModule;
  if (Platform.OS !== 'android' || typeof native?.getUsageRangeSnapshot !== 'function') return null;
  const data: UsageRangeSnapshot = await native.getUsageRangeSnapshot(startDate, endDate, includeDaily);
  if (!data || data.startDate !== startDate || data.endDate !== endDate ||
      typeof data.timeZoneId !== 'string' || typeof data.localDate !== 'string' ||
      (data.localDayStartMs !== undefined && !isTime(data.localDayStartMs)) ||
      !isTime(data.snapshotAtMs) || !isTime(data.rangeStartMs) || !isTime(data.rangeEndMs) ||
      !isTime(data.collectionStartMs) || !isTime(data.comparisonThroughMs) ||
      data.comparisonThroughMs > data.snapshotAtMs || data.rangeStartMs > data.rangeEndMs ||
      !Array.isArray(data.sessions) || !data.sessions.every(isValidSession) ||
      !Array.isArray(data.observed) || !data.observed.every((window, i, all) =>
        isWindow(window) && window.startMs >= data.rangeStartMs && window.endMs <= data.rangeEndMs &&
        (i === 0 || all[i - 1].endMs <= window.startMs)) ||
      (data.provisional !== null && (!isWindow(data.provisional) || !data.provisional.packageName)) ||
      (includeDaily && !Array.isArray(data.records)) ||
      (data.records && !data.records.every(row => row && typeof row.packageName === 'string' &&
        typeof row.usageDate === 'string' && isTime(row.totalTimeInForeground)))) {
    throw new InvalidUsageRangeSnapshotError('Invalid usage range snapshot.');
  }
  return data;
}

type PendingRange = {start: string; end: string; includeDaily: boolean; promise: Promise<UsageRangeSnapshot | null>};
const inFlight = new Set<PendingRange>();
let generation = 0;
let dateContext = '';
const invalidationListeners = new Set<() => void>();

export class StaleUsageSnapshotError extends Error {}
export class InvalidUsageRangeSnapshotError extends Error {}

export function invalidateUsageSnapshots(): void {
  generation++;
  inFlight.clear();
  for (const notify of invalidationListeners) notify();
}

export function subscribeUsageSnapshotInvalidation(notify: () => void): () => void {
  invalidationListeners.add(notify);
  return () => { invalidationListeners.delete(notify); };
}

export function readUsageSnapshotRevision(): number {
  return generation;
}

export function getUsageClockKey(now = new Date()): string {
  return `${formatLocalDate(now)}:${now.getTimezoneOffset()}:${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
}

export function getUsageSnapshotGeneration(): number {
  const context = getUsageClockKey();
  if (dateContext !== context) {
    const previous = dateContext;
    dateContext = context;
    if (previous) invalidateUsageSnapshots();
  }
  return generation;
}

export function getUsageRangeSnapshot(start: string, end: string, includeDaily = false): Promise<UsageRangeSnapshot | null> {
  const expected = getUsageSnapshotGeneration();
  for (const pending of inFlight) {
    if (pending.start <= start && pending.end >= end && (!includeDaily || pending.includeDaily)) return pending.promise;
  }

  const promise = readUsageRangeSnapshot(start, end, includeDaily).then(
    data => {
      if (expected !== getUsageSnapshotGeneration()) throw new StaleUsageSnapshotError();
      return data;
    },
    error => {
      if (expected !== getUsageSnapshotGeneration()) throw new StaleUsageSnapshotError();
      throw error;
    },
  ).finally(() => inFlight.delete(entry));
  const entry = {start, end, includeDaily, promise};
  inFlight.add(entry);
  return promise;
}
