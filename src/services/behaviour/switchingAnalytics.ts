import { prepareBehaviourDataset } from './behaviourDataService';
import { calculateAppSwitching } from './appSwitchingService';
import type { AppSwitchEvent, AppSwitchingMetrics } from './behaviourTypes';
import { observationCheck } from '../usage/usageObservation';
import { formatLocalDate } from '../usage/usageHistoryService';
import { shiftLocalDate } from '../usage/usageComparisonService';
import { visitLocalHours } from '../usage/sessionAnalyticsService';
import type {
  UsageRangeSnapshot,
  UsageWindow,
} from '../usage/usageRangeService';

export type SwitchingPeriod = 'today' | 'week' | 'month';
export const switchingDays = { today: 1, week: 7, month: 30 } as const;
export type SwitchingCoverage = 'observed' | 'partial' | 'missing';
type Bucket = { key: string; coverage: SwitchingCoverage | 'not-elapsed' };
export type SwitchingReading = Bucket & { count: number | null };
type Counts = {
  total: number;
  quick: number;
  gapMs: number;
  hours: Map<string, number>;
  days: Map<string, number>;
};
export type SwitchingPair = Counts & {
  id: string;
  a: string;
  b: string;
  aToB: number;
  bToA: number;
  quickAToB: number;
  quickBToA: number;
  share: number;
  events: AppSwitchEvent[];
};
export type SwitchingNode = {
  id: string;
  incoming: number;
  outgoing: number;
  total: number;
  origins: Map<string, number>;
  destinations: Map<string, number>;
  pairs: SwitchingPair[];
};
export type SwitchingAnalytics = {
  period: SwitchingPeriod;
  startDate: string;
  endDate: string;
  asOf: number;
  timeZoneId: string;
  coverage: SwitchingCoverage;
  status: 'ready' | 'partial' | 'zero' | 'insufficient' | 'missing' | 'overlap';
  sufficient: boolean;
  directedCount: number;
  total: number | null;
  quick: number | null;
  averageGapMs: number | null;
  pairs: SwitchingPair[];
  nodes: SwitchingNode[];
  hourly: Bucket[];
  daily: Bucket[];
  counts: Counts;
  names: ReadonlyMap<string, string>;
};

const emptyCounts = (): Counts => ({
  total: 0,
  quick: 0,
  gapMs: 0,
  hours: new Map(),
  days: new Map(),
});
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const increment = (counts: Map<string, number>, key: string) =>
  counts.set(key, (counts.get(key) ?? 0) + 1);
const localStart = (date: string) => new Date(`${date}T00:00:00`).getTime();

export function switchingRange(period: SwitchingPeriod, end = new Date()) {
  return {
    startDate: formatLocalDate(shiftLocalDate(end, 1 - switchingDays[period])),
    endDate: formatLocalDate(end),
  };
}

function addEvent(
  counts: Counts,
  event: AppSwitchEvent,
  hour: string,
  date: string,
) {
  counts.total++;
  counts.quick += Number(event.isRapidSwitch);
  counts.gapMs += event.gapMs;
  increment(counts.hours, hour);
  increment(counts.days, date);
}

function coverage(known: number, expected: number): Bucket['coverage'] {
  return expected === 0
    ? 'not-elapsed'
    : known === 0
    ? 'missing'
    : known >= expected
    ? 'observed'
    : 'partial';
}

function hourTotals(
  windows: UsageWindow[],
  start: number,
  end: number,
): number[] {
  const values = Array<number>(24).fill(0);
  for (const { startMs, endMs } of windows) {
    visitLocalHours(
      Math.max(start, startMs),
      Math.min(end, endMs),
      (hour, duration) => {
        values[hour] += duration;
      },
    );
  }
  return values;
}

