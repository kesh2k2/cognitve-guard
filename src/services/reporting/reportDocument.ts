import { buildRecommendationMessage } from '../recommendations/recommendationMessageBuilder';
import { generalGuidance } from '../recommendations/recommendationKnowledgeBase';
import { recommendationReferences } from '../recommendations/recommendationReferences';
import {
  formatHourRange,
  formatHourlyDuration,
} from '../usage/hourlyAnalyticsService';
import {
  freezeReport,
  reportNotice,
  reportThemes,
  resolveReportTheme,
  type ReportBlock,
  type ReportConfiguration,
  type ReportDocument,
} from './reportModel';
import { reportAppIds, type ReportSnapshot } from './reportSnapshot';

const duration = (value: number | null) =>
  value === null ? 'Unavailable' : formatHourlyDuration(value);
const number = (value: number | null) =>
  value === null ? 'Unavailable' : String(Number(value.toFixed(2)));
const percentage = (value: number | null) =>
  value === null ? 'Unavailable' : `${Number(value.toFixed(2))}%`;
const baselineLabels: Record<string, string> = {
  averageDailyUsageMs: 'Average daily recorded use',
  averageDailySessions: 'Average daily visits',
  averageFragmentationIndex: 'Average fragmentation index',
  averageDailyRapidReturns: 'Average daily quick reopens',
  averageDailyAppSwitches: 'Average daily app switches',
  averageLongestContinuousUsageMs: 'Average of the longest daily active blocks',
};
const difference = (value: number, format: (value: number) => string) =>
  `${value > 0 ? '+' : value < 0 ? '-' : ''}${format(Math.abs(value))}`;

function reportAppLabels(snapshot: ReportSnapshot, anonymise: boolean) {
  const ids = reportAppIds(snapshot);
  if (anonymise)
    return new Map(ids.map((id, index) => [id, `App ${index + 1}`]));
  const names = new Map(snapshot.names);
  const resolved = ids.map(id => {
    const raw =
      names.get(id)?.replaceAll('\u0000', '').replace(/\s+/g, ' ').trim() || id;
    const characters = Array.from(raw);
    return {
      id,
      name:
        characters.length <= 240
          ? raw
          : `${characters.slice(0, 239).join('')}…`,
    };
  });
  const keys = new Map<string, number>();
  for (const { name } of resolved) {
    const key = name.toLocaleLowerCase();
    keys.set(key, (keys.get(key) ?? 0) + 1);
  }
  const positions = new Map<string, number>();
  return new Map(
    resolved.map(({ id, name }) => {
      const key = name.toLocaleLowerCase();
      if (keys.get(key) === 1) return [id, name];
      const position = (positions.get(key) ?? 0) + 1;
      positions.set(key, position);
      return [id, `${name} (${position})`];
    }),
  );
}

