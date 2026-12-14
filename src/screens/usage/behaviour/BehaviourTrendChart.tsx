
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {metricLabels} from '../../../components/analytics/metricHelp';

import Svg, {
  Path,
  Circle,
} from 'react-native-svg';

import type {
  BehaviourIntelligenceResult,
  DailyBehaviourMetrics,
} from '../../../services/behaviour/behaviourTypes';
import {useThemedStyles, useUiTheme} from '../../../theme/ThemeProvider';

/**
 * CognitiveGuard
 *
 * Interactive Behaviour Trend Chart.
 *
 * Presents existing daily behavioural
 * measurements without recalculating
 * the underlying algorithms.
 */

type Props = {
  data: BehaviourIntelligenceResult;
};

type MetricId =
  | 'usage'
  | 'sessions'
  | 'fragmentation'
  | 'reopening'
  | 'switching'
  | 'continuous';

type MetricDefinition = {
  id: MetricId;
  label: string;
  description: string;
  unit: 'duration' | 'count' | 'percentage';
};

type ChartPoint = {
  date: string;
  value: number | null;
  hasRecordedSessions: boolean;
};

const COLORS = {
  green: '#145C3C',
  dark: '#173E35',
  light: '#E8F3EC',
  muted: '#527064',
  border: '#D5E9DB',
  accent: '#91C6A5',
  white: '#FFFFFF',
  missing: '#E8EEEA',
};

const CHART_HEIGHT = 140;

const METRICS: readonly MetricDefinition[] = [
  {
    id: 'usage',
    label: 'Recorded usage',
    description:
      'Total recorded active usage on each calendar day.',
    unit: 'duration',
  },
  {
    id: 'sessions',
    label: metricLabels.visits,
    description:
      'Number of recorded session segments on each calendar day.',
    unit: 'count',
  },
  {
    id: 'fragmentation',
    label: metricLabels.short,
    description:
      'Percentage of eligible daily sessions classified as brief.',
    unit: 'percentage',
  },
  {
    id: 'reopening',
    label: metricLabels.reopens,
    description:
      'Recorded rapid return events within each calendar day.',
    unit: 'count',
  },
  {
    id: 'switching',
    label: metricLabels.switching,
    description:
      'Recorded eligible switches between applications within each calendar day.',
    unit: 'count',
  },
  {
    id: 'continuous',
    label: metricLabels.stretch,
    description:
      'Longest recorded active usage block within each calendar day.',
    unit: 'duration',
  },
];

/**
 * Validate a numerical measurement.
 */
const isValidNumber = (
  value: number | null | undefined,
): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0;

/**
 * Format usage durations.
 */
const formatDuration = (
  value: number,
): string => {
  if (value === 0) {
    return '0s';
  }

  if (value < 1000) {
    return '<1s';
  }

  const totalSeconds =
    Math.floor(value / 1000);

  const hours =
    Math.floor(totalSeconds / 3600);

  const minutes =
    Math.floor(
      (totalSeconds % 3600) / 60,
    );

  const seconds =
    totalSeconds % 60;

  if (hours > 0) {
    return minutes > 0
      ? `${hours}h ${minutes}m`
      : `${hours}h`;
  }

  if (minutes > 0) {
    return seconds > 0
      ? `${minutes}m ${seconds}s`
      : `${minutes}m`;
  }

  return `${seconds}s`;
};

/**
 * Format a metric value according
 * to its measurement unit.
 */
const formatValue = (
  value: number | null,
  metric: MetricDefinition,
): string => {
  if (!isValidNumber(value)) {
    return '—';
  }

  if (metric.unit === 'duration') {
    return formatDuration(value);
  }

  const formatted =
    value.toLocaleString(
      'en-US',
      {
        maximumFractionDigits: 1,
      },
    );

  return metric.unit === 'percentage'
    ? `${formatted}%`
    : formatted;
};

/**
 * Local calendar date formatting.
 */
const formatDate = (
  value: string,
  short = false,
): string => {
  const [
    year,
    month,
    day,
  ] = value
    .split('-')
    .map(Number);

  const date = new Date(
    year,
    month - 1,
    day,
  );

  if (
    !Number.isFinite(
      date.getTime(),
    )
  ) {
    return value;
  }

  return date.toLocaleDateString(
    'en-GB',
    short
      ? {
          day: 'numeric',
          month: 'short',
        }
      : {
          weekday: 'short',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        },
  );
};

