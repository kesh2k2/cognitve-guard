
import React, {
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  View,
  Text,
  Image,
  ScrollView,
  Pressable,
  RefreshControl,
  ActivityIndicator,
  AppState,
  StyleSheet,
} from 'react-native';

import {
  SafeAreaView,
} from 'react-native-safe-area-context';

import {
  useIsFocused,
} from '@react-navigation/native';

import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack';

import Svg, {
  Path,
  Circle,
} from 'react-native-svg';

import type {
  RootStackParamList,
} from '../../navigation/types';

import type {
  BehaviourQuery,
} from '../../services/behaviour/behaviourTypes';

import {
  useBehaviourIntelligence,
  BEHAVIOUR_REFRESH_INTERVAL,
} from '../../hooks/useBehaviourIntelligence';

import BehaviourOverview from './behaviour/BehaviourOverview';

import BehaviourPatterns from './behaviour/BehaviourPatterns';

import BehaviourTrendChart from './behaviour/BehaviourTrendChart';

import PersonalBaselineComparison from './behaviour/PersonalBaselineComparison';

import BehaviourInsights from './behaviour/BehaviourInsights';
import BehaviourSummaryScreen, {BehaviourSummaryEntry} from './BehaviourSummaryScreen';
import {openRecommendationEvidence} from '../../navigation/recommendationDestinations';
import MetricInfo from '../../components/analytics/MetricInfo';
import {metricLabels} from '../../components/analytics/metricHelp';
import type {MetricId} from '../../components/analytics/metricHelp';
import type {BehaviourPattern} from '../../navigation/types';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';

const patternMetrics: Record<BehaviourPattern, MetricId> = {
  fragmentation: 'short',
  reopening: 'reopens',
  checking: 'checking',
  switching: 'switching',
  continuous: 'stretch',
};

/**
 * CognitiveGuard
 *
 * Main Behaviour Intelligence Screen.
 *
 * Supports:
 * - Overall application behaviour
 * - Individual application behaviour
 * - Today / Week / Month analysis
 * - Automatic and manual refresh
 * - Error recovery
 * - Data quality awareness
 * - Explainable behavioural insights
 *
 * All behavioural calculations are
 * performed by the service layer.
 */

type Props = NativeStackScreenProps<
  RootStackParamList,
  'BehaviourIntelligence'
>;

type Period =
  | 'today'
  | 'week'
  | 'month';

type IconName =
  | 'back'
  | 'refresh'
  | 'activity'
  | 'calendar'
  | 'warning'
  | 'shield'
  | 'clock'
  | 'layers';

const COLORS = {
  background: '#F8FBF9',
  green: '#145C3C',
  dark: '#173E35',
  light: '#E8F3EC',
  muted: '#527064',
  border: '#D5E9DB',
  white: '#FFFFFF',
  amber: '#92651C',
  amberLight: '#FFF6E5',
  amberBorder: '#EBD8AD',
};

const PERIODS: readonly {
  id: Period;
  label: string;
  days: number;
}[] = [
  {
    id: 'today',
    label: 'Today',
    days: 1,
  },
  {
    id: 'week',
    label: 'Week',
    days: 7,
  },
  {
    id: 'month',
    label: 'Month',
    days: 30,
  },
];

/**
 * Format a local calendar date.
 *
 * UTC conversion is intentionally
 * avoided for local usage analysis.
 */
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
 * Generate an inclusive local
 * calendar date range.
 */
const getDateRange = (
  period: Period,
  today: string,
): {
  startDate: string;
  endDate: string;
} => {
  const [year, month, day] =
    today.split('-').map(Number);

  const end =
    new Date(
      year,
      month - 1,
      day,
    );

  const start =
    new Date(end.getTime());

  const days =
    PERIODS.find(
      item => item.id === period,
    )?.days ?? 7;

  start.setDate(
    start.getDate() - days + 1,
  );

  return {
    startDate:
      formatLocalDate(start),

    endDate:
      formatLocalDate(end),
  };
};

const formatDisplayDate = (
  value: string,
): string => {
  const [year, month, day] =
    value.split('-').map(Number);

  return new Date(
    year,
    month - 1,
    day,
  ).toLocaleDateString(
    'en-GB',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    },
  );
};

const formatUpdatedTime = (
  date: Date | null,
): string => {
  if (date === null) {
    return 'Not updated yet';
  }

  return date.toLocaleTimeString(
    'en-GB',
    {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    },
  );
};

/**
 * Lightweight SVG screen icons.
 */
