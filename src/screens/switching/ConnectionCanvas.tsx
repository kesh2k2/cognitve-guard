import React, { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useThemedStyles, useUiTheme } from '../../theme/ThemeProvider';
import { dashboardColors as c } from '../dashboard/dashboardTheme';
import {
  ConnectedAppIcon,
  type IdentifyApp,
  type Selection,
} from './SwitchingVisuals';
import type { ConnectionGraph, graphConnections } from './connectionGraph';
import type { Position } from './connectionLayout';
import {
  cameraBounds,
  clampCamera,
  curveDistance,
  curvePoint,
  fitCamera,
  intersects,
  moveCamera,
  nodeBounds,
  worldPoint,
  type Bounds,
  type Camera,
  type Curve,
  type GraphLayout,
  type Size,
} from './graphLayout';

export type FocusRequest = { ids: string[] };
export type CameraMemory = { camera?: Camera; applied?: FocusRequest };
type Subset = ReturnType<typeof graphConnections>;
type Touch = GestureResponderEvent['nativeEvent'];
type Fingers = { center: Position; distance: number };
const tapSlop = 7;
const edgeHit = 14;
const bufferPadding = (size: Size) =>
  Math.min(72, Math.min(size.width, size.height) * 0.22);

function fingers(touch: Touch, origin: Position): Fingers {
  const [first, second] = touch.touches;
  const point = first ?? touch;
  const other = second ?? point;
  return {
    center: {
      x: (point.pageX + other.pageX) / 2 - origin.x,
      y: (point.pageY + other.pageY) / 2 - origin.y,
    },
    distance: second
      ? Math.max(
          1,
          Math.hypot(point.pageX - other.pageX, point.pageY - other.pageY),
        )
      : 0,
  };
}

function arrow(curve: Curve, forward: boolean, scale: number) {
  const t = forward ? 0.67 : 0.33;
  const tip = curvePoint(curve, t);
  const before = curvePoint(curve, t + (forward ? -0.05 : 0.05));
  const angle = Math.atan2(tip.y - before.y, tip.x - before.x);
  const length = 8 / Math.max(0.65, scale);
  const wing = (offset: number) =>
    `${tip.x - length * Math.cos(angle + offset)} ${
      tip.y - length * Math.sin(angle + offset)
    }`;
  return `M${wing(-0.6)}L${tip.x} ${tip.y}L${wing(0.6)}`;
}

function mark(point: Position, width: number, height: number): Bounds {
  return { x: point.x - width / 2, y: point.y - height / 2, width, height };
}