/**
 * Extract an existing daily
 * behavioural measurement.
 *
 * Missing records must never
 * become measured zero activity.
 */
const getDailyValue = (
  day: DailyBehaviourMetrics,
  metric: MetricId,
  hasOverlap: boolean,
): number | null => {
  if (!day.hasRecordedSessions) {
    return null;
  }

  /**
   * Daily usage uses active-time
   * union calculations.
   *
   * Other measurements are
   * conservatively withheld when
   * overlapping records exist.
   */
  if (
    hasOverlap &&
    metric !== 'usage'
  ) {
    return null;
  }

  let value: number | null;

  switch (metric) {
    case 'usage':
      value = day.totalDurationMs;
      break;

    case 'sessions':
      value = day.sessionCount;
      break;

    case 'fragmentation':
      value = day.fragmentationIndex;
      break;

    case 'reopening':
      value = day.rapidReturnCount;
      break;

    case 'switching':
      value = day.appSwitchCount;
      break;

    case 'continuous':
      value = day.longestContinuousUsageMs;
      break;
  }

  if (!isValidNumber(value)) {
    return null;
  }

  if (
    metric === 'fragmentation' &&
    value > 100
  ) {
    return null;
  }

  return value;
};

/**
 * Generate a readable upper
 * boundary for the chart axis.
 *
 * Percentage charts always
 * use a fixed 0–100 scale.
 */
const getChartMaximum = (
  maximum: number,
  metric: MetricDefinition,
): number => {
  if (metric.unit === 'percentage') {
    return 100;
  }

  if (maximum <= 0) {
    return metric.unit === 'duration'
      ? 60_000
      : 4;
  }

  const unit =
    metric.unit === 'duration'
      ? 60_000
      : 1;

  const normalized =
    maximum / unit;

  const magnitude =
    Math.pow(
      10,
      Math.floor(
        Math.log10(normalized),
      ),
    );

  const ratio =
    normalized / magnitude;

  const niceMaximum =
    ratio <= 1
      ? 1
      : ratio <= 2
        ? 2
        : ratio <= 5
          ? 5
          : 10;

  const result =
    niceMaximum *
    magnitude *
    unit;

  if (metric.unit === 'count') {
    return Math.max(
      4,
      Math.ceil(result / 4) * 4,
    );
  }

  return Math.max(
    1000,
    result,
  );
};

/**
 * Section icons.
 */
function TrendIcon({
  name,
  size = 22,
  color = COLORS.green,
}: {
  name:
    | 'chart'
    | 'calendar'
    | 'peak'
    | 'info'
    | 'left'
    | 'right';
  size?: number;
  color?: string;
}) {
  const common = {
    stroke: color,
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24">

      {name === 'chart' && (
        <Path
          d="M3 3v18h18M6 15l5-5 4 3 6-8"
          {...common}
        />
      )}

      {name === 'calendar' && (
        <Path
          d="M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 15l3 3 5-5"
          {...common}
        />
      )}

      {name === 'peak' && (
        <Path
          d="M3 17l6-6 4 4 8-10M15 5h6v6"
          {...common}
        />
      )}

      {name === 'info' && (
        <>
          <Circle
            cx={12}
            cy={12}
            r={9}
            {...common}
          />

          <Path
            d="M12 11v5M12 7v.1"
            {...common}
          />
        </>
      )}

      {name === 'left' && (
        <Path
          d="M15 6l-6 6 6 6"
          {...common}
        />
      )}

      {name === 'right' && (
        <Path
          d="M9 6l6 6-6 6"
          {...common}
        />
      )}

    </Svg>
  );
}

/**
 * Main interactive trend chart.
 */
