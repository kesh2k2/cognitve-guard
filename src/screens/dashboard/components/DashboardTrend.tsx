import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import MetricInfo from '../../../components/analytics/MetricInfo';
import type {
  DashboardCoverage,
  DashboardData,
} from '../../../services/dashboard/dashboardTypes';
import {
  formatHour,
  formatHourRange,
} from '../../../services/usage/hourlyAnalyticsService';
import { usageComparisonCaption } from '../../../services/usage/usageComparisonService';
import theme from '../../../theme/theme';
import { useDurationFormat } from '../../../services/preferences/PreferencesProvider';
import { dashboardColors } from '../dashboardTheme';
import { DashboardHeading, DashboardPanel } from './DashboardPanel';
import { useThemedStyles, useUiTheme } from '../../../theme/ThemeProvider';
import { MotionEntrance } from '../../../components/motion';

export type TrendPeriod = 'Day' | 'Week' | 'Month';
const periods = ['Day', 'Week', 'Month'] as const;
type Reading = {
  key: string;
  label: string;
  short: string;
  durationMs: number | null;
  coverage: DashboardCoverage | 'not-elapsed';
  inProgress: boolean;
};
type Point = { x: number; y: number; limited: boolean };
const top = 11;
const baseline = 105;
const plotHeight = 111;
const gridSteps = 4;
const minuteMs = 60_000;
const tickMinutes = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720];

function readingsFor(data: DashboardData, period: TrendPeriod): Reading[] {
  const { date, quality, today, trends } = data;
  if (period === 'Day') {
    const currentHour = new Date(quality.generatedAtMs).getHours();
    return today.hours.map(hour => ({
      key: String(hour.hour),
      short: formatHour(hour.hour),
      label: formatHourRange(hour.hour),
      durationMs: hour.completedMs,
      coverage: hour.coverage,
      inProgress: hour.hour === currentHour,
    }));
  }
  return (period === 'Week' ? trends.weekly : trends.monthly).days.map(day => {
    const calendarDay = new Date(`${day.date}T12:00:00`);
    return {
      key: day.date,
      short:
        period === 'Week'
          ? calendarDay.toLocaleDateString(undefined, { weekday: 'short' })
          : String(calendarDay.getDate()),
      label: calendarDay.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
      durationMs: day.completedMs,
      coverage: day.coverage,
      inProgress: day.date === date,
    };
  });
}

function readingState(reading: Reading): string {
  if (reading.coverage === 'not-elapsed') return 'Hour not yet measured';
  if (reading.durationMs === null)
    return reading.coverage === 'partial'
      ? 'Partial tracking · No duration available'
      : 'No tracking record';
  if (reading.coverage !== 'observed') return 'Partial tracking';
  if (reading.inProgress) return 'In progress';
  return reading.durationMs === 0 ? 'Confirmed zero' : 'Tracked';
}

function curve(from: Point, to: Point) {
  const middle = (from.x + to.x) / 2;
  return `C${middle} ${from.y} ${middle} ${to.y} ${to.x} ${to.y}`;
}

function trendAreas(points: (Point | null)[]) {
  const areas: string[] = [];
  let start: Point | null = null;
  let previous: Point | null = null;
  let path = '';
  for (const point of [...points, null]) {
    if (point === null) {
      if (start && previous && previous !== start)
        areas.push(`${path} L${previous.x} ${baseline} H${start.x} Z`);
      start = previous = null;
    } else if (previous === null) {
      start = previous = point;
      path = `M${point.x} ${point.y}`;
    } else {
      path += ` ${curve(previous, point)}`;
      previous = point;
    }
  }
  return areas;
}