export const ConnectionCanvas = memo(function ConnectionCanvasView({
  graph,
  layout,
  subset,
  selection,
  focus,
  memory,
  identify,
  quick,
  onSelect,
  onGesture,
}: {
  graph: ConnectionGraph;
  layout: GraphLayout;
  subset: Subset;
  selection: Selection;
  focus?: FocusRequest;
  memory: React.RefObject<CameraMemory>;
  identify: IdentifyApp;
  quick: boolean;
  onSelect: (value: Selection) => void;
  onGesture: (active: boolean) => void;
}) {
  const styles = useThemedStyles(base);
  const ui = useUiTheme();
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [renderCamera, setRenderCamera] = useState<Camera>();
  const renderAt = useRef<Camera>(undefined);
  const camera = useRef<Camera>(undefined);
  const gesture = useRef<{
    origin: Position;
    start: Fingers;
    camera: Camera;
    moved: boolean;
  }>(undefined);
  const [transform] = useState(() => ({
    x: new Animated.Value(0),
    y: new Animated.Value(0),
    scale: new Animated.Value(1),
  }));
  const gestureHandler = useRef(onGesture);
  useLayoutEffect(() => {
    gestureHandler.current = onGesture;
  }, [onGesture]);
  useLayoutEffect(
    () => () => {
      if (gesture.current) gestureHandler.current(false);
    },
    [],
  );

  const update = React.useCallback(
    (next: Camera, settle: boolean) => {
      camera.current = next;
      transform.x.setValue(size.width / 2 - next.x * next.scale);
      transform.y.setValue(size.height / 2 - next.y * next.scale);
      transform.scale.setValue(next.scale);
      const previous = renderAt.current;
      const travel = previous
        ? Math.hypot(next.x - previous.x, next.y - previous.y) * next.scale
        : 0;
      if (
        settle ||
        !previous ||
        travel > bufferPadding(size) * 0.65 ||
        Math.abs(Math.log(next.scale / previous.scale)) > 0.14
      ) {
        renderAt.current = next;
        setRenderCamera(next);
      }
    },
    [size, transform],
  );

  useLayoutEffect(() => {
    if (!size.width || !size.height) return;
    let next = memory.current.camera ?? fitCamera(layout.bounds, size);
    if (focus && focus !== memory.current.applied) {
      next = fitCamera(nodeBounds(layout, focus.ids), size);
      memory.current.camera = next;
      memory.current.applied = focus;
    }
    update(clampCamera(next, layout.bounds, size), true);
  }, [focus, layout, memory, size, update]);

  const selectedPair =
    selection?.kind === 'pair' ? graph.pairs.get(selection.id) : undefined;
  const selectedApp =
    selection?.kind === 'app' ? graph.nodes.get(selection.id) : undefined;
  const highlighted = useMemo(() => {
    if (selectedPair) return new Set([selectedPair.a, selectedPair.b]);
    if (!selectedApp) return null;
    return new Set([
      selectedApp.id,
      ...selectedApp.origins.keys(),
      ...selectedApp.destinations.keys(),
    ]);
  }, [selectedApp, selectedPair]);

  const scene = useMemo(() => {
    if (!renderCamera) return null;
    const { scale } = renderCamera;
    const padding = bufferPadding(size);
    const edgeArea = cameraBounds(renderCamera, size, padding);
    const raster = {
      width: size.width + 2 * padding,
      height: size.height + 2 * padding,
    };
    const area = cameraBounds(
      renderCamera,
      size,
      Math.max(130, Math.min(size.width, size.height)),
    );
    const nodes = [...subset.nodes].flatMap(id => {
      const point = layout.positions.get(id)!;
      const n = graph.nodes.get(id)!;
      const brightest =
        selectedApp?.id === id ||
        selectedPair?.a === id ||
        selectedPair?.b === id;
      const radius =
        17 +
        10 *
          Math.sqrt(n.total / (graph.nodes.values().next().value?.total ?? 1));
      return intersects(mark(point, 140, 112), area)
        ? [{ id, point, radius, brightest }]
        : [];
    });
    nodes.sort(
      (a, b) =>
        Number(b.brightest) - Number(a.brightest) || b.radius - a.radius,
    );
    const reserved: Bounds[] = nodes.map(node =>
      mark(node.point, node.radius * 2, node.radius * 2),
    );
    const nodeLabels = new Set<string>();
    for (const node of nodes) {
      if (scale < 0.66 && !node.brightest) continue;
      const label = mark(
        { x: node.point.x, y: node.point.y + node.radius + 14 },
        112,
        25,
      );
      if (reserved.some(box => intersects(label, box))) continue;
      nodeLabels.add(node.id);
      reserved.push(label);
    }
    const colors = [
      ui.paint('#648CA7', 'graphic'),
      ui.paint('#338F74', 'graphic'),
      ui.primary,
    ];
    const buckets = new Map<
      string,
      { paths: string[]; width: number; color: string; opacity: number }
    >();
    let selected:
      | { curve: Curve; width: number; aToB: number; bToA: number }
      | undefined;
    const visible = subset.connections.filter(({ pair }) =>
      intersects(layout.curves.get(pair.id)!.bounds, edgeArea),
    );
    const labels: {
      id: string;
      point: Position;
      count: number;
      active: boolean;
      description: string;
    }[] = [];
    const labelOrder = selectedPair
      ? [
          ...visible.filter(item => item.pair.id === selectedPair.id),
          ...visible.filter(item => item.pair.id !== selectedPair.id),
        ]
      : visible;
    for (const { pair, weight, aToB, bToA } of labelOrder) {
      const curve = layout.curves.get(pair.id)!;
      const active = selectedPair?.id === pair.id;
      const related = selectedApp?.id === pair.a || selectedApp?.id === pair.b;
      const level = related ? 1 : 0;
      // Quantize the square-root scale so edges can share a small set of SVG paths.
      const width =
        1.25 + Math.round(9 * Math.sqrt(weight / subset.maxWeight)) / 2;
      if (active) selected = { curve, width, aToB, bToA };
      else {
        const key = `${level}:${width}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          const opacity = related ? 0.86 : highlighted ? 0.18 : 0.56;
          bucket = { paths: [], width, color: colors[level], opacity };
          buckets.set(key, bucket);
        }
        bucket.paths.push(curve.path);
      }
      if (
        !active &&
        (scale < 0.78 ||
          labels.length >= (scale >= 1.35 ? 70 : 24) ||
          (highlighted && !related))
      )
        continue;
      const labelWidth = Math.max(30, String(weight).length * 9 + 16);
      for (const t of [0.5, 0.36, 0.64, 0.25, 0.75]) {
        const point = curvePoint(curve, t);
        const box = mark(point, labelWidth, 24);
        if (!active && reserved.some(other => intersects(box, other))) continue;
        reserved.push(box);
        labels.push({
          id: pair.id,
          point,
          count: weight,
          active,
          description: `${identify(pair.a).name} and ${
            identify(pair.b).name
          }, ${weight} ${quick ? 'quick switches' : 'switches'}`,
        });
        break;
      }
    }
    return {
      nodes,
      nodeLabels,
      buckets,
      labels,
      selected,
      raster,
      edgeArea,
      scale,
    };
  }, [
    graph,
    highlighted,
    identify,
    layout,
    quick,
    renderCamera,
    selectedApp,
    selectedPair,
    size,
    subset,
    ui,
  ]);

  function store(next: Camera) {
    memory.current.camera = next;
    update(next, true);
  }

  function tap(point: Position, active: Camera) {
    const world = worldPoint(point, active, size);
    const node = scene?.nodes.find(
      item =>
        Math.hypot(item.point.x - world.x, item.point.y - world.y) <=
        Math.min(47, Math.max(22 / active.scale, item.radius + 5)),
    );
    if (node) {
      onSelect({ kind: 'app', id: node.id });
      return;
    }
    const label = scene?.labels.find(
      item =>
        Math.abs(item.point.x - world.x) <= 18 &&
        Math.abs(item.point.y - world.y) <= 14,
    );
    if (label) {
      onSelect({ kind: 'pair', id: label.id });
      return;
    }
    const limit = edgeHit / active.scale;
    const area = mark(world, limit * 2, limit * 2);
    let distance = limit;
    let id: string | undefined;
    for (const { pair } of subset.connections) {
      const curve = layout.curves.get(pair.id)!;
      if (!intersects(area, curve.bounds)) continue;
      const gap = curveDistance(curve, world);
      if (gap < distance) {
        id = pair.id;
        distance = gap;
      }
    }
    if (id) onSelect({ kind: 'pair', id });
  }

  function grant({ nativeEvent: touch }: GestureResponderEvent) {
    if (!camera.current) return;
    const origin = {
      x: touch.pageX - touch.locationX,
      y: touch.pageY - touch.locationY,
    };
    const start = fingers(touch, origin);
    gesture.current = {
      origin,
      start,
      camera: camera.current,
      moved: start.distance > 0,
    };
    onGesture(true);
  }

  function reseed(touch: Touch) {
    const active = gesture.current;
    if (!active || !touch.touches.length || !camera.current) return;
    const next = fingers(touch, active.origin);
    if (Boolean(next.distance) === Boolean(active.start.distance)) return;
    active.start = next;
    active.camera = camera.current;
    active.moved = true;
  }

  function move({ nativeEvent: touch }: GestureResponderEvent) {
    const active = gesture.current;
    if (!active) return;
    const next = fingers(touch, active.origin);
    if (Boolean(next.distance) !== Boolean(active.start.distance)) {
      reseed(touch);
      return;
    }
    const { start } = active;
    if (
      !active.moved &&
      Math.hypot(
        start.center.x - next.center.x,
        start.center.y - next.center.y,
      ) < tapSlop
    )
      return;
    active.moved = true;
    update(
      moveCamera(
        active.camera,
        start.center,
        next.center,
        start.distance ? next.distance / start.distance : 1,
        layout.bounds,
        size,
      ),
      false,
    );
  }

  function finish(touch?: Touch) {
    const active = gesture.current;
    gesture.current = undefined;
    if (!active || !camera.current) return;
    onGesture(false);
    if (active.moved) store(camera.current);
    else if (touch) {
      const end = fingers(touch, active.origin).center;
      if (
        Math.hypot(
          active.start.center.x - end.x,
          active.start.center.y - end.y,
        ) < tapSlop
      )
        tap(end, camera.current);
    }
  }

  function zoom(factor: number) {
    if (!camera.current) return;
    store(
      clampCamera(
        { ...camera.current, scale: camera.current.scale * factor },
        layout.bounds,
        size,
      ),
    );
  }

  return (
    <>
      <View
        testID="all-connections-canvas"
        style={styles.canvas}
        onLayout={({
          nativeEvent: {
            layout: { width, height },
          },
        }) =>
          setSize(previous =>
            previous.width === width && previous.height === height
              ? previous
              : { width, height },
          )
        }
      >
        {scene && (
          <Animated.View
            style={[
              styles.scene,
              {
                transform: [
                  { translateX: transform.x },
                  { translateY: transform.y },
                  { scale: transform.scale },
                ],
              },
            ]}
          >
            {/* Android SVG rasterizes its view. Keep the backing buffer near viewport size. */}
            <View
              style={[
                styles.edgeBuffer,
                {
                  left: scene.edgeArea.x,
                  top: scene.edgeArea.y,
                  transform: [{ scale: 1 / scene.scale }],
                },
              ]}
            >
              <Svg
                width={scene.raster.width}
                height={scene.raster.height}
                viewBox={`${scene.edgeArea.x} ${scene.edgeArea.y} ${scene.edgeArea.width} ${scene.edgeArea.height}`}
                preserveAspectRatio="none"
                accessible={false}
              >
                {[...scene.buckets].map(([key, bucket]) => (
                  <Path
                    key={key}
                    d={bucket.paths.join('')}
                    fill="none"
                    stroke={bucket.color}
                    strokeWidth={bucket.width}
                    opacity={bucket.opacity}
                  />
                ))}
                {scene.selected && (
                  <>
                    <Path
                      d={scene.selected.curve.path}
                      fill="none"
                      stroke={ui.primary}
                      strokeWidth={scene.selected.width + 2}
                    />
                    <Path
                      d={[
                        scene.selected.aToB > 0
                          ? arrow(scene.selected.curve, true, scene.scale)
                          : '',
                        scene.selected.bToA > 0
                          ? arrow(scene.selected.curve, false, scene.scale)
                          : '',
                      ].join('')}
                      fill="none"
                      stroke={ui.primary}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                    />
                  </>
                )}
              </Svg>
            </View>
            {scene.labels.map(label => (
              <View
                key={label.id}
                accessible
                accessibilityRole="button"
                accessibilityLabel={label.description}
                accessibilityState={{ selected: label.active }}
                accessibilityActions={[{ name: 'activate' }]}
                onAccessibilityAction={() =>
                  onSelect({ kind: 'pair', id: label.id })
                }
                onAccessibilityTap={() =>
                  onSelect({ kind: 'pair', id: label.id })
                }
                style={[
                  styles.count,
                  label.active && styles.active,
                  {
                    left:
                      label.point.x - (String(label.count).length * 9 + 14) / 2,
                    top: label.point.y - 11,
                  },
                ]}
              >
                <Text maxFontSizeMultiplier={1.25} style={styles.countText}>
                  {label.count}
                </Text>
              </View>
            ))}
            {scene.nodes.map(({ id, point, radius, brightest }) => {
              const app = identify(id);
              const node = graph.nodes.get(id)!;
              return (
                <View
                  key={id}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`${app.name}, ${node.incoming} incoming and ${node.outgoing} outgoing switches`}
                  accessibilityState={{ selected: brightest }}
                  accessibilityActions={[{ name: 'activate' }]}
                  onAccessibilityAction={() => onSelect({ kind: 'app', id })}
                  onAccessibilityTap={() => onSelect({ kind: 'app', id })}
                  style={[
                    styles.node,
                    highlighted?.has(id) === false && styles.dimmed,
                    {
                      left: point.x - radius,
                      top: point.y - radius,
                      width: radius * 2,
                      height: radius * 2,
                      borderRadius: radius,
                    },
                    brightest && styles.activeNode,
                  ]}
                >
                  <ConnectedAppIcon app={app} size={radius * 1.4} />
                  {scene.nodeLabels.has(id) && (
                    <Text
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.25}
                      style={[styles.nodeName, { left: radius - 58 }]}
                    >
                      {app.name}
                    </Text>
                  )}
                </View>
              );
            })}
          </Animated.View>
        )}
        <View
          testID="all-connections-gestures"
          style={StyleSheet.absoluteFill}
          collapsable={false}
          importantForAccessibility="no"
          onStartShouldSetResponder={() => Boolean(subset.nodes.size)}
          onResponderGrant={grant}
          onResponderStart={event => reseed(event.nativeEvent)}
          onResponderMove={move}
          onResponderEnd={event => reseed(event.nativeEvent)}
          onResponderRelease={event => finish(event.nativeEvent)}
          onResponderTerminate={() => finish()}
          onResponderTerminationRequest={() => false}
        />
        {!subset.nodes.size && (
          <Text style={styles.empty}>No connections to draw.</Text>
        )}
      </View>
      <View style={styles.controls}>
        <Pressable
          style={styles.control}
          accessibilityRole="button"
          accessibilityLabel="Zoom in"
          onPress={() => zoom(1.35)}
        >
          <Text style={styles.controlText}>＋</Text>
        </Pressable>
        <Pressable
          style={styles.control}
          accessibilityRole="button"
          accessibilityLabel="Zoom out"
          onPress={() => zoom(1 / 1.35)}
        >
          <Text style={styles.controlText}>−</Text>
        </Pressable>
        <Pressable
          style={styles.control}
          accessibilityRole="button"
          onPress={() =>
            size.width &&
            store(fitCamera(nodeBounds(layout, subset.nodes), size))
          }
        >
          <Text style={styles.controlText}>Fit Map</Text>
        </Pressable>
        <Pressable
          style={styles.control}
          accessibilityRole="button"
          onPress={() => {
            if (!size.width) return;
            memory.current.camera = undefined;
            update(fitCamera(layout.bounds, size), true);
          }}
        >
          <Text style={styles.controlText}>Reset View</Text>
        </Pressable>
      </View>
    </>
  );
});

const base = StyleSheet.create({
  canvas: {
    flex: 1,
    minHeight: 160,
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D1E7DB',
    backgroundColor: '#F3F8F5',
  },
  scene: { ...StyleSheet.absoluteFill, transformOrigin: 'top left' },
  edgeBuffer: { position: 'absolute', transformOrigin: 'top left' },
  node: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#6DAE94',
  },
  activeNode: {
    borderWidth: 3,
    borderColor: c.emerald,
    backgroundColor: '#CFEADB',
  },
  dimmed: { opacity: 0.38 },
  nodeName: {
    position: 'absolute',
    top: '100%',
    width: 112,
    marginTop: 5,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: c.ink,
  },
  count: {
    position: 'absolute',
    minWidth: 24,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderColor: '#D1E7DB',
    borderWidth: 1,
    alignItems: 'center',
  },
  active: { borderWidth: 2, borderColor: c.emerald },
  countText: { fontSize: 12, fontWeight: '700', color: c.ink },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  control: {
    borderRadius: 10,
    backgroundColor: '#E8F5EE',
    paddingHorizontal: 12,
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlText: { fontWeight: '700', color: c.darkGreen },
  empty: { alignSelf: 'center', margin: 22, color: c.secondary },
});