function BehaviourTrendChart({
  data,
}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const [
    selectedMetric,
    setSelectedMetric,
  ] = useState<MetricId>('usage');

  const [
    selectedDate,
    setSelectedDate,
  ] = useState(
    data.query.endDate,
  );

  const [
    viewportWidth,
    setViewportWidth,
  ] = useState(250);

  const chartScrollRef =
    useRef<React.ComponentRef<typeof ScrollView>>(null);

  const availableMetrics =
    useMemo(
      () =>
        METRICS.filter(
          metric =>
            data.query.scope ===
              'overall' ||
            metric.id !== 'switching',
        ),
      [data.query.scope],
    );

  /**
   * Prevent an application-specific
   * chart from exposing switching
   * measurements.
   */
  const metric =
    availableMetrics.find(
      item =>
        item.id === selectedMetric,
    ) ?? availableMetrics[0];

  const points =
    useMemo<ChartPoint[]>(
      () =>
        [...data.dailyMetrics]
          .sort(
            (a, b) =>
              a.date.localeCompare(
                b.date,
              ),
          )
          .map(day => ({
            date: day.date,

            value: getDailyValue(
              day,
              metric.id,
              data.dataQuality
                .hasOverlappingSessions,
            ),

            hasRecordedSessions:
              day.hasRecordedSessions,
          })),
      [
        data.dailyMetrics,
        data.dataQuality
          .hasOverlappingSessions,
        metric.id,
      ],
    );

  const selectedIndex =
    points.findIndex(
      point =>
        point.date === selectedDate,
    );

  const activeIndex =
    selectedIndex >= 0
      ? selectedIndex
      : Math.max(
          0,
          points.length - 1,
        );

  const activePoint =
    points[activeIndex] ?? null;

  /**
   * Keep the selected date when
   * the same period is refreshed.
   *
   * Reset to the final available
   * calendar date for a new range.
   */
  useEffect(() => {
    if (
      !points.some(
        point =>
          point.date === selectedDate,
      )
    ) {
      setSelectedDate(
        points[points.length - 1]
          ?.date ??
          data.query.endDate,
      );
    }
  }, [
    points,
    selectedDate,
    data.query.endDate,
  ]);

  const validPoints =
    points.filter(
      (
        point,
      ): point is ChartPoint & {
        value: number;
      } =>
        isValidNumber(point.value),
    );

  const maximum =
    validPoints.length > 0
      ? Math.max(
          ...validPoints.map(
            point => point.value,
          ),
        )
      : null;

  const chartMaximum =
    getChartMaximum(
      maximum ?? 0,
      metric,
    );

  const peakPoint =
    maximum === null
      ? null
      : validPoints.find(
          point =>
            point.value === maximum,
        ) ?? null;

  /**
   * Week charts fit the available
   * width. Longer periods scroll
   * horizontally.
   */
  const cellWidth =
    Math.max(
      42,
      viewportWidth /
        Math.max(
          1,
          points.length,
        ),
    );

  const barWidth =
    Math.min(
      32,
      cellWidth * 0.62,
    );

  const chartWidth =
    cellWidth * points.length;

  const axisValues = [
    chartMaximum,
    chartMaximum * 0.75,
    chartMaximum * 0.5,
    chartMaximum * 0.25,
    0,
  ];

  /**
   * Keep selected dates visible
   * during horizontal navigation.
   */
  useEffect(() => {
    const offset =
      Math.max(
        0,
        Math.min(
          Math.max(
            0,
            chartWidth -
              viewportWidth,
          ),
          activeIndex * cellWidth -
            viewportWidth / 2 +
            cellWidth / 2,
        ),
      );

    chartScrollRef.current?.scrollTo({
      x: offset,
      animated: false,
    });
  }, [
    activeIndex,
    cellWidth,
    chartWidth,
    viewportWidth,
  ]);

  const selectDate = (
    index: number,
  ): void => {
    const point = points[index];

    if (point) {
      setSelectedDate(point.date);
    }
  };

  const selectedUnavailableReason =
    activePoint === null
      ? 'No daily measurements are available.'
      : !activePoint.hasRecordedSessions
        ? 'No completed sessions were recorded on this date.'
        : data.dataQuality
              .hasOverlappingSessions &&
            metric.id !== 'usage'
          ? 'This measurement is withheld because recorded sessions overlap.'
          : 'Insufficient eligible data for this measurement.';

  const isEventMetric =
    metric.id === 'reopening' ||
    metric.id === 'switching';

  return (
    <View style={s.container}>

      {/* Section heading */}

      <View style={s.sectionHeader}>

        <View style={s.headingContent}>

          <Text style={s.sectionTitle}>
            Behaviour trends
          </Text>

          <Text style={s.sectionSubtitle}>
            Explore how your recorded
            digital behaviour changes
            from day to day.
          </Text>

        </View>

        <View style={s.headingIcon}>
          <TrendIcon name="chart" />
        </View>

      </View>

      <View style={s.chartCard}>

        {/* Measurement selector */}

        <Text style={s.selectorLabel}>
          Select measurement
        </Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={
            s.metricSelector
          }>

          {availableMetrics.map(
            item => {
              const selected =
                item.id === metric.id;

              return (
                <Pressable
                  key={item.id}
                  onPress={() =>
                    setSelectedMetric(
                      item.id,
                    )
                  }
                  accessibilityRole="button"
                  accessibilityState={{
                    selected,
                  }}
                  style={[
                    s.metricChip,

                    selected &&
                      s.metricChipSelected,
                  ]}>

                  <Text
                    style={[
                      s.metricChipText,

                      selected &&
                        s.metricChipTextSelected,
                    ]}>

                    {item.label}

                  </Text>

                </Pressable>
              );
            },
          )}

        </ScrollView>

        {/* Selected day summary */}

        <View style={s.selectedCard}>

          <View style={s.selectedHeader}>

            <TrendIcon
              name="calendar"
              color={ui.paint("#B8DFCA", 'graphic')}
              size={17}
            />

            <Text style={s.selectedDate}>
              {activePoint
                ? formatDate(
                    activePoint.date,
                  )
                : 'No selected date'}
            </Text>

          </View>

          <Text style={s.selectedValue}>
            {formatValue(
              activePoint?.value ??
                null,
              metric,
            )}
          </Text>

          <Text style={s.selectedLabel}>
            {metric.label}
          </Text>

          {activePoint?.value == null && (
            <Text style={s.selectedNotice}>
              {selectedUnavailableReason}
            </Text>
          )}

        </View>

        {/* Interactive bar chart */}

        {points.length > 0 ? (
          <View style={s.chartLayout}>

            {/* Fixed vertical axis */}

            <View style={s.axisColumn}>

              <View style={s.axisPlot}>

                {axisValues.map(
                  (value, index) => (
                    <Text
                      key={index}
                      style={[
                        s.axisLabel,
                        {
                          top:
                            index *
                              CHART_HEIGHT /
                              4 -
                            6,
                        },
                      ]}>

                      {formatValue(
                        value,
                        metric,
                      )}

                    </Text>
                  ),
                )}

              </View>

            </View>

            {/* Scrollable chart area */}

            <View
              style={s.chartViewport}
              onLayout={event => {
                const width =
                  event.nativeEvent
                    .layout.width;

                if (width > 0) {
                  setViewportWidth(
                    width,
                  );
                }
              }}>

              <ScrollView
                ref={chartScrollRef}
                horizontal
                showsHorizontalScrollIndicator={
                  chartWidth >
                  viewportWidth
                }
                nestedScrollEnabled
                contentContainerStyle={
                  s.chartScrollContent
                }>

                <View
                  style={{
                    width: chartWidth,
                  }}>

                  {/* Horizontal grid */}

                  <View
                    pointerEvents="none"
                    style={s.gridOverlay}>

                    {axisValues.map(
                      (_, index) => (
                        <View
                          key={index}
                          style={[
                            s.gridLine,
                            {
                              top:
                                index *
                                CHART_HEIGHT /
                                4,
                            },
                          ]}
                        />
                      ),
                    )}

                  </View>

                  {/* Daily bars */}

                  <View style={s.barRow}>

                    {points.map(
                      (point, index) => {
                        const selected =
                          index ===
                          activeIndex;

                        const unavailable =
                          point.value ===
                          null;

                        const height =
                          unavailable
                            ? 10
                            : Math.min(
                                CHART_HEIGHT,
                                Math.max(
                                  2,
                                  (
                                    point.value! /
                                    chartMaximum
                                  ) *
                                    CHART_HEIGHT,
                                ),
                              );

                        return (
                          <Pressable
                            key={point.date}
                            onPress={() =>
                              selectDate(
                                index,
                              )
                            }
                            accessibilityRole="button"
                            accessibilityState={{
                              selected,
                            }}
                            accessibilityLabel={
                              `${formatDate(point.date)}: ${unavailable ? 'Unavailable' : formatValue(point.value, metric)}`
                            }
                            style={[
                              s.barColumn,
                              {
                                width:
                                  cellWidth,
                              },
                            ]}>

                            <View
                              style={[
                                s.barPlot,

                                selected &&
                                  s.selectedBarPlot,
                              ]}>

                              <View
                                style={[
                                  s.bar,
                                  {
                                    width:
                                      barWidth,
                                    height,
                                  },

                                  unavailable
                                    ? s.missingBar
                                    : selected
                                      ? s.activeBar
                                      : s.normalBar,
                                ]}
                              />

                            </View>

                            <Text
                              numberOfLines={1}
                              style={[
                                s.barDate,

                                selected &&
                                  s.barDateSelected,
                              ]}>

                              {formatDate(
                                point.date,
                                true,
                              )}

                            </Text>

                          </Pressable>
                        );
                      },
                    )}

                  </View>

                </View>

              </ScrollView>

            </View>

          </View>
        ) : (
          <View style={s.emptyChart}>

            <TrendIcon
              name="chart"
              size={30}
            />

            <Text style={s.emptyText}>
              No daily records available.
            </Text>

          </View>
        )}

        {/* Date navigation */}

        {points.length > 0 && (
          <View style={s.dateNavigation}>

            <Pressable
              disabled={activeIndex === 0}
              onPress={() =>
                selectDate(
                  activeIndex - 1,
                )
              }
              accessibilityRole="button"
              accessibilityLabel="Previous date"
              style={[
                s.navigationButton,

                activeIndex === 0 &&
                  s.disabledButton,
              ]}>

              <TrendIcon name="left" />

            </Pressable>

            <Text style={s.navigationLabel}>
              Day {activeIndex + 1}
              {' of '}
              {points.length}
            </Text>

            <Pressable
              disabled={
                activeIndex >=
                points.length - 1
              }
              onPress={() =>
                selectDate(
                  activeIndex + 1,
                )
              }
              accessibilityRole="button"
              accessibilityLabel="Next date"
              style={[
                s.navigationButton,

                activeIndex >=
                  points.length - 1 &&
                  s.disabledButton,
              ]}>

              <TrendIcon name="right" />

            </Pressable>

          </View>
        )}

        {/* Chart legend */}

        <View style={s.legend}>

          <View style={s.legendItem}>

            <View
              style={[
                s.legendSwatch,
                s.normalBar,
              ]}
            />

            <Text style={s.legendText}>
              Recorded
            </Text>

          </View>

          <View style={s.legendItem}>

            <View
              style={[
                s.legendSwatch,
                s.activeBar,
              ]}
            />

            <Text style={s.legendText}>
              Selected
            </Text>

          </View>

          <View style={s.legendItem}>

            <View
              style={[
                s.legendSwatch,
                s.missingBar,
              ]}
            />

            <Text style={s.legendText}>
              Unavailable
            </Text>

          </View>

        </View>

        <Text style={s.description}>
          {metric.description}
        </Text>

      </View>

      {/* Period statistics */}

      <View style={s.summaryRow}>

        <View style={s.summaryCard}>

          <View style={s.summaryIcon}>
            <TrendIcon name="peak" />
          </View>

          <Text style={s.summaryLabel}>
            Highest recorded value
          </Text>

          <Text style={s.summaryValue}>
            {formatValue(
              maximum,
              metric,
            )}
          </Text>

          <Text style={s.summaryDescription}>
            {peakPoint
              ? maximum === 0
                ? 'All available values are zero'
                : formatDate(
                    peakPoint.date,
                    true,
                  )
              : 'No available measurement'}
          </Text>

        </View>

        <View style={s.summaryCard}>

          <View style={s.summaryIcon}>
            <TrendIcon name="calendar" />
          </View>

          <Text style={s.summaryLabel}>
            Available days
          </Text>

          <Text style={s.summaryValue}>
            {validPoints.length}
            {' / '}
            {points.length}
          </Text>

          <Text style={s.summaryDescription}>
            Days with available
            measurements
          </Text>

        </View>

      </View>

      {/* Interpretation information */}

      <View style={s.infoCard}>

        <TrendIcon
          name="info"
          size={19}
        />

        <View style={s.infoContent}>

          <Text style={s.infoTitle}>
            Understanding daily trends
          </Text>

          <Text style={s.infoText}>
            Days without available
            measurements are excluded
            from numerical summaries.
            Missing data is not treated
            as zero activity.
          </Text>

          <Text style={s.infoText}>
            Today's measurements may
            represent an incomplete
            calendar day.
          </Text>

          {isEventMetric && (
            <Text style={s.infoText}>
              Event counts describe
              detected events within
              each calendar day.
              A zero count does not
              establish that sufficient
              eligible transitions
              or returns occurred.
            </Text>
          )}

          {metric.id === 'sessions' && (
            <Text style={s.infoText}>
              Sessions crossing midnight
              may contribute a segment
              to both calendar days.
            </Text>
          )}

          {data.dataQuality
            .hasOverlappingSessions && (
            <Text style={s.infoText}>
              Overlapping records were
              detected. Behavioural
              measurements other than
              recorded active usage
              are withheld in this
              chart.
            </Text>
          )}

        </View>

      </View>

    </View>
  );
}