function ScreenIcon({
  name,
  size = 22,
  color = COLORS.green,
}: {
  name: IconName;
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

      {name === 'back' && (
        <Path
          d="M19 12H5M12 5l-7 7 7 7"
          {...common}
        />
      )}

      {name === 'refresh' && (
        <Path
          d="M20 10a8 8 0 0 0-14-4L3 9M3 3v6h6M4 14a8 8 0 0 0 14 4l3-3M15 15h6v6"
          {...common}
        />
      )}

      {name === 'activity' && (
        <Path
          d="M2 12h5l3-8 4 16 3-8h5"
          {...common}
        />
      )}

      {name === 'calendar' && (
        <Path
          d="M4 5h16v16H4zM8 3v4M16 3v4M4 10h16"
          {...common}
        />
      )}

      {name === 'warning' && (
        <Path
          d="M12 3l9 17H3L12 3zM12 9v5M12 17v.1"
          {...common}
        />
      )}

      {name === 'shield' && (
        <Path
          d="M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-5"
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
            d="M12 7v5l4 2"
            {...common}
          />
        </>
      )}

      {name === 'layers' && (
        <Path
          d="M12 3l9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5"
          {...common}
        />
      )}

    </Svg>
  );
}

/**
 * Reusable screen-level notice.
 */
function Notice({
  title,
  description,
  action,
  onAction,
  warning = false,
}: {
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
  warning?: boolean;
}) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  return (
    <View
      style={[
        s.noticeCard,
        warning && s.warningCard,
      ]}>

      <ScreenIcon
        name={
          warning
            ? 'warning'
            : 'activity'
        }
        color={
          ui.paint(warning
            ? COLORS.amber
            : COLORS.green, 'graphic')
        }
      />

      <View style={s.noticeContent}>

        <Text
          style={[
            s.noticeTitle,
            warning &&
              s.warningText,
          ]}>

          {title}

        </Text>

        <Text
          style={[
            s.noticeDescription,
            warning &&
              s.warningText,
          ]}>

          {description}

        </Text>

        {action && onAction && (
          <Pressable
            onPress={onAction}
            accessibilityRole="button"
            style={s.noticeAction}>

            <Text style={s.actionText}>
              {action}
            </Text>

          </Pressable>
        )}

      </View>

    </View>
  );
}

/**
 * Main screen.
 */
