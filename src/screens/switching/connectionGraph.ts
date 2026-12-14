import {
  leadingApp,
  type SwitchingAnalytics,
  type SwitchingNode,
  type SwitchingPair,
} from '../../services/behaviour/switchingAnalytics';

export type GraphNode = SwitchingNode & {
  quick: number;
  leadingOrigin?: string;
  leadingDestination?: string;
};
export type ConnectionGraph = ReturnType<typeof connectionGraph>;
export type ConnectionFilter =
  | 'all'
  | 'quick'
  | 'incoming'
  | 'outgoing'
  | 'app';
export type ConnectionSort = 'total' | 'quick' | 'name';
export type GraphConnection = {
  pair: SwitchingPair;
  weight: number;
  aToB: number;
  bToA: number;
};

export const compareIds = (a: string, b: string) =>
  a < b ? -1 : a > b ? 1 : 0;

/** Index the existing analytics. Pair objects and their recorded evidence are shared. */
export function connectionGraph(data: SwitchingAnalytics) {
  const nodes = new Map<string, GraphNode>();
  const pairs = new Map(data.pairs.map(pair => [pair.id, pair]));
  for (const node of data.nodes) {
    nodes.set(node.id, {
      ...node,
      quick: node.pairs.reduce((sum, pair) => sum + pair.quick, 0),
      leadingOrigin: leadingApp(node.origins),
      leadingDestination: leadingApp(node.destinations),
    });
  }
  return {
    nodes,
    pairs,
    total: data.total,
    quick: data.quick,
    topology: JSON.stringify([...pairs.keys()].sort(compareIds)),
  };
}

export function graphConnections(
  graph: ConnectionGraph,
  filter: ConnectionFilter,
  appId: string | undefined,
  minimum: number,
) {
  const appFilter =
    filter === 'incoming' || filter === 'outgoing' || filter === 'app';
  const quick = filter === 'quick';
  const pairs = appFilter
    ? graph.nodes.get(appId ?? '')?.pairs ?? []
    : graph.pairs.values();
  const connections: GraphConnection[] = [];
  const nodes = new Set<string>();
  let total = 0;
  let maxWeight = 0;
  for (const pair of pairs) {
    let aToB = quick ? pair.quickAToB : pair.aToB;
    let bToA = quick ? pair.quickBToA : pair.bToA;
    if (filter === 'incoming' || filter === 'outgoing') {
      if ((filter === 'outgoing') === (pair.a === appId)) bToA = 0;
      else aToB = 0;
    }
    const weight = aToB + bToA;
    if (weight < Math.max(1, minimum)) continue;
    connections.push({ pair, weight, aToB, bToA });
    nodes.add(pair.a);
    nodes.add(pair.b);
    total += weight;
    maxWeight = Math.max(maxWeight, weight);
  }
  connections.sort(
    (a, b) => b.weight - a.weight || compareIds(a.pair.id, b.pair.id),
  );
  return { connections, nodes, total, maxWeight };
}

export function appSearchIndex(
  graph: ConnectionGraph,
  nameOf: (id: string) => string,
) {
  return [...graph.nodes.keys()]
    .map(id => {
      const name = nameOf(id);
      return { id, name, term: name.toLocaleLowerCase() };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || compareIds(a.id, b.id));
}

export function searchApps(
  index: ReturnType<typeof appSearchIndex>,
  query: string,
) {
  const term = query.trim().toLocaleLowerCase();
  return index.filter(app => app.term.includes(term));
}

export function sortConnections(
  pairs: readonly GraphConnection[],
  sort: ConnectionSort,
  nameOf: (id: string) => string,
) {
  const ordered = [...pairs];
  if (sort === 'name') {
    const names = new Map(
      ordered.map(({ pair }) => [
        pair.id,
        [nameOf(pair.a), nameOf(pair.b)].sort((a, b) => a.localeCompare(b)),
      ]),
    );
    ordered.sort((a, b) => {
      const first = names.get(a.pair.id)!;
      const second = names.get(b.pair.id)!;
      return (
        first[0].localeCompare(second[0]) ||
        first[1].localeCompare(second[1]) ||
        compareIds(a.pair.id, b.pair.id)
      );
    });
  } else {
    ordered.sort(
      (a, b) => b.pair[sort] - a.pair[sort] || compareIds(a.pair.id, b.pair.id),
    );
  }
  return ordered;
}