const sBase = StyleSheet.create({
  container: {
    gap: 14,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 5,
  },

  headingContent: {
    flex: 1,
    gap: 5,
  },

  sectionTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.dark,
  },

  sectionSubtitle: {
    fontSize: 12,
    lineHeight: 19,
    color: COLORS.muted,
  },

  headingIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.light,
    alignItems: 'center',
    justifyContent: 'center',
  },

  chartCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    padding: 15,
    gap: 16,
  },

  selectorLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },

  metricSelector: {
    gap: 8,
    paddingRight: 4,
  },

  metricChip: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.light,
  },

  metricChipSelected: {
    backgroundColor: COLORS.green,
  },

  metricChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.green,
  },

  metricChipTextSelected: {
    color: COLORS.white,
  },

  selectedCard: {
    padding: 17,
    borderRadius: 16,
    backgroundColor: COLORS.dark,
    gap: 8,
  },

  selectedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },

  selectedDate: {
    flex: 1,
    fontSize: 11,
    color: '#B8DFCA',
  },

  selectedValue: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.white,
  },

  selectedLabel: {
    fontSize: 12,
    color: '#B8DFCA',
  },

  selectedNotice: {
    fontSize: 11,
    lineHeight: 18,
    color: '#B8DFCA',
  },

  chartLayout: {
    flexDirection: 'row',
    paddingTop: 10,
    gap: 6,
  },

  axisColumn: {
    width: 56,
  },

  axisPlot: {
    height: CHART_HEIGHT,
    position: 'relative',
  },

  axisLabel: {
    position: 'absolute',
    right: 0,
    fontSize: 9,
    color: COLORS.muted,
  },

  chartViewport: {
    flex: 1,
    minWidth: 0,
  },

  chartScrollContent: {
    paddingBottom: 4,
  },

  gridOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: CHART_HEIGHT,
  },

  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderColor: '#E2EBE4',
  },

  barRow: {
    flexDirection: 'row',
  },

  barColumn: {
    alignItems: 'center',
    gap: 9,
  },

  barPlot: {
    width: '100%',
    height: CHART_HEIGHT,
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },

  selectedBarPlot: {
    backgroundColor:
      'rgba(20, 92, 60, 0.05)',
  },

  bar: {
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
  },

  normalBar: {
    backgroundColor: COLORS.accent,
  },

  activeBar: {
    backgroundColor: COLORS.green,
  },

  missingBar: {
    backgroundColor: COLORS.missing,
    borderWidth: 1,
    borderColor: '#AABCB0',
    borderStyle: 'dashed',
  },

  barDate: {
    fontSize: 9,
    color: COLORS.muted,
  },

  barDateSelected: {
    fontWeight: '700',
    color: COLORS.green,
  },

  dateNavigation: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  navigationButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.light,
    alignItems: 'center',
    justifyContent: 'center',
  },

  disabledButton: {
    opacity: 0.35,
  },

  navigationLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.muted,
  },

  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },

  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },

  legendSwatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },

  legendText: {
    fontSize: 10,
    color: COLORS.muted,
  },

  description: {
    fontSize: 11,
    lineHeight: 18,
    color: COLORS.muted,
  },

  emptyChart: {
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },

  emptyText: {
    fontSize: 12,
    color: COLORS.muted,
  },

  summaryRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
  },

  summaryCard: {
    flex: 1,
    minWidth: 0,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    gap: 9,
  },

  summaryIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.light,
    alignItems: 'center',
    justifyContent: 'center',
  },

  summaryLabel: {
    fontSize: 11,
    lineHeight: 17,
    color: COLORS.muted,
  },

  summaryValue: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.dark,
  },

  summaryDescription: {
    fontSize: 10,
    lineHeight: 16,
    color: COLORS.muted,
  },

  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 15,
    gap: 10,
    borderRadius: 16,
    backgroundColor: COLORS.light,
  },

  infoContent: {
    flex: 1,
    gap: 8,
  },

  infoTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.green,
  },

  infoText: {
    fontSize: 11,
    lineHeight: 18,
    color: COLORS.muted,
  },
});

export default React.memo(
  BehaviourTrendChart,
);
