
import React, {
  useState,
} from 'react';

import {
  View,
  Text,
  StyleSheet,
} from 'react-native';

import Svg, {
  Path,
  Circle,
} from 'react-native-svg';

import BehaviourMetricCard from './BehaviourMetricCard';

import type {
  BehaviourMetricCardProps,
  BehaviourMetricDetail,
} from './BehaviourMetricCard';

import {
  BEHAVIOUR_CONFIG,
  BEHAVIOUR_TIME,
} from '../../../services/behaviour/behaviourConfig';

import type {
  BehaviourIntelligenceResult,
} from '../../../services/behaviour/behaviourTypes';
import {metricLabels} from '../../../components/analytics/metricHelp';
import type {BehaviourPattern} from '../../../navigation/types';
import {useThemedStyles, useUiTheme} from '../../../theme/ThemeProvider';

/**
 * CognitiveGuard
 *
 * Behaviour Patterns Component.
 *
 * Maps verified behavioural
 * measurements into reusable
 * interactive metric cards.
 *
 * No behavioural algorithms
 * are recalculated here.
 */

type Props = {
  data: BehaviourIntelligenceResult;
  featuredPattern?: BehaviourPattern;
};

type PatternId = BehaviourPattern;

type PatternDefinition = Omit<
  BehaviourMetricCardProps,
  'expanded' | 'onToggle'
> & {
  id: PatternId;
};

const COLORS = {
  green: '#145C3C',
  dark: '#173E35',
  light: '#E8F3EC',
  muted: '#527064',
  border: '#D5E9DB',
  white: '#FFFFFF',
};

const UNAVAILABLE = '—';

/**
 * Validate non-negative
 * numerical measurements.
 */
const isValidNumber = (
  value: number | null | undefined,
): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0;

/**
 * Validate percentage values.
 */
const isValidPercentage = (
  value: number | null | undefined,
): value is number =>
  isValidNumber(value) &&
  value <= 100;

/**
 * Format numerical measurements.
 */
const formatNumber = (
  value: number | null | undefined,
): string => {
  if (!isValidNumber(value)) {
    return UNAVAILABLE;
  }

  return value.toLocaleString(
    'en-US',
    {
      maximumFractionDigits: 1,
    },
  );
};

/**
 * Format percentage measurements.
 */
const formatPercentage = (
  value: number | null | undefined,
): string => {
  if (!isValidPercentage(value)) {
    return UNAVAILABLE;
  }

  return `${formatNumber(value)}%`;
};

/**
 * Format usage durations.
 */
