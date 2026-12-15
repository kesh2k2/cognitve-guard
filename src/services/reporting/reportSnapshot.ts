import { NativeModules } from 'react-native';
import {
  connectionLayout,
  mapHeight,
  mapWidth,
} from '../../screens/switching/connectionLayout';
import { prepareBehaviourDataset } from '../behaviour/behaviourDataService';
import { calculateBehaviourIntelligence } from '../behaviour/behaviourIntelligenceService';
import { BEHAVIOUR_CONFIG } from '../behaviour/behaviourConfig';
import {
  calculatePersonalBaseline,
  getBaselineQuery,
} from '../behaviour/personalBaselineService';
import {
  buildSwitchingAnalytics,
  busiestSwitchingHours,
  leadingApp,
} from '../behaviour/switchingAnalytics';
import { recommendFromSnapshot } from '../recommendations/recommendationEngine';
import { rangeOf } from '../recommendations/recommendationEvidenceHelpers';
import {
  calculateHourlyUsageAnalytics,
  isNightTimeHour,
} from '../usage/hourlyAnalyticsService';
import { calculateHourlyHeatmap } from '../usage/hourlyHeatmapService';
import { calculateNightTimeAnalytics } from '../usage/nightTimeAnalyticsService';
import {
  calculateSessionAnalytics,
  visitLocalHours,
} from '../usage/sessionAnalyticsService';
import {
  compareReportUsage,
  compareUsagePeriods,
} from '../usage/usageComparisonService';
import { formatLocalDate } from '../usage/usageHistoryService';
import {
  agreesWithLocalClock,
  observationCheck,
} from '../usage/usageObservation';
import {
  readUsageMetadata,
  type UsageAppMetadata,
} from '../usage/usageMetadata';
import {
  getUsageRangeSnapshot,
  getUsageSnapshotGeneration,
  StaleUsageSnapshotError,
  type UsageRangeSnapshot,
} from '../usage/usageRangeService';
import { summarizeUsageSnapshot } from '../usage/usageSnapshotService';
import {
  freezeReport,
  maxReportIconChars,
  reportIconPrefix,
  shiftDate,
  validateDates,
  type Dates,
} from './reportModel';

function hourCoverage(raw: UsageRangeSnapshot, date: string) {
  const expected = Array<number>(24).fill(0);
  const observed = Array<number>(24).fill(0);
  const from = new Date(`${date}T00:00:00`).getTime();
  const until = Math.min(
    raw.snapshotAtMs,
    new Date(`${shiftDate(date, 1)}T00:00:00`).getTime(),
  );
  visitLocalHours(from, until, (hour, ms) => {
    expected[hour] += ms;
  });
  for (const window of raw.observed) {
    visitLocalHours(
      Math.max(from, window.startMs),
      Math.min(until, window.endMs),
      (hour, ms) => {
        observed[hour] += ms;
      },
    );
  }
  return { expected, observed };
}

