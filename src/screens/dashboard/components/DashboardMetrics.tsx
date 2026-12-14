import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import LineIcon from '../../../components/icons/LineIcon';
import type { LineIconName } from '../../../components/icons/LineIcon';
import MetricInfo from '../../../components/analytics/MetricInfo';
import { metricLabels } from '../../../components/analytics/metricHelp';
import type { MetricId } from '../../../components/analytics/metricHelp';
import type { DashboardData } from '../../../services/dashboard/dashboardTypes';
import {
  formatHour,
  formatHourRange,
  isNightTimeHour,
} from '../../../services/usage/hourlyAnalyticsService';
import { NIGHT_TIME_CONFIG } from '../../../services/usage/nightTimeAnalyticsService';
import theme from '../../../theme/theme';
import {
  dashboardColors,
  dashboardSurface,
  dashboardTints,
} from '../dashboardTheme';
import { GradientFill, HeroLeaves } from './DashboardArt';
import { DashboardHeading, DashboardPanel } from './DashboardPanel';
import type { ExploreDestination } from './DashboardExplore';
import { useDurationFormat } from '../../../services/preferences/PreferencesProvider';
import { useThemedStyles, useUiTheme } from '../../../theme/ThemeProvider';
import { MotionEntrance } from '../../../components/motion';
import { mix } from '../../../theme/appearance';

const { colors, typography } = theme;
const nightWindow = `${formatHour(NIGHT_TIME_CONFIG.startHour)}–${formatHour(
  NIGHT_TIME_CONFIG.endHour,
)}`;

function count(value: number | null): string {
  return value === null ? '—' : value.toLocaleString();
}

export function DashboardHero({ data }: { data: DashboardData }) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const duration = useDurationFormat();
  const { today, quality } = data;
  const coverage =
    quality.coverage === 'observed'
      ? null
      : quality.coverage === 'partial'
      ? 'Partial tracking'
      : 'Tracking unavailable';
  const qualityNote = [
    quality.availability !== 'insufficient' && coverage,
    quality.hasProvisionalUsage && 'Live usage estimate included',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={styles.heroShadow}>
      <View style={styles.hero}>
        <GradientFill start={ui.heroStart} end={ui.heroEnd} />
        <HeroLeaves />
        <Text style={styles.heroEyebrow}>{metricLabels.phone} Today</Text>
        <View style={styles.heroHelp}>
          <MetricInfo
            metric={
              coverage
                ? 'coverage'
                : quality.hasProvisionalUsage
                ? 'live'
                : 'phone'
            }
            onDark
          />
        </View>
        <Text
          accessibilityLabel={
            today.screenTimeMs === null
              ? 'Time on your phone unavailable'
              : undefined
          }
          style={styles.heroValue}
        >
          {duration(today.screenTimeMs)}
        </Text>
        {quality.availability === 'confirmed-zero' && (
          <Text style={styles.heroNote}>No phone use recorded today.</Text>
        )}
        {quality.availability === 'insufficient' && (
          <Text style={styles.heroNote}>
            There is too little observed activity to show today’s usage.
          </Text>
        )}
        {qualityNote && <Text style={styles.heroNote}>{qualityNote}</Text>}
      </View>
    </View>
  );
}

type Tile = {
  metric: MetricId;
  icon: LineIconName;
  value: string;
  detail?: string;
  tone: keyof typeof dashboardTints;
  destination: ExploreDestination;
  sparkline?: number[];
};

function MetricTile({
  metric,
  icon,
  value,
  detail,
  tone,
  sparkline,
  delay,
  onPress,
}: Tile & { delay: number; onPress: () => void }) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const label = metricLabels[metric];
  const region = ui.category(tone);
  const tint =
    !ui.dark && ui.palette === 'emerald'
      ? dashboardTints[tone]
      : {
          start: mix(region.surface, ui.surface, 0.58),
          end: region.surface,
          badge: ui.selected,
          icon: region.ink,
          border: region.edge,
        };
  return (
    <MotionEntrance delay={delay} style={styles.metricEntrance}>
      <View
        style={[
          styles.metric,
          { borderColor: tint.border, backgroundColor: tint.end },
        ]}
      >
        <View pointerEvents="none" style={styles.metricFill}>
          <GradientFill start={tint.start} end={tint.end} />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          accessibilityLabel={`${label}, ${
            value === '—' ? 'unavailable' : value
          }${detail ? `, ${detail}` : ''}`}
          accessibilityHint="Opens related analytics"
          style={({ pressed }) => [
            styles.metricAction,
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.metricIcon, { backgroundColor: tint.badge }]}>
            <LineIcon name={icon} color={tint.icon} size={20} />
          </View>
          <View style={styles.metricTitleRow}>
            <Text style={styles.metricLabel}>{label}</Text>
            <LineIcon name="chevron" size={14} color={tint.icon} />
          </View>
          <Text style={styles.metricValue}>{value}</Text>
          {detail && (
            <Text style={[styles.metricDetail, { color: tint.icon }]}>
              {detail}
            </Text>
          )}
          {sparkline && <NightSparkline values={sparkline} color={tint.icon} />}
        </Pressable>
        <View style={styles.metricHelp}>
          <MetricInfo metric={metric} />
        </View>
      </View>
    </MotionEntrance>
  );
}

