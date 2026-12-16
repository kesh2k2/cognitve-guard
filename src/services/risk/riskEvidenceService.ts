import { prepareBehaviourDataset } from '../behaviour/behaviourDataService';
import type { BehaviourDataset } from '../behaviour/behaviourTypes';
import { isNightTimeHour } from '../usage/hourlyAnalyticsService';
import { visitLocalHours } from '../usage/sessionAnalyticsService';
import {
  compareCompletedElapsedUsage,
  shiftLocalDate,
} from '../usage/usageComparisonService';
import { formatLocalDate } from '../usage/usageHistoryService';
import {
  intersectUsageWindows,
  unionUsageWindows,
  usageWindowDuration,
} from '../usage/usageIntervals';
import {
  agreesWithLocalClock,
  summarizeObservationWindow,
} from '../usage/usageObservation';
import type { AppUsageSession } from '../usage/usageSessionService';
import { isValidSession } from '../usage/usageSessionService';
import type {
  UsageRangeSnapshot,
  UsageWindow,
} from '../usage/usageRangeService';
import { defaultRiskConfig } from './riskConfig';
import { measureRiskPatterns } from './riskPatternEvidence';
import { freezeRisk } from './riskTypes';
import type { RiskPeriod } from './riskTypes';

const localDay = (date: string) => new Date(`${date}T00:00:00`);
const dateAt = (date: string, offset: number) =>
  formatLocalDate(shiftLocalDate(localDay(date), offset));
const dayStart = (date: string) => localDay(date).getTime();
const windowsOf = (dataset: BehaviourDataset) =>
  dataset.sessions.map(session => ({
    startMs: session.startTimestamp,
    endMs: session.endTimestamp,
  }));
const durationWithin = (
  windows: readonly UsageWindow[],
  scope: UsageWindow[],
) => usageWindowDuration(intersectUsageWindows(windows, scope));

export function riskPeriodDates(period: RiskPeriod, date: string) {
  const dates =
    period === 'today' ? 1 : defaultRiskConfig.periods[period].dates;
  return {
    startDate: dateAt(date, 1 - dates),
    endDate: date,
    earlierStart: period === 'today' ? null : dateAt(date, 1 - 2 * dates),
    dates,
  };
}

export type RiskAuthorisation = Readonly<{
  permissionGeneration: string;
  historyRevision: number;
  clockKey: string;
}>;

function nightWindows(startMs: number, endMs: number): UsageWindow[] {
  const windows: UsageWindow[] = [];
  let cursor = startMs;
  visitLocalHours(startMs, endMs, (hour, ms) => {
    if (isNightTimeHour(hour))
      windows.push({ startMs: cursor, endMs: cursor + ms });
    cursor += ms;
  });
  return unionUsageWindows(windows);
}

function measureNightOverlap(
  records: readonly UsageWindow[],
  scope: UsageWindow[],
): boolean {
  // Intersect one record at a time: the chronological records can overlap.
  let latestEnd = -Infinity;
  for (const record of records) {
    if (
      record.startMs < latestEnd &&
      durationWithin(
        [{ startMs: record.startMs, endMs: Math.min(record.endMs, latestEnd) }],
        scope,
      ) > 0
    )
      return true;
    latestEnd = Math.max(latestEnd, record.endMs);
  }
  return false;
}

export class InvalidRiskEvidenceError extends Error {}

type DayExclusion =
  | 'IN_PROGRESS'
  | 'BEFORE_COLLECTION'
  | 'OBSERVATION_GAPS'
  | 'NO_OBSERVATION'
  | 'LEGACY_TOTALS'
  | 'PROVISIONAL_USAGE';
type Source =
  | NonNullable<AppUsageSession['source']>
  | 'unspecified'
  | 'legacy-aggregate';

function dateSources(
  sessions: readonly AppUsageSession[],
  start: number,
  end: number,
) {
  const sources = new Map<string, Set<Source>>();
  for (const session of sessions) {
    if (!isValidSession(session)) continue;
    let from = Math.max(start, session.startTimestamp);
    const until = Math.min(end, session.endTimestamp);
    while (from < until) {
      const date = formatLocalDate(new Date(from));
      const day = sources.get(date) ?? new Set<Source>();
      day.add(session.source ?? 'unspecified');
      sources.set(date, day);
      from = dayStart(dateAt(date, 1));
    }
  }
  return sources;
}

