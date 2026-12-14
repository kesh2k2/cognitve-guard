import type {
  SwitchingAnalytics,
  SwitchingPair,
} from '../behaviour/switchingAnalytics';
import { recommendationConfig as config } from './recommendationConfig';
import {
  eventDates,
  groupBy,
  percent,
  strongest,
} from './recommendationEvidenceHelpers';
import type { Reading } from './recommendationEvidenceHelpers';
import { hourOf } from './recommendationPatternEvidence';
import { isNightTimeHour } from '../usage/hourlyAnalyticsService';
import { BEHAVIOUR_CONFIG } from '../behaviour/behaviourConfig';

export const pairDetails = (pair: SwitchingPair) => ({
  a: pair.a,
  b: pair.b,
  aToB: pair.aToB,
  bToA: pair.bToA,
});

export function switchEvidence(
  map: SwitchingAnalytics,
  reliable: ReadonlySet<string>,
): Reading[] {
  const { total, counts, pairs, nodes } = map;
  if (total === null || !map.sufficient) return [];
  const source = 'App Switching Map';
  const limitations = [
    'Switches connect eligible completed visits to different apps. They cannot identify the activity or purpose.',
  ];
  const events = pairs.flatMap(pair => pair.events);
  const limitMs = BEHAVIOUR_CONFIG.appSwitching.rapidSwitchThresholdMs;
  const gapTiming = { limitMs, meanGapMs: map.averageGapMs ?? undefined };
  const quick = events.filter(event => event.isRapidSwitch);
  const night = events.filter(event =>
    isNightTimeHour(hourOf(event.timestamp)),
  );
  const nightQuick = night.filter(event => event.isRapidSwitch);
  const days = eventDates(
    events.map(event => event.timestamp),
    reliable,
  );
  const measured = { eligibleRecords: total, source, limitations } as const;
  const readings: Reading[] = [
    {
      ...measured,
      metric: 'switchCount',
      label: 'Eligible app switches',
      value: total,
      timing: gapTiming,
      unit: 'count',
      ...days,
    },
    {
      ...measured,
      metric: 'quickShare',
      label: 'Quick switches',
      value: percent(counts.quick, total),
      unit: 'percent',
      numerator: counts.quick,
      denominator: total,
      denominatorLabel: 'eligible switches',
      timing: gapTiming,
      ...eventDates(
        events
          .filter(event => event.isRapidSwitch)
          .map(event => event.timestamp),
        reliable,
      ),
    },
    {
      ...measured,
      metric: 'switchDays',
      label: 'Fully tracked days with switches',
      value: days.supportingDays,
      unit: 'days',
      ...days,
    },
  ];
  if (map.averageGapMs !== null)
    readings.push({
      ...measured,
      metric: 'switchMeanGap',
      label: 'Average time from leaving one app to opening another',
      value: map.averageGapMs,
      unit: 'gap-ms',
      timing: gapTiming,
      ...days,
    });
  for (const [metric, label, items] of [
    ['quickCount', 'App switches with a short gap', quick],
    ['nightSwitches', 'App switches during night hours', night],
    [
      'nightQuickSwitches',
      'App switches with a short gap during night hours',
      nightQuick,
    ],
  ] as const) {
    readings.push({
      ...measured,
      metric,
      label,
      value: items.length,
      unit: 'count',
      timing: gapTiming,
      ...(metric === 'quickCount' && {
        numerator: items.length,
        denominator: total,
        denominatorLabel: 'all recorded app switches',
      }),
      eligibleRecords: metric === 'quickCount' ? total : night.length,
      ...eventDates(
        items.map(event => event.timestamp),
        reliable,
      ),
    });
  }
  const peakHour = strongest(
    groupBy(events, event => hourOf(event.timestamp)),
    items => items.length,
  );
  if (peakHour) {
    const [hour, items] = peakHour;
    readings.push({
      ...measured,
      metric: 'switchHour',
      label: 'Share of switches in this hour',
      value: percent(items.length, total),
      unit: 'percent',
      hour,
      numerator: items.length,
      denominator: total,
      denominatorLabel: 'eligible switches',
      ...eventDates(
        items.map(event => event.timestamp),
        reliable,
      ),
    });
  }
  const top = pairs[0];
  if (top) {
    const context = {
      apps: [top.a, top.b],
      pair: pairDetails(top),
      ...eventDates(
        top.events.map(event => event.timestamp),
        reliable,
      ),
    };
    if (top.total > (pairs[1]?.total ?? 0))
      readings.push({
        ...measured,
        ...context,
        metric: 'pairVolume',
        label: 'Switches in the most frequent pair',
        value: top.total,
        unit: 'count',
      });
    readings.push({
      ...measured,
      ...context,
      metric: 'pairShare',
      label: 'Share of all switches in this pair',
      value: top.share * 100,
      unit: 'percent',
      numerator: top.total,
      denominator: total,
      denominatorLabel: 'eligible switches',
    });
    const pairHour = strongest(
      groupBy(top.events, event => hourOf(event.timestamp)),
      items =>
        eventDates(
          items.map(event => event.timestamp),
          reliable,
        ).supportingDays,
    );
    if (pairHour) {
      const [hour, items] = pairHour;
      readings.push({
        ...measured,
        ...context,
        metric: 'pairHour',
        label: 'Switches in this pair and hour',
        unit: 'count',
        value: items.length,
        hour,
        numerator: items.length,
        denominator: total,
        denominatorLabel: 'eligible switches',
        ...eventDates(
          items.map(event => event.timestamp),
          reliable,
        ),
      });
    }
  }
  const directional = pairs.find(
    pair =>
      pair.total >= config.connections.minimumPairForDirection &&
      Math.max(pair.aToB, pair.bToA) / pair.total >=
        config.connections.directionalShare,
  );
  if (directional) {
    const count = Math.max(directional.aToB, directional.bToA);
    readings.push({
      ...measured,
      metric: 'pairDirection',
      label: 'Switches in the leading direction',
      value: count,
      unit: 'count',
      apps:
        directional.aToB >= directional.bToA
          ? [directional.a, directional.b]
          : [directional.b, directional.a],
      pair: pairDetails(directional),
      numerator: count,
      denominator: total,
      denominatorLabel: 'eligible switches',
      ...eventDates(
        directional.events.map(event => event.timestamp),
        reliable,
      ),
    });
  }
  const both = pairs.find(
    pair =>
      Math.min(pair.aToB, pair.bToA) >= config.connections.minimumEachDirection,
  );
  if (both)
    readings.push({
      ...measured,
      metric: 'pairBothWays',
      label: 'Switches in the less frequent direction',
      value: Math.min(both.aToB, both.bToA),
      unit: 'count',
      apps: [both.a, both.b],
      pair: pairDetails(both),
      ...eventDates(
        both.events.map(event => event.timestamp),
        reliable,
      ),
    });
  const clustered = pairs.slice(0, 3);
  const clusterApps = [...new Set(clustered.flatMap(pair => [pair.a, pair.b]))];
  if (clustered.length >= 2 && clusterApps.length <= 3) {
    const count = clustered.reduce((sum, pair) => sum + pair.total, 0);
    readings.push({
      ...measured,
      metric: 'switchNetwork',
      label: 'Share of switches among these apps',
      value: percent(count, total),
      unit: 'percent',
      apps: clusterApps,
      numerator: count,
      denominator: total,
      denominatorLabel: 'eligible switches',
      ...days,
    });
  }
  for (const [metric, key, edges, label] of [
    ['outgoingApp', 'outgoing', 'destinations', 'Switches away from this app'],
    ['incomingApp', 'incoming', 'origins', 'Switches into this app'],
  ] as const) {
    const node = [...nodes]
      .filter(item => item[edges].size >= config.connections.minimumNeighbours)
      .sort((a, b) => b[key] - a[key])[0];
    if (node)
      readings.push({
        ...measured,
        metric,
        label,
        value: node[key],
        unit: 'count',
        apps: [node.id],
        numerator: node[key],
        denominator: total,
        denominatorLabel: 'eligible switches',
        network: {
          incoming: node.incoming,
          outgoing: node.outgoing,
          neighbors: node[edges].size,
        },
      });
  }
  return readings;
}
