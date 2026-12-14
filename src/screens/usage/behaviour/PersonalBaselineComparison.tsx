
import React, {
  useState,
} from 'react';

import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';

import Svg, {
  Path,
  Circle,
} from 'react-native-svg';
import MetricInfo from '../../../components/analytics/MetricInfo';
import {metricLabels} from '../../../components/analytics/metricHelp';

import {
  BEHAVIOUR_CONFIG,
} from '../../../services/behaviour/behaviourConfig';

import type {
  BehaviourIntelligenceResult,
  BehaviourComparison,
} from '../../../services/behaviour/behaviourTypes';
import {useThemedStyles, useUiTheme} from '../../../theme/ThemeProvider';

/**
 * CognitiveGuard
 *
 * Personal Baseline Comparison UI.
 *
 * Presents existing personal baseline
 * measurements and comparison results.
 *
 * No behavioural algorithms are
 * recalculated in this component.
 */

type Props = {
  data: BehaviourIntelligenceResult;
};

type MetricUnit =
  | 'duration'
  | 'count'
  | 'percentage';

type MetricDefinition = {
  id: string;
  label: string;
  unit: MetricUnit;
  description: string;
};

const COLORS = {
  green: '#145C3C',
  dark: '#173E35',
  light: '#E8F3EC',
  muted: '#527064',
  border: '#D5E9DB',
  accent: '#91C6A5',
  white: '#FFFFFF',
};

const CONFIG =
  BEHAVIOUR_CONFIG.baseline;

const METRICS: readonly MetricDefinition[] = [
  {
    id: 'averageDailyUsageMs',
    label: 'Daily usage',
    unit: 'duration',
    description:
      'Average recorded active usage per eligible calendar day.',
  },
  {
    id: 'averageDailySessions',
    label: 'App visits per day',
    unit: 'count',
    description:
      'Average recorded app visits per usable day.',
  },
  {
    id: 'averageFragmentationIndex',
    label: metricLabels.short,
    unit: 'percentage',
    description:
      'Average share of brief visits on days with enough visit records.',
  },
  {
    id: 'averageDailyRapidReturns',
    label: metricLabels.reopens,
    unit: 'count',
    description:
      'Average detected rapid return events per eligible calendar day.',
  },
  {
    id: 'averageDailyAppSwitches',
    label: metricLabels.switching,
    unit: 'count',
    description:
      'Average detected application switches per eligible calendar day.',
  },
  {
    id: 'averageLongestContinuousUsageMs',
    label: metricLabels.stretch,
    unit: 'duration',
    description:
      'Average daily longest active usage block.',
  },
];

const isValidNumber = (
  value: number | null | undefined,
): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0;

const formatNumber = (
  value: number,
): string =>
  value.toLocaleString('en-US', {
    maximumFractionDigits: 1,
  });

const formatDuration = (
  value: number,
): string => {
  if (value === 0) {
    return '0s';
  }

  if (value < 1000) {
    return '<1s';
  }

  const seconds =
    Math.floor(value / 1000);

  const hours =
    Math.floor(seconds / 3600);

  const minutes =
    Math.floor(
      (seconds % 3600) / 60,
    );

  const remainingSeconds =
    seconds % 60;

  if (hours > 0) {
    return minutes > 0
      ? `${hours}h ${minutes}m`
      : `${hours}h`;
  }

  if (minutes > 0) {
    return remainingSeconds > 0
      ? `${minutes}m ${remainingSeconds}s`
      : `${minutes}m`;
  }

  return `${remainingSeconds}s`;
};

const formatValue = (
  value: number | null | undefined,
  unit: MetricUnit,
): string => {
  if (!isValidNumber(value)) {
    return '—';
  }

  if (
    unit === 'percentage' &&
    value > 100
  ) {
    return '—';
  }

  if (unit === 'duration') {
    return formatDuration(value);
  }

  if (unit === 'percentage') {
    return `${formatNumber(value)}%`;
  }

  return formatNumber(value);
};

const formatSignedValue = (
  value: number | null | undefined,
  unit: MetricUnit,
): string => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return '—';
  }

  const sign =
    value > 0
      ? '+'
      : value < 0
        ? '−'
        : '';

  const magnitude =
    Math.abs(value);

  if (unit === 'percentage') {
    return `${sign}${formatNumber(magnitude)} pp`;
  }

  return `${sign}${formatValue(magnitude, unit)}`;
};

const formatRelativeChange = (
  value: number | null | undefined,
): string => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return '—';
  }

  return `${value > 0 ? '+' : ''}${formatNumber(value)}%`;
};

const formatDate = (
  value: string,
): string => {
  const [year, month, day] =
    value.split('-').map(Number);

  const date =
    new Date(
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
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    },
  );
};