const formatDuration = (
  value: number | null | undefined,
): string => {
  if (!isValidNumber(value)) {
    return UNAVAILABLE;
  }

  if (value === 0) {
    return '0s';
  }

  if (value < 1000) {
    return '<1s';
  }

  const totalSeconds =
    Math.floor(value / 1000);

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
 * Format configured thresholds.
 */
const formatThreshold = (
  value: number,
): string => {
  if (
    value >= BEHAVIOUR_TIME.hourMs &&
    value % BEHAVIOUR_TIME.hourMs === 0
  ) {
    const hours =
      value / BEHAVIOUR_TIME.hourMs;

    return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }

  if (
    value >= BEHAVIOUR_TIME.minuteMs &&
    value % BEHAVIOUR_TIME.minuteMs === 0
  ) {
    const minutes =
      value / BEHAVIOUR_TIME.minuteMs;

    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  }

  const seconds =
    value / BEHAVIOUR_TIME.secondMs;

  return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
};

/**
 * Create a display detail.
 */
const createDetail = (
  label: string,
  value: string,
): BehaviourMetricDetail => ({
  label,
  value,
});

/**
 * Format descriptive counts
 * only when relevant data exists.
 */
const formatRecordedCount = (
  value: number,
  available: boolean,
): string =>
  available
    ? formatNumber(value)
    : UNAVAILABLE;

/**
 * Section heading icon.
 */
function BehaviourIcon() {
  const ui = useUiTheme();
  return (
    <Svg
      width={25}
      height={25}
      viewBox="0 0 24 24">

      <Path
        d="M3 12h4l3-8 4 16 3-8h4"
        stroke={ui.paint(COLORS.green, 'graphic')}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

    </Svg>
  );
}

/**
 * Information icon.
 */
function InformationIcon() {
  const ui = useUiTheme();
  return (
    <Svg
      width={19}
      height={19}
      viewBox="0 0 24 24">

      <Circle
        cx={12}
        cy={12}
        r={9}
        stroke={ui.paint(COLORS.green, 'graphic')}
        strokeWidth={1.6}
        fill="none"
      />

      <Path
        d="M12 11v5M12 7v.1"
        stroke={ui.paint(COLORS.green, 'graphic')}
        strokeWidth={1.8}
        strokeLinecap="round"
        fill="none"
      />

    </Svg>
  );
}

/**
 * Map fragmentation measurements.
 */
const createFragmentationPattern = (
  data: BehaviourIntelligenceResult,
): PatternDefinition => {
  const {
    fragmentation,
    dataQuality,
  } = data;

  const config =
    BEHAVIOUR_CONFIG.fragmentation;

  const briefThreshold =
    formatThreshold(
      BEHAVIOUR_CONFIG.session.briefSessionMs,
    );

  const reliable =
    dataQuality.hasRecordedSessions &&
    !dataQuality.hasOverlappingSessions;

  const available =
    reliable &&
    fragmentation.hasSufficientData &&
    isValidPercentage(
      fragmentation.fragmentationIndex,
    );

  const hasEligibleSessions =
    reliable &&
    fragmentation.eligibleSessionCount > 0;

  const unavailableReason =
    dataQuality.hasOverlappingSessions
      ? 'Unavailable because recorded sessions overlap.'
      : !dataQuality.hasRecordedSessions
        ? 'No completed session records are available.'
        : `At least ${config.minimumSessionCount} eligible sessions are required.`;

  return {
    id: 'fragmentation',

    title: metricLabels.short,

    subtitle:
      'Short-session behaviour',

    icon: 'fragmentation',

    value: formatPercentage(
      fragmentation.fragmentationIndex,
    ),

    available,

    unavailableReason,

    progress:
      available
        ? fragmentation.fragmentationIndex
        : null,

    description:
      available
        ? `${formatPercentage(fragmentation.fragmentationIndex)} of eligible app visits lasted ${briefThreshold} or less.`
        : `This is the share of eligible app visits lasting ${briefThreshold} or less.`,

    details: [
      createDetail(
        'Eligible sessions',
        formatRecordedCount(
          fragmentation.eligibleSessionCount,
          reliable,
        ),
      ),

      createDetail(
        'Brief sessions',
        formatRecordedCount(
          fragmentation.briefSessionCount,
          hasEligibleSessions,
        ),
      ),

      createDetail(
        'Regular sessions',
        formatRecordedCount(
          fragmentation.regularSessionCount,
          hasEligibleSessions,
        ),
      ),

      createDetail(
        'Extended sessions',
        formatRecordedCount(
          fragmentation.extendedSessionCount,
          hasEligibleSessions,
        ),
      ),

      createDetail(
        'Long sessions',
        formatRecordedCount(
          fragmentation.longSessionCount,
          hasEligibleSessions,
        ),
      ),

      createDetail(
        'Sessions per usage hour',
        reliable
          ? formatNumber(
              fragmentation.sessionsPerUsageHour,
            )
          : UNAVAILABLE,
      ),

      createDetail(
        'Average eligible session',
        hasEligibleSessions
          ? formatDuration(
              fragmentation.averageSessionDurationMs,
            )
          : UNAVAILABLE,
      ),

      createDetail(
        'Median eligible session',
        hasEligibleSessions
          ? formatDuration(
              fragmentation.medianSessionDurationMs,
            )
          : UNAVAILABLE,
      ),
    ],

    explanation:
      'Short visits show how long apps were open. They give no information about your attention or concentration.',
  };
};

/**
 * Map rapid reopening measurements.
 */
const createReopeningPattern = (
  data: BehaviourIntelligenceResult,
): PatternDefinition => {
  const {
    rapidReopening,
    dataQuality,
  } = data;

  const config =
    BEHAVIOUR_CONFIG.reopening;

  const threshold =
    formatThreshold(
      config.rapidReturnThresholdMs,
    );

  const reliable =
    dataQuality.hasRecordedSessions &&
    !dataQuality.hasOverlappingSessions;

  const hasEligibleReturns =
    reliable &&
    rapidReopening.eligibleReturnCount > 0;

  const available =
    reliable &&
    rapidReopening.hasSufficientData &&
    isValidPercentage(
      rapidReopening.rapidReturnPercentage,
    );

  const unavailableReason =
    dataQuality.hasOverlappingSessions
      ? 'Unavailable because recorded sessions overlap.'
      : !dataQuality.hasRecordedSessions
        ? 'No completed session records are available.'
        : `At least ${config.minimumEligibleReturns} eligible returns are required.`;

  return {
    id: 'reopening',

    title: metricLabels.reopens,

    subtitle:
      'Returning to the same app',

    icon: 'reopening',

    value: formatPercentage(
      rapidReopening.rapidReturnPercentage,
    ),

    available,

    unavailableReason,

    progress:
      available
        ? rapidReopening.rapidReturnPercentage
        : null,

    description:
      available
        ? `${formatPercentage(rapidReopening.rapidReturnPercentage)} of eligible returns to the same application occurred within ${threshold}.`
        : `A quick reopen is a return to the same app within ${threshold}.`,

    details: [
      createDetail(
        'Eligible returns',
        formatRecordedCount(
          rapidReopening.eligibleReturnCount,
          reliable,
        ),
      ),

      createDetail(
        metricLabels.reopens,
        formatRecordedCount(
          rapidReopening.rapidReturnCount,
          hasEligibleReturns,
        ),
      ),

      createDetail(
        'Average return gap',
        reliable
          ? formatDuration(
              rapidReopening.averageReturnGapMs,
            )
          : UNAVAILABLE,
      ),

      createDetail(
        'Shortest return gap',
        reliable
          ? formatDuration(
              rapidReopening.shortestReturnGapMs,
            )
          : UNAVAILABLE,
      ),

      createDetail(
        'Time window for a quick reopen',
        threshold,
      ),
    ],

    explanation:
      'You can use other apps between two visits to the same app. The measurement counts how soon you came back.',
  };
};

/**
 * Map repeated checking measurements.
 *
 * Repeated checking is a subset
 * of rapid reopening behaviour.
 */
const createCheckingPattern = (
  data: BehaviourIntelligenceResult,
): PatternDefinition => {
  const {
    rapidReopening,
    dataQuality,
  } = data;

  const config =
    BEHAVIOUR_CONFIG.reopening;

  const gapThreshold =
    formatThreshold(
      config.repeatedCheckGapMs,
    );

  const sessionThreshold =
    formatThreshold(
      config.repeatedCheckSessionMs,
    );

  const reliable =
    dataQuality.hasRecordedSessions &&
    !dataQuality.hasOverlappingSessions;

  const available =
    reliable &&
    rapidReopening.eligibleReturnCount > 0 &&
    isValidNumber(
      rapidReopening.repeatedCheckCount,
    );

  const unavailableReason =
    dataQuality.hasOverlappingSessions
      ? 'Unavailable because recorded sessions overlap.'
      : !dataQuality.hasRecordedSessions
        ? 'No completed session records are available.'
        : 'No eligible application return events are available.';

  return {
    id: 'checking',

    title: metricLabels.checking,

    subtitle:
      'Quick returns and brief visits',

    icon: 'checking',

    value: formatNumber(
      rapidReopening.repeatedCheckCount,
    ),

    available,

    unavailableReason,

    description:
      available
        ? `${formatNumber(rapidReopening.repeatedCheckCount)} recorded returns matched the repeated checking criteria.`
        : 'Repeated checking identifies quick returns followed by brief application sessions.',

    details: [
      createDetail(
        'Repeated checks',
        formatRecordedCount(
          rapidReopening.repeatedCheckCount,
          available,
        ),
      ),

      createDetail(
        'Eligible returns',
        formatRecordedCount(
          rapidReopening.eligibleReturnCount,
          reliable,
        ),
      ),

      createDetail(
        'Maximum return gap',
        gapThreshold,
      ),

      createDetail(
        'Maximum visit duration',
        sessionThreshold,
      ),
    ],

    explanation:
      `A repeated check is a return within ${gapThreshold}, followed by a session lasting ${sessionThreshold} or less. This is a descriptive pattern, not evidence of addiction or compulsive behaviour.`,
  };
};

/**
 * Map application switching.
 *
 * This measurement is only
 * applicable to overall usage.
 */
const createSwitchingPattern = (
  data: BehaviourIntelligenceResult,
): PatternDefinition | null => {
  const {
    query,
    appSwitching,
    dataQuality,
  } = data;

  if (
    query.scope !== 'overall' ||
    appSwitching === null
  ) {
    return null;
  }

  const config =
    BEHAVIOUR_CONFIG.appSwitching;

  const transitionThreshold =
    formatThreshold(
      config.maximumTransitionGapMs,
    );

  const rapidThreshold =
    formatThreshold(
      config.rapidSwitchThresholdMs,
    );

  const reliable =
    dataQuality.hasRecordedSessions &&
    !dataQuality.hasOverlappingSessions;

  const available =
    reliable &&
    appSwitching.eligibleTransitionCount > 0 &&
    isValidNumber(
      appSwitching.totalSwitchCount,
    );

  const rateAvailable =
    available &&
    appSwitching.hasSufficientData &&
    isValidNumber(
      appSwitching.switchesPerUsageHour,
    );

  const unavailableReason =
    dataQuality.hasOverlappingSessions
      ? 'Unavailable because recorded sessions overlap.'
      : !dataQuality.hasRecordedSessions
        ? 'No completed session records are available.'
        : 'No eligible consecutive session transitions are available.';

  const details: BehaviourMetricDetail[] = [
    createDetail(
      'Eligible transitions',
      formatRecordedCount(
        appSwitching.eligibleTransitionCount,
        reliable,
      ),
    ),

    createDetail(
      'Application switches',
      formatRecordedCount(
        appSwitching.totalSwitchCount,
        available,
      ),
    ),

    createDetail(
      'Rapid switches',
      formatRecordedCount(
        appSwitching.rapidSwitchCount,
        available,
      ),
    ),

    createDetail(
      'Switches per usage hour',
      rateAvailable
        ? formatNumber(
            appSwitching.switchesPerUsageHour,
          )
        : UNAVAILABLE,
    ),

    createDetail(
      'Average switch gap',
      reliable
        ? formatDuration(
            appSwitching.averageSwitchGapMs,
          )
        : UNAVAILABLE,
    ),

    createDetail(
      'Applications in eligible transitions',
      formatRecordedCount(
        appSwitching.uniqueApplicationCount,
        available,
      ),
    ),

    createDetail(
      'Maximum transition gap',
      transitionThreshold,
    ),

    createDetail(
      'Rapid switch threshold',
      rapidThreshold,
    ),
  ];

  /**
   * Do not expose raw package names
   * as user-facing application names.
   *
   * Frequent switch pairs will be
   * displayed when application
   * metadata mapping is integrated.
   */

  return {
    id: 'switching',

    title: metricLabels.switching,

    subtitle:
      'Transitions between applications',

    icon: 'switching',

    value: formatNumber(
      appSwitching.totalSwitchCount,
    ),

    available,

    unavailableReason,

    description:
      available
        ? `${formatNumber(appSwitching.totalSwitchCount)} switches between different applications were recorded within eligible transitions.`
        : 'Application switching measures eligible transitions between different applications.',

    details,

    explanation:
      `Consecutive sessions are eligible when their gap is within ${transitionThreshold}. At least ${config.minimumEligibleTransitions} eligible transitions are required for the hourly switching rate. Switching may be necessary for productive activities.`,
  };
};

/**
 * Map continuous usage measurements.
 */
const createContinuousPattern = (
  data: BehaviourIntelligenceResult,
): PatternDefinition => {
  const {
    continuousUsage,
    dataQuality,
    query,
  } = data;

  const config =
    BEHAVIOUR_CONFIG.continuousUsage;

  const gapThreshold =
    formatThreshold(
      config.maximumSessionGapMs,
    );

  const extendedThreshold =
    formatThreshold(
      config.extendedUsageThresholdMs,
    );

  const reliable =
    dataQuality.hasRecordedSessions &&
    !dataQuality.hasOverlappingSessions;

  const available =
    reliable &&
    continuousUsage.hasSufficientData &&
    isValidNumber(
      continuousUsage.longestActiveUsageDurationMs,
    );

  const unavailableReason =
    dataQuality.hasOverlappingSessions
      ? 'Unavailable because recorded sessions overlap.'
      : !dataQuality.hasRecordedSessions
        ? 'No completed session records are available.'
        : 'Insufficient reliable session data.';

  return {
    id: 'continuous',

    title: 'Continuous Usage Patterns',

    subtitle:
      'Extended active usage blocks',

    icon: 'continuous',

    value: formatDuration(
      continuousUsage.longestActiveUsageDurationMs,
    ),

    available,

    unavailableReason,

    description:
      available
        ? query.scope === 'overall'
          ? 'Your longest recorded active usage block across applications, excluding short gaps.'
          : 'Your longest recorded active usage block for this application, excluding short gaps.'
        : 'Continuous usage groups closely connected application sessions into usage blocks.',

    details: [
      createDetail(
        'Total usage blocks',
        formatRecordedCount(
          continuousUsage.totalBlockCount,
          available,
        ),
      ),

      createDetail(
        'Extended usage blocks',
        formatRecordedCount(
          continuousUsage.extendedBlockCount,
          available,
        ),
      ),

      createDetail(
        'Longest active block',
        available
          ? formatDuration(
              continuousUsage.longestActiveUsageDurationMs,
            )
          : UNAVAILABLE,
      ),

      createDetail(
        'Longest elapsed block',
        available
          ? formatDuration(
              continuousUsage.longestBlockDurationMs,
            )
          : UNAVAILABLE,
      ),

      createDetail(
        'Average elapsed block',
        available
          ? formatDuration(
              continuousUsage.averageBlockDurationMs,
            )
          : UNAVAILABLE,
      ),

      createDetail(
        'Extended active usage',
        available
          ? formatDuration(
              continuousUsage.totalExtendedUsageDurationMs,
            )
          : UNAVAILABLE,
      ),

      createDetail(
        'Maximum connecting gap',
        gapThreshold,
      ),

      createDetail(
        'Extended usage threshold',
        extendedThreshold,
      ),
    ],

    explanation:
      `Sessions separated by gaps of up to ${gapThreshold} are grouped into blocks. Gap time is excluded from active usage. Blocks with at least ${extendedThreshold} of active usage are classified as extended.`,
  };
};

/**
 * Main Behaviour Patterns Component.
 */
function BehaviourPatterns({
  data,
  featuredPattern,
}: Props) {
  const s = useThemedStyles(sBase);
  /**
   * Only one metric card is
   * expanded at a time.
   */
  const [
    expandedPattern,
    setExpandedPattern,
  ] = useState<PatternId | null>(
    featuredPattern ?? null,
  );

  const switchingPattern =
    createSwitchingPattern(data);

  const patterns: PatternDefinition[] = [
    createFragmentationPattern(data),

    createReopeningPattern(data),

    createCheckingPattern(data),

    ...(switchingPattern
      ? [switchingPattern]
      : []),

    createContinuousPattern(data),
  ];
  const featured = patterns.find(pattern => pattern.id === featuredPattern);
  const ordered = featured ? [featured, ...patterns.filter(pattern => pattern !== featured)] : patterns;

  /**
   * Preserve the selected card
   * during automatic refresh.
   */
  const togglePattern = (
    id: PatternId,
  ): void => {
    setExpandedPattern(previous =>
      previous === id
        ? null
        : id,
    );
  };

  return (
    <View style={s.container}>

      {/* Section heading */}

      <View style={s.sectionHeader}>

        <View style={s.headingContent}>

          <Text style={s.sectionTitle}>
            Behaviour patterns
          </Text>

          <Text style={s.sectionSubtitle}>
            Explore how you interact
            with your applications.
          </Text>

        </View>

        <View style={s.headingIcon}>
          <BehaviourIcon />
        </View>

      </View>

      <Text style={s.instruction}>
        Tap any measurement to explore
        its details and meaning.
      </Text>

      {/* Dynamic metric cards */}

      {ordered.map(
        ({
          id,
          ...pattern
        }) => (
          <BehaviourMetricCard
            key={id}
            {...pattern}
            expanded={
              expandedPattern === id
            }
            onToggle={() =>
              togglePattern(id)
            }
          />
        ),
      )}

      {/* Application scope information */}

      {data.query.scope ===
        'application' && (
        <View style={s.infoCard}>

          <InformationIcon />

          <Text style={s.infoText}>
            Application switching is
            available in overall usage
            analysis because it requires
            activity across multiple
            applications.
          </Text>

        </View>
      )}

      {/* Eligibility explanation */}

      <View style={s.methodologyCard}>

        <InformationIcon />

        <View style={s.methodologyContent}>

          <Text style={s.methodologyTitle}>
            Understanding these measurements
          </Text>

          <Text style={s.infoText}>
            Visit-based measurements use
            eligible completed sessions.
            Sessions clipped by the selected
            date boundaries are excluded
            from visit-based calculations.
          </Text>

          <Text style={s.infoText}>
            Unavailable values indicate
            insufficient or unreliable
            records. They do not indicate
            zero activity.
          </Text>

          <Text style={s.infoText}>
            These patterns support digital
            wellbeing awareness and are
            not clinical or psychological
            assessments.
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

  instruction: {
    fontSize: 11,
    lineHeight: 18,
    color: COLORS.muted,
  },

  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: 15,
    backgroundColor: COLORS.light,
  },

  infoText: {
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 19,
    color: COLORS.muted,
  },

  methodologyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    padding: 15,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },

  methodologyContent: {
    flex: 1,
    gap: 9,
  },

  methodologyTitle: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 19,
    color: COLORS.dark,
  },
});

export default React.memo(
  BehaviourPatterns,
);