export function buildSwitchingAnalytics(
  raw: UsageRangeSnapshot,
  period: SwitchingPeriod,
  analysis?: { metrics: AppSwitchingMetrics | null; overlaps: boolean },
  bounds?: {startDate: string; endDate: string; endMs: number},
): SwitchingAnalytics {
  const {startDate, endDate} = bounds ?? switchingRange(period, new Date(raw.snapshotAtMs));
  const range = {startDate, endDate};
  const start = localStart(range.startDate);
  const end = bounds?.endMs ?? raw.snapshotAtMs;
  if (!analysis) {
    const dataset = prepareBehaviourDataset(raw.sessions, {
      ...range,
      scope: 'overall',
    });
    analysis = {
      metrics: calculateAppSwitching(dataset, observationCheck(raw.observed)),
      overlaps: dataset.quality.hasOverlappingSessions,
    };
  }
  const { metrics, overlaps } = analysis;
  const events = overlaps ? [] : metrics?.events ?? [];
  const known = raw.observed.reduce(
    (sum, window) =>
      sum +
      Math.max(
        0,
        Math.min(window.endMs, end) - Math.max(window.startMs, start),
      ),
    0,
  );
  const rangeCoverage = coverage(known, Math.max(0, end - start));
  const reliableZero =
    rangeCoverage === 'observed' && !overlaps && events.length === 0;
  const hasCounts = reliableZero || events.length > 0;
  const counts = emptyCounts();
  const pairs = new Map<string, SwitchingPair>();
  const nodes = new Map<string, SwitchingNode>();
  const getNode = (id: string) => {
    let node = nodes.get(id);
    if (!node) {
      node = {
        id,
        incoming: 0,
        outgoing: 0,
        total: 0,
        origins: new Map(),
        destinations: new Map(),
        pairs: [],
      };
      nodes.set(id, node);
    }
    return node;
  };
  for (const event of events) {
    const { fromPackageName, toPackageName } = event;
    const [a, b] = [fromPackageName, toPackageName].sort(order);
    const id = JSON.stringify([a, b]);
    let pair = pairs.get(id);
    if (!pair) {
      pair = {
        ...emptyCounts(),
        id,
        a,
        b,
        aToB: 0,
        bToA: 0,
        quickAToB: 0,
        quickBToA: 0,
        share: 0,
        events: [],
      };
      pairs.set(id, pair);
    }
    const when = new Date(event.timestamp);
    const hour = String(when.getHours());
    const date = formatLocalDate(when);
    addEvent(counts, event, hour, date);
    addEvent(pair, event, hour, date);
    if (fromPackageName === a) {
      pair.aToB++;
      pair.quickAToB += Number(event.isRapidSwitch);
    } else {
      pair.bToA++;
      pair.quickBToA += Number(event.isRapidSwitch);
    }
    pair.events.push(event);
    const from = getNode(fromPackageName);
    const to = getNode(toPackageName);
    from.outgoing++;
    from.total++;
    to.incoming++;
    to.total++;
    increment(from.destinations, toPackageName);
    increment(to.origins, fromPackageName);
  }
  const ranked = [...pairs.values()].sort(
    (a, b) => b.total - a.total || order(a.id, b.id),
  );
  for (const pair of ranked) {
    pair.share = pair.total / counts.total;
    getNode(pair.a).pairs.push(pair);
    getNode(pair.b).pairs.push(pair);
  }
  const expectedHours = hourTotals(
    [{ startMs: start, endMs: end }],
    start,
    end,
  );
  const knownHours = hourTotals(raw.observed, start, end);
  const hourly = expectedHours.map((ms, hour) => ({
    key: String(hour),
    coverage: coverage(knownHours[hour], ms),
  }));
  const daily: Bucket[] = [];
  for (
    let cursor = new Date(start);
    cursor.getTime() < end;
    cursor = shiftLocalDate(cursor, 1)
  ) {
    const first = cursor.getTime();
    const last = Math.min(end, shiftLocalDate(cursor, 1).getTime());
    const observed = raw.observed.reduce(
      (sum, window) =>
        sum +
        Math.max(
          0,
          Math.min(last, window.endMs) - Math.max(first, window.startMs),
        ),
      0,
    );
    daily.push({
      key: formatLocalDate(cursor),
      coverage: coverage(observed, last - first),
    });
  }
  const sufficient = !overlaps && metrics?.hasSufficientData === true;
  const status = overlaps
    ? 'overlap'
    : reliableZero
    ? 'zero'
    : known === 0 && !hasCounts
    ? 'missing'
    : !sufficient
    ? 'insufficient'
    : rangeCoverage !== 'observed'
    ? 'partial'
    : 'ready';
  const names = new Map<string, string>();
  for (const record of raw.records ?? []) {
    if (nodes.has(record.packageName) && record.appName?.trim())
      names.set(record.packageName, record.appName.trim());
  }
  return {
    ...range,
    period,
    asOf: end,
    timeZoneId: raw.timeZoneId,
    coverage: rangeCoverage === 'not-elapsed' ? 'missing' : rangeCoverage,
    status,
    sufficient,
    total: hasCounts ? counts.total : null,
    quick: hasCounts ? counts.quick : null,
    directedCount: ranked.reduce(
      (sum, pair) => sum + Number(pair.aToB > 0) + Number(pair.bToA > 0),
      0,
    ),
    averageGapMs: counts.total > 0 ? counts.gapMs / counts.total : null,
    pairs: ranked,
    nodes: [...nodes.values()].sort(
      (a, b) => b.total - a.total || order(a.id, b.id),
    ),
    hourly,
    daily,
    counts,
    names,
  };
}

export function switchingReadings(
  buckets: Bucket[],
  counts: Map<string, number>,
): SwitchingReading[] {
  return buckets.map(bucket => ({
    ...bucket,
    count:
      counts.get(bucket.key) ?? (bucket.coverage === 'observed' ? 0 : null),
  }));
}

export function busiestSwitchingHours(counts: Map<string, number>): number[] {
  const peak = Math.max(0, ...counts.values());
  return [...counts]
    .filter(([, count]) => count === peak && peak > 0)
    .map(([hour]) => Number(hour))
    .sort((a, b) => a - b);
}

export function leadingApp(counts: Map<string, number>): string | undefined {
  return [...counts].sort(
    ([a, countA], [b, countB]) => countB - countA || order(a, b),
  )[0]?.[0];
}
