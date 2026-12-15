import type { UsageWindow } from './usageRangeService';

/** Input is chronological by start time. The returned windows are independent copies. */
export function unionUsageWindows(
  windows: readonly UsageWindow[],
): UsageWindow[] {
  const union: UsageWindow[] = [];
  for (const window of windows) {
    const last = union[union.length - 1];
    if (last && last.endMs >= window.startMs) {
      last.endMs = Math.max(last.endMs, window.endMs);
    } else {
      union.push({ ...window });
    }
  }
  return union;
}

export function intersectUsageWindows(
  left: readonly UsageWindow[],
  right: readonly UsageWindow[],
): UsageWindow[] {
  const result: UsageWindow[] = [];
  let a = 0;
  let b = 0;
  while (a < left.length && b < right.length) {
    const startMs = Math.max(left[a].startMs, right[b].startMs);
    const endMs = Math.min(left[a].endMs, right[b].endMs);
    if (startMs < endMs) result.push({ startMs, endMs });
    if (left[a].endMs <= right[b].endMs) a++;
    else b++;
  }
  return result;
}

export function usageWindowDuration(windows: readonly UsageWindow[]): number {
  return windows.reduce(
    (sum, window) => sum + window.endMs - window.startMs,
    0,
  );
}