function TrendPlot({
  readings,
  selected,
  onSelect,
  period,
}: {
  readings: Reading[];
  selected: Reading | undefined;
  onSelect: (key: string) => void;
  period: TrendPeriod;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const lineColor = ui.chartSeries;
  const duration = useDurationFormat();
  const [width, setWidth] = useState(0);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const positioned = useRef(false);
  const minimum = period === 'Week' ? 32 : 44;
  const slot = Math.max(minimum, width / Math.max(1, readings.length));
  const contentWidth = readings.length * slot;
  const tickFloor = Math.max(
    1,
    Math.ceil(
      Math.max(0, ...readings.map(reading => reading.durationMs ?? 0)) /
        gridSteps /
        minuteMs,
    ),
  );
  const tick =
    (tickMinutes.find(candidate => candidate >= tickFloor) ?? tickFloor) *
    minuteMs;
  const ticks = Array.from({ length: gridSteps + 1 }, (_, index) => ({
    y: top + (index * (baseline - top)) / gridSteps,
    ms: tick * (gridSteps - index),
  }));
  const points = readings.map((reading, index): Point | null =>
    reading.durationMs === null
      ? null
      : {
          x: (index + 0.5) * slot,
          y:
            baseline -
            (reading.durationMs / (tick * gridSteps)) * (baseline - top),
          limited: reading.coverage !== 'observed' || reading.inProgress,
        },
  );
  const selectedIndex = readings.findIndex(
    reading => reading.key === selected?.key,
  );
  const bars = period === 'Day';
  useEffect(() => {
    if (positioned.current || width === 0 || selectedIndex < 0) return;
    positioned.current = true;
    if (contentWidth > width) {
      scroll.current?.scrollTo({
        x: Math.max(0, (selectedIndex + 1) * slot - width),
        animated: false,
      });
    }
  }, [contentWidth, selectedIndex, slot, width]);

  return (
    <View style={styles.plotRow} testID="dashboard-trend">
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={styles.axis}
      >
        {ticks.map(({ y, ms }) => (
          <Text
            key={ms}
            maxFontSizeMultiplier={1.25}
            style={[styles.tick, { top: y - 8 }]}
          >
            {ms === 0
              ? '0'
              : ms % 3_600_000 === 0
              ? `${ms / 3_600_000}h`
              : `${ms / minuteMs}m`}
          </Text>
        ))}
      </View>
      <View
        style={styles.plotWindow}
        testID="dashboard-trend-plot"
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
      >
        <ScrollView
          ref={scroll}
          horizontal
          showsHorizontalScrollIndicator={contentWidth > width}
        >
          <View>
            <View
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              style={StyleSheet.absoluteFill}
            >
              <Svg width={contentWidth} height={plotHeight} accessible={false}>
                <Defs>
                  <LinearGradient
                    id="trendArea"
                    x1="0%"
                    y1="0%"
                    x2="0%"
                    y2="100%"
                  >
                    <Stop
                      offset="0%"
                      stopColor={ui.accent}
                      stopOpacity={0.45}
                    />
                    <Stop
                      offset="100%"
                      stopColor={ui.accent}
                      stopOpacity={0.13}
                    />
                  </LinearGradient>
                </Defs>
                {ticks.map(({ y, ms }) => (
                  <Path
                    key={ms}
                    d={`M0 ${y} H${contentWidth}`}
                    stroke={ui.chartGrid}
                    strokeWidth={1}
                  />
                ))}
                {selectedIndex >= 0 && (
                  <Rect
                    x={selectedIndex * slot}
                    y={0}
                    width={slot}
                    height={plotHeight}
                    fill={ui.selected}
                    rx={7}
                  />
                )}
                {!bars &&
                  trendAreas(points).map(path => (
                    <Path key={path} d={path} fill="url(#trendArea)" />
                  ))}
                {!bars &&
                  points.map((point, index) => {
                    const previous = points[index - 1];
                    return (
                      previous &&
                      point && (
                        <Path
                          key={readings[index].key}
                          d={`M${previous.x} ${previous.y} ${curve(
                            previous,
                            point,
                          )}`}
                          stroke={lineColor}
                          strokeWidth={2.2}
                          fill="none"
                          strokeLinecap="round"
                          strokeDasharray={
                            previous.limited || point.limited
                              ? '5 4'
                              : undefined
                          }
                          testID="dashboard-trend-segment"
                        />
                      )
                    );
                  })}
                {points.map((point, index) => {
                  if (point === null) return null;
                  const marker = point.limited ? ui.surface : lineColor;
                  const stroke =
                    point.limited || index === selectedIndex
                      ? lineColor
                      : ui.surface;
                  if (!bars)
                    return (
                      <Circle
                        key={readings[index].key}
                        cx={point.x}
                        cy={point.y}
                        r={index === selectedIndex ? 5 : 4}
                        fill={marker}
                        stroke={stroke}
                        strokeWidth={1.7}
                        testID="dashboard-trend-point"
                      />
                    );
                  const barHeight = Math.max(3, baseline - point.y);
                  return (
                    <Rect
                      key={readings[index].key}
                      x={point.x - 10}
                      y={baseline - barHeight}
                      width={20}
                      height={barHeight}
                      rx={2}
                      fill={marker}
                      stroke={stroke}
                      strokeWidth={1.4}
                      testID="dashboard-trend-bar"
                    />
                  );
                })}
              </Svg>
            </View>
            <View style={styles.slots}>
              {readings.map(reading => (
                <Pressable
                  key={reading.key}
                  testID={`dashboard-reading-${reading.key}`}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: selected?.key === reading.key,
                  }}
                  accessibilityLabel={`${reading.label}, ${
                    reading.durationMs === null
                      ? 'no measurement'
                      : duration(reading.durationMs)
                  }, ${readingState(reading)}`}
                  onPress={() => onSelect(reading.key)}
                  style={[styles.slot, { width: slot }]}
                >
                  <Text
                    maxFontSizeMultiplier={1.25}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    style={[
                      styles.slotLabel,
                      selected?.key === reading.key && styles.selectedLabel,
                    ]}
                  >
                    {reading.short}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

export default function DashboardTrend({
  data,
  period,
  onPeriodChange,
}: {
  data: DashboardData;
  period: TrendPeriod;
  onPeriodChange: (period: TrendPeriod) => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const duration = useDurationFormat();
  const [selection, setSelection] = useState<{
    period: TrendPeriod;
    key: string;
    date: string;
  } | null>(null);
  const readings = readingsFor(data, period);
  const selected =
    (selection?.period === period && selection.date === data.date
      ? readings.find(reading => reading.key === selection.key)
      : undefined) ??
    readings.find(reading => reading.inProgress) ??
    readings[readings.length - 1];
  const hasGaps = readings.some(
    reading =>
      reading.durationMs === null && reading.coverage !== 'not-elapsed',
  );
  const limited = readings.some(
    reading =>
      reading.durationMs !== null &&
      (reading.coverage !== 'observed' || reading.inProgress),
  );
  const measuredCount = readings.filter(
    reading => reading.durationMs !== null,
  ).length;
  const unit = period === 'Day' ? 'hours' : 'days';
  const comparison =
    data.comparisons[
      period === 'Day' ? 'daily' : period === 'Week' ? 'weekly' : 'monthly'
    ];
  return (
    <DashboardPanel>
      <View style={styles.heading}>
        <View style={styles.headingCopy}>
          <DashboardHeading
            title="Usage Trend"
            caption={
              period === 'Day'
                ? 'Completed app use · Today by hour'
                : period === 'Week'
                ? 'Completed app use · Last 7 days'
                : 'Completed app use · Last 30 days'
            }
            icon="chart"
          />
        </View>
        <MetricInfo metric="trend" />
      </View>
      <View style={styles.selector}>
        {periods.map(item => (
          <Pressable
            key={item}
            testID={`dashboard-period-${item}`}
            accessibilityRole="button"
            accessibilityState={{ selected: item === period }}
            onPress={() => onPeriodChange(item)}
            style={[styles.period, item === period && styles.selectedPeriod]}
          >
            <Text
              style={[
                styles.periodText,
                item === period && styles.selectedLabel,
              ]}
            >
              {item}
            </Text>
          </Pressable>
        ))}
      </View>
      <MotionEntrance revision={period} distance={3} animateInitial={false}>
        <TrendPlot
          key={period}
          readings={readings}
          selected={selected}
          period={period}
          onSelect={key => setSelection({ period, key, date: data.date })}
        />
      </MotionEntrance>
      {selected && (
        <MotionEntrance
          revision={selected.key}
          distance={2}
          animateInitial={false}
        >
          <View
            accessible
            accessibilityLabel={`${selected.label}, ${
              selected.durationMs === null
                ? 'no measurement'
                : duration(selected.durationMs)
            }, ${readingState(selected)}. ${measuredCount} of ${
              readings.length
            } ${unit} have a measurement.`}
            style={styles.tooltip}
            accessibilityLiveRegion="polite"
            testID="dashboard-reading-tooltip"
          >
            <Text style={styles.tooltipLabel}>{selected.label}</Text>
            <Text style={styles.tooltipValue}>
              {selected.durationMs === null
                ? 'No measurement'
                : duration(selected.durationMs)}
            </Text>
            <Text style={styles.note}>{readingState(selected)}</Text>
          </View>
        </MotionEntrance>
      )}
      {period !== 'Week' && (
        <Text style={styles.note}>Swipe to see all {unit}.</Text>
      )}
      {(hasGaps || limited) && (
        <Text style={styles.note}>
          {[
            hasGaps && 'Gaps indicate missing records.',
            limited &&
              (period === 'Day'
                ? 'Outlined bars show partial or ongoing hours.'
                : 'Open points show partial days.'),
          ]
            .filter(Boolean)
            .join(' ')}
        </Text>
      )}
      {comparison.change && comparison.matchedMs > 0 && (
        <Text style={styles.comparison}>
          {usageComparisonCaption(comparison)}
        </Text>
      )}
    </DashboardPanel>
  );
}

const stylesBase = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center' },
  headingCopy: { flex: 1 },
  selector: {
    flexDirection: 'row',
    borderRadius: 12,
    backgroundColor: '#EDF5EF',
    padding: 2,
  },
  period: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedPeriod: { backgroundColor: '#D9EFE0' },
  periodText: {
    fontSize: 13,
    color: dashboardColors.secondary,
    fontWeight: '600',
  },
  plotRow: { flexDirection: 'row', marginTop: 4 },
  axis: { width: 35, height: plotHeight },
  plotWindow: { flex: 1, minWidth: 0 },
  tick: {
    position: 'absolute',
    right: 5,
    left: 0,
    color: dashboardColors.secondary,
    fontSize: 10,
    textAlign: 'right',
  },
  slots: { flexDirection: 'row' },
  slot: {
    height: plotHeight + 24,
    justifyContent: 'flex-end',
    paddingBottom: 4,
    paddingHorizontal: 1,
  },
  slotLabel: {
    textAlign: 'center',
    fontSize: 11,
    color: dashboardColors.secondary,
  },
  selectedLabel: { color: dashboardColors.darkGreen, fontWeight: '700' },
  tooltip: { backgroundColor: '#EAF6EE', padding: 9, borderRadius: 11, gap: 2 },
  tooltipLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: dashboardColors.darkGreen,
  },
  tooltipValue: { fontSize: 16, fontWeight: '700', color: dashboardColors.ink },
  note: { fontSize: 11, color: dashboardColors.secondary },
  comparison: {
    fontSize: theme.typography.fontSize.xs,
    color: dashboardColors.darkGreen,
    paddingVertical: 3,
  },
});
