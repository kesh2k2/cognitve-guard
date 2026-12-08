
import React, {
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  ActivityIndicator,
  AppState,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  useIsFocused,
} from '@react-navigation/native';

import {
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack';

import {
  Svg,
  Path,
} from 'react-native-svg';

import type {
  RootStackParamList,
} from '../../navigation/types';

import {
  getAppSessionAnalytics,
} from '../../services/usage/sessionAnalyticsService';

import type {
  SessionAnalytics,
} from '../../services/usage/sessionAnalyticsService';

import {
  calculateNightTimeAnalytics,
} from '../../services/usage/nightTimeAnalyticsService';

import {
  formatHourlyDuration,
} from '../../services/usage/hourlyAnalyticsService';

import colors from '../../theme/colors';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'NightTimeAnalytics'
>;

const GREEN = '#145C3C';

const DARK_GREEN = '#173E35';

const LIGHT_GREEN = '#B8DFCA';

const REFRESH_INTERVAL = 5000;

function MoonIcon({
  size = 24,
}: {
  size?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24">

      <Path
        d="M20.9 13.35A9 9 0 0 1 10.65 3.1
           9 9 0 1 0 20.9 13.35Z"
        fill="none"
        stroke={LIGHT_GREEN}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

    </Svg>
  );
}

function formatActivityDate(
  timestamp: number | null,
): string {
  if (timestamp === null) {
    return 'Not recorded';
  }

  const date = new Date(timestamp);

  return `${date.toLocaleDateString(
    'en-GB',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    },
  )} · ${date.toLocaleTimeString(
    'en-US',
    {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    },
  )}`;
}

function NightTimeAnalyticsScreen({
  route,
  navigation,
}: Props) {
  const insets = useSafeAreaInsets();

  const focused = useIsFocused();

  const {
    packageName,
    appName,
    appIcon,
    startDate,
    endDate,
    period,
  } = route.params;

  const [analytics, setAnalytics] =
    useState<SessionAnalytics | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [refreshing, setRefreshing] =
    useState(false);

  const [error, setError] =
    useState(false);

  const [refreshKey, setRefreshKey] =
    useState(0);

  const [iconFailed, setIconFailed] =
    useState(false);

  const [lastUpdated, setLastUpdated] =
    useState<Date | null>(null);

  const [selectedHour, setSelectedHour] =
    useState<number | null>(null);

  const periodLabel =
    period === 'today'
      ? 'Today'
      : period === 'week'
        ? 'Week'
        : 'Month';

  /**
   * Refresh recorded sessions while this
   * screen is focused and the app is active.
   */

  useEffect(() => {
    if (!focused) {
      return;
    }

    let alive = true;

    let running = false;

    const load = async () => {
      if (
        !alive ||
        running ||
        AppState.currentState !== 'active'
      ) {
        return;
      }

      running = true;

      try {
        const result =
          await getAppSessionAnalytics(
            packageName,
            startDate,
            endDate,
          );

        if (!alive) {
          return;
        }

        setAnalytics(result);

        setLastUpdated(new Date());

        setError(false);

      } catch (err) {
        if (alive) {
          setError(true);

          console.error(
            'Night-time analytics error:',
            err,
          );
        }

      } finally {
        running = false;

        if (alive) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };

    void load();

    const interval = setInterval(
      () => void load(),
      REFRESH_INTERVAL,
    );

    const subscription =
      AppState.addEventListener(
        'change',
        state => {
          if (state === 'active') {
            void load();
          }
        },
      );

    return () => {
      alive = false;

      clearInterval(interval);

      subscription.remove();
    };

  }, [
    focused,
    packageName,
    startDate,
    endDate,
    refreshKey,
  ]);

  useEffect(() => {
    setSelectedHour(null);
    setIconFailed(false);
  }, [
    packageName,
    startDate,
    endDate,
    appIcon,
  ]);

  const data = useMemo(
    () =>
      analytics
        ? calculateNightTimeAnalytics(
            analytics,
          )
        : null,
    [analytics],
  );

  const activeHour =
    selectedHour ??
    data?.peakNightHour?.hour ??
    22;

  const selected = data?.hours.find(
    item => item.hour === activeHour,
  );

  const maxDuration = Math.max(
    1,
    ...(data?.hours.map(
      item => item.durationMs,
    ) ?? []),
  );

  const handleRefresh = () => {
    setRefreshing(true);

    setRefreshKey(value => value + 1);
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}>

      {/* Fixed header */}

      <View style={styles.header}>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
          style={styles.backButton}>

          <View style={styles.backArrow} />

        </Pressable>

        <View style={styles.headerContent}>

          <Text style={styles.headerTitle}>
            Night-time Intelligence
          </Text>

          <Text style={styles.subtitle}>
            Understand your evening habits
          </Text>

        </View>

      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={GREEN}
            colors={[GREEN]}
          />
        }>

        {/* Application profile */}

        <View style={styles.card}>

          <View style={styles.profileRow}>

            {appIcon && !iconFailed ? (
              <Image
                source={{uri: appIcon}}
                style={styles.appIcon}
                onError={() => setIconFailed(true)}
              />
            ) : (
              <View style={styles.fallbackIcon}>

                <Text style={styles.fallbackText}>
                  {appName.charAt(0).toUpperCase()}
                </Text>

              </View>
            )}

            <View style={styles.profileContent}>

              <Text
                style={styles.appName}
                numberOfLines={2}>
                {appName}
              </Text>

              <Text
                style={styles.subtitle}
                numberOfLines={1}>
                {packageName}
              </Text>

            </View>

            <View style={styles.periodBadge}>

              <Text style={styles.periodText}>
                {periodLabel}
              </Text>

            </View>

          </View>

          <View style={styles.divider} />

          <Text style={styles.subtitle}>
            Selected period
          </Text>

          <Text style={styles.dateValue}>
            {startDate === endDate
              ? startDate
              : `${startDate} — ${endDate}`}
          </Text>

        </View>

        {/* Introduction */}

        <View style={styles.introduction}>

          <Text style={styles.eyebrow}>
            YOUR EVENING ROUTINE
          </Text>

          <Text style={styles.introTitle}>
            Make time to disconnect.
          </Text>

          <Text style={styles.description}>
            Explore your recorded app activity
            between 10 PM and 6 AM.
          </Text>

        </View>

        {lastUpdated && (
          <Text style={styles.updateText}>
            {error
              ? 'Last available data'
              : 'Automatically refreshed'}
            {' · '}
            {lastUpdated.toLocaleTimeString()}
          </Text>
        )}

        {/* Loading */}

        {loading && !data && (
          <View style={styles.loadingCard}>

            <ActivityIndicator
              size="large"
              color={GREEN}
            />

            <Text style={styles.description}>
              Analysing night-time activity...
            </Text>

          </View>
        )}

        {/* Error */}

        {error && (
          <View style={styles.errorCard}>

            <Text style={styles.errorTitle}>
              Unable to refresh analytics
            </Text>

            <Text style={styles.description}>
              Check Usage Access permission
              and try again.
            </Text>

            <Pressable
              accessibilityRole="button"
              onPress={handleRefresh}
              style={styles.retryButton}>

              <Text style={styles.retryText}>
                Try again
              </Text>

            </Pressable>

          </View>
        )}

        {/* Analytics */}

        {data && !data.hasRecordedUsage && (
          <View style={styles.card}>

            <Text style={styles.sectionTitle}>
              Not enough recorded activity
            </Text>

            <Text style={styles.description}>
              Night-time insights will appear
              when completed usage sessions
              are available.
            </Text>

          </View>
        )}

        {data && data.hasRecordedUsage && (
          <>

            {/* Main night-time card */}

            <View style={styles.hero}>

              <View style={styles.heroHeader}>

                <View style={styles.moonIcon}>
                  <MoonIcon size={28} />
                </View>

                <View style={styles.profileContent}>

                  <Text style={styles.heroLabel}>
                    NIGHT-TIME USAGE
                  </Text>

                  <Text style={styles.heroDescription}>
                    10 PM – 6 AM
                  </Text>

                </View>

              </View>

              <Text style={styles.heroValue}>
                {formatHourlyDuration(
                  data.nightDurationMs,
                )}
              </Text>

              <Text style={styles.heroDescription}>
                {data.nightPercentage.toFixed(1)}%
                of your recorded app usage
              </Text>

              <View style={styles.heroTrack}>

                <View
                  style={[
                    styles.heroFill,
                    {
                      width:
                        `${Math.min(
                          100,
                          data.nightPercentage,
                        )}%`,
                    },
                  ]}
                />

              </View>

              <View style={styles.heroDivider} />

              <View style={styles.heroBottom}>

                <View style={styles.heroMetric}>

                  <Text style={styles.heroDescription}>
                    Before midnight
                  </Text>

                  <Text style={styles.heroMetricValue}>
                    {formatHourlyDuration(
                      data.beforeMidnightDurationMs,
                    )}
                  </Text>

                  <Text style={styles.heroDescription}>
                    10 PM – 12 AM
                  </Text>

                </View>

                <View style={styles.heroMetric}>

                  <Text style={styles.heroDescription}>
                    After midnight
                  </Text>

                  <Text style={styles.heroMetricValue}>
                    {formatHourlyDuration(
                      data.afterMidnightDurationMs,
                    )}
                  </Text>

                  <Text style={styles.heroDescription}>
                    12 AM – 6 AM
                  </Text>

                </View>

              </View>

            </View>

            {/* Summary metrics */}

            <View style={styles.metricRow}>

              <View style={styles.metricCard}>

                <Text style={styles.metricLabel}>
                  Night-time visits
                </Text>

                <Text style={styles.metricValue}>
                  {data.nightSessionCount}
                </Text>

                <Text style={styles.subtitle}>
                  Recorded visits
                </Text>

              </View>

              <View style={styles.metricCard}>

                <Text style={styles.metricLabel}>
                  Active night hours
                </Text>

                <Text style={styles.metricValue}>
                  {data.activeNightHours}/8
                </Text>

                <Text style={styles.subtitle}>
                  Hour-of-day intervals
                </Text>

              </View>

            </View>

            {/* Night-time chart */}

            <View style={styles.card}>

              <Text style={styles.sectionTitle}>
                Night-time activity
              </Text>

              <Text style={styles.description}>
                Tap an hour to explore your
                recorded activity.
              </Text>

              <View style={styles.chart}>

                {data.hours.map(item => {
                  const isSelected =
                    item.hour === activeHour;

                  const height =
                    Math.max(
                      4,
                      (
                        item.durationMs /
                        maxDuration
                      ) * 130,
                    );

                  return (
                    <Pressable
                      key={item.hour}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: isSelected,
                      }}
                      accessibilityLabel={
                        `${item.rangeLabel}, ` +
                        formatHourlyDuration(
                          item.durationMs,
                        )
                      }
                      onPress={() =>
                        setSelectedHour(item.hour)
                      }
                      style={styles.barColumn}>

                      <View style={styles.barArea}>

                        <View
                          style={[
                            styles.bar,
                            {
                              height,
                              backgroundColor:
                                isSelected
                                  ? GREEN
                                  : item.durationMs > 0
                                    ? '#80B99A'
                                    : '#DCE4DF',
                            },
                          ]}
                        />

                      </View>

                      <Text
                        style={[
                          styles.barLabel,
                          isSelected &&
                            styles.selectedBarLabel,
                        ]}>
                        {item.hour === 0
                          ? '12a'
                          : item.hour < 6
                            ? `${item.hour}a`
                            : `${item.hour - 12}p`}
                      </Text>

                    </Pressable>
                  );
                })}

              </View>

              {selected && (
                <View style={styles.selectedCard}>

                  <Text style={styles.metricLabel}>
                    Selected hour
                  </Text>

                  <Text style={styles.selectedTitle}>
                    {selected.rangeLabel}
                  </Text>

                  <Text style={styles.metricValue}>
                    {formatHourlyDuration(
                      selected.durationMs,
                    )}
                  </Text>

                  <Text style={styles.description}>
                    {selected.sessionCount}
                    {' recorded visits touching this hour'}
                  </Text>

                  <Text style={styles.subtitle}>
                    {data.nightDurationMs > 0
                      ? (
                          selected.durationMs /
                          data.nightDurationMs *
                          100
                        ).toFixed(1)
                      : '0.0'}
                    % of recorded night-time usage
                  </Text>

                </View>
              )}

              <Text style={styles.subtitle}>
                {startDate !== endDate
                  ? 'Hours are combined across the selected dates.'
                  : 'Activity is grouped by local clock hour.'}
                {' Hourly visit counts are not additive.'}
              </Text>

            </View>

            {/* Peak night activity */}

            <View style={styles.card}>

              <Text style={styles.sectionTitle}>
                Busiest night hour
              </Text>

              <Text style={styles.metricValue}>
                {data.peakNightHour
                  ? data.peakNightHour.rangeLabel
                  : 'No recorded usage'}
              </Text>

              {data.peakNightHour && (
                <Text style={styles.description}>
                  {formatHourlyDuration(
                    data.peakNightHour.durationMs,
                  )}
                  {' of recorded activity'}
                </Text>
              )}

              {data.peakNightHours.length > 1 && (
                <Text style={styles.subtitle}>
                  {data.peakNightHours.length}
                  {' hours share the highest usage.'}
                </Text>
              )}

              <View style={styles.divider} />

              <Text style={styles.metricLabel}>
                Last recorded night activity
              </Text>

              <Text style={styles.dateValue}>
                {formatActivityDate(
                  data.lastNightActivityTimestamp,
                )}
              </Text>

              <Text style={styles.subtitle}>
                End of the latest recorded
                night-time activity segment.
              </Text>

            </View>

            {/* Awareness message */}

            <View style={styles.insightCard}>

              <Text style={styles.insightTitle}>
                Understand your night routine
              </Text>

              <Text style={styles.description}>
                {data.insight}
              </Text>

            </View>

          </>
        )}

        {/* Transparency and privacy */}

        <View style={styles.card}>

          <Text style={styles.sectionTitle}>
            About these insights
          </Text>

          <Text style={styles.description}>
            Night-time analytics use completed
            sessions within the selected local
            calendar dates. Today's records may
            still be incomplete.
          </Text>

          <Text style={styles.description}>
            These insights describe recorded app
            activity, not sleep quality or
            cognitive health.
          </Text>

          <View style={styles.divider} />

          <Text style={styles.privacyTitle}>
            Private by design
          </Text>

          <Text style={styles.description}>
            Analytics are calculated locally
            on your device.
          </Text>

        </View>

        <Text style={styles.footer}>
          Rest is part of a balanced digital life.
        </Text>

      </ScrollView>

    </View>
  );
}