/** All consumers, including both PDF types, project this authorised evidence. */
export function assembleReportSnapshot(
  raw: UsageRangeSnapshot,
  dates: Dates,
  earlierStart: string,
  appVersion: string,
  generatedAt: number,
) {
  if (!agreesWithLocalClock(raw, formatLocalDate(new Date(generatedAt))))
    throw new Error('Android and the app need to agree on the local date.');
  const query = { ...dates, scope: 'overall' as const };
  const bounds = rangeOf(dates.startDate, dates.endDate, raw.snapshotAtMs);
  if (bounds.startMs < raw.rangeStartMs || bounds.endMs > raw.rangeEndMs)
    throw new Error('The requested records are unavailable.');
  const dataset = prepareBehaviourDataset(raw.sessions, query);
  const observed = observationCheck(raw.observed);
  const observedDay = (date: string) => {
    const day = rangeOf(date, date, raw.snapshotAtMs);
    return date < raw.localDate && observed(day.startMs, day.endMs);
  };
  const prior = prepareBehaviourDataset(raw.sessions, getBaselineQuery(query));
  const baseline = calculatePersonalBaseline(
    prior,
    raw.snapshotAtMs,
    observedDay,
    observed,
  );
  const analysis = calculateBehaviourIntelligence(
    dataset,
    baseline,
    raw.snapshotAtMs,
    observedDay,
    observed,
  );
  const usage = summarizeUsageSnapshot(raw, dates, generatedAt);
  const sessions = calculateSessionAnalytics(
    dataset.sessions,
    dates.startDate,
    dates.endDate,
  );
  const hourly = calculateHourlyUsageAnalytics(sessions);
  const night = calculateNightTimeAnalytics(sessions, hourly);
  let knownNight = 0;
  let expectedNight = 0;
  const heatmap = calculateHourlyHeatmap(sessions).days.map(day => {
    const { expected, observed: tracked } = hourCoverage(raw, day.date);
    return {
      label: day.date,
      values: day.hours.map((cell, hour) => {
        const value = cell.durationMs;
        if (isNightTimeHour(hour)) {
          knownNight += tracked[hour];
          expectedNight += expected[hour];
        }
        const state = !expected[hour]
          ? 'unelapsed'
          : !tracked[hour] && !value
          ? 'missing'
          : tracked[hour] < expected[hour]
          ? 'partial'
          : 'observed';
        return { value, state };
      }),
    };
  });
  const dayCount = usage.daily.length;
  const nightAvailable =
    night.nightDurationMs > 0 ||
    (expectedNight > 0 && knownNight >= expectedNight);
  const period = dayCount === 1 ? 'today' : dayCount <= 7 ? 'week' : 'month';
  const switches = buildSwitchingAnalytics(
    raw,
    period,
    {
      metrics: analysis.appSwitching,
      overlaps: analysis.dataQuality.hasOverlappingSessions,
    },
    bounds,
  );
  const overview = connectionLayout(switches, true);
  const earlier = compareReportUsage(
    raw,
    dates.startDate,
    dates.endDate,
    earlierStart,
  );
  const recommendation = recommendFromSnapshot(
    raw,
    analysis,
    dates.startDate === raw.localDate
      ? compareUsagePeriods(raw, 'today')
      : undefined,
  );
  const {
    continuousUsage: continuous,
    fragmentation,
    rapidReopening,
  } = analysis;
  const names = new Map<string, string>();
  for (const row of raw.records ?? []) {
    const name = row.appName?.trim();
    if (name && name !== row.packageName) names.set(row.packageName, name);
  }
  return freezeReport({
    dates: { ...dates },
    appVersion,
    generatedAt,
    snapshotAt: raw.snapshotAtMs,
    localDate: raw.localDate,
    zone: raw.timeZoneId,
    collectionStartMs: raw.collectionStartMs,
    usage,
    names: [...names],
    appIcons: [] as [string, string][],
    quality: analysis.dataQuality,
    behaviour: {
      brief: fragmentation.briefSessionCount,
      eligible: fragmentation.eligibleSessionCount,
      median: fragmentation.eligibleSessionCount
        ? fragmentation.medianSessionDurationMs
        : null,
      fragmentation: fragmentation.fragmentationIndex,
      repeat: rapidReopening.repeatedCheckCount,
      reopens: rapidReopening.rapidReturnCount,
      eligibleReturns: rapidReopening.eligibleReturnCount,
      switchingRate: analysis.appSwitching?.switchesPerUsageHour ?? null,
      blocks: continuous.totalBlockCount,
      extended: continuous.extendedBlockCount,
      prolonged: continuous.blocks.filter(
        block =>
          block.activeUsageDurationMs >=
          BEHAVIOUR_CONFIG.continuousUsage.prolongedUsageThresholdMs,
      ).length,
      longestElapsed: continuous.longestBlockDurationMs,
      longestActive: continuous.longestActiveUsageDurationMs,
    },
    sessions: {
      count: sessions.sessionCount,
      average: sessions.averageSessionDurationMs,
      longest: sessions.longestSessionDurationMs,
      distribution: sessions.distribution,
      recordedDates: sessions.dailyAnalytics.filter(
        day => day.hasRecordedSessions,
      ).length,
    },
    hourly: hourly.hours.map(({ hour, label, durationMs }) => {
      const cells = heatmap.map(day => day.values[hour]);
      const elapsed = cells.filter(cell => cell.state !== 'unelapsed');
      const complete =
        elapsed.length > 0 && elapsed.every(cell => cell.state === 'observed');
      return {
        label,
        value: durationMs || (complete ? 0 : null),
        state: complete ? 'observed' : elapsed.length ? 'partial' : 'unelapsed',
      };
    }),
    peakHours: hourly.peakHours.map(item => item.rangeLabel),
    night: {
      duration: nightAvailable ? night.nightDurationMs : null,
      proportion:
        nightAvailable && night.hasRecordedUsage ? night.nightPercentage : null,
      knownNight,
      expectedNight,
    },
    heatmap,
    switches: {
      total: switches.total,
      quick: switches.quick,
      coverage: switches.coverage,
      nodes: switches.nodes.map(node => ({
        id: node.id,
        incoming: node.incoming,
        outgoing: node.outgoing,
        origin: leadingApp(node.origins),
        destination: leadingApp(node.destinations),
      })),
      pairs: switches.pairs.map(pair => ({
        id: pair.id,
        a: pair.a,
        b: pair.b,
        total: pair.total,
        quick: pair.quick,
        aToB: pair.aToB,
        bToA: pair.bToA,
        share: pair.share,
        meanGap: pair.gapMs / pair.total,
        hours: busiestSwitchingHours(pair.hours),
        days: [...pair.days],
      })),
      overview: {
        width: mapWidth,
        height: mapHeight,
        nodes: overview.nodes.map(({ node, x, y }) => ({ id: node.id, x, y })),
        edges: overview.edges.map(({ pair, control, label, width }) => ({
          a: pair.a,
          b: pair.b,
          weight: pair.total,
          aToB: pair.aToB,
          bToA: pair.bToA,
          width,
          control,
          label,
        })),
      },
    },
    comparison: {
      earlierStart,
      earlierEnd: shiftDate(earlierStart, dayCount - 1),
      expectedMs: earlier.expectedMs,
      matchedMs: earlier.matchedMs,
      matchedDays: earlier.matchedDays,
      change: earlier.change,
    },
    baseline: {
      start: baseline.startDate,
      end: baseline.endDate,
      days: baseline.recordedDays,
      values: analysis.comparisons,
    },
    recommendations: {
      items: [...recommendation.items],
      note: recommendation.qualityNote,
    },
  });
}