export function projectReport(
  snapshot: ReportSnapshot,
  configuration: ReportConfiguration,
): ReportDocument {
  const { usage, sessions, behaviour, switches, night, comparison, baseline } =
    snapshot;
  const detailed = configuration.type === 'detailed';
  const included = new Set(configuration.sections);
  const aliases = reportAppLabels(snapshot, configuration.anonymise);
  const label = (id: string) =>
    aliases.get(id) ?? (configuration.anonymise ? 'An app' : id);
  const covered = usage.daily.filter(day => day.coverage === 'observed').length;
  const partial = usage.daily.filter(day => day.coverage === 'partial').length;
  const missing = usage.daily.length - covered - partial;
  const coverage = `${covered} observed, ${partial} partial and ${missing} unobserved local dates. ${duration(
    usage.observedMs,
  )} tracked out of ${duration(
    usage.selectedMs,
  )} elapsed in the selected range.`;
  const blocks: ReportBlock[] = [];
  const note = (title: string, text: string) =>
    blocks.push({ kind: 'note', title, text });
  const table = (title: string, headers: string[], rows: string[][]) =>
    blocks.push({
      kind: 'table',
      title,
      headers,
      rows: rows.length ? rows : [['No recorded entries']],
    });
  const summary = [
    included.has('usage')
      ? `Completed elapsed phone use was ${duration(usage.elapsedCompletedMs)}.`
      : '',
    included.has('switching')
      ? `Eligible app switches: ${number(switches.total)}.`
      : '',
    included.has('temporal')
      ? `Recorded night use: ${duration(night.duration)}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  note(
    detailed ? 'Executive summary' : 'At a glance',
    `${summary} ${coverage}`.trim(),
  );
  if (included.has('usage')) {
    const completeDates = usage.daily.filter(
      day =>
        day.date < snapshot.localDate &&
        day.coverage === 'observed' &&
        day.recordedMs !== null,
    );
    const mean = completeDates.length
      ? completeDates.reduce((sum, day) => sum + (day.recordedMs ?? 0), 0) /
        completeDates.length
      : null;
    const provenance = [
      usage.provenance.usesAndroidEvents && 'Android usage events',
      usage.provenance.includesSavedSessions && 'saved completed sessions',
      usage.provenance.includesLegacyAggregates && 'legacy daily aggregates',
    ]
      .filter(Boolean)
      .join(', ');
    table(
      'Usage overview',
      ['Measurement', 'Recorded value'],
      [
        [
          'Elapsed active phone use, including a provisional active visit where available',
          duration(usage.elapsedActiveMs),
        ],
        ['Elapsed completed phone use', duration(usage.elapsedCompletedMs)],
        [
          'Completed app-attributed use (sum of apps)',
          duration(usage.completedUsageMs),
        ],
        [
          'Provisional active visit estimate',
          duration(
            usage.provisionalUsageMs > 0 ? usage.provisionalUsageMs : null,
          ),
        ],
        [
          'Recorded daily app-attributed total, including available legacy aggregates',
          duration(usage.recordedUsageMs),
        ],
        [
          `Average app-attributed usage per completed, fully tracked date (${completeDates.length} dates)`,
          duration(mean),
        ],
      ],
    );
    note(
      'Usage coverage and sources',
      `${coverage} Sources: ${
        provenance || 'no usable activity records'
      }. Partial dates may contain less use than occurred. App-attributed durations can overlap. Elapsed phone use merges overlapping windows.`,
    );
    const apps = detailed ? usage.applications : usage.mostUsedApplications;
    const recordedTotal = usage.applications.reduce(
      (total, app) => total + app.recordedMs,
      0,
    );
    if (usage.mostUsedApplications.length)
      blocks.push({
        kind: 'bars',
        title: 'Most-used apps by recorded app-attributed time',
        unit: 'duration',
        values: usage.mostUsedApplications.map(app => ({
          label: label(app.packageName),
          value: app.recordedMs,
        })),
      });
    table(
      detailed ? 'Application breakdown' : 'Most-used apps',
      [
        'App',
        'Completed',
        'Legacy',
        'Provisional',
        'Share of recorded app time',
      ],
      apps.map(app => [
        label(app.packageName),
        duration(app.completedMs),
        duration(app.legacyMs),
        duration(app.provisionalMs),
        percentage(
          recordedTotal > 0 ? (100 * app.recordedMs) / recordedTotal : null,
        ),
      ]),
    );
    blocks.push({
      kind: 'bars',
      title: 'Recorded daily app-attributed usage',
      unit: 'duration',
      values: usage.daily.map(day => ({
        label: day.date,
        value: day.recordedMs,
        state: day.coverage,
      })),
    });
  }
  if (included.has('sessions')) {
    const ready = sessions.count > 0 || usage.status === 'available';
    const count = (value: number) => number(ready ? value : null);
    table(
      'Sessions and continuous use',
      ['Measurement', 'Recorded value'],
      [
        ['Completed visits in range', count(sessions.count)],
        [
          'Average visit duration',
          duration(sessions.count ? sessions.average : null),
        ],
        ['Median eligible unclipped visit', duration(behaviour.median)],
        ['Longest visit', duration(sessions.count ? sessions.longest : null)],
        [
          `Visits per date with completed visits (${sessions.recordedDates} dates)`,
          number(
            sessions.recordedDates
              ? sessions.count / sessions.recordedDates
              : null,
          ),
        ],
        [
          'Short / regular / extended / long visits',
          ready
            ? Object.values(sessions.distribution).join(' / ')
            : 'Unavailable',
        ],
        [
          'Continuous / extended / prolonged blocks',
          ready
            ? `${behaviour.blocks} / ${behaviour.extended} / ${behaviour.prolonged}`
            : 'Unavailable',
        ],
        [
          'Longest block elapsed / longest block active',
          ready
            ? `${duration(behaviour.longestElapsed)} / ${duration(
                behaviour.longestActive,
              )}`
            : 'Unavailable',
        ],
      ],
    );
    note(
      'Session coverage',
      `${coverage} Visit durations use the existing 5, 15 and 30 minute bins. Continuous blocks use the shared 30-second gap rule. Extended and prolonged classification uses recorded active time (30 and 60 minutes).`,
    );
  }
  if (included.has('temporal')) {
    table(
      'Hourly and night-time evidence',
      ['Measurement', 'Recorded value'],
      [
        ['Busiest local hours', snapshot.peakHours.join(', ') || 'Unavailable'],
        ['Night-time usage (22:00 to 06:00)', duration(night.duration)],
        ['Share of completed recorded time', percentage(night.proportion)],
        [
          'Tracked night-time window / elapsed night-time window',
          `${duration(night.knownNight)} / ${duration(night.expectedNight)}`,
        ],
      ],
    );
    note(
      'Temporal coverage',
      `${coverage} Night-time readings describe recorded phone activity during the fixed night window. Sleep duration and quality require other evidence.`,
    );
    blocks.push({
      kind: 'bars',
      title: 'Completed usage by local hour',
      unit: 'duration',
      values: snapshot.hourly,
    });
    blocks.push({
      kind: 'heatmap',
      title: 'Completed usage by date and hour',
      rows: snapshot.heatmap,
    });
  }
  if (included.has('behaviour')) {
    const trustworthy =
      !snapshot.quality.hasOverlappingSessions &&
      (sessions.count > 0 || usage.status === 'available');
    table(
      'Recorded behaviour patterns',
      ['Observation', 'Evidence'],
      [
        [
          'Brief eligible visits',
          trustworthy
            ? `${behaviour.brief} of ${behaviour.eligible} eligible visits`
            : 'Unavailable',
        ],
        [
          'Quick app reopens and repeated checks',
          trustworthy
            ? `${behaviour.reopens} quick reopens and ${behaviour.repeat} repeated checks in ${behaviour.eligibleReturns} same-app returns`
            : 'Unavailable',
        ],
        [
          'Fragmentation index',
          number(trustworthy ? behaviour.fragmentation : null),
        ],
        [
          'Eligible switches per active usage hour',
          number(trustworthy ? behaviour.switchingRate : null),
        ],
      ],
    );
    note(
      'How to read these patterns',
      `${coverage} Brief visits and returns describe timing of usage. Rules requiring minimum evidence report unavailable until their sample and coverage requirements are met.`,
    );
  }
  if (included.has('switching')) {
    table(
      'App switching',
      ['Measurement', 'Recorded value'],
      [
        ['Eligible switches', number(switches.total)],
        ['Quick switches', number(switches.quick)],
        [
          'Connected apps / observed pairs',
          switches.total === null
            ? 'Unavailable'
            : `${switches.nodes.length} / ${switches.pairs.length}`,
        ],
        ['Coverage', switches.coverage],
      ],
    );
    if (switches.overview.nodes.length) {
      const index = new Map(
        switches.overview.nodes.map((node, position) => [node.id, position]),
      );
      const icons = configuration.anonymise
        ? undefined
        : new Map(snapshot.appIcons);
      blocks.push({
        kind: 'network',
        title: `Strongest connections - ${index.size} of ${switches.nodes.length} apps, ${switches.overview.edges.length} of ${switches.pairs.length} pairs`,
        nodes: switches.overview.nodes.map(({ id, x, y }) => ({
          label: label(id),
          x,
          y,
          ...(icons?.get(id) && { icon: icons.get(id) }),
        })),
        edges: switches.overview.edges.map(({ a, b, ...edge }) => ({
          from: index.get(a)!,
          to: index.get(b)!,
          ...edge,
        })),
        width: switches.overview.width,
        height: switches.overview.height,
      });
    }
    table(
      'Leading app pairs',
      ['Apps', 'A to B', 'B to A', 'Total', 'Quick', 'Share', 'Mean gap'],
      switches.pairs
        .slice(0, 5)
        .map(pair => [
          `${label(pair.a)} / ${label(pair.b)}`,
          String(pair.aToB),
          String(pair.bToA),
          String(pair.total),
          String(pair.quick),
          percentage(pair.share * 100),
          duration(pair.meanGap),
        ]),
    );
    table(
      'Historical evidence for leading pairs',
      ['Apps', 'Busiest local hour', 'Switches by observed date'],
      switches.pairs
        .slice(0, 5)
        .map(pair => [
          `${label(pair.a)} / ${label(pair.b)}`,
          pair.hours.map(formatHourRange).join(', '),
          pair.days.map(([date, count]) => `${date}: ${count}`).join(' · '),
        ]),
    );
    table(
      'Connected applications',
      ['App', 'Incoming', 'Outgoing', 'Leading origin', 'Leading destination'],
      switches.nodes.map(node => [
        label(node.id),
        String(node.incoming),
        String(node.outgoing),
        node.origin ? label(node.origin) : 'Unavailable',
        node.destination ? label(node.destination) : 'Unavailable',
      ]),
    );
    if (included.has('connections'))
      table(
        'Complete connection table',
        [
          'App A / App B',
          'A to B',
          'B to A',
          'Total',
          'Quick',
          'Period share',
          'Mean gap',
        ],
        switches.pairs.map(pair => [
          `${label(pair.a)} / ${label(pair.b)}`,
          String(pair.aToB),
          String(pair.bToA),
          String(pair.total),
          String(pair.quick),
          percentage(pair.share * 100),
          duration(pair.meanGap),
        ]),
      );
    note(
      'Switching definitions',
      'Pair shares use all eligible switches in the report. The existing reducer compares consecutive eligible completed visits with an observed 0-120 second gap. Quick switches use an inclusive 30-second gap.',
    );
  }
  if (included.has('comparisons')) {
    const change = comparison.change;
    table(
      'Earlier and current usage',
      ['Earlier', 'Current', 'Absolute change', 'Relative change'],
      [
        [
          duration(change?.previousMs ?? null),
          duration(change?.currentMs ?? null),
          change ? difference(change.differenceMs, duration) : 'Unavailable',
          percentage(change?.percentChange ?? null),
        ],
      ],
    );
    note(
      'Comparable coverage',
      `${comparison.earlierStart} to ${
        comparison.earlierEnd
      } is the earlier period. ${duration(comparison.matchedMs)} of ${duration(
        comparison.expectedMs,
      )} expected time matched across ${
        comparison.matchedDays
      } dates. Values use completed app-attributed time in mutually tracked elapsed windows. A zero earlier value has no percentage change.`,
    );
    note(
      'Personal baseline',
      `${baseline.start} to ${baseline.end}. ${baseline.days} fully tracked dates with recorded visits qualified for the existing seven-day personal baseline.`,
    );
    const baselineValue = (metric: string, value: number | null) =>
      /usage|continuous/i.test(metric) && !/fragmentation/i.test(metric)
        ? duration(value)
        : number(value);
    table(
      'Behaviour baseline comparisons',
      [
        'Measurement',
        'Earlier',
        'Current',
        'Absolute change',
        'Relative change',
      ],
      baseline.values.map(row => [
        baselineLabels[row.metric] ?? row.metric,
        baselineValue(row.metric, row.baselineValue),
        baselineValue(row.metric, row.currentValue),
        row.absoluteChange === null
          ? 'Unavailable'
          : difference(row.absoluteChange, value =>
              baselineValue(row.metric, value),
            ),
        percentage(row.percentageChange),
      ]),
    );
  }
  if (included.has('recommendations')) {
    const references = new Set<string>();
    const items = detailed
      ? snapshot.recommendations.items
      : snapshot.recommendations.items.slice(0, 2);
    if (!items.length)
      note(
        'Personalised recommendations',
        snapshot.recommendations.note ||
          'The selected period has insufficient eligible evidence for personalised suggestions.',
      );
    for (const item of items) {
      const message = buildRecommendationMessage(
        item,
        aliases,
        formatHourlyDuration,
      );
      item.referenceIds.forEach(id => references.add(id));
      note(
        message.title,
        [
          message.observation,
          message.action,
          message.appContext,
          ...(message.supportingActions ?? []),
          ...message.lines.flatMap(line => [
            line.measurement,
            ...(detailed ? line.details : []),
          ]),
          item.limitation,
          item.referenceIds
            .map(id => recommendationReferences[id])
            .filter(Boolean)
            .map(ref => `${ref.authors} (${ref.year})`)
            .join(', '),
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
    note(
      'General wellbeing tips',
      generalGuidance.map(item => `${item.title}. ${item.action}`).join('\n'),
    );
    for (const id of references) {
      const ref = recommendationReferences[id];
      if (ref)
        note(
          'Scientific reference',
          `${ref.authors} (${ref.year}). ${ref.title}. ${ref.url}\n${ref.limitations}`,
        );
    }
  }
  note(
    'Measurement limitations',
    [
      reportNotice,
      `History collection begins ${
        snapshot.collectionStartMs
          ? new Date(snapshot.collectionStartMs).toLocaleDateString()
          : 'at the available system history boundary'
      }.`,
      `Quality checks: ${snapshot.quality.invalidSessionCount} invalid rows, ${
        snapshot.quality.duplicateSessionCount
      } duplicates, overlap ${
        snapshot.quality.hasOverlappingSessions ? 'detected' : 'absent'
      }.`,
      'Externally saved or shared copies remain under the recipient or storage provider’s control.',
    ].join('\n'),
  );
  const id = resolveReportTheme(configuration.theme);
  const { primary, strong, light, glow } = reportThemes[id];
  return freezeReport({
    schema: 1,
    appVersion: snapshot.appVersion,
    generatedAt: snapshot.generatedAt,
    snapshotAt: snapshot.snapshotAt,
    zone: snapshot.zone,
    dates: snapshot.dates,
    coverage,
    title: detailed
      ? 'Detailed Digital Behaviour Report'
      : 'Personal Wellbeing Report',
    privacy: configuration.anonymise
      ? 'App names anonymised. Usage patterns may still reveal personal information.'
      : 'App names included.',
    appIdentity: configuration.anonymise ? 'anonymous' : 'named',
    ...(configuration.profileName?.trim() && {
      profileName: configuration.profileName.trim(),
    }),
    theme: { id, version: 1, primary, strong, light, glow },
    blocks,
  });
}
