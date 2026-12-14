import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import LineIcon from '../../components/icons/LineIcon';
import { formatHourRange } from '../../services/usage/hourlyAnalyticsService';
import {
  busiestSwitchingHours,
  leadingApp,
  switchingReadings,
} from '../../services/behaviour/switchingAnalytics';
import type {
  SwitchingAnalytics,
  SwitchingPair,
  SwitchingReading,
  SwitchingNode,
} from '../../services/behaviour/switchingAnalytics';
import { useDurationFormat } from '../../services/preferences/PreferencesProvider';
import {
  DashboardHeading,
  DashboardPanel,
} from '../dashboard/components/DashboardPanel';
import {
  dashboardColors as c,
  dashboardTints as t,
} from '../dashboard/dashboardTheme';
import { connectionLayout, mapHeight, mapWidth } from './connectionLayout';
import { useThemedStyles, useUiTheme } from '../../theme/ThemeProvider';
import { MotionEntrance, useReducedMotion } from '../../components/motion';
import { mix } from '../../theme/appearance';

export type AppIdentity = { name: string; iconUri: string | null };
export type IdentifyApp = (id: string) => AppIdentity;
export type Selection = { kind: 'app' | 'pair'; id: string } | null;
const pageSize = 6;
export const percent = (share: number) =>
  share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`;
const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
const atHour = (hours: number[]) =>
  hours.length ? hours.map(formatHourRange).join(', ') : '—';

export function ConnectedAppIcon({
  app,
  size = 38,
}: {
  app: AppIdentity;
  size?: number;
}) {
  const styles = useThemedStyles(stylesBase);
  const [failed, setFailed] = useState<string | null>(null);
  const icon = app.iconUri;
  const dimensions = { width: size, height: size, borderRadius: size * 0.27 };
  return icon && failed !== icon ? (
    <Image
      accessible={false}
      source={{ uri: icon }}
      style={dimensions}
      onError={() => setFailed(icon)}
    />
  ) : (
    <View style={[styles.fallback, dimensions]}>
      <Text accessible={false} style={styles.initial}>
        {Array.from(app.name)[0]?.toLocaleUpperCase() ?? '·'}
      </Text>
    </View>
  );
}

function switchWord(value: number): string {
  return value === 1 ? 'switch' : 'switches';
}

export function pairInsight(
  data: SwitchingAnalytics,
  pair: SwitchingPair,
  identify: IdentifyApp,
): string | null {
  if (!data.sufficient) return null;
  const names = `${identify(pair.a).name} and ${identify(pair.b).name}`;
  const period =
    data.period === 'today'
      ? 'today'
      : `from ${dayLabel(data.startDate)} to ${dayLabel(data.endDate)}`;
  const higher = data.pairs[0]?.total === pair.total;
  const tied = higher && data.pairs[1]?.total === pair.total;
  const rank = tied
    ? ' They tied for the most recorded switches.'
    : higher
    ? ' They were your most frequent recorded pair.'
    : '';
  return `You switched between ${names} ${pair.total} ${
    pair.total === 1 ? 'time' : 'times'
  } ${period}, accounting for ${percent(
    pair.share,
  )} of recorded switches.${rank}`;
}

export function SwitchingOverview({
  data,
  identify,
}: {
  data: SwitchingAnalytics;
  identify: IdentifyApp;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const duration = useDurationFormat();
  const [distribution, setDistribution] = useState(false);
  const hours = busiestSwitchingHours(data.counts.hours);
  const notes: Record<SwitchingAnalytics['status'], string> = {
    ready: 'Counts use completed visits with tracked gaps.',
    partial:
      'Tracking was partial. These counts describe the switches we could record.',
    zero: 'Tracking confirmed zero switches between completed visits in this period.',
    insufficient:
      'Small sample. More tracked transitions are needed to describe a pattern.',
    missing: 'No tracked window is available for this period.',
    overlap:
      'Some visits overlapped. Switching measurements are unavailable for this period.',
  };
  const values = [
    {
      label: 'Total App Switches',
      value: data.total,
      caption: 'Between different apps',
      tint: t.blue,
    },
    {
      label: 'Quick Switches',
      value: data.quick,
      caption: 'Short gaps between apps',
      tint: t.violet,
    },
    {
      label: 'Connected App Pairs',
      value: data.total === null ? null : data.pairs.length,
      caption: 'Each pair counted once',
      tint: t.rose,
    },
    {
      label: 'Busiest Switching Hour',
      value:
        hours.length > 1
          ? `${hours.length} tied`
          : hours.length
          ? atHour(hours)
          : null,
      caption: 'Local time',
      tint: t.amber,
    },
  ];
  return (
    <DashboardPanel>
      <DashboardHeading title="Switching overview" icon="chart" />
      <View style={styles.metrics}>
        {values.map(({ label, value, caption, tint }) => (
          <View
            key={label}
            style={[
              styles.tile,
              {
                backgroundColor: ui.paint(tint.end, 'surface'),
                borderColor: ui.paint(tint.border, 'border'),
              },
            ]}
          >
            <Text style={styles.small}>{label}</Text>
            <Text style={styles.number}>{value ?? '—'}</Text>
            <Text style={styles.small}>{caption}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.small}>{notes[data.status]}</Text>
      {data.coverage === 'partial' && data.status === 'insufficient' && (
        <Text style={styles.small}>Tracking was partial.</Text>
      )}
      {hours.length > 1 && (
        <Text style={styles.small}>Tied hours: {atHour(hours)}</Text>
      )}
      {data.total !== null && (
        <Text style={styles.small}>
          {data.directedCount} directional connections · Average gap{' '}
          {duration(data.averageGapMs)}
        </Text>
      )}
      {data.pairs[0] && (
        <Text style={styles.small}>
          {data.pairs[1]?.total === data.pairs[0].total
            ? 'One of the top pairs: '
            : 'Most frequent pair: '}
          {identify(data.pairs[0].a).name} ↔ {identify(data.pairs[0].b).name}
        </Text>
      )}
      {data.total !== null && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: distribution }}
          style={styles.control}
          onPress={() => setDistribution(!distribution)}
        >
          <Text style={styles.link}>
            {distribution ? 'Hide switching trends' : 'View switching trends'}
          </Text>
        </Pressable>
      )}
      {distribution && data.total !== null && (
        <>
          <Distribution
            title="All switches by hour"
            readings={switchingReadings(data.hourly, data.counts.hours)}
            hourly
          />
          {data.period !== 'today' && (
            <Distribution
              title="All switches by date"
              readings={switchingReadings(data.daily, data.counts.days)}
              hourly={false}
            />
          )}
        </>
      )}
    </DashboardPanel>
  );
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

function MapConnection({
  path,
  width,
  color,
  dimmed,
}: {
  path: string;
  width: number;
  color: string;
  dimmed: boolean;
}) {
  const ui = useUiTheme();
  const reduceMotion = useReducedMotion();
  const opacity = dimmed ? 0.34 : 0.97;
  const progress = useRef(new Animated.Value(opacity)).current;
  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(opacity);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: opacity,
      duration: 160,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [opacity, progress, reduceMotion]);
  return (
    <AnimatedPath
      d={path}
      stroke={ui.dark ? mix(color, '#FFFFFF', 0.16) : color}
      strokeWidth={width}
      strokeLinecap="round"
      fill="none"
      opacity={reduceMotion ? opacity : progress}
    />
  );
}

export const AppConnectionMap = memo(function AppConnectionMapView({
  data,
  identify,
  selection,
  onSelect,
}: {
  data: SwitchingAnalytics;
  identify: IdentifyApp;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 425 && fontScale <= 1.25;
  const { nodes, edges } = useMemo(
    () => connectionLayout(data, wide),
    [data, wide],
  );
  const activePair =
    selection?.kind === 'pair'
      ? data.pairs.find(pair => pair.id === selection.id)
      : undefined;
  const activeNode =
    selection?.kind === 'app'
      ? data.nodes.find(node => node.id === selection.id)
      : undefined;
  const related = new Set(
    activePair
      ? [activePair.a, activePair.b]
      : activeNode
      ? activeNode.pairs.flatMap(pair => [pair.a, pair.b])
      : [],
  );
  const edgeActive = (pair: SwitchingPair) =>
    activePair?.id === pair.id ||
    (!!activeNode && (pair.a === activeNode.id || pair.b === activeNode.id));
  const countLabel = (pair: SwitchingPair) =>
    `${identify(pair.a).name} and ${identify(pair.b).name}, ${
      pair.total
    } recorded ${switchWord(pair.total)}`;
  return (
    <DashboardPanel>
      <DashboardHeading
        title="Your App Connections"
        icon="repeat"
        action={
          selection
            ? {
                label: 'Reset',
                accessibilityLabel: 'Reset map selection',
                onPress: () => onSelect(null),
              }
            : undefined
        }
      />
      <Text style={styles.small}>
        Thicker connections show apps you switch between more often.
      </Text>
      {edges.length === 0 ? (
        <Text style={styles.empty}>
          {data.status === 'zero'
            ? 'No switches in this tracked period.'
            : 'There are no connections available to map.'}
        </Text>
      ) : (
        <>
          <View style={styles.map} testID="app-connection-map">
            <Svg
              width="100%"
              height="100%"
              viewBox={`0 0 ${mapWidth} ${mapHeight}`}
              preserveAspectRatio="none"
            >
              {edges.map(({ pair, path, width: strokeWidth, color }) => (
                <MapConnection
                  key={pair.id}
                  path={path}
                  width={strokeWidth}
                  color={color}
                  dimmed={!!selection && !edgeActive(pair)}
                />
              ))}
              {edges.map(({ pair, path }) => (
                <Path
                  key={pair.id}
                  d={path}
                  stroke="transparent"
                  strokeWidth={22}
                  fill="none"
                  onPress={() => onSelect({ kind: 'pair', id: pair.id })}
                />
              ))}
            </Svg>
            {edges.map(({ pair, label, color }) => (
              <Pressable
                key={pair.id}
                testID={`map-connection-${pair.id}`}
                accessibilityRole="button"
                accessibilityLabel={countLabel(pair)}
                accessibilityState={{ selected: activePair?.id === pair.id }}
                onPress={() => onSelect({ kind: 'pair', id: pair.id })}
                style={[
                  styles.edgeTap,
                  {
                    left: `${(label.x / mapWidth) * 100}%`,
                    top: `${(label.y / mapHeight) * 100}%`,
                  },
                ]}
              >
                <Text
                  maxFontSizeMultiplier={1.35}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[
                    styles.count,
                    { borderColor: color },
                    edgeActive(pair) && styles.activeCount,
                  ]}
                >
                  {pair.total}
                </Text>
              </Pressable>
            ))}
            {nodes.map(({ node, x, y }) => {
              const app = identify(node.id);
              return (
                <Pressable
                  key={node.id}
                  testID={`map-node-${node.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${app.name}, ${
                    node.total
                  } recorded ${switchWord(node.total)}`}
                  accessibilityState={{ selected: activeNode?.id === node.id }}
                  onPress={() => onSelect({ kind: 'app', id: node.id })}
                  style={[
                    styles.node,
                    {
                      left: `${(x / mapWidth) * 100}%`,
                      top: `${(y / mapHeight) * 100}%`,
                    },
                  ]}
                >
                  <View style={styles.nodeIcon}>
                    {related.has(node.id) && (
                      <MotionEntrance
                        decorative
                        distance={0}
                        revision={
                          activeNode?.id === node.id ? 'selected' : 'related'
                        }
                        style={[
                          styles.nodeRing,
                          {
                            borderColor:
                              activeNode?.id === node.id
                                ? ui.primary
                                : ui.category('teal').graph,
                            backgroundColor:
                              activeNode?.id === node.id
                                ? ui.selected
                                : undefined,
                          },
                        ]}
                      />
                    )}
                    <ConnectedAppIcon app={app} />
                  </View>
                  <Text
                    numberOfLines={2}
                    maxFontSizeMultiplier={1.35}
                    style={styles.nodeName}
                  >
                    {app.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {edges.length < data.pairs.length && (
            <Text style={styles.small}>
              The map shows {edges.length} of {data.pairs.length} pairs. Find
              every pair in the ranked list.
            </Text>
          )}
          {activePair &&
            !edges.some(edge => edge.pair.id === activePair.id) && (
              <Text style={styles.small}>
                The selected pair is outside the map preview. Its details are
                below.
              </Text>
            )}
        </>
      )}
    </DashboardPanel>
  );
});

export function PairHeading({
  pair,
  identify,
}: {
  pair: SwitchingPair;
  identify: IdentifyApp;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const a = identify(pair.a);
  const b = identify(pair.b);
  return (
    <View style={styles.pairHeading}>
      <ConnectedAppIcon app={a} size={30} />
      <LineIcon
        name="repeat"
        size={17}
        color={ui.paint(c.emerald, 'graphic')}
      />
      <ConnectedAppIcon app={b} size={30} />
      <Text style={styles.pairName}>
        {a.name} ↔ {b.name}
      </Text>
    </View>
  );
}

function Direction({
  label,
  count,
  share,
  color,
}: {
  label: string;
  count: number;
  share: number;
  color: string;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  return (
    <View style={styles.direction}>
      <View style={styles.directionRow}>
        <Text style={styles.directionLabel}>{label}</Text>
        <Text style={styles.directionCount}>{count}</Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.bar,
            {
              width: `${share * 100}%`,
              backgroundColor: ui.paint(color, 'surface'),
            },
          ]}
        />
      </View>
    </View>
  );
}

export function pairPage<T>(pairs: readonly T[], page: number) {
  const pages = Math.max(1, Math.ceil(pairs.length / pageSize));
  const index = Math.max(0, Math.min(page, pages - 1));
  return {
    index,
    pages,
    pairs: pairs.slice(index * pageSize, (index + 1) * pageSize),
  };
}

export function PageControls({
  page,
  pages,
  onPage,
  label,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  label: string;
}) {
  const styles = useThemedStyles(stylesBase);
  if (pages < 2) return null;
  return (
    <View style={styles.pages}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Previous ${label} page`}
        disabled={page === 0}
        style={[styles.control, page === 0 && styles.disabled]}
        onPress={() => onPage(page - 1)}
      >
        <Text style={styles.link}>Previous</Text>
      </Pressable>
      <Text style={styles.small}>
        {page + 1} of {pages}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Next ${label} page`}
        disabled={page + 1 >= pages}
        style={[styles.control, page + 1 >= pages && styles.disabled]}
        onPress={() => onPage(page + 1)}
      >
        <Text style={styles.link}>Next</Text>
      </Pressable>
    </View>
  );
}

export function PairRankings({
  ranked,
  page,
  identify,
  selected,
  onSelect,
  onPage,
}: {
  ranked: SwitchingPair[];
  page: number;
  identify: IdentifyApp;
  selected?: string;
  onSelect: (pair: SwitchingPair) => void;
  onPage: (page: number) => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const shown = pairPage(ranked, page);
  return (
    <DashboardPanel>
      <DashboardHeading title="Most Frequent App Pairs" icon="layers" />
      {ranked.length === 0 && (
        <Text style={styles.empty}>No recorded pairs for this period.</Text>
      )}
      {shown.pairs.map(pair => (
        <Pressable
          key={pair.id}
          accessibilityRole="button"
          accessibilityHint="Opens directional details"
          accessibilityState={{ selected: selected === pair.id }}
          testID={`ranked-pair-${pair.id}`}
          onPress={() => onSelect(pair)}
          style={[styles.pairCard, selected === pair.id && styles.selectedPair]}
        >
          <PairHeading pair={pair} identify={identify} />
          <Text style={styles.link}>
            {pair.total} recorded {switchWord(pair.total)} ·{' '}
            {percent(pair.share)} of all switches
          </Text>
          <Text style={styles.small}>{`${identify(pair.a).name} → ${
            identify(pair.b).name
          }: ${pair.aToB}`}</Text>
          <Text style={styles.small}>{`${identify(pair.b).name} → ${
            identify(pair.a).name
          }: ${pair.bToA}`}</Text>
          <View style={styles.track}>
            <View
              style={[
                styles.bar,
                styles.pairShareBar,
                { width: `${pair.share * 100}%` },
              ]}
            />
          </View>
          <Text style={styles.small}>View pair details</Text>
        </Pressable>
      ))}
      <PageControls
        page={shown.index}
        pages={shown.pages}
        onPage={onPage}
        label="pairs"
      />
    </DashboardPanel>
  );
}

export function NodeDetails({
  node,
  identify,
  onPair,
  page,
  onPage,
  quick,
}: {
  node: SwitchingNode;
  identify: IdentifyApp;
  onPair: (pair: SwitchingPair) => void;
  page: number;
  onPage: (page: number) => void;
  quick?: number;
}) {
  const styles = useThemedStyles(stylesBase);
  const shown = pairPage(node.pairs, page);
  const origin = leadingApp(node.origins);
  const destination = leadingApp(node.destinations);
  return (
    <DashboardPanel>
      <DashboardHeading
        title={identify(node.id).name}
        icon="phone"
        caption="Selected app"
      />
      <Text style={styles.number}>
        {node.incoming} incoming · {node.outgoing} outgoing
      </Text>
      <Text style={styles.small}>
        {node.total} switches across {node.pairs.length} connected apps
      </Text>
      {quick !== undefined && <Text style={styles.small}>{quick} quick switches</Text>}
      <Text style={styles.small}>
        Most frequent origin: {origin ? identify(origin).name : '—'}
      </Text>
      <Text style={styles.small}>
        Most frequent destination:{' '}
        {destination ? identify(destination).name : '—'}
      </Text>
      {shown.pairs.map(pair => {
        const other = pair.a === node.id ? pair.b : pair.a;
        return (
          <Pressable
            key={pair.id}
            accessibilityRole="button"
            onPress={() => onPair(pair)}
            style={styles.connected}
          >
            <ConnectedAppIcon app={identify(other)} size={26} />
            <Text style={styles.directionLabel}>{identify(other).name}</Text>
            <Text style={styles.link}>{pair.total}</Text>
          </Pressable>
        );
      })}
      <PageControls
        page={shown.index}
        pages={shown.pages}
        onPage={onPage}
        label="connected apps"
      />
    </DashboardPanel>
  );
}

function Distribution({
  title,
  readings,
  hourly,
}: {
  title: string;
  readings: SwitchingReading[];
  hourly: boolean;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const [key, setKey] = useState<string | null>(null);
  const maximum = Math.max(0, ...readings.map(reading => reading.count ?? 0));
  const selected =
    readings.find(reading => reading.key === key) ??
    readings.find(reading => maximum > 0 && reading.count === maximum) ??
    readings[0];
  const label = (value: string) =>
    hourly ? formatHourRange(Number(value)) : dayLabel(value);
  const describe = (reading: SwitchingReading) =>
    reading.coverage === 'not-elapsed'
      ? 'Not yet measured'
      : reading.count === null
      ? 'No measured count'
      : `${reading.count} recorded ${switchWord(reading.count)}`;
  const tracking = (reading: SwitchingReading) =>
    reading.coverage === 'partial'
      ? ' · Partial tracking'
      : reading.coverage === 'missing'
      ? ' · No tracking record'
      : '';
  return (
    <View style={styles.distribution}>
      <Text accessibilityRole="header" style={styles.link}>
        {title}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View style={styles.slots}>
          {readings.map(reading => {
            const peak = maximum > 0 && reading.count === maximum;
            const height =
              reading.count === null
                ? 2
                : maximum > 0
                ? Math.max(4, (48 * reading.count) / maximum)
                : 4;
            return (
              <Pressable
                key={reading.key}
                accessibilityRole="button"
                accessibilityState={{ selected: selected?.key === reading.key }}
                accessibilityLabel={`${label(reading.key)}, ${describe(
                  reading,
                )}${tracking(reading)}${peak ? ', busiest' : ''}`}
                onPress={() => setKey(reading.key)}
                style={[
                  styles.slot,
                  selected?.key === reading.key && styles.selectedPair,
                ]}
              >
                <View
                  style={[
                    styles.switchBar,
                    {
                      height,
                      backgroundColor: ui.paint(
                        reading.count === null
                          ? c.edge
                          : peak
                          ? c.emerald
                          : '#9FCEB3',
                        'surface',
                      ),
                    },
                    reading.coverage === 'partial' && styles.partialBar,
                  ]}
                />
                <Text style={styles.tick}>
                  {hourly
                    ? reading.key.padStart(2, '0')
                    : reading.key.slice(-2)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      {selected && (
        <Text accessibilityLiveRegion="polite" style={styles.small}>
          {label(selected.key)} · {describe(selected)}
          {tracking(selected)}
        </Text>
      )}
      <Text style={styles.small}>
        Swipe to see all {hourly ? 'hours' : 'dates'}.
      </Text>
    </View>
  );
}

export function PairDetails({
  data,
  pair,
  identify,
}: {
  data: SwitchingAnalytics;
  pair: SwitchingPair;
  identify: IdentifyApp;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(pair.events.length / 8));
  const currentPage = Math.min(page, pages - 1);
  const recent = pair.events
    .slice(
      Math.max(0, pair.events.length - (currentPage + 1) * 8),
      pair.events.length - currentPage * 8,
    )
    .reverse();
  const duration = useDurationFormat();
  const evidence = pairInsight(data, pair, identify);
  return (
    <DashboardPanel>
      <DashboardHeading title="Selected Pair" icon="repeat" />
      <PairHeading pair={pair} identify={identify} />
      <Text style={styles.number}>
        {pair.total} recorded {switchWord(pair.total)}
      </Text>
      <Text style={styles.small}>
        {percent(pair.share)} of all switches · {pair.quick} quick · Average gap{' '}
        {duration(pair.gapMs / pair.total)}
      </Text>
      <Text style={styles.small}>
        Busiest: {atHour(busiestSwitchingHours(pair.hours))}
      </Text>
      <Direction
        label={`${identify(pair.a).name} → ${identify(pair.b).name}`}
        count={pair.aToB}
        share={pair.aToB / pair.total}
        color={ui.paint('#087543', 'graphic')}
      />
      <Direction
        label={`${identify(pair.b).name} → ${identify(pair.a).name}`}
        count={pair.bToA}
        share={pair.bToA / pair.total}
        color={ui.paint('#7B5FBB', 'graphic')}
      />
      <Distribution
        title="Switches by hour"
        readings={switchingReadings(data.hourly, pair.hours)}
        hourly
      />
      {data.period !== 'today' && (
        <Distribution
          title="Switches by date"
          readings={switchingReadings(data.daily, pair.days)}
          hourly={false}
        />
      )}
      <DashboardHeading
        title="Recorded Switch History"
        icon="clock"
        caption="Time shown is when the destination visit started."
      />
      {recent.map(event => (
        <View key={event.toSessionId} style={styles.event}>
          <Text style={styles.directionLabel}>
            {identify(event.fromPackageName).name} →{' '}
            {identify(event.toPackageName).name}
          </Text>
          <Text style={styles.small}>
            {new Date(event.timestamp).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
            {' · '}Gap {duration(event.gapMs)}
            {event.isRapidSwitch ? ' · Quick switch' : ''}
          </Text>
        </View>
      ))}
      <PageControls
        page={currentPage}
        pages={pages}
        onPage={setPage}
        label="switch history"
      />
      {evidence && (
        <View style={styles.insight}>
          <Text style={styles.link}>What stood out</Text>
          <Text style={styles.small}>{evidence}</Text>
          <Text style={styles.small}>
            If it would help, compare the busiest hours with your plans for that
            time.
          </Text>
        </View>
      )}
      {data.coverage !== 'observed' && (
        <Text style={styles.small}>
          Tracking gaps can leave some actual switches unrecorded.
        </Text>
      )}
    </DashboardPanel>
  );
}

const stylesBase = StyleSheet.create({
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tile: {
    width: '48%',
    flexGrow: 1,
    padding: 10,
    gap: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  number: { color: c.ink, fontSize: 19, fontWeight: '700' },
  small: { color: c.secondary, fontSize: 12, lineHeight: 17 },
  empty: { paddingVertical: 10, color: c.secondary },
  fallback: {
    backgroundColor: '#D9F1E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontSize: 16, color: c.darkGreen, fontWeight: '700' },
  map: { width: '100%', aspectRatio: mapWidth / mapHeight },
  node: {
    position: 'absolute',
    width: 82,
    minHeight: 50,
    transform: [{ translateX: -41 }, { translateY: -23 }],
    alignItems: 'center',
  },
  nodeIcon: {
    width: 46,
    height: 46,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: c.paper,
    backgroundColor: c.paper,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  nodeRing: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
    borderRadius: 24,
    borderWidth: 2,
  },
  nodeName: {
    maxWidth: 82,
    color: c.ink,
    fontSize: 10,
    textAlign: 'center',
    fontWeight: '700',
    marginTop: 3,
  },
  edgeTap: {
    position: 'absolute',
    width: 48,
    height: 44,
    transform: [{ translateX: -24 }, { translateY: -22 }],
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: {
    borderRadius: 8,
    borderWidth: 1,
    backgroundColor: c.paper,
    paddingHorizontal: 6,
    paddingVertical: 2,
    color: c.darkGreen,
    fontWeight: '700',
    fontSize: 11,
  },
  activeCount: { backgroundColor: '#DEF2E5', borderWidth: 2 },
  pairCard: {
    padding: 10,
    borderWidth: 1,
    borderColor: c.edge,
    borderRadius: 13,
    gap: 4,
    backgroundColor: '#FAFDFC',
  },
  selectedPair: { backgroundColor: '#E6F5EB', borderColor: '#83BD9B' },
  pairHeading: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pairName: { flex: 1, fontWeight: '700', color: c.ink, marginLeft: 3 },
  link: { color: c.darkGreen, fontWeight: '700', fontSize: 13 },
  track: {
    height: 6,
    backgroundColor: '#E7F0E9',
    borderRadius: 5,
    overflow: 'hidden',
  },
  bar: { height: '100%', borderRadius: 5 },
  pairShareBar: { backgroundColor: '#7B5FBB' },
  direction: { gap: 4 },
  directionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  directionLabel: { flex: 1, color: c.ink, fontWeight: '600' },
  directionCount: { color: c.darkGreen, fontWeight: '700' },
  connected: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  distribution: { gap: 5, paddingVertical: 7 },
  slots: { flexDirection: 'row', gap: 2 },
  slot: {
    width: 44,
    height: 72,
    borderRadius: 8,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 4,
  },
  switchBar: { width: 18, borderRadius: 4 },
  partialBar: { borderColor: c.emerald, borderWidth: 1 },
  tick: { fontSize: 11, color: c.secondary },
  event: { paddingVertical: 5, borderBottomWidth: 1, borderColor: c.edge },
  insight: { backgroundColor: '#EFF8F1', padding: 9, borderRadius: 11, gap: 4 },
  pages: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  control: { minHeight: 44, minWidth: 50, justifyContent: 'center' },
  disabled: { opacity: 0.37 },
});
