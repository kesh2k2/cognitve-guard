import { calculateAppSwitching } from '../behaviour/appSwitchingService';
import { prepareBehaviourDataset } from '../behaviour/behaviourDataService';
import { calculateContinuousUsage } from '../behaviour/continuousUsageService';
import { calculateFragmentation } from '../behaviour/fragmentationService';
import { calculateRapidReopening } from '../behaviour/rapidReopeningService';
import type {
  BehaviourIntelligenceResult,
  BehaviourQuery,
} from '../behaviour/behaviourTypes';
import { BEHAVIOUR_CONFIG } from '../behaviour/behaviourConfig';
import type {
  SwitchingAnalytics,
  SwitchingPair,
} from '../behaviour/switchingAnalytics';
import { calculateHourlyUsageAnalytics } from '../usage/hourlyAnalyticsService';
import { calculateNightTimeAnalytics } from '../usage/nightTimeAnalyticsService';
import {
  calculateSessionAnalytics,
  visitLocalHours,
} from '../usage/sessionAnalyticsService';
import type { AppUsageSession } from '../usage/usageSessionService';
import { minute, recommendationConfig as config } from './recommendationConfig';
import {
  comparison,
  dateOf,
  groupBy,
  localStart,
  mean,
  order,
  rangeOf,
} from './recommendationEvidenceHelpers';
import type { Reading } from './recommendationEvidenceHelpers';
import { pairDetails } from './recommendationSwitchEvidence';
import type { EvidencePeriod } from './recommendationTypes';

export function readDay(
  query: BehaviourQuery,
  date: string,
  records: AppUsageSession[],
  observed: (start: number, end: number) => boolean,
) {
  if (!records.length) return null;
  const dataset = prepareBehaviourDataset(records, {
    ...query,
    startDate: date,
    endDate: date,
  });
  const quality = dataset.quality;
  if (
    quality.hasOverlappingSessions ||
    quality.duplicateSessionCount ||
    quality.invalidSessionCount
  )
    return null;
  const sessions = calculateSessionAnalytics(records, date, date);
  const hourly = calculateHourlyUsageAnalytics(sessions);
  const night = calculateNightTimeAnalytics(sessions, hourly);
  const fragmentation = calculateFragmentation(dataset);
  const continuous = calculateContinuousUsage(dataset);
  const switching = calculateAppSwitching(dataset, observed);
  const reopening = calculateRapidReopening(dataset);
  const localHourMs = Array<number>(24).fill(0);
  visitLocalHours(
    dataset.rangeStartTimestamp,
    dataset.rangeEndExclusiveTimestamp,
    (hour, ms) => {
      localHourMs[hour] += ms;
    },
  );
  return {
    date,
    sessions: quality.validSessionCount,
    brief: fragmentation.fragmentationIndex,
    night: night.nightDurationMs,
    quick: switching?.rapidSwitchCount ?? 0,
    switches: switching?.totalSwitchCount ?? 0,
    switchGap: switching?.averageSwitchGapMs ?? null,
    hourlyMs: hourly.hours.map(hour => hour.durationMs),
    localHourMs,
    checks: reopening.repeatedCheckCount,
    returns: reopening.rapidReturnCount,
    eligibleReturns: reopening.eligibleReturnCount,
    extended: continuous.extendedBlockCount,
    peak: hourly.peakHours.length === 1 ? hourly.peakHours[0].hour : null,
  };
}

export type ReliableDay = NonNullable<ReturnType<typeof readDay>>;

const source = 'Personal baseline';
const fullDayNotes = [
  'Uses completed, fully tracked days with recorded visits. Missing days are excluded.',
];
const matchedDayNotes = [
  ...fullDayNotes,
  'Earlier and recent days are matched by weekday. The sample can contain fewer days than the selected period.',
];

