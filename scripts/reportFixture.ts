import { formatLocalDate } from '../src/services/usage/usageHistoryService';
import type { UsageRangeSnapshot } from '../src/services/usage/usageRangeService';

export const fixtureNow = new Date(2026, 5, 21, 12).getTime();
export const fixtureDates = { startDate: '2026-06-15', endDate: '2026-06-21' };
export const fixtureEarlier = '2026-06-08';

/** Visits within one sequence share a covered gap. Separate sequences use a long gap. */
export function reportFixture(appCount = 6, dense = false): UsageRangeSnapshot {
  const startDate = '2026-06-08';
  const rangeStartMs = new Date(2026, 5, 8).getTime();
  const packageId = (index: number) =>
    `synthetic.secret.${String(index).padStart(3, '0')}`;
  const sessions: UsageRangeSnapshot['sessions'] = [];
  const records: NonNullable<UsageRangeSnapshot['records']> = [];
  const observed: UsageRangeSnapshot['observed'] = [];
  const add = (app: number, startTimestamp: number, durationMs: number) => {
    const packageName = packageId(app);
    const usageDate = formatLocalDate(new Date(startTimestamp));
    sessions.push({
      packageName,
      usageDate,
      startTimestamp,
      endTimestamp: startTimestamp + durationMs,
      durationMs,
      source: 'usage-events',
    });
    const existing = records.find(
      row => row.packageName === packageName && row.usageDate === usageDate,
    );
    if (existing) {
      existing.totalTimeInForeground += durationMs;
      existing.lastTimeStamp = startTimestamp + durationMs;
    } else
      records.push({
        packageName,
        usageDate,
        firstTimeStamp: startTimestamp,
        lastTimeStamp: startTimestamp + durationMs,
        totalTimeInForeground: durationMs,
        source: 'usage-events',
        appName:
          app === 0
            ? 'Private Reader with an exceptionally long application name for testing'
            : `Private App ${app}`,
      });
  };
  for (let day = 8; day <= 21; day++) {
    const midnight = new Date(2026, 5, day).getTime();
    if (day !== 18)
      observed.push({
        startMs: day === 17 ? midnight + 6 * 3_600_000 : midnight,
        endMs: day === 21 ? fixtureNow : new Date(2026, 5, day + 1).getTime(),
      });
    if (day >= 15 && day !== 18 && day !== 19) {
      const start = midnight + (day % 3 === 0 ? 2 : 8) * 3_600_000;
      for (let visit = 0; visit < 18; visit++)
        add(visit % appCount, start + visit * 115_000, 100_000);
    }
    if (day < 15 && day !== 12) add(0, midnight + 3_600_000, 2_400_000);
  }
  if (dense) {
    let cursor = new Date(2026, 5, 20, 10).getTime();
    for (let a = 0; a < appCount; a++) {
      for (let b = a + 1; b < appCount; b++) {
        add(a, cursor, 5000);
        add(b, cursor + 10_000, 5000);
        cursor += 140_000;
        if (cursor > new Date(2026, 5, 20, 23).getTime()) break;
      }
      if (cursor > new Date(2026, 5, 20, 23).getTime()) break;
    }
  }
  sessions.sort((a, b) => a.startTimestamp - b.startTimestamp);
  return {
    startDate,
    endDate: fixtureDates.endDate,
    localDate: fixtureDates.endDate,
    timeZoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
    snapshotAtMs: fixtureNow,
    rangeStartMs,
    rangeEndMs: fixtureNow,
    collectionStartMs: rangeStartMs,
    comparisonThroughMs: fixtureNow - 10_000,
    sessions,
    records,
    observed,
    provisional: {
      packageName: packageId(1),
      startMs: fixtureNow - 10_000,
      endMs: fixtureNow,
    },
  };
}
