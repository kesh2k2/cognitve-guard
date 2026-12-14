/// <reference types="node" />
import {
  appSearchIndex,
  connectionGraph,
  graphConnections,
  searchApps,
  sortConnections,
} from '../../src/screens/switching/connectionGraph';
import { connectionLayout } from '../../src/screens/switching/connectionLayout';
import { performance } from 'node:perf_hooks';
import {
  clampCamera,
  createLayoutCache,
  curveDistance,
  curvePoint,
  fitCamera,
  graphLayout,
  moveCamera,
  nodeBounds,
  worldPoint,
} from '../../src/screens/switching/graphLayout';
import {
  buildSwitchingAnalytics,
  switchingRange,
} from '../../src/services/behaviour/switchingAnalytics';
import { formatLocalDate } from '../../src/services/usage/usageHistoryService';
import type { UsageRangeSnapshot } from '../../src/services/usage/usageRangeService';

type VisitPair = [string, string, number];
const end = new Date(2026, 6, 20, 12);
const range = switchingRange('month', end);
const rangeStartMs = new Date(`${range.startDate}T00:00:00`).getTime();

function analytics(transitions: VisitPair[]) {
  let startTimestamp = rangeStartMs + 60_000;
  const sessions = transitions.flatMap(([from, to, gap]) => {
    const rows = [from, to].map((packageName, index) => {
      if (index) startTimestamp += 10_000 + gap;
      return {
        packageName,
        usageDate: formatLocalDate(new Date(startTimestamp)),
        startTimestamp,
        endTimestamp: startTimestamp + 10_000,
        durationMs: 10_000,
      };
    });
    // Gaps between fixtures exceed the existing 120-second eligibility window.
    startTimestamp += 150_000;
    return rows;
  });
  const raw: UsageRangeSnapshot = {
    ...range,
    localDate: range.endDate,
    timeZoneId: 'test',
    snapshotAtMs: end.getTime(),
    rangeStartMs,
    rangeEndMs: end.getTime(),
    collectionStartMs: rangeStartMs,
    comparisonThroughMs: end.getTime(),
    sessions,
    provisional: null,
    observed: [{ startMs: rangeStartMs, endMs: end.getTime() }],
    records: [
      {
        packageName: 'unrelated',
        appName: 'Unrelated',
        usageDate: range.endDate,
        totalTimeInForeground: 0,
        firstTimeStamp: rangeStartMs,
        lastTimeStamp: rangeStartMs,
      },
    ],
  };
  return buildSwitchingAnalytics(raw, 'month');
}

const transitions: VisitPair[] = [
  ['a', 'b', 0],
  ['b', 'a', 32_000],
  ['a', 'b', 30_000],
  ['c', 'a', 120_000],
  ['c', 'b', 121_000],
  ['d', 'e', 15_000],
  ['f', 'g', 0],
  ['g', 'h', 80_000],
  ['unrelated', 'unrelated', 0],
];

test('complete graph reconciles each direction, incident count and pair share in the original analytics', () => {
  const model = analytics(transitions);
  const graph = connectionGraph(model);
  expect(model.total).toBe(7);
  expect(model.quick).toBe(4);
  expect([...graph.nodes.keys()].sort()).toEqual([
    'a',
    'b',
    'c',
    'd',
    'e',
    'f',
    'g',
    'h',
  ]);
  expect(graph.pairs.size).toBe(5);
  expect(graph.pairs.has('["b","c"]')).toBe(false);
  expect(connectionLayout(model, false).nodes.length).toBeLessThan(
    graph.nodes.size,
  );
  let totals = 0;
  let quicks = 0;
  for (const pair of graph.pairs.values()) {
    expect(pair).toBe(model.pairs.find(item => item.id === pair.id));
    expect(pair.id).toBe(JSON.stringify([pair.a, pair.b]));
    expect(pair.total).toBe(pair.aToB + pair.bToA);
    expect(pair.quick).toBe(pair.quickAToB + pair.quickBToA);
    expect(pair.quick).toBeLessThanOrEqual(pair.total);
    expect(pair.share).toBe(pair.total / model.total!);
    expect(pair.gapMs / pair.total).toBeLessThanOrEqual(120_000);
    totals += pair.total;
    quicks += pair.quick;
  }
  expect(totals).toBe(model.total);
  expect(quicks).toBe(model.quick);
  const nodes = [...graph.nodes.values()];
  expect(nodes.reduce((sum, node) => sum + node.incoming, 0)).toBe(model.total);
  expect(nodes.reduce((sum, node) => sum + node.outgoing, 0)).toBe(model.total);
  expect(nodes.reduce((sum, node) => sum + node.total, 0)).toBe(
    2 * model.total!,
  );
  expect(nodes.reduce((sum, node) => sum + node.quick, 0)).toBe(
    2 * model.quick!,
  );
  expect(graph.nodes.get('a')).toMatchObject({
    leadingOrigin: 'b',
    leadingDestination: 'b',
  });
});

