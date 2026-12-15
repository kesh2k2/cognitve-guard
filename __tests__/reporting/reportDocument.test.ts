import {
  reportFixture,
  fixtureDates,
  fixtureEarlier,
  fixtureNow,
} from '../../scripts/reportFixture';
import {
  applyReportAppMetadata,
  assembleReportSnapshot,
} from '../../src/services/reporting/reportSnapshot';
import { projectReport } from '../../src/services/reporting/reportDocument';
import {
  presetDates,
  reportThemes,
  resolveReportTheme,
  sectionIds,
  validateDates,
  type ReportTheme,
} from '../../src/services/reporting/reportModel';
import { summarizeUsageSnapshot } from '../../src/services/usage/usageSnapshotService';
import {
  compareReportUsage,
  compareUsagePeriods,
} from '../../src/services/usage/usageComparisonService';
import { buildSwitchingAnalytics } from '../../src/services/behaviour/switchingAnalytics';

const assemble = (raw = reportFixture()) =>
  assembleReportSnapshot(raw, fixtureDates, fixtureEarlier, '1.0', fixtureNow);
const config = {
  type: 'detailed',
  theme: 'emerald',
  anonymise: true,
  sections: sectionIds,
} as const;

test('validates local date presets, 14-day periods, comparison overlap and malformed ranges', () => {
  expect(presetDates('week', new Date(fixtureNow))).toEqual(fixtureDates);
  expect(
    validateDates(
      { startDate: fixtureEarlier, endDate: fixtureDates.endDate },
      undefined,
      new Date(fixtureNow),
    ).days,
  ).toBe(14);
  expect(() =>
    validateDates(fixtureDates, '2026-06-12', new Date(fixtureNow)),
  ).toThrow('overlap');
  expect(() =>
    validateDates(
      { ...fixtureDates, endDate: '2026-06-31' },
      undefined,
      new Date(fixtureNow),
    ),
  ).toThrow('valid');
  expect(() =>
    validateDates(
      { ...fixtureDates, endDate: '2026-06-22' },
      undefined,
      new Date(fixtureNow),
    ),
  ).toThrow('future');
  expect(() =>
    validateDates(
      { ...fixtureDates, startDate: '2026-05-01' },
      undefined,
      new Date(fixtureNow),
    ),
  ).toThrow('maximum');
});

test('reconciles shared usage, temporal and switching evidence from the same immutable snapshot', () => {
  const raw = reportFixture();
  const result = assemble(raw);
  const summary = summarizeUsageSnapshot(raw, fixtureDates, fixtureNow);
  const switches = buildSwitchingAnalytics(raw, 'week');
  expect(result.usage).toEqual(summary);
  expect(result.usage.elapsedActiveMs).toBe(
    result.usage.elapsedCompletedMs! + 10_000,
  );
  expect(result.hourly.reduce((sum, hour) => sum + (hour.value ?? 0), 0)).toBe(
    summary.completedUsageMs,
  );
  expect(
    result.heatmap
      .flatMap(day => day.values)
      .reduce((sum, cell) => sum + cell.value, 0),
  ).toBe(summary.completedUsageMs);
  expect(result.switches.total).toBe(switches.total);
  expect(result.switches.quick).toBe(switches.quick);
  expect(
    result.switches.pairs.reduce((sum, pair) => sum + pair.aToB + pair.bToA, 0),
  ).toBe(switches.total);
  expect(
    result.switches.nodes.reduce((sum, node) => sum + node.incoming, 0),
  ).toBe(switches.total);
  expect(
    result.switches.nodes.reduce((sum, node) => sum + node.outgoing, 0),
  ).toBe(switches.total);
  expect(Object.isFrozen(result.heatmap[0].values[0])).toBe(true);
  expect(Object.isFrozen(result.switches.pairs)).toBe(true);
  expect(result.comparison.change).toEqual(
    compareUsagePeriods(raw, 'rolling-7').change,
  );
});

