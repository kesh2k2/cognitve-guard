
import React from 'react';

import {
  View,
  Text,
  StyleSheet,
} from 'react-native';
import {metricLabels} from '../../../components/analytics/metricHelp';

import Svg, {
  Path,
  Circle,
  Rect,
} from 'react-native-svg';

import type {
  BehaviourIntelligenceResult,
} from '../../../services/behaviour/behaviourTypes';
import {useThemedStyles, useUiTheme} from '../../../theme/ThemeProvider';

/**
 * CognitiveGuard
 *
 * Behaviour Intelligence
 * Overview Component.
 *
 * Displays verified numerical
 * measurements from the central
 * intelligence service.
 */

type Props = {
  data: BehaviourIntelligenceResult;
};

type IconName =
  | 'activity'
  | 'clock'
  | 'timer'
  | 'layers'
  | 'calendar'
  | 'warning';

type MetricCardProps = {
  title: string;
  value: string;
  icon: IconName;
  description: string;
};

const GREEN = '#145C3C';
const DARK_GREEN = '#173E35';
const LIGHT_GREEN = '#E8F3EC';
const MUTED_GREEN = '#527064';
const BORDER = '#D5E9DB';
const WHITE = '#FFFFFF';

/**
 * Lightweight SVG icons.
 *
 * No additional icon library
 * is required.
 */
function OverviewIcon({
  name,
  color = GREEN,
  size = 22,
}: {
  name: IconName;
  color?: string;
  size?: number;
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

      {name === 'activity' && (
        <Path
          d="M2 12h5l3-8 4 16 3-8h5"
          {...common}
        />
      )}

      {name === 'clock' && (
        <>
          <Circle
            cx={12}
            cy={12}
            r={9}
            {...common}
          />

          <Path
            d="M12 7v5l3 2"
            {...common}
          />
        </>
      )}

      {name === 'timer' && (
        <>
          <Circle
            cx={12}
            cy={14}
            r={8}
            {...common}
          />

          <Path
            d="M9 2h6M12 2v4M12 10v4l3 2M18 5l2 2"
            {...common}
          />
        </>
      )}

      {name === 'layers' && (
        <>
          <Path
            d="M12 3l9 5-9 5-9-5 9-5z"
            {...common}
          />

          <Path
            d="M3 12l9 5 9-5M3 16l9 5 9-5"
            {...common}
          />
        </>
      )}

      {name === 'calendar' && (
        <>
          <Rect
            x={3}
            y={5}
            width={18}
            height={16}
            rx={3}
            {...common}
          />

          <Path
            d="M7 3v4M17 3v4M3 10h18M8 15l3 3 5-5"
            {...common}
          />
        </>
      )}

      {name === 'warning' && (
        <>
          <Path
            d="M12 3L2 21h20L12 3z"
            {...common}
          />

          <Path
            d="M12 9v5M12 17v.1"
            {...common}
          />
        </>
      )}

    </Svg>
  );
}

/**
 * Format a recorded duration.
 *
 * Preserve seconds for short
 * session measurements.
 */
const formatDuration = (
  durationMs: number,
): string => {
  if (
    !Number.isFinite(durationMs) ||
    durationMs < 0
  ) {
    return 'Unavailable';
  }

  if (durationMs === 0) {
    return '0m';
  }

  if (durationMs < 1000) {
    return '<1s';
  }

  const totalSeconds =
    Math.floor(durationMs / 1000);

  const hours =
    Math.floor(
      totalSeconds / 3600,
    );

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
 * Format numerical measurements.
 */
const formatNumber = (
  value: number,
): string => {
  if (
    !Number.isFinite(value) ||
    value < 0
  ) {
    return 'Unavailable';
  }

  return value.toLocaleString(
    'en-US',
    {
      maximumFractionDigits: 1,
    },
  );
};

/**
 * Format a local calendar date.
 *
 * Avoid UTC conversion of
 * YYYY-MM-DD date strings.
 */
const formatDate = (
  value: string,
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
    {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    },
  );
};

/**
 * Reusable summary metric card.
 */
function MetricCard({
  title,
  value,
  icon,
  description,
}: MetricCardProps) {
  const s = useThemedStyles(sBase);
  return (
    <View
      accessible
      accessibilityLabel={
        `${title}: ${value}. ${description}`
      }
      style={s.metricCard}>

      <View style={s.metricIcon}>
        <OverviewIcon name={icon} />
      </View>

      <Text style={s.metricLabel}>
        {title}
      </Text>

      <Text style={s.metricValue}>
        {value}
      </Text>

      <Text style={s.metricDescription}>
        {description}
      </Text>

    </View>
  );
}

/**
 * Main overview component.
 */