test('search handles duplicate app names, exact filters reconcile, and list sorts use recorded measures', () => {
  const graph = connectionGraph(analytics(transitions));
  const names = (id: string) => (id === 'd' || id === 'g' ? 'Reader' : id);
  const index = appSearchIndex(graph, names);
  expect(searchApps(index, ' READ ').map(item => item.id)).toEqual(['d', 'g']);
  expect(searchApps(index, 'absent')).toEqual([]);
  const quick = graphConnections(graph, 'quick', undefined, 1);
  expect(quick.total).toBe(4);
  expect(quick.connections[0]).toMatchObject({ weight: 2, aToB: 2, bToA: 0 });
  expect(
    graphConnections(graph, 'quick', undefined, 2).connections,
  ).toHaveLength(1);
  const incoming = graphConnections(graph, 'incoming', 'a', 1);
  expect(incoming.total).toBe(2);
  expect(incoming.connections.every(edge => edge.aToB === 0)).toBe(true);
  expect(graphConnections(graph, 'outgoing', 'a', 1).total).toBe(2);
  expect(graphConnections(graph, 'outgoing', 'd', 2).nodes.size).toBe(0);
  expect(graphConnections(graph, 'incoming', undefined, 1).nodes.size).toBe(0);
  expect(graphConnections(graph, 'app', 'a', 1).nodes).toEqual(
    new Set(['a', 'b', 'c']),
  );
  const all = graphConnections(graph, 'all', undefined, 1);
  expect(all.connections).toHaveLength(graph.pairs.size);
  expect(
    sortConnections(all.connections, 'quick', names).map(
      item => item.pair.quick,
    ),
  ).toEqual([2, 1, 1, 0, 0]);
  expect(sortConnections(all.connections, 'name', names)[0].pair.id).toBe(
    '["a","b"]',
  );
});

test('layout separates connected components and preserves geometry on a count-only refresh', () => {
  const graph = connectionGraph(analytics(transitions));
  const changed = connectionGraph(
    analytics([...transitions, ['g', 'h', 0], ['g', 'h', 0]]),
  );
  const cached = createLayoutCache();
  const result = cached(graph, false);
  expect(result.components.map(ids => [...ids].sort())).toEqual([
    ['a', 'b', 'c'],
    ['f', 'g', 'h'],
    ['d', 'e'],
  ]);
  expect(cached(changed, false)).toBe(result);
  expect(graphLayout(changed)).toEqual(result);
  expect(cached(changed, true)).not.toBe(result);
  const empty = graphLayout(connectionGraph(analytics([])));
  expect(empty.positions.size).toBe(0);
  expect(empty.bounds.width).toBeGreaterThan(0);
});

test('fit, reset geometry, pan, pinch anchor and curve picking remain bounded', () => {
  const graph = connectionGraph(analytics(transitions));
  const layout = graphLayout(graph);
  const size = { width: 300, height: 280 };
  const reset = fitCamera(layout.bounds, size);
  const fit = fitCamera(nodeBounds(layout, ['a', 'b']), size);
  expect(fit.scale).toBeGreaterThan(reset.scale);
  const from = { x: 120, y: 130 };
  const to = { x: 132, y: 112 };
  const moved = moveCamera(reset, from, to, 1.45, layout.bounds, size);
  const oldPoint = worldPoint(from, reset, size);
  const newPoint = worldPoint(to, moved, size);
  expect(newPoint.x).toBeCloseTo(oldPoint.x);
  expect(newPoint.y).toBeCloseTo(oldPoint.y);
  expect(
    clampCamera({ x: Infinity, y: -100, scale: 50 }, layout.bounds, size),
  ).toEqual({
    x: layout.bounds.width,
    y: 0,
    scale: 2.6,
  });
  const curve = layout.curves.get('["a","b"]')!;
  expect(curveDistance(curve, curvePoint(curve, 0.5))).toBeCloseTo(0);
});

function scenario(
  size: number,
  style: 'sparse' | 'dense' | 'components' | 'skewed',
) {
  const id = (index: number) => `package.${String(index).padStart(3, '0')}`;
  const pairs: VisitPair[] = [];
  for (let a = 0; a < size; a++) {
    for (let b = a + 1; b < size; b++) {
      if (
        style === 'dense' ||
        (style === 'components' && Math.floor(a / 5) === Math.floor(b / 5)) ||
        ((style === 'sparse' || style === 'skewed') && (b === a + 1 || a === 0))
      ) {
        pairs.push([id(a), id(b), (a + b) % 2 ? 10_000 : 45_000]);
      }
    }
  }
  if (style === 'skewed') {
    for (let index = 0; index < 900; index++) pairs.push([id(0), id(1), 0]);
  }
  return analytics(pairs);
}

test.each([
  [5, 'sparse'],
  [20, 'components'],
  [50, 'skewed'],
  [100, 'dense'],
] as const)(
  'derives and lays out %i apps (%s) with finite separated positions',
  (size, style) => {
    const model = scenario(size, style);
    connectionGraph(model);
    graphLayout(connectionGraph(model));
    const derive: number[] = [];
    const arrange: number[] = [];
    let layout!: ReturnType<typeof graphLayout>;
    for (let run = 0; run < 21; run++) {
      const begun = performance.now();
      const graph = connectionGraph(model);
      const indexed = performance.now();
      layout = graphLayout(graph);
      derive.push(indexed - begun);
      arrange.push(performance.now() - indexed);
    }
    const median = (values: number[]) =>
      values.sort((a, b) => a - b)[10].toFixed(3);
    process.stdout.write(
      `Graph benchmark ${size} apps / ${
        model.pairs.length
      } pairs (${style}): index ${median(derive)} ms, layout ${median(
        arrange,
      )} ms\n`,
    );
    expect(layout.positions.size).toBe(size);
    expect(layout.curves.size).toBe(model.pairs.length);
    expect(layout.components).toHaveLength(style === 'components' ? 4 : 1);
    const points = [...layout.positions.values()];
    points.forEach((point, index) => {
      expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true);
      const separation = points
        .slice(index + 1)
        .map(other => Math.hypot(point.x - other.x, point.y - other.y));
      expect(Math.min(...separation)).toBeGreaterThanOrEqual(104);
    });
    if (style === 'skewed') expect(model.pairs[0].total).toBe(901);
  },
);