test('preserves observed zero, missing windows, provisional data and invalid overlapping safeguards', () => {
  const result = assemble();
  expect(
    result.usage.daily.find(day => day.date === '2026-06-18'),
  ).toMatchObject({ coverage: 'missing', recordedMs: null });
  expect(
    result.usage.daily.find(day => day.date === '2026-06-19'),
  ).toMatchObject({ coverage: 'observed', recordedMs: 0 });
  expect(result.heatmap.at(-1)!.values[23]).toMatchObject({
    state: 'unelapsed',
    value: 0,
  });
  expect(result.heatmap[2].values[2]).toMatchObject({ state: 'missing' });
  const unavailable = assemble({
    ...reportFixture(),
    sessions: [],
    observed: [],
    records: [],
    provisional: null,
  });
  expect(unavailable.switches.total).toBeNull();
  expect(unavailable.usage.recordedUsageMs).toBeNull();
  const raw = reportFixture();
  const overlap = { ...raw.sessions[8], packageName: 'overlap.foreground' };
  const invalid = { ...overlap, endTimestamp: overlap.startTimestamp - 1 };
  const poor = assemble({
    ...raw,
    sessions: [...raw.sessions, overlap, invalid],
  });
  expect(poor.quality.hasOverlappingSessions).toBe(true);
  expect(poor.switches.total).toBeNull();
  expect(poor.recommendations.items).toHaveLength(0);
});

test('zero baselines have an absolute change and no relative percentage', () => {
  const raw = reportFixture();
  const change = compareReportUsage(
    {
      ...raw,
      sessions: raw.sessions.filter(
        row => row.usageDate >= fixtureDates.startDate,
      ),
    },
    fixtureDates.startDate,
    fixtureDates.endDate,
    fixtureEarlier,
  ).change;
  expect(change).toMatchObject({
    previousMs: 0,
    baseline: 'zero',
    percentChange: null,
  });
  expect(change?.differenceMs).toBeGreaterThan(0);
});

test('anonymisation covers report text, recommendations and diagrams, and every palette keeps identical evidence', () => {
  const snapshot = assemble();
  expect(snapshot.recommendations.items.length).toBeGreaterThan(0);
  const original = projectReport(snapshot, config);
  expect(Object.isFrozen(original)).toBe(true);
  const serialised = JSON.stringify(original);
  expect(serialised).toContain('App 1');
  expect(serialised).not.toMatch(
    /synthetic\.secret|Private Reader|Private App/,
  );
  expect(serialised).not.toContain('profileName');
  const named = projectReport(snapshot, {
    ...config,
    anonymise: false,
    profileName: 'Sample Person',
  });
  expect(JSON.stringify(named)).toContain('Private Reader');
  expect(named.profileName).toBe('Sample Person');
  for (const id of Object.keys(reportThemes) as ReportTheme[]) {
    const themed = projectReport(snapshot, { ...config, theme: id });
    expect(themed.theme).toMatchObject({
      id,
      version: 1,
      strong: reportThemes[id].strong,
    });
    expect(themed.blocks).toEqual(original.blocks);
  }
  expect(resolveReportTheme('__proto__')).toBe('emerald');
  const personal = projectReport(snapshot, {
    ...config,
    type: 'personal',
    sections: ['usage', 'recommendations'],
  });
  expect(personal.title).toBe('Personal Wellbeing Report');
  expect(personal.blocks.some(block => block.kind === 'network')).toBe(false);
});

test('a dense graph exports every eligible pair and optional omission is explicit', () => {
  const snapshot = assemble(reportFixture(22, true));
  expect(snapshot.switches.pairs.length).toBeGreaterThan(150);
  const withPairs = projectReport(snapshot, config);
  const all = withPairs.blocks.find(
    block =>
      block.kind === 'table' && block.title === 'Complete connection table',
  );
  expect(all?.kind === 'table' && all.rows.length).toBe(
    snapshot.switches.pairs.length,
  );
  const network = withPairs.blocks.find(block => block.kind === 'network');
  expect(network?.title).toContain(
    `of ${snapshot.switches.pairs.length} pairs`,
  );
  const without = projectReport(snapshot, {
    ...config,
    sections: ['usage', 'switching'],
  });
  expect(
    without.blocks.find(block => block.title === 'Complete connection table'),
  ).toBeUndefined();
});