export function historyEvidence(
  analysis: BehaviourIntelligenceResult,
  current: ReliableDay[],
  earlier: ReliableDay[],
  currentMap: SwitchingAnalytics | null,
  previousMap: SwitchingAnalytics | null,
): Reading[] {
  const readings: Reading[] = [];
  const reference = analysis.generatedAt;
  const baseline = analysis.personalBaseline;
  const allDaily = analysis.dailyMetrics;
  const minimum = config.comparison.days;
  if (
    baseline?.hasSufficientData &&
    current.length >= minimum &&
    earlier.length >= minimum
  ) {
    const existingRange = rangeOf(
      baseline.startDate,
      baseline.endDate,
      reference,
    );
    const currentRange = rangeOf(
      current[0].date,
      current[current.length - 1].date,
      reference,
    );
    for (const [id, metric, label, unit] of [
      [
        'dailyUsage',
        'averageDailyUsageMs',
        'Average daily active use',
        'ms/day',
      ],
      [
        'dailyVisits',
        'averageDailySessions',
        'Average daily recorded visits',
        'count/day',
      ],
      [
        'dailyLongest',
        'averageLongestContinuousUsageMs',
        'Average daily longest usage block',
        'ms/day',
      ],
    ] as const) {
      const measured = analysis.comparisons.find(
        item => item.metric === metric,
      );
      if (measured?.currentValue == null || measured.baselineValue == null)
        continue;
      readings.push({
        metric: id,
        label,
        value: measured.currentValue,
        unit,
        source,
        eligibleRecords: current.length,
        coverage: 1,
        period: currentRange,
        reliableDays: current.length,
        latestDate: currentRange.endDate,
        limitations: fullDayNotes,
        comparison: comparison(
          measured.currentValue,
          measured.baselineValue,
          existingRange,
          earlier.length,
        ),
      });
      if (id !== 'dailyUsage' || measured.baselineValue === 0) continue;
      const dates = new Set(current.map(day => day.date));
      const totals = allDaily.filter(item => dates.has(item.date));
      const usual = measured.baselineValue;
      const higher = totals.filter(
        item =>
          item.totalDurationMs - usual >=
          Math.max(20 * minute, (usual * config.comparison.percent) / 100),
      );
      const close = totals.filter(
        item =>
          Math.abs(item.totalDurationMs - usual) <=
          (usual * config.comparison.stablePercent) / 100,
      );
      for (const [metricId, copy, values] of [
        [
          'usageRiseDays',
          'Tracked days above your earlier usage average',
          higher,
        ],
        [
          'usageConsistency',
          'Tracked days close to your earlier usage average',
          close,
        ],
      ] as const)
        readings.push({
          metric: metricId,
          label: copy,
          value: values.length,
          unit: 'days',
          source,
          eligibleRecords: totals.length,
          coverage: 1,
          period: currentRange,
          reliableDays: totals.length,
          supportingDays: values.length,
          latestDate: values.at(-1)?.date,
          comparison: comparison(
            totals.length,
            earlier.length,
            existingRange,
            earlier.length,
          ),
          limitations: [
            ...fullDayNotes,
            `Earlier average: ${Math.round(
              usual / minute,
            )} min per recorded day.`,
          ],
        });
    }
  }

  // Balance weekdays by keeping the latest fully tracked, recorded day for each weekday.
  const weekday = (day: ReliableDay) => new Date(localStart(day.date)).getDay();
  const prevByWeekday = new Map(earlier.map(day => [weekday(day), day]));
  const byWeekday = new Map(current.map(day => [weekday(day), day]));
  const matched = [...byWeekday.values()]
    .filter(day => prevByWeekday.has(weekday(day)))
    .sort((a, b) => order(a.date, b.date));
  const previousDay = (day: ReliableDay) => prevByWeekday.get(weekday(day))!;
  if (matched.length < minimum) return readings;

  function span(days: ReliableDay[]): EvidencePeriod {
    const dates = days.map(day => day.date).sort();
    return rangeOf(dates[0], dates[dates.length - 1], reference);
  }
  function compareMatched(
    metric: Reading['metric'],
    label: string,
    unit: Reading['unit'],
    days: ReliableDay[],
    get: (day: ReliableDay) => number,
  ): Reading | undefined {
    if (days.length < minimum) return;
    const prior = days.map(previousDay);
    const value = mean(days.map(get));
    const before = mean(prior.map(get));
    const period = span(days);
    return {
      metric,
      label,
      value,
      unit,
      period,
      comparison: comparison(value, before, span(prior), days.length),
      eligibleRecords: days.length,
      reliableDays: days.length,
      coverage: 1,
      latestDate: period.endDate,
      source,
      limitations: matchedDayNotes,
    };
  }
  for (const [metric, label, unit, get, valid] of [
    [
      'dailySwitchGap',
      'Average gap between app switches on matched days',
      'gap-ms',
      (d: ReliableDay) => d.switchGap!,
      (d: ReliableDay) =>
        d.switchGap !== null &&
        d.switches >= config.context.minimumTimedSwitches,
    ],
    [
      'dailyNight',
      'Average recorded night use per day',
      'ms/day',
      (d: ReliableDay) => d.night,
      () => true,
    ],
    [
      'dailyExtended',
      'Average extended blocks per day',
      'count/day',
      (d: ReliableDay) => d.extended,
      () => true,
    ],
    [
      'dailyChecks',
      'Average repeated checks per day',
      'count/day',
      (d: ReliableDay) => d.checks,
      (d: ReliableDay) =>
        d.eligibleReturns >= BEHAVIOUR_CONFIG.reopening.minimumEligibleReturns,
    ],
    [
      'dailyReturns',
      'Average quick returns per day',
      'count/day',
      (d: ReliableDay) => d.returns,
      (d: ReliableDay) =>
        d.eligibleReturns >= BEHAVIOUR_CONFIG.reopening.minimumEligibleReturns,
    ],
    [
      'dailyBrief',
      'Average daily share of brief visits',
      'percent',
      (d: ReliableDay) => d.brief!,
      (d: ReliableDay) => d.brief !== null,
    ],
    [
      'dailySwitches',
      'Average eligible switches per day',
      'count/day',
      (d: ReliableDay) => d.switches,
      (d: ReliableDay) => !!currentMap && d.sessions >= 5,
    ],
    [
      'dailyQuick',
      'Average quick switches per day',
      'count/day',
      (d: ReliableDay) => d.quick,
      (d: ReliableDay) => !!currentMap && d.sessions >= 5,
    ],
  ] as const) {
    const row = compareMatched(
      metric,
      label,
      unit,
      matched.filter(day => valid(day) && valid(previousDay(day))),
      get,
    );
    if (row) readings.push(row);
  }

  const previous = matched.map(previousDay);
  const currentPeriod = span(matched);
  const earlierPeriod = span(previous);
  function leadingHour(days: ReliableDay[]) {
    const counts = [
      ...groupBy(
        days.filter(day => day.peak !== null),
        day => day.peak!,
      ),
    ].sort((a, b) => b[1].length - a[1].length);
    const top = counts[0];
    return top &&
      top[1].length >= 2 &&
      top[1].length > (counts[1]?.[1].length ?? 0)
      ? top
      : undefined;
  }
  const nowHour = leadingHour(matched);
  const earlierHour = leadingHour(previous);
  if (nowHour) {
    const hour = nowHour[0];
    const growth = compareMatched(
      'peakHourRise',
      'Average use in this hour on matched days',
      'ms/day',
      matched.filter(
        day =>
          day.localHourMs[hour] > 0 &&
          day.localHourMs[hour] === previousDay(day).localHourMs[hour],
      ),
      day => day.hourlyMs[hour],
    );
    if (growth) readings.push({ ...growth, hour });
  }
  if (nowHour && earlierHour) {
    const distance = Math.abs(nowHour[0] - earlierHour[0]);
    readings.push({
      metric: 'peakShift',
      label: 'Shift in the recurring busiest hour',
      value: Math.min(distance, 24 - distance),
      unit: 'hour',
      hour: nowHour[0],
      period: currentPeriod,
      eligibleRecords: matched.length,
      reliableDays: matched.length,
      coverage: 1,
      latestDate: currentPeriod.endDate,
      source,
      limitations: matchedDayNotes,
      comparison: {
        ...comparison(
          nowHour[0],
          earlierHour[0],
          earlierPeriod,
          previous.length,
        ),
        earlierHour: earlierHour[0],
        percentage: null,
      },
    });
  }
  if (!currentMap || !previousMap) return readings;
  const pairCount = (pair: SwitchingPair, days: ReliableDay[]) =>
    days.reduce((sum, day) => sum + (pair.days.get(day.date) ?? 0), 0);
  const topPairs = (map: SwitchingAnalytics, days: ReliableDay[]) =>
    map.pairs
      .map(pair => ({ pair, count: pairCount(pair, days) }))
      .sort((a, b) => b.count - a.count || order(a.pair.id, b.pair.id));
  const nowPairs = topPairs(currentMap, matched);
  const beforePairs = topPairs(previousMap, previous);
  const nowTop = nowPairs[0];
  const beforeTop = beforePairs[0];
  const total = matched.reduce(
    (sum, day) => sum + (currentMap.counts.days.get(day.date) ?? 0),
    0,
  );
  const beforeCounts = new Map(
    beforePairs.map(item => [item.pair.id, item.count]),
  );
  const growing = nowPairs
    .filter(item => {
      const before = beforeCounts.get(item.pair.id) ?? 0;
      return (
        before >= config.connections.minimumEarlierPairCount &&
        item.count >= config.connections.minimumPairGrowth * before
      );
    })
    .sort(
      (a, b) =>
        b.count -
        beforeCounts.get(b.pair.id)! -
        (a.count - beforeCounts.get(a.pair.id)!),
    )[0];
  const pairNote = [
    ...matchedDayNotes,
    'Counts include only the matched dates.',
  ];
  const shared = {
    source,
    period: currentPeriod,
    reliableDays: matched.length,
    coverage: 1,
    latestDate: currentPeriod.endDate,
    eligibleRecords: total,
    limitations: pairNote,
  } as const;
  if (growing) {
    const { pair, count } = growing;
    const selected = new Set(matched.map(day => day.date));
    const aToB = pair.events.filter(
      event =>
        event.fromPackageName === pair.a &&
        selected.has(dateOf(event.timestamp)),
    ).length;
    readings.push({
      ...shared,
      metric: 'pairTrend',
      label: 'Switches in this pair on matched dates',
      unit: 'count',
      value: count,
      apps: [pair.a, pair.b],
      pair: { ...pairDetails(pair), aToB, bToA: count - aToB },
      comparison: comparison(
        count,
        beforeCounts.get(pair.id)!,
        earlierPeriod,
        previous.length,
      ),
    });
  }
  if (
    nowTop &&
    beforeTop &&
    nowTop.pair.id !== beforeTop.pair.id &&
    beforeTop.count >= config.connections.minimumEarlierLeaderCount &&
    nowTop.count > (nowPairs[1]?.count ?? 0) &&
    beforeTop.count > (beforePairs[1]?.count ?? 0)
  ) {
    readings.push({
      ...shared,
      metric: 'pairChanged',
      label: 'Switches in the new most frequent pair',
      unit: 'count',
      value: nowTop.count,
      apps: [nowTop.pair.a, nowTop.pair.b, beforeTop.pair.a, beforeTop.pair.b],
      comparison: comparison(
        nowTop.count,
        beforeTop.count,
        earlierPeriod,
        previous.length,
      ),
      limitations: [
        ...pairNote,
        'The earlier count belongs to the earlier leading pair.',
      ],
    });
  }
  return readings;
}
