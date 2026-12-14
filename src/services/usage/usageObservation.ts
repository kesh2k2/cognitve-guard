import type { UsageRangeSnapshot, UsageWindow } from './usageRangeService';
import { formatLocalDate } from './usageHistoryService';

export function observationCheck(windows: readonly UsageWindow[]) {
  const merged: UsageWindow[] = [];
  for (const window of windows) {
    const last = merged[merged.length - 1];
    if (last && last.endMs >= window.startMs)
      last.endMs = Math.max(last.endMs, window.endMs);
    else merged.push({ ...window });
  }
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