export function assembleRiskEvidence(
  raw: UsageRangeSnapshot,
  period: RiskPeriod,
  authorisation: RiskAuthorisation,
) {
  const range = riskPeriodDates(period, raw.localDate);
  if (
    !agreesWithLocalClock(raw, raw.localDate) ||
    raw.rangeStartMs > dayStart(range.earlierStart ?? range.startDate) ||
    raw.rangeEndMs < raw.snapshotAtMs ||
    !raw.records
  ) {
    throw new InvalidRiskEvidenceError(
      'Risk evidence is missing the requested local range.',
    );
  }
  const legacyDates = new Set(
    raw.records
      .filter(
        row =>
          row.source === 'legacy-aggregate' && row.totalTimeInForeground > 0,
      )
      .map(row => row.usageDate),
  );
  // A future-ending row cannot represent completed activity at snapshot time.
  const completedRecords = raw.sessions.filter(
    row => row?.endTimestamp <= raw.snapshotAtMs,
  );
  const malformed = raw.sessions.length - completedRecords.length;
  const current = prepareBehaviourDataset(completedRecords, {
    startDate: range.startDate,
    endDate: range.endDate,
    scope: 'overall',
  });
  const invalid = current.quality.invalidSessionCount + malformed;
  const observed = unionUsageWindows(raw.observed);
  const currentRecords = windowsOf(current);
  const currentElapsed = unionUsageWindows(currentRecords);
  const provisional = raw.provisional
    ? [{ startMs: raw.provisional.startMs, endMs: raw.provisional.endMs }]
    : [];

  const dayEvidence = (date: string) => {
    const startMs = dayStart(date);
    const endMs = dayStart(dateAt(date, 1));
    const elapsedEnd = Math.min(raw.snapshotAtMs, endMs);
    const window = [{ startMs, endMs: elapsedEnd }];
    const legacy = legacyDates.has(date);
    const provisionalMs = durationWithin(provisional, window);
    const completed = date < raw.localDate;
    const coverage = summarizeObservationWindow(observed, startMs, elapsedEnd);
    const full = coverage.classification === 'observed';
    const exclusions: DayExclusion[] = [];
    if (!completed) exclusions.push('IN_PROGRESS');
    if (startMs < raw.collectionStartMs) exclusions.push('BEFORE_COLLECTION');
    if (coverage.classification === 'partial')
      exclusions.push('OBSERVATION_GAPS');
    if (coverage.classification === 'missing')
      exclusions.push('NO_OBSERVATION');
    if (legacy) exclusions.push('LEGACY_TOTALS');
    if (provisionalMs > 0) exclusions.push('PROVISIONAL_USAGE');
    return {
      date,
      startMs,
      endMs,
      elapsedEnd,
      completed,
      full,
      coverageState: coverage.classification,
      observedMs: coverage.observedMs,
      expectedMs: coverage.expectedMs,
      gapMs: coverage.gapMs,
      gapCount: coverage.gapCount,
      exclusions,
      legacy,
      provisionalMs,
    };
  };

  const sources = dateSources(
    completedRecords,
    dayStart(range.startDate),
    raw.snapshotAtMs,
  );
  let firstNightRecord = 0;
  const days = Array.from({ length: range.dates }, (_, offset) => {
    const day = dayEvidence(dateAt(range.startDate, offset));
    const { startMs, elapsedEnd } = day;
    const window = [{ startMs, endMs: elapsedEnd }];
    const nightScope = nightWindows(startMs, elapsedEnd);
    const expectedNightMs = usageWindowDuration(nightScope);
    const observedNightMs = durationWithin(observed, nightScope);
    while (
      firstNightRecord < currentRecords.length &&
      currentRecords[firstNightRecord].endMs <= startMs
    ) {
      firstNightRecord++;
    }
    let last = firstNightRecord;
    while (
      last < currentRecords.length &&
      currentRecords[last].startMs < elapsedEnd
    )
      last++;
    return {
      ...day,
      sources: [
        ...(sources.get(day.date) ?? []),
        ...(day.legacy ? ['legacy-aggregate' as const] : []),
      ],
      completedMs: durationWithin(currentElapsed, window),
      expectedNightMs,
      observedNightMs,
      nightMs: durationWithin(currentElapsed, nightScope),
      nightOverlap: measureNightOverlap(
        currentRecords.slice(firstNightRecord, last),
        nightScope,
      ),
      nightProvisionalMs: durationWithin(provisional, nightScope),
    };
  });

  const completedDays = days.filter(day => day.completed);
  const eligibleDays = completedDays.filter(
    day => day.full && !day.legacy && !day.provisionalMs,
  );
  const nightDays = completedDays.filter(
    day =>
      day.expectedNightMs > 0 &&
      day.observedNightMs === day.expectedNightMs &&
      !day.legacy &&
      !day.nightProvisionalMs &&
      !day.nightOverlap,
  );
  const runs = unionUsageWindows(
    eligibleDays.map(({ startMs, endMs }) => ({ startMs, endMs })),
  );
  const patterns = measureRiskPatterns(
    current,
    period === 'today'
      ? intersectUsageWindows(observed, [
          { startMs: days[0].startMs, endMs: raw.snapshotAtMs },
        ])
      : runs,
  );
  // Descriptive evidence can use reliable intervals on partial dates. The scoring
  // cohort above, and its denominators, remain exactly as specified by PDBRI.
  const descriptiveDays = period === 'today' ? days : completedDays;
  const descriptiveWindows = unionUsageWindows(
    descriptiveDays
      .filter(day => !day.legacy)
      .map(day => ({ startMs: day.startMs, endMs: day.elapsedEnd })),
  );
  const descriptiveRuns = intersectUsageWindows(observed, descriptiveWindows);
  const descriptivePatterns =
    period === 'today' && !days[0].legacy
      ? patterns
      : measureRiskPatterns(current, descriptiveRuns);
  const recordedMs = descriptiveDays.reduce(
    (sum, day) => sum + day.completedMs,
    0,
  );
  const nightRecordedMs = descriptiveDays.reduce(
    (sum, day) => sum + day.nightMs,
    0,
  );
  const partial = descriptiveDays.some(
    day => !day.full || day.legacy || (day.completed && day.provisionalMs > 0),
  );
  const nightKnown =
    descriptiveDays.some(day => day.expectedNightMs > 0) &&
    descriptiveDays.every(
      day =>
        day.expectedNightMs === day.observedNightMs &&
        !day.legacy &&
        !day.nightProvisionalMs,
    );
  const patternCounts =
    !invalid &&
    !descriptivePatterns.overlappingRecords &&
    descriptiveRuns.length > 0
      ? descriptivePatterns
      : null;
  const confirmedPatternZero =
    !partial && descriptiveDays.every(day => !day.provisionalMs);
  const completedMs =
    !invalid && (recordedMs > 0 || !partial) ? recordedMs : null;
  const today = days[days.length - 1];
  const todayScreenTimeMs =
    period !== 'today' || invalid
      ? null
      : today.provisionalMs > 0
      ? durationWithin(
          unionUsageWindows(
            [...currentElapsed, ...provisional].sort(
              (a, b) => a.startMs - b.startMs,
            ),
          ),
          [{ startMs: today.startMs, endMs: today.elapsedEnd }],
        )
      : completedMs;
  const descriptive = {
    partial,
    completedMs,
    todayScreenTimeMs,
    provisionalMs:
      period === 'today' && days[0].provisionalMs > 0
        ? days[0].provisionalMs
        : null,
    nightMs:
      !invalid && (nightRecordedMs > 0 || nightKnown) ? nightRecordedMs : null,
    switches:
      patternCounts && (patternCounts.switches > 0 || confirmedPatternZero)
        ? patternCounts.switches
        : null,
    checks:
      patternCounts && (patternCounts.checks > 0 || confirmedPatternZero)
        ? patternCounts.checks
        : null,
    longestActiveMs:
      patternCounts &&
      (patternCounts.longestActiveMs > 0 || confirmedPatternZero)
        ? patternCounts.longestActiveMs
        : null,
    briefVisits:
      patternCounts && (patternCounts.briefVisits > 0 || confirmedPatternZero)
        ? patternCounts.briefVisits
        : null,
  };
  const targetDays = completedDays.reduce(
    (sum, day) => sum + day.endMs - day.startMs,
    0,
  );

  const earlierStart = range.earlierStart;
  const historical = earlierStart
    ? prepareBehaviourDataset(completedRecords, {
        startDate: earlierStart,
        endDate: dateAt(range.startDate, -1),
        scope: 'overall',
      })
    : null;
  const pairs: { current: string; historical: string }[] = [];
  let incompatiblePairs = 0;
  let historicalLegacyDates = 0;
  let historicalProvisionalDates = 0;
  let matchedMs = 0;
  let expectedMatchedMs = 0;
  if (earlierStart) {
    completedDays.forEach((day, offset) => {
      const prior = dayEvidence(dateAt(earlierStart, offset));
      const length = day.endMs - day.startMs;
      expectedMatchedMs += length;
      if (length !== prior.endMs - prior.startMs) {
        incompatiblePairs++;
        return;
      }
      if (prior.legacy || day.legacy) historicalLegacyDates++;
      if (prior.provisionalMs || day.provisionalMs)
        historicalProvisionalDates++;
      if (
        !prior.full ||
        !day.full ||
        prior.legacy ||
        day.legacy ||
        prior.provisionalMs ||
        day.provisionalMs ||
        day.endMs > raw.comparisonThroughMs
      )
        return;
      matchedMs += length;
      pairs.push({ current: day.date, historical: prior.date });
    });
  }
  const endCompleted = completedDays[completedDays.length - 1]?.date;
  const matched =
    earlierStart && historical && endCompleted
      ? compareCompletedElapsedUsage(
          raw,
          range.startDate,
          endCompleted,
          earlierStart,
          new Set(pairs.map(pair => pair.current)),
          unionUsageWindows([...windowsOf(historical), ...currentRecords]),
        )
      : null;
  const comparison =
    matched?.matchedMs === matchedMs ? matched?.change ?? null : null;
  if (matched && matched.matchedMs !== matchedMs) incompatiblePairs++;

  return freezeRisk({
    period,
    range,
    snapshotAtMs: raw.snapshotAtMs,
    timeZoneId: raw.timeZoneId,
    collectionStartMs: raw.collectionStartMs,
    authorisation: { ...authorisation },
    days,
    descriptive,
    todayCompletedMs: days[days.length - 1].completedMs,
    effectiveDates: eligibleDays.map(day => day.date),
    excludedDates: days
      .filter(day => !eligibleDays.includes(day))
      .map(day => ({
        date: day.date,
        completed: day.completed,
        fullyObserved: day.full,
        legacy: day.legacy,
        provisional: day.provisionalMs > 0,
      })),
    completedElapsedMs: durationWithin(currentElapsed, runs),
    dayCoverage: {
      observedMs: completedDays.reduce((sum, day) => sum + day.observedMs, 0),
      expectedMs: targetDays,
    },
    patternCoverage: {
      observedMs: usageWindowDuration(runs),
      expectedMs: targetDays,
    },
    nightCoverage: {
      observedMs: completedDays.reduce(
        (sum, day) => sum + day.observedNightMs,
        0,
      ),
      expectedMs: completedDays.reduce(
        (sum, day) => sum + day.expectedNightMs,
        0,
      ),
    },
    nightDays: nightDays.map(day => ({
      date: day.date,
      durationMs: day.nightMs,
    })),
    patterns,
    quality: {
      invalidRecords: invalid,
      duplicateRecords: current.quality.duplicateSessionCount,
      overlappingRecords: current.quality.overlappingSessionCount,
      completedLegacyDates: completedDays.filter(day => day.legacy).length,
      completedProvisionalDates: completedDays.filter(
        day => day.provisionalMs > 0,
      ).length,
      excludedNightOverlaps: completedDays.filter(day => day.nightOverlap)
        .length,
      usesAndroidEvents: completedRecords.some(
        row =>
          row.source === 'usage-events' &&
          row.endTimestamp > dayStart(range.startDate),
      ),
      includesSavedSessions: completedRecords.some(
        row =>
          row.source === 'saved-sessions' &&
          row.endTimestamp > dayStart(range.startDate),
      ),
    },
    historical: {
      pairs,
      comparison,
      incompatiblePairs,
      legacyDates: historicalLegacyDates,
      provisionalDates: historicalProvisionalDates,
      coverage: { observedMs: matchedMs, expectedMs: expectedMatchedMs },
    },
  });
}

export type RiskEvidence = ReturnType<typeof assembleRiskEvidence>;
