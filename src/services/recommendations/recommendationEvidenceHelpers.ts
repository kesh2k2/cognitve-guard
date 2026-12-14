import { formatLocalDate } from '../usage/usageHistoryService';
import { shiftLocalDate } from '../usage/usageComparisonService';
import type { UsageWindow } from '../usage/usageRangeService';
import type {
  EvidenceComparison,
  EvidencePeriod,
  RecommendationEvidence,
} from './recommendationTypes';

export const localStart = (date: string) =>
  new Date(`${date}T00:00:00`).getTime();
export const dateOf = (ms: number) => formatLocalDate(new Date(ms));
export const rangeOf = (
  startDate: string,
  endDate: string,
  asOf: number,
): EvidencePeriod => ({
  startDate,
  endDate,
  startMs: localStart(startDate),
  endMs: Math.min(
    asOf,
    shiftLocalDate(new Date(localStart(endDate)), 1).getTime(),
  ),
});
export const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const percent = (n: number, d: number) => (d > 0 ? (100 * n) / d : 0);
export const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

export function coverageFor(
  windows: readonly UsageWindow[],
  start: number,
  end: number,
) {
  if (end <= start) return 0;
  const observed = windows.reduce(
    (sum, window) =>
      sum +
      Math.max(
        0,
        Math.min(end, window.endMs) - Math.max(start, window.startMs),
      ),
    0,
  );
  return Math.min(1, observed / (end - start));
}

export function comparison(
  value: number,
  earlier: number,
  period: EvidencePeriod,
  reliableDays: number,
): EvidenceComparison {
  return {
    value: earlier,
    period,
    reliableDays,
    difference: value - earlier,
    percentage: earlier > 0 ? ((value - earlier) / earlier) * 100 : null,
  };
}

export type Reading = Pick<
  RecommendationEvidence,
  'metric' | 'label' | 'value' | 'unit' | 'eligibleRecords' | 'source'
> &
  Partial<
    Omit<
      RecommendationEvidence,
      'metric' | 'label' | 'value' | 'unit' | 'eligibleRecords' | 'source'
    >
  >;

export function windowsByLocalDay(period: EvidencePeriod) {
  const days: EvidencePeriod[] = [];
  for (let start = period.startMs; start < period.endMs; ) {
    const next = shiftLocalDate(new Date(start), 1).getTime();
    const date = dateOf(start);
    days.push({
      startDate: date,
      endDate: date,
      startMs: start,
      endMs: Math.min(next, period.endMs),
    });
    start = next;
  }
  return days;
}

export function groupBy<T, K>(items: readonly T[], key: (item: T) => K) {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const id = key(item);
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
  }
  return groups;
}

export function strongest<K, T>(
  groups: ReadonlyMap<K, T>,
  count: (value: T) => number,
) {
  return [...groups].sort(
    ([a, av], [b, bv]) => count(bv) - count(av) || order(String(a), String(b)),
  )[0];
}

export function eventDates(
  timestamps: readonly number[],
  reliable: ReadonlySet<string>,
) {
  const dates = [...new Set(timestamps.map(dateOf))].sort();
  return {
    supportingDays: dates.filter(date => reliable.has(date)).length,
    latestDate: dates.at(-1),
  };
}