function BehaviourOverview({
  data,
}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const {
    query,
    summary,
    dataQuality,
    continuousUsage,
  } = data;

  const hasRecords =
    dataQuality.hasRecordedSessions;

  const hasOverlap =
    dataQuality.hasOverlappingSessions;

  const isOverall =
    query.scope === 'overall';

  const recordedDays =
    dataQuality.recordedDays;

  const periodDays =
    dataQuality.periodDays;

  /**
   * Recorded-day coverage.
   *
   * This does not represent
   * tracking accuracy.
   */
  const coverage =
    periodDays > 0
      ? Math.max(
          0,
          Math.min(
            100,
            (recordedDays /
              periodDays) *
              100,
          ),
        )
      : 0;

  const coverageWidth:
    `${number}%` =
      `${coverage}%`;

  const dateLabel =
    query.startDate === query.endDate
      ? formatDate(
          query.startDate,
        )
      : `${formatDate(query.startDate)} – ${formatDate(query.endDate)}`;

  const durationValue = (
    value: number,
  ): string =>
    hasRecords
      ? formatDuration(value)
      : '—';

  const numberValue = (
    value: number,
  ): string =>
    hasRecords
      ? formatNumber(value)
      : '—';

  /**
   * Continuous active usage is
   * withheld when its reliability
   * requirements are not satisfied.
   */
  const longestActiveBlock =
    hasRecords &&
    continuousUsage.hasSufficientData &&
    !hasOverlap
      ? formatDuration(
          continuousUsage
            .longestActiveUsageDurationMs,
        )
      : '—';

  return (
    <View style={s.container}>

      {/* Main overview hero */}

      <View style={s.hero}>

        <View style={s.heroHeader}>

          <View style={s.heroHeading}>

            <Text style={s.eyebrow}>
              YOUR DIGITAL BEHAVIOUR
            </Text>

            <Text style={s.heroLabel}>
              {isOverall
                ? 'Total recorded usage'
                : 'Recorded application usage'}
            </Text>

          </View>

          <View style={s.heroIcon}>
            <OverviewIcon
              name="activity"
              color={ui.paint("#B8DFCA", 'graphic')}
              size={25}
            />
          </View>

        </View>

        <Text style={s.heroValue}>
          {durationValue(
            summary.totalDurationMs,
          )}
        </Text>

        <View style={s.dateRow}>

          <OverviewIcon
            name="calendar"
            color={ui.paint("#B8DFCA", 'graphic')}
            size={16}
          />

          <Text style={s.dateText}>
            {dateLabel}
          </Text>

        </View>

        <View style={s.heroDivider} />

        <View style={s.heroMetrics}>

          <View style={s.heroMetric}>

            <Text style={s.heroMetricLabel}>
              Recorded sessions
            </Text>

            <Text style={s.heroMetricValue}>
              {numberValue(
                summary.sessionCount,
              )}
            </Text>

          </View>

          <View style={s.verticalDivider} />

          <View style={s.heroMetric}>

            <Text style={s.heroMetricLabel}>
              {isOverall
                ? 'Applications used'
                : metricLabels.average}
            </Text>

            <Text style={s.heroMetricValue}>
              {isOverall
                ? numberValue(
                    summary.uniqueApplicationCount,
                  )
                : durationValue(
                    summary.averageSessionDurationMs,
                  )}
            </Text>

          </View>

        </View>

        {!hasRecords && (
          <Text style={s.heroNotice}>
            No completed application
            sessions are available for
            this period.
          </Text>
        )}

      </View>

      {/* Data reliability warning */}

      {hasOverlap && (
        <View style={s.warningCard}>

          <OverviewIcon
            name="warning"
            color={ui.paint("#8A5521", 'graphic')}
            size={23}
          />

          <View style={s.warningContent}>

            <Text style={s.warningTitle}>
              Limited data reliability
            </Text>

            <Text style={s.warningText}>
              Some recorded sessions
              overlap. Usage totals may
              include duplicated time.
              Interpret these measurements
              with caution.
            </Text>

          </View>

        </View>
      )}

      {/* Detailed summary measurements */}

      <View style={s.sectionHeader}>

        <Text style={s.sectionTitle}>
          Usage overview
        </Text>

        <Text style={s.sectionSubtitle}>
          Understand your recorded
          application activity.
        </Text>

      </View>

      <View style={s.metricRow}>

        <MetricCard
          title={metricLabels.average}
          value={durationValue(
            summary.averageSessionDurationMs,
          )}
          icon="clock"
          description="Average recorded visit duration"
        />

        <MetricCard
          title="Longest session"
          value={durationValue(
            summary.longestSessionDurationMs,
          )}
          icon="timer"
          description="Longest individual recorded visit"
        />

      </View>

      <View style={s.metricRow}>

        <MetricCard
          title="Longest active block"
          value={longestActiveBlock}
          icon="activity"
          description="Active usage excluding short gaps"
        />

        <MetricCard
          title="App visits per day"
          value={numberValue(
            summary.averageSessionsPerRecordedDay,
          )}
          icon="layers"
          description="Average across days with records"
        />

      </View>

      {/* Recorded activity coverage */}

      <View style={s.coverageCard}>

        <View style={s.coverageHeader}>

          <View style={s.coverageIcon}>
            <OverviewIcon
              name="calendar"
              size={22}
            />
          </View>

          <View style={s.coverageHeading}>

            <Text style={s.coverageTitle}>
              Recorded activity coverage
            </Text>

            <Text style={s.metricDescription}>
              Availability of daily records
            </Text>

          </View>

        </View>

        <View style={s.coverageValues}>

          <Text style={s.coverageValue}>
            {recordedDays} / {periodDays}
            {' days'}
          </Text>

          <Text style={s.coveragePercentage}>
            {formatNumber(coverage)}%
          </Text>

        </View>

        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Recorded activity coverage"
          accessibilityValue={{
            min: 0,
            max: 100,
            now: Math.round(coverage),
          }}
          style={s.coverageTrack}>

          <View
            style={[
              s.coverageFill,
              {
                width: coverageWidth,
              },
            ]}
          />

        </View>

        <Text style={s.coverageDescription}>
          {recordedDays === 0
            ? 'No completed session records are available for the selected period.'
            : recordedDays === periodDays
              ? 'Application sessions were recorded on every day in the selected period.'
              : `Application sessions were recorded on ${recordedDays} of the ${periodDays} selected days.`}
        </Text>

        <View style={s.divider} />

        <Text style={s.coverageNote}>
          Coverage indicates the presence
          of recorded sessions, not
          tracking accuracy or complete
          daily monitoring.
        </Text>

      </View>

    </View>
  );
}