const formatLocalDate = (
  date: Date,
): string => {
  const year =
    date.getFullYear();

  const month =
    String(
      date.getMonth() + 1,
    ).padStart(2, '0');

  const day =
    String(
      date.getDate(),
    ).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

/**
 * Icons reuse the existing
 * react-native-svg dependency.
 */
function BaselineIcon({
  name,
  size = 22,
  color = COLORS.green,
}: {
  name:
    | 'chart'
    | 'calendar'
    | 'up'
    | 'down'
    | 'stable'
    | 'info'
    | 'shield';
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
          d="M3 3v18h18M7 16v-5M12 16V6M17 16V9"
          {...common}
        />
      )}

      {name === 'calendar' && (
        <Path
          d="M4 5h16v16H4zM8 3v4M16 3v4M4 10h16"
          {...common}
        />
      )}

      {name === 'up' && (
        <Path
          d="M3 17l6-6 4 4 8-10M15 5h6v6"
          {...common}
        />
      )}

      {name === 'down' && (
        <Path
          d="M3 7l6 6 4-4 8 10M15 19h6v-6"
          {...common}
        />
      )}

      {name === 'stable' && (
        <Path
          d="M4 12h16"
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

      {name === 'shield' && (
        <Path
          d="M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-5"
          {...common}
        />
      )}

    </Svg>
  );
}

/**
 * Determine the user-facing
 * interpretation of an existing
 * comparison result.
 */
const getDirectionLabel = (
  comparison: BehaviourComparison | null,
): string => {
  switch (comparison?.direction) {
    case 'increased':
      return 'Increased';

    case 'decreased':
      return 'Decreased';

    case 'stable':
      return 'Within variation threshold';

    default:
      return 'Comparison unavailable';
  }
};

/**
 * Reusable comparison bar.
 */
function ComparisonBar({
  label,
  value,
  maximum,
  unit,
  historical,
}: {
  label: string;
  value: number | null;
  maximum: number;
  unit: MetricUnit;
  historical: boolean;
}) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const available =
    isValidNumber(value) &&
    (
      unit !== 'percentage' ||
      value <= 100
    );

  const percentage =
    available && maximum > 0
      ? Math.min(
          100,
          value / maximum * 100,
        )
      : 0;

  const width: `${number}%` =
    `${percentage}%`;

  return (
    <View
      accessible
      accessibilityLabel={
        `${label}: ${formatValue(value, unit)}`
      }
      style={s.barContainer}>

      <View style={s.barHeader}>

        <Text style={s.barLabel}>
          {label}
        </Text>

        <Text style={s.barValue}>
          {formatValue(value, unit)}
        </Text>

      </View>

      {available ? (
        <View style={s.barTrack}>

          <View
            style={[
              s.barFill,
              {
                width,
                backgroundColor:
                  ui.paint(historical
                    ? COLORS.accent
                    : COLORS.green, 'surface'),
              },
            ]}
          />

        </View>
      ) : (
        <View style={s.missingTrack} />
      )}

    </View>
  );
}

/**
 * Main personal baseline component.
 */
