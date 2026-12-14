import { calculateAppSwitching } from '../behaviour/appSwitchingService';
import { prepareBehaviourDataset } from '../behaviour/behaviourDataService';
import type {
  BehaviourIntelligenceResult,
  BehaviourQuery,
} from '../behaviour/behaviourTypes';
import { getBaselineQuery } from '../behaviour/personalBaselineService';
import { buildSwitchingAnalytics } from '../behaviour/switchingAnalytics';
import {
  calculateHourlyUsageAnalytics,
  isNightTimeHour,
} from '../usage/hourlyAnalyticsService';
import { calculateNightTimeAnalytics } from '../usage/nightTimeAnalyticsService';
import {
  calculateSessionAnalytics,
  visitLocalHours,
} from '../usage/sessionAnalyticsService';
import { compareUsagePeriods } from '../usage/usageComparisonService';
import type { UsageComparison } from '../usage/usageComparisonService';
import {
  agreesWithLocalClock,
  observationCheck,
} from '../usage/usageObservation';
import type { UsageRangeSnapshot } from '../usage/usageRangeService';
import type { AppUsageSession } from '../usage/usageSessionService';
import { recommendationConfig as config } from './recommendationConfig';
import {
  comparison,
  coverageFor,
  dateOf,
  groupBy,
  rangeOf,
  percent,
  strongest,
  windowsByLocalDay,
} from './recommendationEvidenceHelpers';
import type { Reading } from './recommendationEvidenceHelpers';
import { historyEvidence, readDay } from './recommendationHistoryEvidence';
import type { ReliableDay } from './recommendationHistoryEvidence';
import { nightOverlap, patternEvidence } from './recommendationPatternEvidence';
import { switchEvidence } from './recommendationSwitchEvidence';
import { timingEvidence } from './recommendationTimingEvidence';
import type {
  EvidencePeriod,
  EvidenceSnapshot,
  InsightPeriod,
} from './recommendationTypes';

const dailyBySnapshot = new WeakMap<
  UsageRangeSnapshot,
  Map<string, ReliableDay | null>
>();

function recordsWithin(records: AppUsageSession[], period: EvidencePeriod) {
  return records.filter(
    session =>
      session.startTimestamp < period.endMs &&
      session.endTimestamp > period.startMs,
  );
}

function clean(records: AppUsageSession[], query: BehaviourQuery) {
  const { quality } = prepareBehaviourDataset(records, query);
  return !(
    quality.duplicateSessionCount ||
    quality.invalidSessionCount ||
    quality.hasOverlappingSessions
  );
}