const sBase = StyleSheet.create({
  container: {
    gap: 14,
  },

  hero: {
    padding: 20,
    borderRadius: 24,
    backgroundColor: DARK_GREEN,
    gap: 15,
  },

  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  heroHeading: {
    flex: 1,
    gap: 6,
  },

  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.3,
    color: '#B8DFCA',
  },

  heroLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: WHITE,
  },

  heroIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: '#295448',
    alignItems: 'center',
    justifyContent: 'center',
  },

  heroValue: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -1,
    color: WHITE,
  },

  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },

  dateText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 17,
    color: '#B8DFCA',
  },

  heroDivider: {
    height: 1,
    backgroundColor: '#4E7568',
  },

  heroMetrics: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 15,
  },

  heroMetric: {
    flex: 1,
    gap: 7,
  },

  heroMetricLabel: {
    fontSize: 12,
    color: '#B8DFCA',
  },

  heroMetricValue: {
    fontSize: 23,
    fontWeight: '700',
    color: WHITE,
  },

  verticalDivider: {
    width: 1,
    backgroundColor: '#4E7568',
  },

  heroNotice: {
    fontSize: 12,
    lineHeight: 19,
    color: '#B8DFCA',
  },

  sectionHeader: {
    gap: 5,
    marginTop: 4,
  },

  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: DARK_GREEN,
  },

  sectionSubtitle: {
    fontSize: 12,
    lineHeight: 18,
    color: MUTED_GREEN,
  },

  metricRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
  },

  metricCard: {
    flex: 1,
    minWidth: 0,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: WHITE,
    gap: 9,
  },

  metricIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: LIGHT_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },

  metricLabel: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 18,
    color: MUTED_GREEN,
  },

  metricValue: {
    fontSize: 22,
    fontWeight: '700',
    color: DARK_GREEN,
  },

  metricDescription: {
    fontSize: 10,
    lineHeight: 16,
    color: MUTED_GREEN,
  },

  coverageCard: {
    padding: 17,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: WHITE,
    gap: 14,
  },

  coverageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },

  coverageIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: LIGHT_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },

  coverageHeading: {
    flex: 1,
    gap: 4,
  },

  coverageTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: DARK_GREEN,
  },

  coverageValues: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },

  coverageValue: {
    fontSize: 23,
    fontWeight: '700',
    color: DARK_GREEN,
  },

  coveragePercentage: {
    fontSize: 15,
    fontWeight: '700',
    color: GREEN,
  },

  coverageTrack: {
    height: 10,
    borderRadius: 6,
    backgroundColor: LIGHT_GREEN,
    overflow: 'hidden',
  },

  coverageFill: {
    height: '100%',
    borderRadius: 6,
    backgroundColor: '#4E9C71',
  },

  coverageDescription: {
    fontSize: 12,
    lineHeight: 19,
    color: MUTED_GREEN,
  },

  coverageNote: {
    fontSize: 10,
    lineHeight: 16,
    color: MUTED_GREEN,
  },

  divider: {
    height: 1,
    backgroundColor: BORDER,
  },

  warningCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 15,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F0DFC6',
    backgroundColor: '#FFF7EC',
  },

  warningContent: {
    flex: 1,
    gap: 6,
  },

  warningTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#8A5521',
  },

  warningText: {
    fontSize: 12,
    lineHeight: 19,
    color: '#8A5521',
  },
});

export default React.memo(
  BehaviourOverview,
);