function PersonalBaselineComparison({
  data,
}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const [
    selectedMetric,
    setSelectedMetric,
  ] = useState(
    'averageDailyUsageMs',
  );

  const baseline =
    data.personalBaseline;

  const availableMetrics =
    METRICS.filter(
      metric =>
        data.query.scope === 'overall' ||
        metric.id !==
          'averageDailyAppSwitches',
    );

  const metric =
    availableMetrics.find(
      item =>
        item.id === selectedMetric,
    ) ?? availableMetrics[0];

  const comparison =
    data.comparisons.find(
      item =>
        item.metric === metric.id,
    ) ?? null;

  const baselineAvailable =
    baseline !== null &&
    baseline.hasSufficientData &&
    baseline.endDate <
      data.query.startDate;

  const historicalCandidate =
    baselineAvailable && baseline
      ? baseline[
          metric.id as
            keyof typeof baseline
        ]
      : null;

  const historicalValue =
    typeof historicalCandidate ===
      'number' &&
    isValidNumber(historicalCandidate) &&
    (
      metric.unit !== 'percentage' ||
      historicalCandidate <= 100
    )
      ? historicalCandidate
      : null;

  const currentCandidate =
    comparison?.currentValue ?? null;

  const currentValue =
    isValidNumber(currentCandidate) &&
    (
      metric.unit !== 'percentage' ||
      currentCandidate <= 100
    )
      ? currentCandidate
      : null;

  const comparisonAvailable =
    baselineAvailable &&
    comparison !== null &&
    comparison.direction !==
      'insufficient-data' &&
    historicalValue !== null &&
    currentValue !== null &&
    comparison.baselineValue ===
      historicalValue;

  const today =
    formatLocalDate(
      new Date(data.generatedAt),
    );

  const todayOnly =
    data.query.startDate === today &&
    data.query.endDate === today;

  const recordedDays =
    baseline?.recordedDays ?? 0;

  const periodDays =
    baseline?.periodDays ??
    CONFIG.historyDays;

  const coverage =
    periodDays > 0
      ? Math.min(
          100,
          Math.max(
            0,
            recordedDays /
              periodDays * 100,
          ),
        )
      : 0;

  const coverageWidth:
    `${number}%` =
      `${coverage}%`;

  const chartMaximum =
    metric.unit === 'percentage'
      ? 100
      : Math.max(
          1,
          historicalValue ?? 0,
          currentValue ?? 0,
        );

  const directionIcon =
    comparisonAvailable
      ? comparison?.direction ===
        'increased'
        ? 'up'
        : comparison?.direction ===
          'decreased'
          ? 'down'
          : 'stable'
      : 'info';

  const unavailableReason =
    todayOnly
      ? 'Choose Week or Month to compare earlier completed days with your usual usage.'
      : !baselineAvailable
        ? `At least ${CONFIG.minimumRecordedDays} reliable historical days are required.`
        : historicalValue === null
          ? 'Insufficient historical measurements for this selected metric.'
          : currentValue === null
            ? 'No sufficient reliable completed-day measurements are available for this metric.'
            : 'A reliable comparison is unavailable for the selected measurement.';

  const relativeChangeAvailable =
    comparisonAvailable &&
    comparison?.percentageChange !==
      null &&
    typeof comparison?.percentageChange ===
      'number' &&
    Number.isFinite(
      comparison.percentageChange,
    );

  return (
    <View style={s.container}>

      {/* Section heading */}

      <View style={s.sectionHeader}>

        <View style={s.headingContent}>

          <Text style={s.sectionTitle}>
            {metricLabels.usual}
          </Text>

          <Text style={s.sectionSubtitle}>
            Understand changes in your
            own recorded digital behaviour.
          </Text>

        </View>

        <View style={s.headingIcon}>
          <MetricInfo metric="usual" />
        </View>

      </View>

      {/* Historical baseline summary */}

      <View style={s.baselineCard}>

        <View style={s.baselineHeader}>

          <BaselineIcon
            name="calendar"
            color={ui.paint("#B8DFCA", 'graphic')}
            size={20}
          />

          <Text style={s.baselineLabel}>
            Your earlier daily averages
          </Text>

        </View>

        <Text style={s.baselineValue}>
          {recordedDays}
          {' / '}
          {periodDays}
          {' days'}
        </Text>

        <Text style={s.baselineDescription}>
          Historical days with
          recorded sessions
        </Text>

        <View style={s.coverageTrack}>

          <View
            style={[
              s.coverageFill,
              {
                width: coverageWidth,
              },
            ]}
          />

        </View>

        {baseline !== null && (
          <Text style={s.baselineDate}>
            {formatDate(
              baseline.startDate,
            )}
            {' – '}
            {formatDate(
              baseline.endDate,
            )}
          </Text>
        )}

        <View style={s.baselineDivider} />

        <Text style={s.baselineStatus}>
          {baselineAvailable
            ? 'Earlier average available'
            : 'More recorded days are needed'}
        </Text>

        <Text style={s.baselineDescription}>
          At least {CONFIG.minimumRecordedDays}
          {' reliable historical days are required. Individual measurements may require additional eligible data.'}
        </Text>

      </View>

      {/* Comparison card */}

      <View style={s.comparisonCard}>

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
                      s.selectedChip,
                  ]}>

                  <Text
                    style={[
                      s.chipText,
                      selected &&
                        s.selectedChipText,
                    ]}>

                    {item.label}

                  </Text>

                </Pressable>
              );
            },
          )}

        </ScrollView>

        <View style={s.changeHeader}>

          <View style={s.changeContent}>

            <Text style={s.changeLabel}>
              Relative change
            </Text>

            <Text style={s.changeValue}>
              {relativeChangeAvailable
                ? formatRelativeChange(
                    comparison?.percentageChange,
                  )
                : '—'}
            </Text>

            <Text style={s.directionLabel}>
              {getDirectionLabel(
                comparisonAvailable
                  ? comparison
                  : null,
              )}
            </Text>

          </View>

          <View style={s.directionIcon}>

            <BaselineIcon
              name={directionIcon}
              size={28}
            />

          </View>

        </View>

        {/* Comparison visualization */}

        <ComparisonBar
          label="Historical daily average"
          value={historicalValue}
          maximum={chartMaximum}
          unit={metric.unit}
          historical
        />

        <ComparisonBar
          label="Current daily average"
          value={currentValue}
          maximum={chartMaximum}
          unit={metric.unit}
          historical={false}
        />

        <View style={s.divider} />

        <View style={s.detailRow}>

          <Text style={s.detailLabel}>
            Absolute change
          </Text>

          <Text style={s.detailValue}>
            {comparisonAvailable
              ? formatSignedValue(
                  comparison?.absoluteChange,
                  metric.unit,
                )
              : '—'}
          </Text>

        </View>

        <View style={s.detailRow}>

          <Text style={s.detailLabel}>
            Relative change threshold
          </Text>

          <Text style={s.detailValue}>
            ±{CONFIG.significantChangePercentage}%
          </Text>

        </View>

        <Text style={s.metricDescription}>
          {metric.description}
        </Text>

        {!comparisonAvailable && (
          <View style={s.noticeCard}>

            <BaselineIcon
              name="info"
              size={18}
            />

            <Text style={s.noticeText}>
              {unavailableReason}
            </Text>

          </View>
        )}

        {comparisonAvailable &&
          historicalValue === 0 && (
            <View style={s.noticeCard}>

              <BaselineIcon
                name="info"
                size={18}
              />

              <Text style={s.noticeText}>
                Relative percentage
                change is undefined
                when the historical
                average is zero.
                Absolute change remains
                available.
              </Text>

            </View>
          )}

      </View>

      {/* Interpretation and privacy */}

      <View style={s.infoCard}>

        <BaselineIcon
          name="shield"
          size={21}
        />

        <View style={s.infoContent}>

          <Text style={s.infoTitle}>
            Compared with your earlier activity
          </Text>

          <Text style={s.infoText}>
            This comparison uses your own earlier records.
          </Text>

          <Text style={s.infoText}>
            Today's incomplete calendar
            day, missing records and
            unreliable days are excluded
            from daily baseline comparisons.
          </Text>

          <Text style={s.infoText}>
            An increase or decrease
            does not automatically
            indicate better or worse
            wellbeing.
          </Text>

          <Text style={s.infoText}>
            The configured variation
            threshold is an application
            rule, not a clinically
            validated assessment.
          </Text>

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

  baselineCard: {
    padding: 18,
    borderRadius: 20,
    backgroundColor: COLORS.dark,
    gap: 12,
  },

  baselineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },

  baselineLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#B8DFCA',
  },

  baselineValue: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.white,
  },

  baselineDescription: {
    fontSize: 11,
    lineHeight: 18,
    color: '#B8DFCA',
  },

  coverageTrack: {
    height: 7,
    borderRadius: 5,
    backgroundColor: '#426458',
    overflow: 'hidden',
  },

  coverageFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: '#B8DFCA',
  },

  baselineDate: {
    fontSize: 11,
    lineHeight: 18,
    color: '#B8DFCA',
  },

  baselineDivider: {
    height: 1,
    backgroundColor: '#426458',
  },

  baselineStatus: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.white,
  },

  comparisonCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    gap: 17,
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

  selectedChip: {
    backgroundColor: COLORS.green,
  },

  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.green,
  },

  selectedChipText: {
    color: COLORS.white,
  },

  changeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  changeContent: {
    flex: 1,
    gap: 6,
  },

  changeLabel: {
    fontSize: 12,
    color: COLORS.muted,
  },

  changeValue: {
    fontSize: 34,
    fontWeight: '800',
    color: COLORS.dark,
  },

  directionLabel: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    color: COLORS.green,
  },

  directionIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    backgroundColor: COLORS.light,
    alignItems: 'center',
    justifyContent: 'center',
  },

  barContainer: {
    gap: 9,
  },

  barHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },

  barLabel: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.muted,
  },

  barValue: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.dark,
  },

  barTrack: {
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.light,
    overflow: 'hidden',
  },

  barFill: {
    height: '100%',
    borderRadius: 6,
  },

  missingTrack: {
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#AABCB0',
    backgroundColor: '#F3F6F4',
  },

  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },

  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },

  detailLabel: {
    flex: 1,
    fontSize: 12,
    color: COLORS.muted,
  },

  detailValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.dark,
  },

  metricDescription: {
    fontSize: 11,
    lineHeight: 19,
    color: COLORS.muted,
  },

  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    padding: 13,
    borderRadius: 12,
    backgroundColor: COLORS.light,
  },

  noticeText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 18,
    color: COLORS.green,
  },

  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    padding: 15,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },

  infoContent: {
    flex: 1,
    gap: 9,
  },

  infoTitle: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 19,
    color: COLORS.dark,
  },

  infoText: {
    fontSize: 11,
    lineHeight: 19,
    color: COLORS.muted,
  },
});

export default React.memo(
  PersonalBaselineComparison,
);