function NightSparkline({
  values,
  color,
}: {
  values: number[];
  color: string;
}) {
  const maximum = Math.max(...values);
  const path = values
    .map(
      (value, index) =>
        `${index ? 'L' : 'M'}${2 + (index * 92) / (values.length - 1)} ${
          16 - (value / maximum) * 14
        }`,
    )
    .join(' ');
  return (
    <Svg
      width="100%"
      height={18}
      viewBox="0 0 96 18"
      preserveAspectRatio="none"
      accessibilityLabel="Completed use across observed night hours"
      accessible
    >
      <Path
        d={path}
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

function metricRows<T>(items: readonly T[], wide: boolean): T[][] {
  return wide ? [[...items]] : [items.slice(0, 2), items.slice(2)];
}

export function DashboardMetricGrid({
  data,
  wide,
  onOpen,
}: {
  data: DashboardData;
  wide: boolean;
  onOpen: (destination: ExploreDestination) => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const { today, behaviour, quality } = data;
  const duration = useDurationFormat();
  const currentHour = new Date(quality.generatedAtMs).getHours();
  const nightHours = today.hours.filter(
    hour =>
      isNightTimeHour(hour.hour) &&
      hour.hour < currentHour &&
      (currentHour > NIGHT_TIME_CONFIG.startHour
        ? hour.hour >= NIGHT_TIME_CONFIG.startHour
        : hour.hour < NIGHT_TIME_CONFIG.endHour),
  );
  const nightSeries = nightHours.flatMap(hour =>
    hour.coverage === 'observed' && hour.completedMs !== null
      ? [hour.completedMs]
      : [],
  );
  const sparkline =
    nightSeries.length > 1 &&
    nightSeries.length === nightHours.length &&
    nightSeries.some(value => value > 0)
      ? nightSeries
      : undefined;
  const tiles: Tile[] = [
    {
      metric: 'phone',
      icon: 'phone',
      value: duration(today.screenTimeMs),
      tone: 'blue',
      destination: { kind: 'activity' },
    },
    {
      metric: 'night',
      icon: 'moon',
      value: duration(today.night.completedMs),
      tone: 'violet',
      destination: { kind: 'app', feature: 'night' },
      sparkline,
      detail:
        today.night.coverage === 'partial'
          ? `${nightWindow} · Partial tracking`
          : today.night.coverage === 'not-elapsed'
          ? 'Night window not yet observed'
          : nightWindow,
    },
    {
      metric: 'visits',
      icon: 'sessions',
      value: count(today.completedSessionCount),
      tone: 'rose',
      detail: 'Completed visits',
      destination: { kind: 'app', feature: 'visits' },
    },
    {
      metric: 'reopens',
      icon: 'returns',
      value: count(behaviour.today.rapidReturns),
      tone: 'amber',
      destination: { kind: 'pattern', pattern: 'reopening' },
      detail:
        behaviour.today.rapidReturns === null
          ? 'Insufficient evidence'
          : 'Returns to the same app',
    },
  ];
  return (
    <View style={styles.grid} testID="dashboard-metric-grid">
      {metricRows(tiles, wide).map((row, rowIndex) => (
        <View key={row[0].metric} style={styles.metricRow}>
          {row.map((tile, tileIndex) => (
            <MetricTile
              key={tile.metric}
              {...tile}
              delay={Math.min(135, (rowIndex * 2 + tileIndex) * 40)}
              onPress={() => onOpen(tile.destination)}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

export function DashboardBehaviourOverview({
  data,
  wide,
}: {
  data: DashboardData;
  wide: boolean;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const { today, behaviour } = data;
  const duration = useDurationFormat();
  const peak = today.peakHours[0];
  const peakLabel =
    peak === undefined
      ? '—'
      : today.peakHours.length === 1
      ? formatHourRange(peak)
      : `${today.peakHours.length} tied hours`;
  const peakDescription =
    peak === undefined
      ? 'unavailable'
      : today.peakHours.map(formatHourRange).join(', ');
  const metrics: {
    metric: MetricId;
    icon: LineIconName;
    value: string;
    color: string;
    description?: string;
  }[] = [
    {
      metric: 'average',
      icon: 'clock',
      value: duration(today.averageSessionMs),
      color: ui.paint('#08728B', 'text'),
    },
    {
      metric: 'stretch',
      icon: 'hourglass',
      value: duration(behaviour.today.longestContinuousMs),
      color: ui.paint('#09735D', 'text'),
    },
    {
      metric: 'checking',
      icon: 'repeat',
      value: count(behaviour.today.repeatedChecks),
      color: ui.paint(dashboardColors.emerald, 'text'),
    },
    {
      metric: 'peak',
      icon: 'chart',
      value: peakLabel,
      color: ui.paint('#224F9E', 'text'),
      description: peakDescription,
    },
  ];
  return (
    <DashboardPanel>
      <DashboardHeading title="Behaviour Overview" icon="brain" />
      <View style={styles.overviewGrid}>
        {metricRows(metrics, wide).map((row, index) => (
          <View
            key={row[0].metric}
            style={[styles.overviewRow, index > 0 && styles.overviewDivider]}
          >
            {row.map((metric, cell) => (
              <View
                key={metric.metric}
                style={[
                  styles.overviewItem,
                  cell > 0 && styles.overviewColumnDivider,
                ]}
              >
                <View style={styles.overviewTop}>
                  <LineIcon
                    name={metric.icon}
                    color={ui.paint(metric.color, 'graphic')}
                    size={22}
                  />
                  <MetricInfo metric={metric.metric} />
                </View>
                <Text style={styles.overviewLabel}>
                  {metricLabels[metric.metric]}
                </Text>
                <Text
                  style={styles.overviewValue}
                  accessibilityLabel={
                    metric.description ??
                    (metric.value === '—' ? 'Unavailable' : undefined)
                  }
                >
                  {metric.value}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </DashboardPanel>
  );
}

const stylesBase = StyleSheet.create({
  metricEntrance: { flex: 1, minWidth: 0 },
  heroShadow: {
    ...theme.shadows.medium,
    backgroundColor: '#076740',
    borderRadius: 24,
  },
  hero: {
    overflow: 'hidden',
    borderRadius: 24,
    paddingHorizontal: 19,
    paddingVertical: 15,
    minHeight: 120,
    backgroundColor: '#076740',
    alignItems: 'flex-start',
  },
  heroEyebrow: {
    fontSize: 17,
    color: '#EFFDF4',
    fontWeight: typography.fontWeight.semibold,
    paddingRight: 35,
  },
  heroHelp: { position: 'absolute', right: 3, top: 3 },
  heroValue: {
    fontSize: 39,
    fontWeight: typography.fontWeight.bold,
    color: colors.white,
    letterSpacing: -1.8,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  heroNote: {
    fontSize: typography.fontSize.xs,
    color: '#F2FFF5',
    marginTop: 7,
    backgroundColor: '#064E35',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
    overflow: 'hidden',
  },
  grid: { gap: 9 },
  metricRow: { flexDirection: 'row', gap: 9 },
  metric: {
    ...dashboardSurface,
    flex: 1,
    minWidth: 0,
    padding: 10,
    gap: 3,
    borderRadius: 17,
  },
  metricFill: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    borderRadius: 16,
  },
  metricHelp: { position: 'absolute', right: 2, top: 2 },
  metricAction: { flex: 1, gap: 3, minHeight: 44 },
  metricTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
  },
  pressed: { opacity: 0.7 },
  metricIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  metricLabel: {
    flexShrink: 1,
    color: dashboardColors.ink,
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
  },
  metricValue: {
    fontSize: 22,
    fontWeight: typography.fontWeight.bold,
    color: dashboardColors.ink,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  metricDetail: { fontSize: 11, fontWeight: typography.fontWeight.medium },
  overviewGrid: { gap: 6, paddingVertical: 4 },
  overviewRow: { flexDirection: 'row' },
  overviewTop: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  overviewDivider: {
    borderTopWidth: 1,
    borderColor: dashboardColors.edge,
    paddingTop: 6,
  },
  overviewItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingVertical: 3,
    gap: 2,
  },
  overviewColumnDivider: {
    borderLeftWidth: 1,
    borderColor: dashboardColors.edge,
  },
  overviewLabel: {
    textAlign: 'center',
    color: dashboardColors.secondary,
    fontSize: typography.fontSize.xs,
  },
  overviewValue: {
    textAlign: 'center',
    color: dashboardColors.ink,
    fontSize: 16,
    fontWeight: typography.fontWeight.bold,
  },
});