export function extractRecommendationEvidence(
  raw: UsageRangeSnapshot,
  analysis: BehaviourIntelligenceResult,
  matchedToday?: UsageComparison,
): EvidenceSnapshot {
  const { query } = analysis;
  const now = raw.snapshotAtMs;
  const period = rangeOf(query.startDate, query.endDate, now);
  const metrics: EvidenceSnapshot['metrics'] = {};
  const names = new Map<string, string>();
  const base = { period, metrics, generatedAt: now, names };
  if (
    !agreesWithLocalClock(raw, raw.localDate) ||
    analysis.generatedAt !== now ||
    raw.rangeEndMs < period.endMs ||
    period.endMs <= period.startMs
  ) {
    return {
      ...base,
      qualityNote:
        'Fresh, consistent local timestamps are needed before insights can be shown.',
    };
  }
  const observe = observationCheck(raw.observed);
  const rawRecords =
    query.scope === 'application'
      ? raw.sessions.filter(row => row.packageName === query.packageName)
      : raw.sessions;
  const records = recordsWithin(rawRecords, period);
  const dataset = prepareBehaviourDataset(records, query);
  const { quality } = dataset;
  if (
    quality.hasOverlappingSessions ||
    quality.duplicateSessionCount ||
    quality.invalidSessionCount ||
    records.some(row => row.endTimestamp > now)
  ) {
    return {
      ...base,
      qualityNote:
        'Overlapping, repeated or inconsistent session records limit these insights.',
    };
  }
  if (!records.length)
    return {
      ...base,
      qualityNote:
        'There are no completed app visits to support insights for this period.',
    };
  for (const row of raw.records ?? []) {
    if (row.appName?.trim()) names.set(row.packageName, row.appName.trim());
  }

  const coverage = coverageFor(raw.observed, period.startMs, period.endMs);
  const sessionsCovered = records.every(record =>
    observe(
      Math.max(period.startMs, record.startTimestamp),
      Math.min(period.endMs, record.endTimestamp),
    ),
  );
  const nightLength = nightOverlap(period.startMs, period.endMs);
  const nightCovered = raw.observed.reduce(
    (sum, window) =>
      sum +
      nightOverlap(
        Math.max(period.startMs, window.startMs),
        Math.min(period.endMs, window.endMs),
      ),
    0,
  );
  const nightCoverage = nightLength
    ? Math.min(coverage, nightCovered / nightLength)
    : 0;
  const perHour = Array<number>(24).fill(0);
  const knownHour = Array<number>(24).fill(0);
  visitLocalHours(period.startMs, period.endMs, (hour, ms) => {
    perHour[hour] += ms;
  });
  for (const window of raw.observed) {
    visitLocalHours(
      Math.max(period.startMs, window.startMs),
      Math.min(period.endMs, window.endMs),
      (hour, ms) => {
        knownHour[hour] += ms;
      },
    );
  }
  const relevantCoverage = (hour: number) =>
    Math.min(coverage, perHour[hour] ? knownHour[hour] / perHour[hour] : 0);
  const bandCoverage = (start: number, end: number) => {
    const total = perHour.slice(start, end).reduce((sum, ms) => sum + ms, 0);
    const known = knownHour.slice(start, end).reduce((sum, ms) => sum + ms, 0);
    return total > 0 ? Math.min(coverage, known / total) : 0;
  };
  const sessions = calculateSessionAnalytics(
    records,
    query.startDate,
    query.endDate,
  );
  const hourly = calculateHourlyUsageAnalytics(sessions);
  const night = calculateNightTimeAnalytics(sessions, hourly);
  const priorQuery = getBaselineQuery(query);
  const priorPeriod = rangeOf(priorQuery.startDate, priorQuery.endDate, now);
  const priorRecords = recordsWithin(rawRecords, priorPeriod);
  let cachedDays = dailyBySnapshot.get(raw);
  if (!cachedDays) {
    cachedDays = new Map();
    dailyBySnapshot.set(raw, cachedDays);
  }
  const daysInSnapshot = cachedDays;

  function reliableDays(bounds: EvidencePeriod, candidates: AppUsageSession[]) {
    const days: ReliableDay[] = [];
    let first = 0;
    const sorted = [...candidates].sort(
      (a, b) => a.startTimestamp - b.startTimestamp,
    );
    for (const day of windowsByLocalDay(bounds)) {
      if (day.endDate >= raw.localDate || !observe(day.startMs, day.endMs))
        continue;
      const key = JSON.stringify([
        query.scope,
        query.packageName,
        day.startDate,
      ]);
      const cached = daysInSnapshot.get(key);
      if (cached !== undefined) {
        if (cached) days.push(cached);
        continue;
      }
      while (first < sorted.length && sorted[first].endTimestamp <= day.startMs)
        first++;
      const rows: AppUsageSession[] = [];
      for (
        let i = first;
        i < sorted.length && sorted[i].startTimestamp < day.endMs;
        i++
      ) {
        if (sorted[i].endTimestamp > day.startMs) rows.push(sorted[i]);
      }
      const measured = readDay(query, day.startDate, rows, observe);
      daysInSnapshot.set(key, measured);
      if (measured) days.push(measured);
    }
    return days;
  }
  const recent = reliableDays(period, records);
  const historical = reliableDays(priorPeriod, priorRecords);
  const reliable = new Set(recent.map(day => day.date));
  const spanDays = dataset.quality.periodDays;
  const switchingPeriod: InsightPeriod =
    spanDays === 1 ? 'today' : spanDays <= 7 ? 'week' : 'month';
  const map =
    query.scope === 'overall'
      ? buildSwitchingAnalytics(
          raw,
          switchingPeriod,
          { metrics: analysis.appSwitching, overlaps: false },
          period,
        )
      : null;
  const historicalMap =
    map &&
    historical.length >= config.comparison.days &&
    clean(priorRecords, priorQuery)
      ? buildSwitchingAnalytics(
          raw,
          'week',
          {
            metrics: calculateAppSwitching(
              prepareBehaviourDataset(priorRecords, priorQuery),
              observe,
            ),
            overlaps: false,
          },
          priorPeriod,
        )
      : null;

  function add(reading: Reading, qualityCoverage = coverage) {
    if (!Number.isFinite(reading.value) || reading.value < 0) return;
    if (
      !sessionsCovered &&
      reading.source !== 'Matched usage comparison' &&
      reading.source !== 'Personal baseline'
    )
      return;
    metrics[reading.metric] = {
      period,
      apps: query.scope === 'application' ? [query.packageName] : [],
      coverage: qualityCoverage,
      reliableDays: reliable.size,
      generatedAt: now,
      limitations: [],
      ...reading,
    };
  }
  const uniquePeak =
    hourly.peakHours.length === 1 ? hourly.peakHours[0].hour : undefined;
  for (const reading of patternEvidence(
    dataset,
    analysis,
    reliable,
    observe,
    uniquePeak,
  )) {
    add(
      reading,
      reading.metric.startsWith('night')
        ? nightCoverage
        : reading.hour === undefined
        ? coverage
        : relevantCoverage(reading.hour),
    );
  }
  if (query.scope === 'overall') {
    const visitedApps = groupBy(
      sessions.recentSessions,
      session => session.packageName,
    );
    const usage = (visits: typeof sessions.recentSessions) =>
      visits.reduce((sum, visit) => sum + visit.durationMs, 0);
    const mainApp = strongest(visitedApps, usage);
    if (mainApp && visitedApps.size > 1) {
      const [app, visits] = mainApp;
      add({
        metric: 'appTimeShare',
        label: 'Share of completed app time',
        value: percent(usage(visits), sessions.totalDurationMs),
        unit: 'percent',
        apps: [app],
        eligibleRecords: sessions.sessionCount,
        source: 'Session analytics',
        latestDate: dateOf(
          visits.reduce(
            (last, visit) => Math.max(last, visit.endTimestamp - 1),
            period.startMs,
          ),
        ),
      });
    }
  }
  for (const reading of timingEvidence(
    sessions.recentSessions,
    hourly,
    night,
    reliable,
    recent.map(day => ({ date: day.date, hour: day.peak })),
  )) {
    const band =
      reading.metric === 'morningShare'
        ? config.morning
        : reading.metric === 'eveningShare'
        ? config.evening
        : undefined;
    add(
      reading,
      band
        ? bandCoverage(band.start, band.end)
        : reading.metric === 'afterMidnight'
        ? bandCoverage(0, 6)
        : reading.source === 'Night-time analytics'
        ? nightCoverage
        : reading.hour === undefined
        ? coverage
        : relevantCoverage(reading.hour),
    );
  }
  if (map)
    for (const reading of switchEvidence(map, reliable)) {
      add(
        reading,
        reading.metric.startsWith('night')
          ? nightCoverage
          : reading.hour === undefined
          ? coverage
          : relevantCoverage(reading.hour),
      );
    }
  if (
    historical.length >= config.comparison.days &&
    clean(priorRecords, priorQuery)
  ) {
    for (const reading of historyEvidence(
      analysis,
      recent,
      historical,
      map,
      historicalMap,
    ))
      add(reading);
  }
  if (query.startDate === raw.localDate && query.endDate === raw.localDate) {
    const matched =
      matchedToday ??
      compareUsagePeriods(
        raw,
        'today',
        query.scope === 'application' ? query.packageName : undefined,
      );
    if (
      matched.change &&
      matched.coverage === 'complete' &&
      matched.matchedMs >= config.comparison.minimumMatchedMs &&
      clean(
        recordsWithin(rawRecords, { ...priorPeriod, ...matched.previous }),
        priorQuery,
      )
    ) {
      const { current, previous, change } = matched;
      const present = { ...period, ...current };
      const earlier = {
        ...previous,
        startDate: dateOf(previous.startMs),
        endDate: dateOf(previous.endMs - 1),
      };
      add({
        metric: 'matchedUsage',
        label: 'Completed app time in matching portions of the day',
        value: change.currentMs,
        unit: 'ms',
        source: 'Matched usage comparison',
        period: present,
        eligibleRecords: recordsWithin(records, present).length,
        coverage: 1,
        latestDate: period.endDate,
        comparison: comparison(change.currentMs, change.previousMs, earlier, 0),
        limitations: [
          'Compares the same fully tracked elapsed portion through the latest comparable time.',
        ],
      });
      const completedVisitIds = new Set(
        dataset.sessions
          .filter(
            visit =>
              visit.originalStartTimestamp >= current.startMs &&
              visit.originalEndTimestamp <= current.endMs,
          )
          .map(visit => visit.id),
      );
      const matchedReturns = analysis.rapidReopening.events.filter(
        event =>
          event.previousEndTimestamp >= current.startMs &&
          completedVisitIds.has(event.currentSessionId) &&
          observe(event.previousEndTimestamp, event.currentStartTimestamp),
      );
      const returnsByApp = groupBy(matchedReturns, event => event.packageName);
      const visitsByApp = groupBy(
        recordsWithin(records, present),
        visit => visit.packageName,
      );
      // Choose among qualifying app changes. A change in another app cannot support these checks.
      const app = matched.applications.find(changeForApp => {
        const returns = returnsByApp.get(changeForApp.packageName) ?? [];
        return (
          changeForApp.differenceMs >= config.context.appGrowthMs &&
          (changeForApp.percentChange ?? -Infinity) >=
            config.context.appGrowthPercent &&
          (visitsByApp.get(changeForApp.packageName)?.length ?? 0) >= 3 &&
          returns.length >= 6 &&
          returns.filter(event => event.isRepeatedCheck).length >= 5
        );
      });
      if (app) {
        const appReturns = returnsByApp.get(app.packageName)!;
        const shared = {
          apps: [app.packageName],
          period: present,
          coverage: 1,
          latestDate: period.endDate,
        } as const;
        add({
          ...shared,
          metric: 'matchedAppTime',
          label: 'Completed time in this app in the matched window',
          value: app.currentMs,
          unit: 'ms',
          source: 'Matched usage comparison',
          eligibleRecords: visitsByApp.get(app.packageName)!.length,
          comparison: comparison(app.currentMs, app.previousMs, earlier, 0),
        });
        add({
          ...shared,
          metric: 'matchedChecksInApp',
          label: 'Short return visits to this app in the same window',
          value: appReturns.filter(event => event.isRepeatedCheck).length,
          unit: 'count',
          source: 'Matched usage comparison',
          eligibleRecords: appReturns.length,
          limitations: [
            'This count describes the current matched window. A change in the number of checks was not measured.',
          ],
        });
      }
    }
  }
  const qualityNote = !sessionsCovered
    ? 'Some recorded visits cross a tracking gap. The activity overview is still available.'
    : coverage < 1
    ? 'Tracking gaps limit what can be inferred. Insights describe the completed activity available in these records.'
    : undefined;
  return { ...base, qualityNote };
}
