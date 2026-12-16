import type { UsageRangeSnapshot, UsageWindow } from './usageRangeService';
import { formatLocalDate } from './usageHistoryService';
import { unionUsageWindows } from './usageIntervals';

/** Windows are chronological and already merged by the shared range reader. */
export function summarizeObservationWindow(
  windows: readonly UsageWindow[],
  start: number,
  end: number,
) {
  const expectedMs = Math.max(0, end - start);
  let observedMs = 0;
  let gapCount = 0;
  let cursor = start;
  if (expectedMs > 0) {
    for (const window of windows) {
      if (window.endMs <= cursor) continue;
      if (window.startMs >= end) break;
      const from = Math.max(cursor, window.startMs);
      const until = Math.min(end, window.endMs);
      if (from > cursor) gapCount++;
      observedMs += until - from;
      cursor = until;
    }
    if (cursor < end) gapCount++;
  }
  const gapMs = expectedMs - observedMs;
  const classification =
    expectedMs === 0
      ? 'unelapsed'
      : observedMs === 0
      ? 'missing'
      : gapMs === 0
      ? 'observed'
      : 'partial';
  return { expectedMs, observedMs, gapMs, gapCount, classification } as const;
}

export function observationCheck(windows: readonly UsageWindow[]) {
  const merged = unionUsageWindows(windows);
  return (start: number, end: number): boolean => {
    let low = 0;
    let high = merged.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (merged[middle].endMs <= start) low = middle + 1;
      else high = middle;
    }
    const window = merged[low];
    return (
      window !== undefined && window.startMs <= start && window.endMs >= end
    );
  };
}

export function agreesWithLocalClock(
  raw: UsageRangeSnapshot,
  date: string,
): boolean {
  const midnight = (day: string) => new Date(`${day}T00:00:00`).getTime();
  return (
    raw.localDate === date &&
    formatLocalDate(new Date(raw.snapshotAtMs)) === date &&
    raw.rangeStartMs === midnight(raw.startDate) &&
    (raw.localDayStartMs === undefined ||
      raw.localDayStartMs === midnight(date))
  );
}