test('verified names, duplicate labels, fallbacks and icons follow package identity throughout the PDF', () => {
  const raw = reportFixture();
  const missing = 'synthetic.secret.003';
  const historical = 'synthetic.secret.004';
  raw.records = raw.records!.map(row =>
    row.packageName === missing ? { ...row, appName: null } : row,
  );
  const snapshot = assemble(raw);
  const [first, second, third] = [
    'synthetic.secret.000',
    'synthetic.secret.001',
    'synthetic.secret.002',
  ];
  const icon = 'data:image/png;base64,iVBORw0KGgo=';
  const long =
    'A verified display name long enough to wrap across several lines in the switching map';
  const resolved = applyReportAppMetadata(
    snapshot,
    new Map([
      [first, { packageName: first, appName: 'Reader', appIcon: icon }],
      [second, { packageName: second, appName: 'Reader', appIcon: null }],
      [third, { packageName: third, appName: long, appIcon: icon }],
      [historical, { packageName: historical, appName: null, appIcon: null }],
      [
        missing,
        {
          packageName: 'misrouted.package',
          appName: 'Wrong app',
          appIcon: icon,
        },
      ],
    ]),
  );
  const recommendation = snapshot.recommendations.items[0];
  const withRecommendation = {
    ...resolved,
    recommendations: {
      ...resolved.recommendations,
      items: [
        {
          ...recommendation,
          targetApp: first,
          title: 'Review {app}',
          observation: 'Review use of {app}',
          action: 'Set a stopping point in {app}',
          evidence: [{ ...recommendation.evidence[0], apps: [first] }],
        },
      ],
    },
  };
  const named = projectReport(withRecommendation, {
    ...config,
    anonymise: false,
  });
  const network = named.blocks.find(block => block.kind === 'network')!;
  if (network.kind !== 'network') throw new Error('Missing switching diagram');
  expect(network.nodes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ label: 'Reader (1)', icon }),
      expect.objectContaining({ label: 'Reader (2)' }),
      expect.objectContaining({ label: long, icon }),
      expect.objectContaining({ label: missing }),
      expect.objectContaining({ label: 'Private App 4' }),
    ]),
  );
  expect(named.blocks.some(block => block.title === 'Review Reader (1)')).toBe(
    true,
  );
  expect(JSON.stringify(named)).toContain('Set a stopping point in Reader (1)');
  expect(JSON.stringify(named)).not.toContain('Wrong app');
  const personal = projectReport(withRecommendation, {
    ...config,
    type: 'personal',
    anonymise: false,
  });
  expect(JSON.stringify(personal)).toContain('Reader (1)');

  const anonymous = projectReport(withRecommendation, config);
  expect(JSON.stringify(anonymous)).not.toMatch(
    /Reader|Wrong app|synthetic\.secret|data:image/,
  );
  const scrub = (document: typeof named) =>
    document.blocks.flatMap(block => {
      if (block.kind === 'network') return [block.edges];
      return [];
    });
  expect(scrub(anonymous)).toEqual(scrub(named));
  expect(resolved.switches).toBe(snapshot.switches);
  expect(resolved.usage).toBe(snapshot.usage);
});

test.each([2, 6])(
  'the overview uses shared layout and exact direction counts for %i apps',
  apps => {
    const snapshot = assemble(reportFixture(apps));
    const document = projectReport(snapshot, { ...config, anonymise: false });
    const graph = document.blocks.find(block => block.kind === 'network');
    if (graph?.kind !== 'network') throw new Error('Missing switching diagram');
    for (const edge of graph.edges) {
      const first = snapshot.switches.overview.nodes[edge.from].id;
      const second = snapshot.switches.overview.nodes[edge.to].id;
      const pair = snapshot.switches.pairs.find(
        item => item.a === first && item.b === second,
      )!;
      expect(edge.weight).toBe(pair.total);
      expect(edge.aToB + edge.bToA).toBe(pair.total);
      expect([edge.aToB, edge.bToA]).toEqual([pair.aToB, pair.bToA]);
      expect(edge.aToB > 0 && edge.bToA > 0).toBe(apps === 2);
      expect(edge.width).toBeGreaterThanOrEqual(2);
    }
  },
);