function BehaviourIntelligenceScreen({
  navigation,
  route,
}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const params =
    route.params;

  const focused =
    useIsFocused();

  const summaryOpen = params.openSummary === true;
  const period = params.period ?? 'today';
  const pattern = params.section === 'baseline' ? undefined : params.section;

  const [today, setToday] =
    useState(
      () =>
        formatLocalDate(
          new Date(),
        ),
    );

  const isApplication =
    params.scope === 'application';

  const appName =
    params.scope === 'application'
      ? params.appName
      : null;

  const appIcon =
    params.scope === 'application'
      ? params.appIcon
      : undefined;

  /**
   * Keep the date range current
   * when midnight passes or the
   * application returns to foreground.
   *
   * This timer only checks the date.
   * It does not retrieve usage data.
   */
  useEffect(() => {
    if (!focused) {
      return;
    }

    const updateDate = () => {
      if (
        AppState.currentState ===
        'active'
      ) {
        setToday(
          formatLocalDate(
            new Date(),
          ),
        );
      }
    };

    updateDate();

    const subscription =
      AppState.addEventListener(
        'change',
        state => {
          if (state === 'active') {
            updateDate();
          }
        },
      );

    const timer =
      setInterval(
        updateDate,
        15_000,
      );

    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [focused]);

  /**
   * Selected analysis period.
   */
  const range =
    useMemo(
      () =>
        getDateRange(
          period,
          today,
        ),
      [period, today],
    );

  /**
   * Scope-specific analysis query.
   */
  const query = useMemo<BehaviourQuery>(
    () => {
      if (params.scope === 'application') {
        return {
          scope: 'application',
          packageName: params.packageName,
          ...range,
        };
      }

      return {
        scope: 'overall',
        ...range,
      };
    },
    [params, range],
  );

  /**
   * Existing data management hook.
   *
   * Do not create another usage
   * refresh interval in this screen.
   */
  const analysis = useBehaviourIntelligence(query, summaryOpen);
  const {
    data,
    loading,
    refreshing,
    error,
    lastUpdated,
    refresh,
    retry,
  } = analysis;

  const quality =
    data?.dataQuality;

  const hasOverlap =
    quality?.hasOverlappingSessions ??
    false;

  const hasRecordedSessions =
    quality?.hasRecordedSessions ??
    false;

  const hasInvalidRecords =
    (quality?.invalidSessionCount ??
      0) > 0;

  const hasDuplicates =
    (quality?.duplicateSessionCount ??
      0) > 0;

  const hasDataQualityNotice =
    hasOverlap ||
    hasInvalidRecords ||
    hasDuplicates;

  const iconUri =
    appIcon
      ? appIcon.startsWith('data:')
        ? appIcon
        : `data:image/png;base64,${appIcon}`
      : undefined;

  return (
    <SafeAreaView
      style={s.safeArea}
      edges={[
        'top',
        'bottom',
        'left',
        'right',
      ]}>

      {/* Screen header */}

      <View style={s.header}>

        <Pressable
          onPress={() =>
            navigation.goBack()
          }
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={s.headerButton}>

          <ScreenIcon
            name="back"
            size={24}
          />

        </Pressable>

        <View style={s.headerContent}>

          <Text style={s.headerTitle}>
            Behaviour Intelligence
          </Text>

          <Text style={s.headerSubtitle}>
            {pattern ? metricLabels[patternMetrics[pattern]] : params.section === 'baseline'
              ? metricLabels.usual : 'Digital behaviour analysis'}
          </Text>

        </View>

        {pattern && <MetricInfo metric={patternMetrics[pattern]} />}

        <Pressable
          onPress={refresh}
          disabled={
            loading || refreshing
          }
          accessibilityRole="button"
          accessibilityLabel="Refresh behaviour analysis"
          accessibilityState={{
            disabled:
              loading || refreshing,
          }}
          style={s.headerButton}>

          {refreshing ? (
            <ActivityIndicator
              size="small"
              color={ui.paint(COLORS.green, 'graphic')}
            />
          ) : (
            <ScreenIcon
              name="refresh"
              size={21}
            />
          )}

        </Pressable>

      </View>

      {/* Fixed period selector */}

      <View style={s.filterSection}>

        <View style={s.periodSelector}>

          {PERIODS.map(item => {
            const selected =
              period === item.id;

            return (
              <Pressable
                key={item.id}
                testID={`behaviour-period-${item.id}`}
                onPress={() =>
                  navigation.setParams({period: item.id})
                }
                accessibilityRole="button"
                accessibilityState={{
                  selected,
                }}
                style={[
                  s.periodButton,
                  selected &&
                    s.selectedPeriod,
                ]}>

                <Text
                  style={[
                    s.periodText,
                    selected &&
                      s.selectedPeriodText,
                  ]}>

                  {item.label}

                </Text>

              </Pressable>
            );
          })}

        </View>

        <View style={s.dateRow}>

          <ScreenIcon
            name="calendar"
            size={16}
            color={ui.paint(COLORS.muted, 'graphic')}
          />

          <Text style={s.dateText}>

            {range.startDate ===
            range.endDate
              ? formatDisplayDate(
                  range.startDate,
                )
              : `${formatDisplayDate(
                  range.startDate,
                )} – ${formatDisplayDate(
                  range.endDate,
                )}`}

          </Text>

        </View>

        <BehaviourSummaryEntry onPress={() => navigation.setParams({openSummary: true})} />

      </View>

      {/* Scrollable analysis content */}

      <ScrollView
        style={s.scrollView}
        contentContainerStyle={
          s.scrollContent
        }
        showsVerticalScrollIndicator={
          false
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            colors={[ui.paint(COLORS.green, 'accent')]}
            tintColor={ui.paint(COLORS.green, 'accent')}
          />
        }>

        {/* Analysis scope */}

        <View style={s.scopeCard}>

          <View style={s.scopeIcon}>

            {isApplication &&
            iconUri ? (
              <Image
                source={{
                  uri: iconUri,
                }}
                style={s.appIcon}
                resizeMode="contain"
              />
            ) : (
              <ScreenIcon
                name={
                  isApplication
                    ? 'activity'
                    : 'layers'
                }
                size={28}
              />
            )}

          </View>

          <View style={s.scopeContent}>

            <Text style={s.scopeLabel}>
              {isApplication
                ? 'Application behaviour'
                : 'Overall behaviour'}
            </Text>

            <Text
              style={s.scopeTitle}
              numberOfLines={2}>

              {isApplication
                ? appName
                : 'All recorded applications'}

            </Text>

            <Text
              style={s.scopeDescription}>

              {isApplication
                ? 'Behaviour patterns for this application.'
                : 'Behaviour patterns across your recorded application usage.'}

            </Text>

          </View>

        </View>

        {/* Refresh information */}

        <View style={s.updateCard}>

          <ScreenIcon
            name="clock"
            size={17}
            color={ui.paint(COLORS.muted, 'graphic')}
          />

          <View style={s.updateContent}>

            <Text style={s.updateTitle}>
              {lastUpdated
                ? `Last updated ${formatUpdatedTime(
                    lastUpdated,
                  )}`
                : 'Waiting for analysis'}
            </Text>

            <Text style={s.updateText}>
              Automatic refresh every
              {' '}
              {BEHAVIOUR_REFRESH_INTERVAL /
                1000}
              {' seconds while active.'}
            </Text>

          </View>

        </View>

        {/* Initial loading */}

        {loading && data === null && (
          <View style={s.loadingCard}>

            <ActivityIndicator
              size="large"
              color={ui.paint(COLORS.green, 'graphic')}
            />

            <Text style={s.stateTitle}>
              Analysing your behaviour
            </Text>

            <Text style={s.stateDescription}>
              Processing recorded sessions,
              behavioural measurements
              and historical comparisons.
            </Text>

          </View>
        )}

        {/* Initial error */}

        {!loading &&
          data === null &&
          error !== null && (
            <View style={s.errorCard}>

              <View style={s.stateIcon}>

                <ScreenIcon
                  name="warning"
                  color={ui.paint(COLORS.amber, 'graphic')}
                  size={30}
                />

              </View>

              <Text style={s.stateTitle}>
                Analysis unavailable
              </Text>

              <Text
                style={s.stateDescription}>

                {error}

              </Text>

              <Pressable
                onPress={retry}
                disabled={refreshing}
                accessibilityRole="button"
                style={s.retryButton}>

                <Text style={s.retryText}>
                  Try again
                </Text>

              </Pressable>

            </View>
          )}

        {/* Preserve existing data
            when a refresh fails */}

        {data !== null &&
          error !== null && (
            <Notice
              title="Refresh unsuccessful"
              description="The last successful analysis is still displayed. Some measurements may be outdated."
              action="Try again"
              onAction={retry}
              warning
            />
          )}

        {/* Data quality information */}

        {data !== null &&
          hasDataQualityNotice && (
            <Notice
              title="Data quality notice"
              description={
                hasOverlap
                  ? 'Overlapping session records were detected. Some measurements may be unreliable, and behavioural recommendations are withheld.'
                  : 'Invalid or duplicate session records were detected and excluded during data preparation.'
              }
              warning
            />
          )}

        {/* No recorded data */}

        {data !== null &&
          !hasRecordedSessions && (
            <Notice
              title="No recorded app visits"
              description="There are no completed app visits for this period. Tracking gaps can leave some activity unrecorded."
            />
          )}

        {/* Behaviour Intelligence
            presentation components */}

        {data !== null && (
          <View
            style={s.analysisContent}>

            {params.section === 'baseline' && <PersonalBaselineComparison data={data} />}
            {pattern && hasRecordedSessions && !hasOverlap && (
              <BehaviourPatterns data={data} featuredPattern={pattern} />
            )}

            <BehaviourOverview
              data={data}
            />

            {hasRecordedSessions &&
              !hasOverlap && (
                <>
                  {!pattern && <BehaviourPatterns data={data} />}

                  <BehaviourTrendChart
                    data={data}
                  />
                </>
              )}

            {params.section !== 'baseline' && <PersonalBaselineComparison data={data} />}

            <BehaviourInsights
              data={data}
            />

          </View>
        )}

        {/* Privacy and methodology */}

        <View style={s.privacyCard}>

          <View style={s.privacyHeader}>

            <View style={s.privacyIcon}>

              <ScreenIcon
                name="shield"
                size={24}
              />

            </View>

            <View
              style={s.privacyHeading}>

              <Text
                style={s.privacyTitle}>

                Privacy-first intelligence

              </Text>

              <Text
                style={s.privacySubtitle}>

                Local behavioural analysis

              </Text>

            </View>

          </View>

          <Text style={s.privacyText}>
            Behavioural measurements are
            calculated on your device
            using recorded application
            session information.
          </Text>

          <Text style={s.privacyText}>
            Ongoing sessions may not
            appear until a completed
            session record becomes
            available.
          </Text>

          <Text style={s.privacyText}>
            Missing records, Android
            event availability and
            tracking limitations can
            affect the completeness
            of these measurements.
          </Text>

          <Text style={s.privacyText}>
            These measurements describe
            digital behaviour. They do
            not directly measure attention,
            cognitive ability, addiction
            or mental health.
          </Text>

        </View>

        {/* Footer */}

        <View style={s.footer}>

          <ScreenIcon
            name="shield"
            size={16}
            color={ui.paint(COLORS.muted, 'graphic')}
          />

          <Text style={s.footerTitle}>
            CognitiveGuard
          </Text>

          <Text style={s.footerText}>
            Behaviour Intelligence
          </Text>

          <Text style={s.footerText}>
            Awareness through understanding
          </Text>

        </View>

      </ScrollView>

      {focused && summaryOpen && (
        <BehaviourSummaryScreen
          analysis={analysis}
          startDate={range.startDate}
          endDate={range.endDate}
          today={today}
          period={period}
          appName={appName}
          iconUri={iconUri}
          onClose={() => navigation.setParams({openSummary: false})}
          onPeriodChange={value => navigation.setParams({period: value})}
          onOpenEvidence={(item, names) => {
            navigation.setParams({openSummary: false});
            openRecommendationEvidence(navigation, item, period, names, params.scope === 'application' ? params : undefined);
          }}
        />
      )}

    </SafeAreaView>
  );
}

const sBase = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 11,
  },

  headerButton: {
    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: COLORS.light,
    alignItems: 'center',
    justifyContent: 'center',
  },

  headerContent: {
    flex: 1,
    gap: 4,
  },

  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.dark,
  },

  headerSubtitle: {
    fontSize: 11,
    color: COLORS.muted,
  },

  filterSection: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  periodSelector: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 15,
    backgroundColor: COLORS.light,
    gap: 4,
  },

  periodButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },

  selectedPeriod: {
    backgroundColor: COLORS.green,
  },

  periodText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.green,
  },

  selectedPeriodText: {
    color: COLORS.white,
  },

  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },

  dateText: {
    fontSize: 11,
    color: COLORS.muted,
    fontWeight: '500',
  },

  scrollView: {
    flex: 1,
  },

  scrollContent: {
    padding: 16,
    paddingBottom: 28,
    gap: 18,
  },

  scopeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 15,
    backgroundColor: COLORS.white,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  scopeIcon: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: COLORS.light,
    alignItems: 'center',
    justifyContent: 'center',
  },

  appIcon: {
    width: 43,
    height: 43,
    borderRadius: 10,
  },

  scopeContent: {
    flex: 1,
    gap: 5,
  },

  scopeLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.green,
  },

  scopeTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.dark,
  },

  scopeDescription: {
    fontSize: 11,
    lineHeight: 18,
    color: COLORS.muted,
  },

  updateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    gap: 9,
  },

  updateContent: {
    flex: 1,
    gap: 4,
  },

  updateTitle: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.green,
  },

  updateText: {
    fontSize: 10,
    lineHeight: 16,
    color: COLORS.muted,
  },

  analysisContent: {
    gap: 24,
  },

  loadingCard: {
    minHeight: 220,
    padding: 25,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 15,
  },

  errorCard: {
    padding: 24,
    borderRadius: 20,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    gap: 14,
  },

  stateIcon: {
    width: 62,
    height: 62,
    borderRadius: 20,
    backgroundColor: COLORS.amberLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    color: COLORS.dark,
  },

  stateDescription: {
    fontSize: 12,
    lineHeight: 21,
    textAlign: 'center',
    color: COLORS.muted,
  },

  retryButton: {
    backgroundColor: COLORS.green,
    paddingHorizontal: 25,
    paddingVertical: 13,
    borderRadius: 13,
  },

  retryText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.white,
  },

  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 15,
    gap: 11,
    borderRadius: 16,
    backgroundColor: COLORS.light,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  warningCard: {
    backgroundColor: COLORS.amberLight,
    borderColor: COLORS.amberBorder,
  },

  noticeContent: {
    flex: 1,
    gap: 8,
  },

  noticeTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.green,
  },

  noticeDescription: {
    fontSize: 11,
    lineHeight: 19,
    color: COLORS.green,
  },

  warningText: {
    color: COLORS.amber,
  },

  noticeAction: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
  },

  actionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.green,
  },

  privacyCard: {
    padding: 17,
    gap: 13,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
  },

  privacyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  privacyIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: COLORS.light,
    alignItems: 'center',
    justifyContent: 'center',
  },

  privacyHeading: {
    flex: 1,
    gap: 4,
  },

  privacyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.dark,
  },

  privacySubtitle: {
    fontSize: 11,
    color: COLORS.muted,
  },

  privacyText: {
    fontSize: 11,
    lineHeight: 20,
    color: COLORS.muted,
  },

  footer: {
    alignItems: 'center',
    paddingVertical: 16,
    gap: 6,
  },

  footerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.green,
  },

  footerText: {
    fontSize: 10,
    color: COLORS.muted,
  },
});

export default BehaviourIntelligenceScreen;
