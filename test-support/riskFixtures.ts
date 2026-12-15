import {
  assembleRiskEvidence,
  riskPeriodDates,
} from '../src/services/risk/riskEvidenceService';
import type { RiskPeriod } from '../src/services/risk/riskTypes';
import { formatLocalDate } from '../src/services/usage/usageHistoryService';
import { shiftLocalDate } from '../src/services/usage/usageComparisonService';
import type { UsageRangeSnapshot } from '../src/services/usage/usageRangeService';
import type { AppUsageSession } from '../src/services/usage/usageSessionService';

export const minute = 60_000;
export const today = '2026-06-18';
export const midnight = (date: string) =>
  new Date(`${date}T00:00:00`).getTime();
export const now = midnight(today) + 12 * 60 * minute;
export const day = (offset: number) =>
  formatLocalDate(shiftLocalDate(new Date(now), offset));
const auth = {
  permissionGeneration: '10',
  historyRevision: 3,
  clockKey: 'test',
};

export function visit(
  offset: number,
  startMinutes: number,
  minutes: number,
  packageName = 'a',
): AppUsageSession {
  const usageDate = day(offset);
  const startTimestamp = midnight(usageDate) + startMinutes * minute;
  return {
    packageName,
    usageDate,
    startTimestamp,
    endTimestamp: startTimestamp + minutes * minute,
    durationMs: minutes * minute,
    source: 'saved-sessions',
  };
}

export function rawFixture(
  period: RiskPeriod = 'week',
  sessions: AppUsageSession[] = [],
): UsageRangeSnapshot {
  const dates = riskPeriodDates(period, today);
  const startDate = dates.earlierStart ?? dates.startDate;
  const from = midnight(startDate);
  return {
    startDate,
    endDate: today,
    rangeStartMs: from,
    rangeEndMs: now,
    localDate: today,
    localDayStartMs: midnight(today),
    snapshotAtMs: now,
    collectionStartMs: from,
    comparisonThroughMs: now,
    timeZoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
    observed: [{ startMs: from, endMs: now }],
    sessions,
    records: [],
    provisional: null,
  };
}

export const evidenceFor = (raw = rawFixture(), period: RiskPeriod = 'week') =>
  assembleRiskEvidence(raw, period, auth);

export function formulaEvidence() {
  const evidence = evidenceFor();
  return {
    ...evidence,
    completedElapsedMs: 6 * 360 * minute,
    nightDays: evidence.effectiveDates.map(date => ({
      date,
      durationMs: 90 * minute,
    })),
    patterns: {
      ...evidence.patterns,
      eligibleTransitions: 60,
      switches: 60,
      quickSwitches: 30,
      returns: 60,
      checks: 30,
      visits: 100,
      briefVisits: 60,
      visitActiveMs: 240 * minute,
      activeMs: 240 * minute,
      longestActiveMs: 75 * minute,
      extendedActiveMs: 84 * minute,
      blockSessions: 100,
    },
    historical: {
      ...evidence.historical,
      comparison: {
        currentMs: 155 * minute,
        previousMs: 100 * minute,
        differenceMs: 55 * minute,
        percentChange: 55,
        trend: 'increase' as const,
        baseline: 'positive' as const,
      },
    },
  };
}
