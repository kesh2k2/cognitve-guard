
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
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

import {
  Svg,
  Path,
} from 'react-native-svg';

import type {
  DetailedAnalyticsParams,
} from '../../navigation/types';

import {
  getAppSessionAnalytics,
} from '../../services/usage/sessionAnalyticsService';

import type {
  SessionAnalytics,
} from '../../services/usage/sessionAnalyticsService';

import {
  calculateSessionTimeline,
} from '../../services/usage/sessionTimelineService';

import InteractiveSessionTimeline
  from './InteractiveSessionTimeline';

import colors from '../../theme/colors';

type Props = {
  route: {
    params: DetailedAnalyticsParams;
  };

  navigation: {
    goBack: () => void;
  };
};

const GREEN = '#145C3C';
const REFRESH_INTERVAL = 5000;

type DateSelection = {
  periodKey: string;
  date: string;
};

function formatDate(
  date: string,
): string {
  return new Date(
    `${date}T00:00:00`,
  ).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function ArrowIcon({
  direction,
  color = GREEN,
}: {
  direction: 'left' | 'right';
  color?: string;
}) {
  return (
    <Svg
      width={20}
      height={20}
      viewBox="0 0 24 24">

      <Path
        d={
          direction === 'left'
            ? 'M15 18l-6-6 6-6'
            : 'M9 18l6-6-6-6'
        }
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

    </Svg>
  );
}

export default function SessionTimelineScreen({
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

  const periodKey = JSON.stringify([
    packageName,
    startDate,
    endDate,
  ]);

  const [result, setResult] =
    useState<{
      key: string;
      data: SessionAnalytics;
      updatedAt: Date;
    } | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [refreshing, setRefreshing] =
    useState(false);

  const [error, setError] =
    useState(false);

  const [iconFailed, setIconFailed] =
    useState(false);

  const [selection, setSelection] =
    useState<DateSelection | null>(null);

  const mountedRef = useRef(false);

  const runningRef = useRef(false);

  const requestIdRef = useRef(0);

  const currentResult =
    result?.key === periodKey
      ? result
      : null;

  const analytics =
    currentResult?.data ?? null;

  const lastUpdated =
    currentResult?.updatedAt ?? null;

  const periodLabel =
    period === 'today'
      ? 'Today'
      : period === 'week'
        ? 'Week'
        : 'Month';

  /**
   * Reuse the existing local
   * session analytics service.
   */

  const loadAnalytics = useCallback(
    async (
      mode:
        | 'initial'
        | 'silent'
        | 'manual' = 'silent',
    ) => {
      if (
        !mountedRef.current ||
        !focused ||
        runningRef.current ||
        AppState.currentState !== 'active'
      ) {
        return;
      }

      runningRef.current = true;

      const requestId =
        ++requestIdRef.current;

      if (mode === 'initial') {
        setLoading(true);
      }

      if (mode === 'manual') {
        setRefreshing(true);
      }

      try {
        const data =
          await getAppSessionAnalytics(
            packageName,
            startDate,
            endDate,
          );

        if (
          !mountedRef.current ||
          requestId !== requestIdRef.current
        ) {
          return;
        }

        setResult({
          key: periodKey,
          data,
          updatedAt: new Date(),
        });

        setError(false);

      } catch (err) {
        if (
          mountedRef.current &&
          requestId === requestIdRef.current
        ) {
          setError(true);

          console.error(
            'Unable to load session timeline:',
            err,
          );
        }

      } finally {
        if (
          requestId === requestIdRef.current
        ) {
          runningRef.current = false;

          if (mountedRef.current) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      }
    },
    [
      focused,
      packageName,
      startDate,
      endDate,
      periodKey,
    ],
  );

  /**
   * Refresh only while the screen
   * is focused and the app is active.
   */

  useEffect(() => {
    if (!focused) {
      return;
    }

    mountedRef.current = true;

    runningRef.current = false;

    setLoading(true);
    setRefreshing(false);
    setError(false);

    void loadAnalytics('initial');

    const interval = setInterval(
      () => {
        if (
          AppState.currentState === 'active'
        ) {
          void loadAnalytics('silent');
        }
      },
      REFRESH_INTERVAL,
    );

    const subscription =
      AppState.addEventListener(
        'change',
        state => {
          if (state === 'active') {
            void loadAnalytics('silent');
          }
        },
      );

    return () => {
      mountedRef.current = false;

      requestIdRef.current += 1;

      runningRef.current = false;

      clearInterval(interval);

      subscription.remove();
    };
  }, [focused, loadAnalytics]);

  useEffect(() => {
    setIconFailed(false);
  }, [appIcon, packageName]);

  /**
   * Calculate timeline data locally.
   */

  const timeline = useMemo(
    () => {
      if (!analytics) {
        return null;
      }

      return calculateSessionTimeline(
        analytics,
      );
    },
    [analytics],
  );

  /**
   * Default to the latest date
   * within the selected period.
   *
   * Preserve the user's selected date
   * during automatic refresh.
   */

  const selectedDate =
    selection?.periodKey === periodKey
      ? selection.date
      : endDate;

  const selectedIndex =
    timeline?.days.findIndex(
      day => day.date === selectedDate,
    ) ?? -1;

  const currentIndex =
    selectedIndex >= 0
      ? selectedIndex
      : Math.max(
          0,
          (timeline?.days.length ?? 1) - 1,
        );

  const selectedDay =
    timeline?.days[currentIndex] ?? null;

  const canGoPrevious =
    currentIndex > 0;

  const canGoNext =
    timeline !== null &&
    currentIndex <
      timeline.days.length - 1;

  const selectDate = (
    date: string,
  ) => {
    setSelection({
      periodKey,
      date,
    });
  };

  const changeDay = (
    direction: -1 | 1,
  ) => {
    const nextIndex =
      currentIndex + direction;

    const nextDay =
      timeline?.days[nextIndex];

    if (nextDay) {
      selectDate(nextDay.date);
    }
  };

  return (
    <View
      style={[
        s.root,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}>

      {/* Fixed navigation header */}

      <View style={s.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() =>
            navigation.goBack()
          }
          style={({pressed}) => [
            s.backButton,
            pressed && s.pressed,
          ]}>

          <ArrowIcon direction="left" />

        </Pressable>

        <View style={s.headerContent}>
          <Text style={s.headerTitle}>
            Activity Timeline
          </Text>

          <Text style={s.headerSubtitle}>
            Explore your recorded app visits
          </Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() =>
              void loadAnalytics('manual')
            }
            tintColor={GREEN}
            colors={[GREEN]}
          />
        }>

        {/* Application profile */}

        <View style={s.profileCard}>
          <View style={s.profileRow}>

            {appIcon && !iconFailed ? (
              <Image
                source={{uri: appIcon}}
                style={s.appIcon}
                onError={() =>
                  setIconFailed(true)
                }
              />
            ) : (
              <View style={s.fallbackIcon}>
                <Text style={s.fallbackText}>
                  {appName
                    .charAt(0)
                    .toUpperCase()}
                </Text>
              </View>
            )}

            <View style={s.profileContent}>
              <Text
                style={s.appName}
                numberOfLines={2}>
                {appName}
              </Text>

              <Text
                style={s.small}
                numberOfLines={1}>
                {packageName}
              </Text>
            </View>

            <View style={s.periodBadge}>
              <Text style={s.periodText}>
                {periodLabel}
              </Text>
            </View>

          </View>

          <View style={s.divider} />

          <Text style={s.small}>
            Selected period
          </Text>

          <Text style={s.heading}>
            {startDate === endDate
              ? formatDate(startDate)
              : `${formatDate(startDate)} — ${formatDate(endDate)}`}
          </Text>

        </View>

        {/* Refresh status */}

        {lastUpdated && (
          <View style={s.statusCard}>
            <View
              style={[
                s.statusDot,
                error && s.warningDot,
              ]}
            />

            <View style={s.statusContent}>
              <Text style={s.statusTitle}>
                {error
                  ? 'Showing last available data'
                  : 'Automatic refresh enabled'}
              </Text>

              <Text style={s.small}>
                Last checked at{' '}
                {lastUpdated.toLocaleTimeString()}
              </Text>
            </View>
          </View>
        )}

        {/* Loading state */}

        {loading && !analytics && (
          <View style={s.loadingCard}>
            <ActivityIndicator
              size="large"
              color={GREEN}
            />

            <Text style={s.heading}>
              Preparing your timeline
            </Text>

            <Text style={s.muted}>
              Analysing recorded app visits.
            </Text>
          </View>
        )}

        {/* Error state */}

        {error && (
          <View style={s.errorCard}>
            <Text style={s.errorTitle}>
              Unable to refresh timeline
            </Text>

            <Text style={s.muted}>
              Check Usage Access permission
              and try again.
            </Text>

            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void loadAnalytics('manual')
              }
              style={({pressed}) => [
                s.retryButton,
                pressed && s.pressed,
              ]}>

              <Text style={s.retryText}>
                Try again
              </Text>

            </Pressable>
          </View>
        )}

        {/* Date navigation */}

        {timeline && selectedDay && (
          <>

            <View style={s.dateCard}>
              <Text style={s.eyebrow}>
                EXPLORE YOUR ACTIVITY
              </Text>

              <View style={s.dateHeader}>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Previous day"
                  accessibilityState={{
                    disabled: !canGoPrevious,
                  }}
                  disabled={!canGoPrevious}
                  onPress={() =>
                    changeDay(-1)
                  }
                  style={({pressed}) => [
                    s.dateArrow,
                    !canGoPrevious &&
                      s.disabledButton,
                    pressed && s.pressed,
                  ]}>

                  <ArrowIcon
                    direction="left"
                  />

                </Pressable>

                <View style={s.dateHeaderContent}>
                  <Text style={s.selectedDate}>
                    {formatDate(
                      selectedDay.date,
                    )}
                  </Text>

                  <Text style={s.small}>
                    {selectedDay.isToday
                      ? 'Today'
                      : selectedDay.dayLabel}
                    {' · '}
                    Day {currentIndex + 1}
                    {' of '}
                    {timeline.periodDays}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next day"
                  accessibilityState={{
                    disabled: !canGoNext,
                  }}
                  disabled={!canGoNext}
                  onPress={() =>
                    changeDay(1)
                  }
                  style={({pressed}) => [
                    s.dateArrow,
                    !canGoNext &&
                      s.disabledButton,
                    pressed && s.pressed,
                  ]}>

                  <ArrowIcon
                    direction="right"
                  />

                </Pressable>

              </View>

              {timeline.days.length > 1 && (
                <>
                  <ScrollView
                    horizontal
                    nestedScrollEnabled
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={
                      s.dateStrip
                    }>

                    {timeline.days.map(day => {
                      const isSelected =
                        day.date ===
                        selectedDay.date;

                      return (
                        <Pressable
                          key={day.date}
                          accessibilityRole="button"
                          accessibilityState={{
                            selected: isSelected,
                          }}
                          accessibilityLabel={
                            `${formatDate(day.date)}, ` +
                            `${day.sessionCount} recorded visits`
                          }
                          onPress={() =>
                            selectDate(day.date)
                          }
                          style={({pressed}) => [
                            s.dateChip,
                            isSelected &&
                              s.activeDateChip,
                            pressed && s.pressed,
                          ]}>

                          <Text
                            style={[
                              s.chipDay,
                              isSelected &&
                                s.activeChipText,
                            ]}>
                            {day.dayLabel}
                          </Text>

                          <Text
                            style={[
                              s.chipDate,
                              isSelected &&
                                s.activeChipText,
                            ]}>
                            {day.dateLabel}
                          </Text>

                          <View
                            style={[
                              s.activityDot,
                              day.hasRecordedUsage &&
                                s.recordedDot,
                              isSelected &&
                                day.hasRecordedUsage &&
                                s.activeRecordedDot,
                            ]}
                          />

                        </Pressable>
                      );
                    })}

                  </ScrollView>

                  <View style={s.legendRow}>
                    <View
                      style={[
                        s.activityDot,
                        s.recordedDot,
                      ]}
                    />

                    <Text style={s.small}>
                      Recorded activity
                    </Text>

                    <View style={s.activityDot} />

                    <Text style={s.small}>
                      No recorded activity
                    </Text>
                  </View>

                  <Text style={s.small}>
                    Swipe to explore other dates.
                  </Text>
                </>
              )}

            </View>

            {/* Reusable interactive timeline */}

            <InteractiveSessionTimeline
              key={`${periodKey}:${selectedDay.date}`}
              day={selectedDay}
            />

          </>
        )}

        {/* Privacy information */}

        <View style={s.privacyCard}>
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24">

            <Path
              d="M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3z"
              stroke={GREEN}
              strokeWidth={1.7}
              strokeLinejoin="round"
              fill="none"
            />

            <Path
              d="M8.5 12l2.5 2.5 4.5-5"
              stroke={GREEN}
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />

          </Svg>

          <View style={s.privacyContent}>
            <Text style={s.statusTitle}>
              Private by design
            </Text>

            <Text style={s.muted}>
              Your activity timeline is
              calculated from usage records
              stored locally on your device.
              No external server is required.
            </Text>
          </View>
        </View>

        <Text style={s.footer}>
          Understand your habits.
          Take control of your time.
        </Text>

      </ScrollView>

    </View>
  );
}

const s = StyleSheet.create({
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
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  backButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  headerContent: {
    flex: 1,
    gap: 4,
  },

  headerTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  headerSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
  },

  content: {
    padding: 20,
    paddingBottom: 30,
    gap: 16,
  },

  profileCard: {
    padding: 16,
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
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

  heading: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  muted: {
    fontSize: 12,
    lineHeight: 19,
    color: colors.textSecondary,
  },

  small: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
  },

  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: GREEN,
  },

  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#EAF4ED',
  },

  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#36A269',
  },

  warningDot: {
    backgroundColor: '#C68A32',
  },

  statusContent: {
    flex: 1,
    gap: 4,
  },

  statusTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: GREEN,
  },

  loadingCard: {
    padding: 28,
    gap: 12,
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },

  errorCard: {
    padding: 16,
    gap: 10,
    borderRadius: 16,
    backgroundColor: '#FFF7EC',
  },

  errorTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#8A5521',
  },

  retryButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: GREEN,
  },

  retryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },

  dateCard: {
    padding: 14,
    gap: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },

  dateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },

  dateHeaderContent: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },

  selectedDate: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    color: colors.textPrimary,
  },

  dateArrow: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF4ED',
  },

  disabledButton: {
    opacity: 0.3,
  },

  dateStrip: {
    gap: 8,
    paddingVertical: 4,
  },

  dateChip: {
    minWidth: 64,
    paddingHorizontal: 10,
    paddingVertical: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F5F8F6',
    alignItems: 'center',
    gap: 6,
  },

  activeDateChip: {
    backgroundColor: GREEN,
    borderColor: GREEN,
  },

  chipDay: {
    fontSize: 11,
    color: colors.textSecondary,
  },

  chipDate: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  activeChipText: {
    color: '#FFFFFF',
  },

  activityDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#D6DFD9',
  },

  recordedDot: {
    backgroundColor: '#36A269',
  },

  activeRecordedDot: {
    backgroundColor: '#B8DFCA',
  },

  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },

  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#EAF4ED',
  },

  privacyContent: {
    flex: 1,
    gap: 5,
  },

  footer: {
    fontSize: 11,
    lineHeight: 18,
    textAlign: 'center',
    color: colors.textSecondary,
    paddingVertical: 10,
  },

  pressed: {
    opacity: 0.7,
  },
});
