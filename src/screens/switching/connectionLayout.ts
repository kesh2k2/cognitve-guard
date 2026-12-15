import type {
  SwitchingAnalytics,
  SwitchingPair,
  SwitchingNode,
} from '../../services/behaviour/switchingAnalytics';

export type Position = { x: number; y: number };
export type MapNode = Position & { node: SwitchingNode };
export type MapEdge = {
  pair: SwitchingPair;
  path: string;
  control: Position;
  label: Position;
  width: number;
  color: string;
};
export const mapWidth = 320;
export const mapHeight = 258;
const colors = [
  '#86B7EE',
  '#78C8A0',
  '#BD9DE8',
  '#E8A196',
  '#E7BA6B',
  '#75C4CA',
  '#D5B0D1',
  '#A9C988',
];
const slots: Record<number, Position[]> = {
  2: [
    { x: 68, y: 121 },
    { x: 252, y: 121 },
  ],
  3: [
    { x: 160, y: 47 },
    { x: 61, y: 186 },
    { x: 259, y: 186 },
  ],
  4: [
    { x: 72, y: 55 },
    { x: 248, y: 55 },
    { x: 72, y: 187 },
    { x: 248, y: 187 },
  ],
  5: [
    { x: 160, y: 35 },
    { x: 58, y: 95 },
    { x: 262, y: 95 },
    { x: 88, y: 195 },
    { x: 232, y: 195 },
  ],
  6: [
    { x: 93, y: 40 },
    { x: 227, y: 40 },
    { x: 48, y: 119 },
    { x: 272, y: 119 },
    { x: 93, y: 201 },
    { x: 227, y: 201 },
  ],
};

const near = (a: Position, b: Position, x: number, y: number) =>
  Math.abs(a.x - b.x) < x && Math.abs(a.y - b.y) < y;
const pointOnCurve = (
  a: Position,
  control: Position,
  b: Position,
  t: number,
) => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * control.x + t ** 2 * b.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * control.y + t ** 2 * b.y,
});

export function connectionLayout(
  data: Pick<SwitchingAnalytics, 'nodes' | 'pairs'>,
  wide: boolean,
) {
  const first = data.pairs[0];
  if (!first) return { nodes: [] as MapNode[], edges: [] as MapEdge[] };
  const capacity = wide ? 6 : 4;
  const ids = new Set([first.a, first.b]);
  for (const node of data.nodes) {
    if (ids.size >= capacity) break;
    ids.add(node.id);
  }
  const pairs = data.pairs
    .filter(pair => ids.has(pair.a) && ids.has(pair.b))
    .slice(0, wide ? 8 : 6);
  const shown = new Set(pairs.flatMap(pair => [pair.a, pair.b]));
  const selectedNodes = data.nodes
    .filter(node => shown.has(node.id))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const nodes = selectedNodes.map((node, index) => ({
    ...slots[selectedNodes.length][index],
    node,
  }));
  const positions = new Map(nodes.map(node => [node.node.id, node]));
  const labels: Position[] = [];
  const edges = pairs.map((pair, index): MapEdge => {
    const a = positions.get(pair.a)!;
    const b = positions.get(pair.b)!;
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const horizontal = Math.abs(a.y - b.y) < 18;
    const vertical = Math.abs(a.x - b.x) < 18;
    const control = {
      x: vertical
        ? middle.x + (middle.x < 160 ? -65 : 65)
        : middle.x + (horizontal ? 0 : index % 2 ? -27 : 27),
      y:
        middle.y +
        (horizontal
          ? middle.y < 120
            ? -68
            : -45
          : vertical
          ? 0
          : index % 2
          ? 26
          : -26),
    };
    const candidates = [0.5, 0.38, 0.62, 0.27, 0.73].map(t =>
      pointOnCurve(a, control, b, t),
    );
    const label =
      candidates.find(
        point =>
          point.y >= 14 &&
          point.y <= mapHeight - 19 &&
          nodes.every(node => !near(point, node, 44, 30)) &&
          labels.every(other => !near(point, other, 47, 29)),
      ) ??
      candidates.reduce((best, candidate) => {
        const clearance = (point: Position) =>
          Math.min(
            ...[...nodes, ...labels].map(other =>
              Math.hypot(point.x - other.x, point.y - other.y),
            ),
          );
        return clearance(candidate) > clearance(best) ? candidate : best;
      });
    labels.push(label);
    return {
      pair,
      control,
      path: `M${a.x} ${a.y} Q${control.x} ${control.y} ${b.x} ${b.y}`,
      label,
      width: Math.max(2, (12 * pair.total) / first.total),
      color: colors[index % colors.length],
    };
  });
  return { nodes, edges };
}
