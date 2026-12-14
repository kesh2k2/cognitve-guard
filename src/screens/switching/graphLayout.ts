import { compareIds, type ConnectionGraph } from './connectionGraph';
import type { Position } from './connectionLayout';

export type Size = { width: number; height: number };
export type Bounds = Position & Size;
export type Camera = Position & { scale: number };
export type Curve = {
  start: Position;
  end: Position;
  control: Position;
  path: string;
  bounds: Bounds;
};

const spacing = { x: 124, y: 104 };
const margin = 68;
const gutter = 42;
export const maxZoom = 2.6;

export function graphLayout(graph: ConnectionGraph, wide = false) {
  const byDegree = (a: string, b: string) =>
    graph.nodes.get(b)!.pairs.length - graph.nodes.get(a)!.pairs.length ||
    compareIds(a, b);
  const neighbors = new Map(
    [...graph.nodes].map(([id, node]) => [
      id,
      node.pairs.map(pair => (pair.a === id ? pair.b : pair.a)).sort(byDegree),
    ]),
  );
  const visited = new Set<string>();
  const components: string[][] = [];
  for (const seed of [...graph.nodes.keys()].sort(byDegree)) {
    if (visited.has(seed)) continue;
    const component = [seed];
    visited.add(seed);
    for (let index = 0; index < component.length; index++) {
      for (const id of neighbors.get(component[index])!) {
        if (visited.has(id)) continue;
        component.push(id);
        visited.add(id);
      }
    }
    components.push(component);
  }
  // Largest components first, with a topology-stable order for equal sizes.
  components.sort((a, b) => b.length - a.length || byDegree(a[0], b[0]));
  const aspect = wide ? 1.45 : 1;
  const shelfWidth =
    Math.max(2, Math.ceil(Math.sqrt(graph.nodes.size * aspect))) * spacing.x +
    margin;
  const positions = new Map<string, Position>();
  let left = margin;
  let top = margin;
  let rowHeight = 0;
  let right = margin;
  for (const component of components) {
    const columns = Math.min(
      component.length,
      Math.max(2, Math.ceil(Math.sqrt(component.length * aspect))),
    );
    const rows = Math.ceil(component.length / columns);
    const width = (columns - 1) * spacing.x;
    const height = (rows - 1) * spacing.y;
    if (left > margin && left + width > shelfWidth) {
      left = margin;
      top += rowHeight + spacing.y + gutter;
      rowHeight = 0;
    }
    component.forEach((id, index) => {
      const row = Math.floor(index / columns);
      const column = index % columns;
      const x = row % 2 ? columns - 1 - column : column;
      positions.set(id, { x: left + x * spacing.x, y: top + row * spacing.y });
    });
    rowHeight = Math.max(rowHeight, height);
    right = Math.max(right, left + width);
    left += width + spacing.x + gutter;
  }
  const curves = new Map<string, Curve>();
  for (const [id, pair] of graph.pairs) {
    const start = positions.get(pair.a)!;
    const end = positions.get(pair.b)!;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const distance = Math.hypot(dx, dy);
    const hash = Array.from(id).reduce(
      (value, character) => (value * 31 + character.charCodeAt(0)) % 997,
      0,
    );
    const bend = (hash % 2 ? -1 : 1) * (10 + Math.abs(hash % 17));
    const control = {
      x: (start.x + end.x) / 2 - (dy / distance) * bend,
      y: (start.y + end.y) / 2 + (dx / distance) * bend,
    };
    const x = Math.min(start.x, end.x, control.x);
    const y = Math.min(start.y, end.y, control.y);
    curves.set(id, {
      start,
      control,
      end,
      path: `M${start.x} ${start.y}Q${control.x.toFixed(1)} ${control.y.toFixed(
        1,
      )} ${end.x} ${end.y}`,
      bounds: {
        x,
        y,
        width: Math.max(start.x, end.x, control.x) - x,
        height: Math.max(start.y, end.y, control.y) - y,
      },
    });
  }
  return {
    positions,
    curves,
    components,
    bounds: {
      x: 0,
      y: 0,
      width: right + margin,
      height: top + rowHeight + margin,
    },
  };
}

