
import React, {
  useCallback,
  useEffect,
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

import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack';

import type {
  RootStackParamList,
} from '../../navigation/types';

import {
  getAppSessionAnalytics,
} from '../../services/usage/sessionAnalyticsService';

import type {
  SessionAnalytics,
} from '../../services/usage/sessionAnalyticsService';

import HourlyUsageIntelligence from './HourlyUsageIntelligence';
import InteractiveHourlyHeatmap from './InteractiveHourlyHeatmap';

import colors from '../../theme/colors';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'HourlyAnalytics'
>;

const GREEN = '#145C3C';

const REFRESH_INTERVAL = 5000;

function HourlyAnalyticsScreen({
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

  const [iconFailed, setIconFailed] =
    useState(false);

  const [lastUpdated, setLastUpdated] =
    useState<Date | null>(null);

  const mountedRef = useRef(false);

  const runningRef = useRef(false);

  const requestIdRef = useRef(0);

  const periodLabel =
    period === 'today'
      ? 'Today'
      : period === 'week'
        ? 'Week'
        : 'Month';

  /**
   * Load recorded session analytics.
   *
   * Existing local analytics services are reused.
   * No external network requests are required.
   */

  const loadAnalytics = useCallback(
    async (
      mode: 'initial' | 'silent' | 'manual' =
        'silent',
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
        const result =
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

        setAnalytics(result);

        setLastUpdated(new Date());

        setError(false);

      } catch (err) {
        if (
          mountedRef.current &&
          requestId === requestIdRef.current
        ) {
          setError(true);

          console.error(
            'Unable to load hourly analytics:',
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
    ],
  );

  /**
   * Automatically refresh only while
   * this screen is focused.
   */

  useEffect(() => {
    if (!focused) {
      return;
    }

    mountedRef.current = true;

    runningRef.current = false;

    setAnalytics(null);
    setLastUpdated(null);
    setLoading(true);
    setRefreshing(false);
    setError(false);

    void loadAnalytics('initial');

    const interval = setInterval(() => {
      if (AppState.currentState === 'active') {
        void loadAnalytics('silent');
      }
    }, REFRESH_INTERVAL);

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

  const handleRefresh = () => {
    void loadAnalytics('manual');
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

      {/* Fixed navigation header */}

      <View style={styles.header}>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
          style={({pressed}) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}>

          <View style={styles.backArrow} />

        </Pressable>

        <View style={styles.headerContent}>

          <Text style={styles.headerTitle}>
            Hourly Intelligence
          </Text>

          <Text style={styles.headerSubtitle}>
            Discover your daily activity patterns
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

        <View style={styles.profileCard}>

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
                style={styles.packageName}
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

          <Text style={styles.dateLabel}>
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
            DISCOVER YOUR DAILY RHYTHM
          </Text>

          <Text style={styles.introTitle}>
            When do you spend your time?
          </Text>

          <Text style={styles.description}>
            Discover your busiest hours and understand
            how your recorded app usage changes
            throughout the day.
          </Text>

        </View>

        {/* Automatic refresh information */}

        {lastUpdated && (
          <View style={styles.statusCard}>

            <View
              style={[
                styles.statusDot,
                error && styles.warningDot,
              ]}
            />

            <View style={styles.statusContent}>

              <Text style={styles.statusTitle}>
                {error
                  ? 'Showing last available data'
                  : 'Automatic refresh enabled'}
              </Text>

              <Text style={styles.statusText}>
                Last checked at{' '}
                {lastUpdated.toLocaleTimeString()}
              </Text>

            </View>

          </View>
        )}

        {/* Initial loading state */}

        {loading && !analytics && (
          <View style={styles.loadingCard}>

            <ActivityIndicator
              size="large"
              color={GREEN}
            />

            <Text style={styles.loadingTitle}>
              Analysing your activity
            </Text>

            <Text style={styles.description}>
              Preparing your hourly usage patterns.
            </Text>

          </View>
        )}

        {/* Error state */}

        {error && (
          <View style={styles.errorCard}>

            <Text style={styles.errorTitle}>
              Unable to refresh analytics
            </Text>

            <Text style={styles.description}>
              Your usage information could not be
              refreshed. Check Usage Access permission
              and try again.
            </Text>

            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void loadAnalytics('manual')
              }
              style={styles.retryButton}>

              <Text style={styles.retryText}>
                Try again
              </Text>

            </Pressable>

          </View>
        )}

        {/* Existing hourly intelligence component */}

        {analytics && (
          <HourlyUsageIntelligence
            analytics={analytics}
          />
        )}

        {/* Interactive hourly heatmap */}

        {analytics && (
          <InteractiveHourlyHeatmap analytics={analytics} />
        )}

        {/* Night-time analytics navigation */}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Explore night-time activity"
          onPress={() =>
            navigation.navigate(
              'NightTimeAnalytics',
              {
                packageName,
                appName,
                appIcon,
                startDate,
                endDate,
                period,
              },
            )
          }
          style={({pressed}) => [
            styles.nightCard,
            pressed && styles.pressed,
          ]}>

          <View style={styles.nightIcon}>

            <View style={styles.moonShape} />

            <View style={styles.moonCutout} />

          </View>

          <View style={styles.nightContent}>

            <Text style={styles.nightTitle}>
              Night-time Intelligence
            </Text>

            <Text style={styles.nightDescription}>
              Explore your activity during
              late-night hours.
            </Text>

          </View>

          <View style={styles.chevron} />

        </Pressable>

        {/* Privacy information */}

        <View style={styles.privacyCard}>

          <View style={styles.privacyDot} />

          <View style={styles.privacyContent}>

            <Text style={styles.privacyTitle}>
              Private by design
            </Text>

            <Text style={styles.description}>
              Hourly analytics are calculated using
              recorded sessions stored locally on
              your device.
            </Text>

          </View>

        </View>

        <Text style={styles.footer}>
          Understand your time. Build better habits.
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
    backgroundColor: colors.background,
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

  pressed: {
    opacity: 0.7,
  },

  headerContent: {
    flex: 1,
    gap: 3,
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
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

  packageName: {
    fontSize: 11,
    color: colors.textSecondary,
  },

  periodBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#E4F0E8',
    borderRadius: 10,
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

  dateLabel: {
    fontSize: 11,
    color: colors.textSecondary,
  },

  dateValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  introduction: {
    gap: 9,
    paddingVertical: 8,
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

  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4ED',
    padding: 12,
    borderRadius: 14,
    gap: 10,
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
    fontSize: 12,
    fontWeight: '600',
    color: GREEN,
  },

  statusText: {
    fontSize: 11,
    color: colors.textSecondary,
  },

  loadingCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 28,
    alignItems: 'center',
    gap: 12,
  },

  loadingTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  errorCard: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: '#FFF7EC',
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

  nightCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#173E35',
    borderRadius: 20,
    padding: 18,
    gap: 14,
  },

  nightIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#31574D',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },

  moonShape: {
    width: 23,
    height: 23,
    borderRadius: 12,
    backgroundColor: '#B8DFCA',
  },

  moonCutout: {
    position: 'absolute',
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: '#31574D',
    top: 5,
    right: 5,
  },

  nightContent: {
    flex: 1,
    gap: 6,
  },

  nightTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  nightDescription: {
    fontSize: 12,
    lineHeight: 18,
    color: '#B8DFCA',
  },

  chevron: {
    width: 10,
    height: 10,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderColor: '#B8DFCA',
    transform: [{rotate: '45deg'}],
  },

  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#EAF4ED',
    padding: 16,
    borderRadius: 16,
    gap: 10,
  },

  privacyDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: GREEN,
    marginTop: 5,
  },

  privacyContent: {
    flex: 1,
    gap: 5,
  },

  privacyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: GREEN,
  },

  footer: {
    fontSize: 11,
    lineHeight: 18,
    textAlign: 'center',
    color: colors.textSecondary,
    paddingVertical: 10,
  },

});

export default HourlyAnalyticsScreen;