const styles = StyleSheet.create({

  root: {
    flex: 1,
    backgroundColor: colors.background,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  backButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  backArrow: {
    width: 12,
    height: 12,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderColor: GREEN,
    transform: [{rotate: '45deg'}],
    marginLeft: 4,
  },

  headerContent: {
    flex: 1,
    gap: 4,
  },

  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  subtitle: {
    fontSize: 11,
    lineHeight: 17,
    color: colors.textSecondary,
  },

  content: {
    padding: 20,
    paddingBottom: 30,
    gap: 16,
  },

  card: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },

  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  appIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
  },

  fallbackIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },

  fallbackText: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  profileContent: {
    flex: 1,
    gap: 4,
  },

  appName: {
    fontSize: 19,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  periodBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#E4F0E8',
  },

  periodText: {
    fontSize: 11,
    fontWeight: '700',
    color: GREEN,
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
  },

  dateValue: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  introduction: {
    gap: 8,
    paddingVertical: 6,
  },

  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: GREEN,
  },

  introTitle: {
    fontSize: 25,
    lineHeight: 32,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  description: {
    fontSize: 13,
    lineHeight: 21,
    color: colors.textSecondary,
  },

  updateText: {
    fontSize: 11,
    color: colors.textSecondary,
  },

  hero: {
    backgroundColor: DARK_GREEN,
    borderRadius: 24,
    padding: 20,
    gap: 14,
  },

  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  moonIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#31574D',
    alignItems: 'center',
    justifyContent: 'center',
  },

  heroLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: LIGHT_GREEN,
  },

  heroDescription: {
    fontSize: 12,
    lineHeight: 18,
    color: LIGHT_GREEN,
  },

  heroValue: {
    fontSize: 34,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  heroTrack: {
    height: 7,
    borderRadius: 10,
    backgroundColor: '#31574D',
    overflow: 'hidden',
  },

  heroFill: {
    height: 7,
    borderRadius: 10,
    backgroundColor: '#A4D4B7',
  },

  heroDivider: {
    height: 1,
    backgroundColor: '#36594F',
  },

  heroBottom: {
    flexDirection: 'row',
    gap: 16,
  },

  heroMetric: {
    flex: 1,
    gap: 7,
  },

  heroMetricValue: {
    fontSize: 21,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  metricRow: {
    flexDirection: 'row',
    gap: 12,
  },

  metricCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 8,
  },

  metricLabel: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
  },

  metricValue: {
    fontSize: 23,
    fontWeight: '700',
    color: GREEN,
  },

  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    marginTop: 8,
  },

  barColumn: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },

  barArea: {
    width: '100%',
    height: 138,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },

  bar: {
    width: '78%',
    borderRadius: 5,
  },

  barLabel: {
    fontSize: 10,
    color: colors.textSecondary,
  },

  selectedBarLabel: {
    color: GREEN,
    fontWeight: '700',
  },

  selectedCard: {
    backgroundColor: '#EAF4ED',
    borderRadius: 16,
    padding: 14,
    gap: 7,
  },

  selectedTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  insightCard: {
    backgroundColor: '#EAF4ED',
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },

  insightTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: GREEN,
  },

  privacyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: GREEN,
  },

  loadingCard: {
    padding: 28,
    alignItems: 'center',
    gap: 12,
  },

  errorCard: {
    backgroundColor: '#FFF7EC',
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },

  errorTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#8A5521',
  },

  retryButton: {
    alignSelf: 'flex-start',
    backgroundColor: GREEN,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },

  retryText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },

  footer: {
    fontSize: 11,
    lineHeight: 18,
    textAlign: 'center',
    color: colors.textSecondary,
    paddingVertical: 10,
  },

});

export default NightTimeAnalyticsScreen;