export type GraphLayout = ReturnType<typeof graphLayout>;

/** Screen-local, one-entry cache. A count refresh keeps the same geometry. */
export function createLayoutCache() {
  let previous:
    | { topology: string; wide: boolean; layout: GraphLayout }
    | undefined;
  return (graph: ConnectionGraph, wide: boolean) => {
    if (previous?.topology === graph.topology && previous.wide === wide)
      return previous.layout;
    const layout = graphLayout(graph, wide);
    previous = { topology: graph.topology, wide, layout };
    return layout;
  };
}

export function nodeBounds(layout: GraphLayout, ids: Iterable<string>): Bounds {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const id of ids) {
    const point = layout.positions.get(id);
    if (!point) continue;
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  if (!Number.isFinite(left)) return layout.bounds;
  return {
    x: left - margin,
    y: top - margin,
    width: right - left + margin * 2,
    height: bottom - top + margin * 2,
  };
}

export function fitCamera(bounds: Bounds, size: Size): Camera {
  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
    scale: Math.min(
      1.25,
      size.width / bounds.width,
      size.height / bounds.height,
    ),
  };
}

export function clampCamera(
  camera: Camera,
  bounds: Bounds,
  size: Size,
): Camera {
  return {
    x: Math.max(bounds.x, Math.min(bounds.x + bounds.width, camera.x)),
    y: Math.max(bounds.y, Math.min(bounds.y + bounds.height, camera.y)),
    scale: Math.max(
      fitCamera(bounds, size).scale * 0.75,
      Math.min(maxZoom, camera.scale),
    ),
  };
}

export function worldPoint(
  point: Position,
  camera: Camera,
  size: Size,
): Position {
  return {
    x: camera.x + (point.x - size.width / 2) / camera.scale,
    y: camera.y + (point.y - size.height / 2) / camera.scale,
  };
}

export function moveCamera(
  from: Camera,
  start: Position,
  end: Position,
  zoom: number,
  bounds: Bounds,
  size: Size,
): Camera {
  const anchor = worldPoint(start, from, size);
  const { scale } = clampCamera(
    { ...from, scale: from.scale * zoom },
    bounds,
    size,
  );
  return clampCamera(
    {
      x: anchor.x - (end.x - size.width / 2) / scale,
      y: anchor.y - (end.y - size.height / 2) / scale,
      scale,
    },
    bounds,
    size,
  );
}

export function cameraBounds(camera: Camera, size: Size, overscan = 0): Bounds {
  const start = worldPoint({ x: -overscan, y: -overscan }, camera, size);
  return {
    ...start,
    width: (size.width + 2 * overscan) / camera.scale,
    height: (size.height + 2 * overscan) / camera.scale,
  };
}

export function intersects(a: Bounds, b: Bounds) {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function curvePoint(
  { start, end, control }: Curve,
  t: number,
): Position {
  return {
    x: (1 - t) ** 2 * start.x + 2 * (1 - t) * t * control.x + t ** 2 * end.x,
    y: (1 - t) ** 2 * start.y + 2 * (1 - t) * t * control.y + t ** 2 * end.y,
  };
}

export function curveDistance(curve: Curve, point: Position) {
  let nearest = Infinity;
  let from = curve.start;
  for (let step = 1; step <= 8; step++) {
    const to = curvePoint(curve, step / 8);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((point.x - from.x) * dx + (point.y - from.y) * dy) /
          (dx * dx + dy * dy),
      ),
    );
    nearest = Math.min(
      nearest,
      Math.hypot(point.x - from.x - t * dx, point.y - from.y - t * dy),
    );
    from = to;
  }
  return nearest;
}
