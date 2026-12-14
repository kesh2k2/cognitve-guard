import { BEHAVIOUR_CONFIG } from '../behaviour/behaviourConfig';
import { getEligibleBehaviourSessions } from '../behaviour/behaviourDataService';
import { classifyFragmentationSession } from '../behaviour/fragmentationService';
import type {
  BehaviourDataset,
  BehaviourIntelligenceResult,
  ContinuousUsageBlock,
} from '../behaviour/behaviourTypes';
import { isNightTimeHour } from '../usage/hourlyAnalyticsService';
import { visitLocalHours } from '../usage/sessionAnalyticsService';
import {
  dateOf,
  eventDates,
  groupBy,
  percent,
  strongest,
} from './recommendationEvidenceHelpers';
import type { Reading } from './recommendationEvidenceHelpers';

export const hourOf = (timestamp: number) => new Date(timestamp).getHours();
export const nightOverlap = (start: number, end: number) => {
  let total = 0;
  visitLocalHours(start, end, (hour, duration) => {
    if (isNightTimeHour(hour)) total += duration;
  });
  return total;
};

export function patternEvidence(
  dataset: BehaviourDataset,
  analysis: BehaviourIntelligenceResult,
  reliable: ReadonlySet<string>,
  observed: (start: number, end: number) => boolean,
  peakHour?: number,
): Reading[] {
  const readings: Reading[] = [];
  const { fragmentation, rapidReopening, continuousUsage, appSwitching } =
    analysis;
  const visits = getEligibleBehaviourSessions(dataset);
  const brief = visits.filter(
    visit => classifyFragmentationSession(visit.durationMs) === 'brief',
  );
  const source = 'Behaviour Intelligence';
  const visitNote = [
    'Visits crossing the selected boundaries are excluded from visit and return counts.',
  ];
  if (fragmentation.fragmentationIndex !== null) {
    readings.push({
      metric: 'briefShare',
      label: 'Brief visits',
      value: fragmentation.fragmentationIndex,
      unit: 'percent',
      eligibleRecords: visits.length,
      numerator: brief.length,
      denominator: visits.length,
      denominatorLabel: 'eligible visits',
      source,
      ...eventDates(
        brief.map(item => item.startTimestamp),
        reliable,
      ),
      limitations: visitNote,
    });
    const briefApp = strongest(
      groupBy(brief, visit => visit.packageName),
      items => items.length,
    );
    if (briefApp) {
      const [app, appBrief] = briefApp;
      const appTotal = visits.filter(visit => visit.packageName === app).length;
      readings.push({
        metric: 'briefApp',
        label: 'Brief visits to this app',
        value: appBrief.length,
        unit: 'count',
        apps: [app],
        eligibleRecords: appTotal,
        numerator: appBrief.length,
        denominator: appTotal,
        denominatorLabel: 'eligible visits to this app',
        source,
        ...eventDates(
          appBrief.map(item => item.startTimestamp),
          reliable,
        ),
        limitations: visitNote,
      });
    }
    const briefHour = strongest(
      groupBy(brief, visit => hourOf(visit.startTimestamp)),
      items => items.length,
    );
    if (briefHour) {
      const [hour, atHour] = briefHour;
      readings.push({
        metric: 'briefHour',
        label: 'Brief visits starting in this hour',
        value: atHour.length,
        unit: 'count',
        hour,
        eligibleRecords: brief.length,
        numerator: atHour.length,
        denominator: brief.length,
        denominatorLabel: 'brief visits',
        source,
        ...eventDates(
          atHour.map(item => item.startTimestamp),
          reliable,
        ),
        limitations: visitNote,
      });
    }
  }

  const returns = rapidReopening.events.filter(event =>
    observed(event.previousEndTimestamp, event.currentStartTimestamp),
  );
  const rapid = returns.filter(event => event.isRapidReturn);
  const checks = rapid.filter(event => event.isRepeatedCheck);
  const checkTimes = checks.map(event => event.currentStartTimestamp);
  const checkDays = eventDates(checkTimes, reliable);
  const returnNote = [
    ...visitNote,
    'The gap before reopening must also have tracking coverage.',
  ];
  for (const [metric, label, entries] of [
    ['checksInApp', 'Short return visits to this app', checks],
    [
      'nightChecksInApp',
      'Short return visits to this app at night',
      checks.filter(event =>
        isNightTimeHour(hourOf(event.currentStartTimestamp)),
      ),
    ],
  ] as const) {
    const leading = strongest(
      groupBy(entries, event => event.packageName),
      items => items.length,
    );
    if (!leading) continue;
    const [app, items] = leading;
    const eligibleRecords = returns.filter(
      event =>
        event.packageName === app &&
        (metric === 'checksInApp' ||
          isNightTimeHour(hourOf(event.currentStartTimestamp))),
    ).length;
    readings.push({
      metric,
      label,
      value: items.length,
      unit: 'count',
      apps: [app],
      eligibleRecords,
      source,
      limitations: returnNote,
      ...eventDates(
        items.map(event => event.currentStartTimestamp),
        reliable,
      ),
    });
  }
  if (peakHour !== undefined) {
    const atPeak = checks.filter(
      event => hourOf(event.currentStartTimestamp) === peakHour,
    );
    readings.push({
      metric: 'checksAtPeak',
      label: 'Short return visits during the busiest hour',
      value: atPeak.length,
      unit: 'count',
      eligibleRecords: returns.filter(
        event => hourOf(event.currentStartTimestamp) === peakHour,
      ).length,
      hour: peakHour,
      source,
      limitations: returnNote,
      ...eventDates(
        atPeak.map(event => event.currentStartTimestamp),
        reliable,
      ),
    });
  }
  readings.push(
    {
      metric: 'rapidShare',
      label: 'Quick returns',
      value: percent(rapid.length, returns.length),
      unit: 'percent',
      eligibleRecords: returns.length,
      numerator: rapid.length,
      denominator: returns.length,
      denominatorLabel: 'eligible returns',
      source,
      ...eventDates(
        rapid.map(item => item.currentStartTimestamp),
        reliable,
      ),
      limitations: returnNote,
    },
    {
      metric: 'checks',
      label: 'Repeated checks',
      value: checks.length,
      unit: 'count',
      eligibleRecords: returns.length,
      source,
      ...checkDays,
      limitations: returnNote,
    },
    {
      metric: 'checkDays',
      label: 'Fully tracked days with repeated checks',
      value: checkDays.supportingDays,
      unit: 'days',
      eligibleRecords: checks.length,
      source,
      ...checkDays,
      limitations: returnNote,
    },
  );
  const rapidApp = strongest(
    groupBy(rapid, event => event.packageName),
    items => items.length,
  );
  if (rapidApp) {
    const [app, appReturns] = rapidApp;
    readings.push({
      metric: 'returnApp',
      label: 'Quick returns to this app',
      value: appReturns.length,
      unit: 'count',
      eligibleRecords: returns.filter(event => event.packageName === app)
        .length,
      apps: [app],
      source,
      ...eventDates(
        appReturns.map(item => item.currentStartTimestamp),
        reliable,
      ),
      limitations: returnNote,
    });
  }
  const checkHour = strongest(
    groupBy(checks, event => hourOf(event.currentStartTimestamp)),
    items => items.length,
  );
  if (checkHour) {
    const [hour, items] = checkHour;
    readings.push({
      metric: 'checkHour',
      label: 'Repeated checks starting in this hour',
      value: items.length,
      unit: 'count',
      hour,
      eligibleRecords: checks.length,
      numerator: items.length,
      denominator: checks.length,
      denominatorLabel: 'repeated checks',
      source,
      ...eventDates(
        items.map(item => item.currentStartTimestamp),
        reliable,
      ),
      limitations: returnNote,
    });
  }
  for (const [metric, label, events] of [
    ['nightChecks', 'Repeated checks during night hours', checks],
    ['nightReturns', 'Quick returns during night hours', rapid],
  ] as const) {
    const items = events.filter(event =>
      isNightTimeHour(hourOf(event.currentStartTimestamp)),
    );
    readings.push({
      metric,
      label,
      value: items.length,
      unit: 'count',
      eligibleRecords: returns.length,
      source,
      ...eventDates(
        items.map(item => item.currentStartTimestamp),
        reliable,
      ),
      limitations: returnNote,
    });
  }

  const blocks = continuousUsage.blocks.filter(block =>
    observed(block.startTimestamp, block.endTimestamp),
  );
  const extended = blocks.filter(block => block.isExtendedUsage);
  function longest(
    items: ContinuousUsageBlock[],
  ): ContinuousUsageBlock | undefined {
    return items.reduce<ContinuousUsageBlock | undefined>(
      (best, block) =>
        !best || block.activeUsageDurationMs > best.activeUsageDurationMs
          ? block
          : best,
      undefined,
    );
  }
  const blockNote = [
    'Active use excludes short gaps within a block. A block cannot establish continuous attention.',
  ];
  const longestBlock = longest(blocks);
  const multi = longest(
    extended.filter(block => block.packageNames.length > 1),
  );
  const night = longest(
    extended.filter(
      block =>
        nightOverlap(block.startTimestamp, block.endTimestamp) ===
        block.elapsedDurationMs,
    ),
  );
  for (const [metric, label, block] of [
    ['longestBlock', 'Longest active usage block', longestBlock],
    ['multiAppBlock', 'Active time in a block with several apps', multi],
    ['nightBlock', 'Active time in a block wholly during night hours', night],
  ] as const) {
    if (block)
      readings.push({
        metric,
        label,
        value: block.activeUsageDurationMs,
        unit: 'ms',
        eligibleRecords: block.sessionCount,
        apps: block.packageNames.slice(0, 3),
        source,
        ...eventDates([block.startTimestamp], reliable),
        limitations: blockNote,
      });
  }
  readings.push({
    metric: 'extendedBlocks',
    label: 'Extended usage blocks',
    value: extended.length,
    unit: 'count',
    eligibleRecords: blocks.length,
    source,
    ...eventDates(
      extended.map(block => block.startTimestamp),
      reliable,
    ),
    limitations: blockNote,
  });
  const extendedHour = strongest(
    groupBy(extended, item => hourOf(item.startTimestamp)),
    items =>
      new Set(
        items
          .map(item => dateOf(item.startTimestamp))
          .filter(date => reliable.has(date)),
      ).size,
  );
  if (extendedHour) {
    const [hour, items] = extendedHour;
    readings.push({
      metric: 'extendedHour',
      label: 'Extended usage blocks starting in this hour',
      value: items.length,
      unit: 'count',
      hour,
      eligibleRecords: extended.length,
      source,
      ...eventDates(
        items.map(item => item.startTimestamp),
        reliable,
      ),
      limitations: blockNote,
    });
  }
  const longVisit = visits.reduce<(typeof visits)[number] | undefined>(
    (best, visit) =>
      !best || visit.durationMs > best.durationMs ? visit : best,
    undefined,
  );
  if (
    longVisit &&
    longVisit.durationMs >= BEHAVIOUR_CONFIG.session.longSessionMs
  ) {
    readings.push({
      metric: 'longAppVisit',
      label: 'Longest full app visit',
      value: longVisit.durationMs,
      unit: 'ms',
      eligibleRecords: 1,
      apps: [longVisit.packageName],
      source: 'Completed sessions',
      ...eventDates([longVisit.startTimestamp], reliable),
      limitations: visitNote,
    });
  }
  const events = appSwitching?.events ?? [];
  let eventIndex = 0;
  let visitIndex = 0;
  let bestBlock: { block: ContinuousUsageBlock; count: number } | undefined;
  let quickBlock: typeof bestBlock;
  let gapBlock: typeof bestBlock;
  for (const block of extended) {
    while (
      eventIndex < events.length &&
      events[eventIndex].timestamp <= block.startTimestamp
    )
      eventIndex++;
    const first = eventIndex;
    let quick = 0;
    while (
      eventIndex < events.length &&
      events[eventIndex].timestamp < block.endTimestamp
    ) {
      if (events[eventIndex].isRapidSwitch) quick++;
      eventIndex++;
    }
    const count = eventIndex - first;
    if (count > (bestBlock?.count ?? 0)) bestBlock = { block, count };
    if (quick > (quickBlock?.count ?? 0)) quickBlock = { block, count: quick };
    while (
      visitIndex < dataset.sessions.length &&
      dataset.sessions[visitIndex].startTimestamp < block.startTimestamp
    )
      visitIndex++;
    let gaps = 0;
    let previousEnd = block.startTimestamp;
    while (
      visitIndex < dataset.sessions.length &&
      dataset.sessions[visitIndex].startTimestamp < block.endTimestamp
    ) {
      const visit = dataset.sessions[visitIndex++];
      const gap = visit.startTimestamp - previousEnd;
      if (
        gap > 0 &&
        gap <= BEHAVIOUR_CONFIG.continuousUsage.maximumSessionGapMs
      )
        gaps++;
      previousEnd = visit.endTimestamp;
    }
    if (gaps > (gapBlock?.count ?? 0)) gapBlock = { block, count: gaps };
  }
  if (bestBlock)
    readings.push({
      metric: 'transitionsInBlock',
      label: 'Switches inside one extended usage block',
      value: bestBlock.count,
      unit: 'count',
      eligibleRecords: events.length,
      source: 'App Switching Map',
      apps: bestBlock.block.packageNames.slice(0, 3),
      numerator: bestBlock.block.activeUsageDurationMs,
      ...eventDates([bestBlock.block.startTimestamp], reliable),
      limitations: blockNote,
    });
  for (const [metric, label, found, limitMs] of [
    [
      'quickInBlock',
      'Short-gap app switches inside one long stretch',
      quickBlock,
      BEHAVIOUR_CONFIG.appSwitching.rapidSwitchThresholdMs,
    ],
    [
      'shortGapsInBlock',
      'Short pauses inside one long stretch',
      gapBlock,
      BEHAVIOUR_CONFIG.continuousUsage.maximumSessionGapMs,
    ],
  ] as const) {
    if (!found) continue;
    readings.push({
      metric,
      label,
      unit: 'count',
      value: found.count,
      eligibleRecords:
        metric === 'quickInBlock' ? events.length : found.block.sessionCount,
      source: metric === 'quickInBlock' ? 'App Switching Map' : source,
      apps: found.block.packageNames.slice(0, 3),
      timing: { limitMs, activeMs: found.block.activeUsageDurationMs },
      ...eventDates([found.block.startTimestamp], reliable),
      limitations: blockNote,
    });
  }
  return readings;
}