export type ReportSnapshot = ReturnType<typeof assembleReportSnapshot>;

export function reportAppIds(snapshot: ReportSnapshot): string[] {
  return [
    ...new Set([
      ...snapshot.usage.applications.map(app => app.packageName),
      ...snapshot.switches.nodes.map(node => node.id),
      ...snapshot.recommendations.items.flatMap(item =>
        item.evidence.flatMap(reading => [
          ...reading.apps,
          ...(reading.pair ? [reading.pair.a, reading.pair.b] : []),
        ]),
      ),
    ]),
  ].sort();
}

export function applyReportAppMetadata(
  snapshot: ReportSnapshot,
  metadata: ReadonlyMap<string, UsageAppMetadata>,
): ReportSnapshot {
  const names = new Map(snapshot.names);
  const icons = new Map(snapshot.appIcons);
  const mapIds = new Set(snapshot.switches.overview.nodes.map(node => node.id));
  for (const id of reportAppIds(snapshot)) {
    const row = metadata.get(id);
    if (row?.packageName !== id) continue;
    const name = row.appName?.trim();
    if (name && name !== id) names.set(id, name);
    if (
      mapIds.has(id) &&
      row.appIcon?.startsWith(reportIconPrefix) &&
      row.appIcon.length <= maxReportIconChars
    )
      icons.set(id, row.appIcon);
  }
  return freezeReport({ ...snapshot, names: [...names], appIcons: [...icons] });
}

async function resolveReportApps(
  snapshot: ReportSnapshot,
): Promise<ReportSnapshot> {
  const generation = getUsageSnapshotGeneration();
  const names = new Map(snapshot.names);
  const mapIds = new Set(snapshot.switches.overview.nodes.map(node => node.id));
  const ids = reportAppIds(snapshot).filter(
    id => !names.has(id) || mapIds.has(id),
  );
  const metadata = new Map<string, UsageAppMetadata>();
  // Keep only the overview icons while fetching names in cache-compatible batches.
  const batchSize = 24;
  for (let index = 0; index < ids.length; index += batchSize) {
    const batch = await readUsageMetadata(ids.slice(index, index + batchSize));
    if (generation !== getUsageSnapshotGeneration())
      throw new StaleUsageSnapshotError();
    for (const [id, row] of batch) {
      metadata.set(id, mapIds.has(id) ? row : { ...row, appIcon: null });
    }
  }
  return applyReportAppMetadata(snapshot, metadata);
}

export async function readReportSnapshot(
  dates: Dates,
  customEarlier: string | undefined,
  appVersion: string,
) {
  const { earlierStart } = validateDates(dates, customEarlier);
  const native = NativeModules.DigitalReportModule;
  if (!native?.authorise)
    throw new Error('PDF reporting is available on Android.');
  const revision = getUsageSnapshotGeneration();
  const permit: string = await native.authorise();
  const baseline = getBaselineQuery({ ...dates, scope: 'overall' });
  const earliest = [earlierStart, baseline.startDate].sort()[0];
  const raw = await getUsageRangeSnapshot(earliest, dates.endDate, true);
  if (!raw) throw new Error('Local usage history is unavailable.');
  if (revision !== getUsageSnapshotGeneration())
    throw new StaleUsageSnapshotError();
  const evidence = await resolveReportApps(
    assembleReportSnapshot(raw, dates, earlierStart, appVersion, Date.now()),
  );
  await native.recheck(permit);
  if (revision !== getUsageSnapshotGeneration())
    throw new StaleUsageSnapshotError();
  return { evidence, revision, permit };
}
