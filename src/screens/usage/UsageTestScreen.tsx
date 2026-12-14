import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {useNavigation} from '@react-navigation/native';
import type {BottomTabScreenProps} from '@react-navigation/bottom-tabs';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {AppUsageFeature, MainTabParamList, RootStackParamList} from '../../navigation/types';
import {appFeatureLabels, openAppUsage} from '../../navigation/usageDestinations';
import {metricLabels} from '../../components/analytics/metricHelp';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path} from 'react-native-svg';
import {CONTENT_INTELLIGENCE_VISIBLE} from '../../config/featureFlags';


import {
  AppUsage,
  getTodayUsageSnapshot,
  getTotalUsageTime,
  UsageSnapshot,
} from '../../services/usage/usageService';

import {getUsageDayTotalsSnapshot, getRecentDateRange, formatLocalDate, HistoricalAppUsage} from '../../services/usage/usageHistoryService';

import colors from '../../theme/colors';
import typography from '../../theme/typography';
import UsageAccessGate from './UsageAccessGate';
import {useFocusedUsageRefresh} from '../../hooks/useFocusedUsageRefresh';
import type {UsageRefreshMode} from '../../hooks/useFocusedUsageRefresh';
import type {AnalyticsPeriod} from '../../services/usage/appAnalyticsService';
import {compareUsagePeriods, comparisonDateRange, usageComparisonCaption} from '../../services/usage/usageComparisonService';
import type {UsageComparison} from '../../services/usage/usageComparisonService';
import {getUsageRangeSnapshot} from '../../services/usage/usageRangeService';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';
import {MotionEntrance, useReducedMotion} from '../../components/motion';
import {GradientFill} from '../dashboard/components/DashboardArt';

function formatUsageTime(
  milliseconds: number,
): string {
  if (milliseconds > 0 && milliseconds < 60000) {
    return '<1m';
  }
  const totalMinutes = Math.floor(
    milliseconds / (1000 * 60),
  );

  const hours = Math.floor(
    totalMinutes / 60,
  );

  const minutes = totalMinutes % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  return `${minutes}m`;
}

function getAppName(
  packageName: string,
): string {
  const appNames: Record<string, string> = {
    'com.google.android.youtube': 'YouTube',
    'com.android.chrome': 'Chrome',
    'com.instagram.android': 'Instagram',
    'com.whatsapp': 'WhatsApp',
    'com.facebook.katana': 'Facebook',
    'com.tiktok': 'TikTok',
    'com.zhiliaoapp.musically': 'TikTok',
    'com.google.android.gm': 'Gmail',
    'com.google.android.apps.maps': 'Google Maps',
    'com.google.android.apps.photos': 'Google Photos',
    'com.google.android.googlequicksearchbox':
      'Google',
  };

  if (appNames[packageName]) {
    return appNames[packageName];
  }

  const parts = packageName.split('.');

  const lastPart =
    parts[parts.length - 1] || packageName;

  return lastPart
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, letter =>
      letter.toUpperCase(),
    );
}

function formatTotalTime(
  milliseconds: number,
): string {
  const totalMinutes = Math.floor(
    milliseconds / (1000 * 60),
  );

  const hours = Math.floor(
    totalMinutes / 60,
  );

  const minutes = totalMinutes % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  return `${minutes}m`;
}

function usageLoadError(status: UsageSnapshot['status']): string {
  if (status === 'permission-revoked') return 'Usage Access was removed. Check Android Settings.';
  if (status === 'permission-denied') return 'Enable Usage Access in Android Settings.';
  return 'Failed to load application usage.';
}

function TodayUsageScreen({appFeature}: {appFeature?: AppUsageFeature}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const reduceMotion = useReducedMotion();
  const reduced = useRef(reduceMotion);
  const activeAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const [snapshot, setSnapshot] = useState<Extract<UsageSnapshot, {apps: AppUsage[]}> | null>(null);

  const [loading, setLoading] =
    useState(false);

  const [refreshing, setRefreshing] =
    useState(false);

  const [error, setError] = useState('');
  const [showAllApps, setShowAllApps] = useState(false);

  const hasLoadedUsage = useRef(false);
  const knownIcons = useRef(new Map<string, string>());

  const fadeAnimation = useRef(
    new Animated.Value(1),
  ).current;

  const slideAnimation = useRef(
    new Animated.Value(0),
  ).current;

  const progressAnimation = useRef(
    new Animated.Value(1),
  ).current;
  useEffect(() => {
    reduced.current = reduceMotion;
    if (reduceMotion) {
      activeAnimation.current?.stop();
      fadeAnimation.setValue(1);
      slideAnimation.setValue(0);
      progressAnimation.setValue(1);
    }
    return () => activeAnimation.current?.stop();
  }, [fadeAnimation, progressAnimation, reduceMotion, slideAnimation]);

  const loadUsage = useCallback(
    async (mode: UsageRefreshMode, isCurrent: () => boolean) => {
      const shouldAnimate = !hasLoadedUsage.current && !reduced.current;
      setRefreshing(mode === 'manual');
      if (!hasLoadedUsage.current) setLoading(true);

      setError('');

      try {
        const result = await getTodayUsageSnapshot(mode === 'poll' ? knownIcons.current : undefined);
        if (!isCurrent()) {
          return;
        }

        if (!('apps' in result)) {
          knownIcons.current.clear();
          setSnapshot(null);
          setError(usageLoadError(result.status));
          return;
        }
        knownIcons.current = new Map(result.apps.flatMap(app => app.appIcon ? [[app.packageName, app.appIcon]] : []));
        setSnapshot(result);

        if (shouldAnimate) {
          fadeAnimation.setValue(0);
          slideAnimation.setValue(6);
          progressAnimation.setValue(0);

          activeAnimation.current = Animated.parallel([
            Animated.timing(
              fadeAnimation,
              {
                toValue: 1,
                duration: 240,
                easing:
                  Easing.out(
                    Easing.cubic,
                  ),
                useNativeDriver: true,
              },
            ),

            Animated.timing(
              slideAnimation,
              {
                toValue: 0,
                duration: 240,
                easing:
                  Easing.out(
                    Easing.cubic,
                  ),
                useNativeDriver: true,
              },
            ),

            Animated.timing(
              progressAnimation,
              {
                toValue: 1,
                duration: 250,
                easing:
                  Easing.out(
                    Easing.cubic,
                  ),
                useNativeDriver: false,
              },
            ),
          ]);
          activeAnimation.current.start();
        }
        hasLoadedUsage.current = true;
      } catch {
        if (!isCurrent()) {
          return;
        }
        knownIcons.current.clear();
        setSnapshot(null);
        setError(usageLoadError('error'));
      } finally {
        if (isCurrent()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [
      fadeAnimation,
      slideAnimation,
      progressAnimation,
    ],
  );

  const refreshUsage = useFocusedUsageRefresh(loadUsage);

  const usage = snapshot?.apps ?? [];
  const coverage = snapshot?.status ?? 'unavailable';
  const totalUsage = snapshot?.elapsedActiveMs ?? snapshot?.appAttributedMs ?? 0;
  const includesEstimate = usage.some(app => (app.provisionalMs ?? 0) > 0);
  const totalCaption = snapshot?.source === 'legacy-live-estimate'
    ? 'App-attributed estimate from an older Android build'
    : coverage === 'partial' ? 'Partial tracking' : 'of app activity today';
  const estimateCaption = coverage === 'partial'
    ? `Partial tracking · ${metricLabels.live}`
    : `${metricLabels.live} included`;

  const topApps = usage.slice(0, 5);
  const isExpanded = showAllApps && usage.length > 5;
  const displayedApps = isExpanded ? usage : topApps;

  const highestUsage =
    topApps.length > 0
      ? topApps[0]
          .totalTimeInForeground
      : 0;

  const averageUsage =
    usage.length > 0
      ? totalUsage / usage.length
      : 0;

  const handleRefresh = refreshUsage;

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={
          styles.content
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={ui.paint(colors.primary, 'accent')}
          />
        }>

        {/* Header */}
        <Animated.View
          style={[
            styles.header,
            {
              opacity: fadeAnimation,
              transform: [
                {
                  translateY:
                    slideAnimation,
                },
              ],
            },
          ]}>
          <View>
            <Text style={styles.eyebrow}>
              DIGITAL WELLBEING
            </Text>

            <Text style={styles.title}>
              Today's Usage
            </Text>

            <Text style={styles.subtitle}>
              Understand how your screen time
              is being spent.
            </Text>
          </View>

          <View
            style={styles.todayBadge}>
            <Text
              style={
                styles.todayBadgeText
              }>
              TODAY
            </Text>
          </View>
        </Animated.View>

        {/* Total Usage Card */}
        {usage.length > 0 && (
          <Animated.View
            style={[
              styles.totalCard,
              {backgroundColor: ui.heroEnd},
              {
                opacity: fadeAnimation,
                transform: [
                  {
                    translateY:
                      slideAnimation,
                  },
                ],
              },
            ]}>

            <View pointerEvents="none" style={[StyleSheet.absoluteFill, {borderRadius: 24, overflow: 'hidden'}]}>
              <GradientFill start={ui.heroStart} end={ui.heroEnd} />
            </View>
            <View
              style={
                styles.totalCardHeader
              }>
              <View style={styles.summaryHeading}>
                <Text
                  style={
                    styles.totalLabel
                  }>
                  {snapshot?.elapsedActiveMs === null ? 'Recorded App Time' : metricLabels.phone}
                </Text>

                <Text
                  style={
                    styles.totalDescription
                  }>
                  Across your tracked apps
                </Text>
              </View>

              <View
                style={
                  styles.totalIcon
                }>
                <View
                  style={
                    styles.clockOuter
                  }>
                  <View
                    style={
                      styles.clockHandVertical
                    }
                  />

                  <View
                    style={
                      styles.clockHandHorizontal
                    }
                  />
                </View>
              </View>
            </View>

            <View
              style={
                styles.totalTimeContainer
              }>
              <Text
                style={
                  styles.totalTime
                }>
                {formatTotalTime(
                  totalUsage,
                )}
              </Text>

              <Text
                style={
                  styles.totalTimeCaption
                }>
                {includesEstimate ? estimateCaption : totalCaption}
              </Text>
            </View>

            <View
              style={
                styles.progressTrack
              }>
              <Animated.View
                style={[
                  styles.progressFill,
                  {
                    width:
                      progressAnimation.interpolate(
                        {
                          inputRange: [
                            0,
                            1,
                          ],
                          outputRange: [
                            '0%',
                            '100%',
                          ],
                        },
                      ),
                  },
                ]}
              />
            </View>

            <View
              style={
                styles.totalFooter
              }>
              <View style={[styles.summaryStat, {backgroundColor: ui.category('mint').surface}]}>
                <Text
                  style={
                    [styles.footerValue, {color: ui.category('mint').ink}]
                  }>
                  {usage.length}
                </Text>

                <Text
                  style={
                    [styles.footerLabel, {color: ui.category('mint').ink}]
                  }>
                  tracked apps
                </Text>
              </View>

              <View
                style={
                  styles.footerDivider
                }
              />

              <View style={[styles.summaryStat, {backgroundColor: ui.category('blue').surface}]}>
                <Text
                  style={
                    [styles.footerValue, {color: ui.category('blue').ink}]
                  }>
                  {formatUsageTime(
                    highestUsage,
                  )}
                </Text>

                <Text
                  style={
                    [styles.footerLabel, {color: ui.category('blue').ink}]
                  }>
                  highest usage
                </Text>
              </View>

              <View
                style={
                  styles.footerDivider
                }
              />

              <View style={[styles.summaryStat, {backgroundColor: ui.category('violet').surface}]}>
                <Text
                  style={
                    [styles.footerValue, {color: ui.category('violet').ink}]
                  }>
                  {formatUsageTime(
                    averageUsage,
                  )}
                </Text>

                <Text
                  style={
                    [styles.footerLabel, {color: ui.category('violet').ink}]
                  }>
                  average app
                </Text>
              </View>
            </View>
          </Animated.View>
        )}

        {/* Loading */}
        {loading && (
          <View
            style={
              styles.loadingContainer
            }>
            <ActivityIndicator
              size="large"
              color={ui.paint(colors.primary, 'graphic')}
            />

            <Text
              style={
                styles.loadingText
              }>
              Reading today's usage...
            </Text>
          </View>
        )}

        {/* Error */}
        {error !== '' && !loading && (
          <View
            style={
              styles.errorCard
            }>
            <View
              style={
                styles.errorIndicator
              }
            />

            <View
              style={
                styles.errorContent
              }>
              <Text
                style={
                  styles.errorTitle
                }>
                Unable to load usage
              </Text>

              <Text
                style={
                  styles.errorText
                }>
                {error}
              </Text>
            </View>

            <Pressable
              onPress={() =>
                refreshUsage()
              }
              style={({pressed}) => [
                styles.retryButton,
                pressed &&
                  styles.retryButtonPressed,
              ]}>
              <Text
                style={
                  styles.retryText
                }>
                Retry
              </Text>
            </Pressable>
          </View>
        )}

        {/* Empty */}
        {!loading &&
          error === '' &&
          usage.length === 0 && (
            <View
              style={
                styles.emptyCard
              }>
              <View
                style={
                  styles.emptyIcon
                }>
                <View
                  style={
                    styles.emptyClock
                  }
                />
              </View>

              <Text
                style={
                  styles.emptyTitle
                }>
                {coverage === 'observed' ? 'No usage recorded today' : 'Tracking is incomplete'}
              </Text>

              <Text
                style={
                  styles.emptyText
                }>
                {coverage === 'observed'
                  ? 'No tracked app activity was recorded in the observed period.'
                  : 'Android did not provide enough usage events to determine today’s total.'}
              </Text>

              <Pressable
                onPress={() =>
                  refreshUsage()
                }
                style={({pressed}) => [
                  styles.button,
                  pressed &&
                    styles.buttonPressed,
                ]}>
                <Text
                  style={
                    styles.buttonText
                  }>
                  Load Usage
                </Text>
              </Pressable>
            </View>
          )}

        {/* Top Apps */}
        {topApps.length > 0 && (
          <Animated.View
            style={[
              styles.appsSection,
              {
                opacity: fadeAnimation,
                transform: [
                  {
                    translateY:
                      slideAnimation,
                  },
                ],
              },
            ]}>

            <View
              style={
                styles.sectionHeader
              }>
              <View>
                <Text
                  style={
                    styles.sectionTitle
                  }>
                  {isExpanded ? 'All Used Apps' : 'Most Used Apps'}
                </Text>

                <Text
                  style={
                    styles.sectionSubtitle
                  }>
                  {isExpanded ? 'All tracked activity today' : 'Your top activity today'}
                </Text>
              </View>

              <View
                style={
                  styles.topCountBadge
                }>
                <Text
                  style={
                    styles.topCountText
                  }>
                  {isExpanded ? `ALL ${usage.length}` : `TOP ${topApps.length}`}
                </Text>
              </View>
            </View>

            <View
              style={
                styles.appsCard
              }>
              {displayedApps.map(
                (app, index) => {
                  const percentage =
                    highestUsage > 0
                      ? app.totalTimeInForeground /
                        highestUsage
                      : 0;

                  return (
                    <AnimatedAppRow
                      key={app.packageName}
                      appFeature={appFeature}
                      app={app}
                      index={index}
                      percentage={
                        percentage
                      }
                      totalUsage={
                        totalUsage
                      }
                    />
                  );
                },
              )}
              {usage.length > 5 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{expanded: isExpanded}}
                  onPress={() => setShowAllApps(previous => !previous)}
                  style={({pressed}) => [
                    styles.viewAllButton,
                    pressed && styles.retryButtonPressed,
                  ]}>
                  <Text style={styles.viewAllText}>
                    {isExpanded ? 'Show Less' : `View All Apps (${usage.length})`}
                  </Text>
                </Pressable>
              )}
            </View>
          </Animated.View>
        )}

        {/* Insight Card */}
        {usage.length > 0 && (
          <Animated.View
            style={[
              styles.insightCard,
              {
                opacity: fadeAnimation,
                transform: [
                  {
                    translateY:
                      slideAnimation,
                  },
                ],
              },
            ]}>

            <View
              style={
                styles.insightIcon
              }>
              <View
                style={
                  styles.insightDot
                }
              />

              <View
                style={
                  styles.insightLine
                } />
            </View>

            <View
              style={
                styles.insightContent
              }>
              <Text
                style={
                  styles.insightTitle
                }>
                Your usage snapshot
              </Text>

              <Text
                style={
                  styles.insightText
                }>
                {topApps.length > 0
                  ? `${topApps[0].appName || getAppName(
                      topApps[0].packageName,
                    )} is your most used app today with ${formatUsageTime(
                      topApps[0]
                        .totalTimeInForeground,
                    )} of activity.`
                  : 'Your usage data is ready for analysis.'}
              </Text>
            </View>
          </Animated.View>
        )}

        <Text
          style={
            styles.privacyNote
          }>
          Usage data is processed locally
          on your device.
        </Text>
      </ScrollView>
    </View>
  );
}

function AnimatedAppRow({
  app,
  index,
  percentage,
  initialPeriod,
  appFeature,
}: {
  app: AppUsage;
  index: number;
  percentage: number;
  totalUsage: number;
  initialPeriod?: AnalyticsPeriod;
  appFeature?: AppUsageFeature;
}) {
  const styles = useThemedStyles(stylesBase);
  const reduceMotion = useReducedMotion();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const rowAnimation = useRef(
    new Animated.Value(1),
  ).current;

  const barAnimation = useRef(
    new Animated.Value(percentage),
  ).current;

  useEffect(() => {
    if (reduceMotion) {
      rowAnimation.setValue(1);
      barAnimation.setValue(percentage);
      return;
    }
    const delay = Math.min(index, 4) * 90;

    const transition = Animated.parallel([
      Animated.timing(
        rowAnimation,
        {
          toValue: 1,
          duration: 450,
          delay,
          easing:
            Easing.out(
              Easing.cubic,
            ),
          useNativeDriver: true,
        },
      ),

      Animated.timing(
        barAnimation,
        {
          toValue: percentage,
          duration: 700,
          delay: delay + 120,
          easing:
            Easing.out(
              Easing.cubic,
            ),
          useNativeDriver: false,
        },
      ),
    ]);
    transition.start();
    return () => transition.stop();
  }, [
    rowAnimation,
    barAnimation,
    index,
    percentage,
    reduceMotion,
  ]);

  const translateY =
    rowAnimation.interpolate({
      inputRange: [0, 1],
      outputRange: [15, 0],
    });

  const opacity =
    rowAnimation.interpolate({
      inputRange: [0, 1],
      outputRange: [0, 1],
    });

  const width =
    barAnimation.interpolate({
      inputRange: [0, 1],
      outputRange: ['4%', '100%'],
    });

  const appName = app.appName || getAppName(
    app.packageName,
  );

  const iconUri = app.appIcon
    ? (app.appIcon.startsWith('data:image/')
        ? app.appIcon
        : `data:image/png;base64,${app.appIcon}`)
    : undefined;
  const [failedIconUri, setFailedIconUri] = useState<string | undefined>(undefined);

  return (
    <Animated.View
      style={[
        styles.appRow,
        {
          opacity,
          transform: [
            {
              translateY,
            },
          ],
        },
      ]}>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View analytics for ${appName}`}
        accessibilityHint={appFeature ? `Opens ${appFeatureLabels[appFeature]}` : 'Opens detailed app usage analytics'}
        onPress={() => openAppUsage(navigation, {
          packageName: app.packageName,
          appName,
          appIcon: failedIconUri === iconUri ? undefined : iconUri,
          initialPeriod,
        }, appFeature)}
        style={({pressed}) => ({opacity: pressed ? 0.65 : 1})}>
      <View
        style={
          styles.appTopRow
        }>
        <View
          style={
            styles.appIdentity
          }>
          {iconUri && failedIconUri !== iconUri ? (
            <Image
              source={{uri: iconUri}}
              style={styles.appIcon}
              resizeMode="contain"
              onError={() => setFailedIconUri(iconUri)}
            />
          ) : (
            <View
              style={
                styles.appNumber
              }>
              <Text
                style={
                  styles.appNumberText
                }>
                {index + 1}
              </Text>
            </View>
          )}

          <View
            style={
              styles.appNameContainer
            }>
            <Text
              style={
                styles.appName
              }
              numberOfLines={1}>
              {appName}
            </Text>

            <Text
              style={
                styles.appPackage
              }
              numberOfLines={1}>
              {app.packageName}
            </Text>
          </View>
        </View>

        <Text
          style={
            styles.appTime
          }>
          {formatUsageTime(
            app.totalTimeInForeground,
          )}
        </Text>
      </View>

      {(app.provisionalMs ?? 0) > 0 && (
        <Text style={styles.appPackage}>
          Completed {formatUsageTime(app.completedMs ?? 0)} · live estimate {formatUsageTime(app.provisionalMs ?? 0)}
        </Text>
      )}

      <View
        style={
          styles.appBarTrack
        }>
        <Animated.View
          style={[
            styles.appBarFill,
            {
              width,
            },
          ]}
        />
      </View>
      </Pressable>
    </Animated.View>
  );
}

const stylesBase = StyleSheet.create({
  summaryStat: {flex: 1, borderRadius: 10, padding: 6, minWidth: 0},
  summaryHeading: {flex: 1, minWidth: 0},
  periodContent: {flex: 1},
  container: {
    flex: 1,
    backgroundColor:
      colors.background,
  },

  content: {
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 40,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent:
      'space-between',
  },

  eyebrow: {
    fontSize: 11,
    fontWeight:
      typography.fontWeight.bold,
    letterSpacing: 1.4,
    color: colors.primary,
  },

  title: {
    marginTop: 5,
    fontSize:
      typography.fontSize.xxxl,
    lineHeight:
      typography.lineHeight.xxxl,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.textPrimary,
  },

  subtitle: {
    marginTop: 6,
    maxWidth: 280,
    fontSize:
      typography.fontSize.sm,
    lineHeight:
      typography.lineHeight.sm,
    color: colors.textSecondary,
  },

  todayBadge: {
    marginTop: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor:
      colors.primaryLight,
  },

  todayBadgeText: {
    fontSize: 10,
    fontWeight:
      typography.fontWeight.bold,
    letterSpacing: 0.8,
    color: colors.primary,
  },

  totalCard: {
    marginTop: 24,
    padding: 20,
    borderRadius: 24,
    backgroundColor:
      colors.primary,
    overflow: 'hidden',

    shadowColor: colors.black,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 6,
  },

  totalCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent:
      'space-between',
  },

  totalLabel: {
    fontSize:
      typography.fontSize.md,
    fontWeight:
      typography.fontWeight.semibold,
    color: colors.white,
  },

  totalDescription: {
    marginTop: 3,
    fontSize:
      typography.fontSize.xs,
    color: 'rgba(255,255,255,0.72)',
  },

  totalIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      'rgba(255,255,255,0.14)',
  },

  clockOuter: {
    width: 23,
    height: 23,
    borderRadius: 12,
    borderWidth: 2,
    borderColor:
      colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },

  clockHandVertical: {
    position: 'absolute',
    width: 2,
    height: 7,
    backgroundColor:
      colors.white,
    top: 4,
  },

  clockHandHorizontal: {
    position: 'absolute',
    width: 6,
    height: 2,
    backgroundColor:
      colors.white,
    top: 10,
    left: 10,
  },

  totalTimeContainer: {
    marginTop: 20,
  },

  totalTime: {
    fontSize: 40,
    lineHeight: 46,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.white,
  },

  totalTimeCaption: {
    marginTop: 2,
    fontSize:
      typography.fontSize.sm,
    color: 'rgba(255,255,255,0.72)',
  },

  progressTrack: {
    height: 7,
    marginTop: 20,
    borderRadius: 10,
    backgroundColor:
      'rgba(255,255,255,0.16)',
    overflow: 'hidden',
  },

  progressFill: {
    height: '100%',
    borderRadius: 10,
    backgroundColor:
      colors.white,
  },

  totalFooter: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent:
      'space-between',
  },

  footerValue: {
    fontSize:
      typography.fontSize.md,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.white,
  },

  footerLabel: {
    marginTop: 2,
    fontSize: 10,
    color: 'rgba(255,255,255,0.65)',
  },

  footerDivider: {
    width: 1,
    height: 30,
    backgroundColor:
      'rgba(255,255,255,0.18)',
  },

  loadingContainer: {
    marginTop: 50,
    alignItems: 'center',
  },

  loadingText: {
    marginTop: 12,
    fontSize:
      typography.fontSize.sm,
    color: colors.textSecondary,
  },

  appsSection: {
    marginTop: 30,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent:
      'space-between',
    marginBottom: 12,
  },

  sectionTitle: {
    fontSize:
      typography.fontSize.xl,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.textPrimary,
  },

  sectionSubtitle: {
    marginTop: 3,
    fontSize:
      typography.fontSize.xs,
    color: colors.textSecondary,
  },

  topCountBadge: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor:
      colors.surfaceSecondary,
  },

  topCountText: {
    fontSize: 9,
    fontWeight:
      typography.fontWeight.bold,
    letterSpacing: 0.5,
    color: colors.primary,
  },

  appsCard: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 22,
    backgroundColor:
      colors.surface,
    borderWidth: 1,
    borderColor:
      colors.border,

    shadowColor: colors.black,
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },

  viewAllButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
  },

  viewAllText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.bold,
    color: colors.primary,
  },

  appRow: {
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor:
      colors.divider,
  },

  appTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent:
      'space-between',
  },

  appIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },

  appIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
  },

  appNumber: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      colors.primaryLight,
  },

  appNumberText: {
    fontSize:
      typography.fontSize.xs,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.primary,
  },

  appNameContainer: {
    flex: 1,
    marginLeft: 11,
    marginRight: 12,
  },

  appName: {
    fontSize:
      typography.fontSize.md,
    fontWeight:
      typography.fontWeight.semibold,
    color: colors.textPrimary,
  },

  appPackage: {
    marginTop: 2,
    fontSize: 10,
    color: colors.textMuted,
  },

  appTime: {
    fontSize:
      typography.fontSize.sm,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.primary,
  },

  appBarTrack: {
    height: 5,
    marginTop: 10,
    marginLeft: 41,
    borderRadius: 10,
    backgroundColor:
      colors.surfaceSecondary,
    overflow: 'hidden',
  },

  appBarFill: {
    height: '100%',
    borderRadius: 10,
    backgroundColor:
      colors.primary,
  },

  insightCard: {
    marginTop: 20,
    padding: 17,
    flexDirection: 'row',
    borderRadius: 18,
    backgroundColor:
      colors.surfaceSecondary,
    borderWidth: 1,
    borderColor:
      colors.border,
  },

  insightIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      colors.primaryLight,
  },

  insightDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor:
      colors.primary,
  },

  insightLine: {
    position: 'absolute',
    width: 2,
    height: 13,
    backgroundColor:
      colors.primary,
    bottom: 8,
  },

  insightContent: {
    flex: 1,
    marginLeft: 12,
  },

  insightTitle: {
    fontSize:
      typography.fontSize.sm,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.textPrimary,
  },

  insightText: {
    marginTop: 4,
    fontSize:
      typography.fontSize.xs,
    lineHeight: 17,
    color: colors.textSecondary,
  },

  privacyNote: {
    marginTop: 22,
    textAlign: 'center',
    fontSize: 11,
    color: colors.textMuted,
  },

  errorCard: {
    marginTop: 24,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    backgroundColor:
      colors.surface,
    borderWidth: 1,
    borderColor:
      colors.border,
  },

  errorIndicator: {
    width: 4,
    height: 42,
    borderRadius: 4,
    backgroundColor:
      colors.danger,
  },

  errorContent: {
    flex: 1,
    marginLeft: 12,
  },

  errorTitle: {
    fontSize:
      typography.fontSize.sm,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.textPrimary,
  },

  errorText: {
    marginTop: 3,
    fontSize:
      typography.fontSize.xs,
    color: colors.textSecondary,
  },

  retryButton: {
    marginLeft: 10,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor:
      colors.primaryLight,
  },

  retryButtonPressed: {
    opacity: 0.7,
    transform: [
      {
        scale: 0.96,
      },
    ],
  },

  retryText: {
    fontSize:
      typography.fontSize.xs,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.primary,
  },

  emptyCard: {
    marginTop: 30,
    padding: 24,
    alignItems: 'center',
    borderRadius: 22,
    backgroundColor:
      colors.surface,
    borderWidth: 1,
    borderColor:
      colors.border,
  },

  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      colors.primaryLight,
  },

  emptyClock: {
    width: 27,
    height: 27,
    borderRadius: 14,
    borderWidth: 2,
    borderColor:
      colors.primary,
  },

  emptyTitle: {
    marginTop: 16,
    fontSize:
      typography.fontSize.lg,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.textPrimary,
  },

  emptyText: {
    marginTop: 7,
    maxWidth: 270,
    textAlign: 'center',
    fontSize:
      typography.fontSize.sm,
    lineHeight: 20,
    color: colors.textSecondary,
  },

  button: {
    marginTop: 18,
    minHeight: 46,
    paddingHorizontal: 22,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor:
      colors.primary,
  },

  buttonPressed: {
    opacity: 0.8,
    transform: [
      {
        scale: 0.97,
      },
    ],
  },

  buttonText: {
    fontSize:
      typography.fontSize.sm,
    fontWeight:
      typography.fontWeight.semibold,
    color: colors.white,
  },
});

type HistoryPeriod = 'Week' | 'Month';

function HistoryView({period, appFeature}: {period: HistoryPeriod; appFeature?: AppUsageFeature}) {
  const styles = useThemedStyles(stylesBase);
  const historyStyles = useThemedStyles(historyStylesBase);
  const ui = useUiTheme();
  const [records, setRecords] = useState<HistoricalAppUsage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [icons, setIcons] = useState<Record<string, string | undefined>>({});
  const [range, setRange] = useState(() => getRecentDateRange(period === 'Week' ? 7 : 30));
  const [comparison, setComparison] = useState<UsageComparison | null>(null);
  const requestHistory = useCallback(async (mode: UsageRefreshMode, isCurrent: () => boolean) => {
    if (mode !== 'poll') setLoading(true);
    setError('');
    try {
      const nextRange = getRecentDateRange(period === 'Week' ? 7 : 30);
      const comparisonPeriod = period === 'Week' ? 'rolling-7' : 'rolling-30';
      const canonical = await getUsageRangeSnapshot(comparisonDateRange(comparisonPeriod).startDate, nextRange.endDate, true);
      if (!isCurrent()) return;
      const rows = canonical?.records
        ? canonical.records.filter(row => row.usageDate >= nextRange.startDate && row.usageDate <= nextRange.endDate)
        : (await getUsageDayTotalsSnapshot(nextRange.startDate, nextRange.endDate)).records;
      if (!isCurrent()) return;
      setRange(nextRange);
      setRecords(rows);
      setComparison(canonical && compareUsagePeriods(canonical, comparisonPeriod));
      if (mode !== 'poll') {
        // The native worker can reuse the recent event snapshot for these app icons.
        const today = await getTodayUsageSnapshot();
        if (!isCurrent()) return;
        setIcons('apps' in today
          ? Object.fromEntries(today.apps.map(app => [app.packageName, app.appIcon]))
          : {});
      }
    } catch {
      if (!isCurrent()) return;
      setRecords([]);
      setComparison(null);
      setIcons({});
      setError('Unable to load saved usage history. Check Usage Access and retry.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [period]);
  const load = useFocusedUsageRefresh(requestHistory, 15_000);

  const totals = new Map<string, number>();
  for (const record of records) {
    totals.set(record.usageDate, (totals.get(record.usageDate) ?? 0) + record.totalTimeInForeground);
  }
  const days: string[] = [];
  const cursor = new Date(`${range.startDate}T12:00:00`);
  while (formatLocalDate(cursor) <= range.endDate && days.length < 30) {
    days.push(formatLocalDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  const max = Math.max(1, ...totals.values());
  const activeDate = selectedDate && days.includes(selectedDate) ? selectedDate : null;
  const filtered = activeDate ? records.filter(r => r.usageDate === activeDate) : records;
  const apps = new Map<string, AppUsage>();
  for (const r of filtered) {
    const previous = apps.get(r.packageName);
    apps.set(r.packageName, {
      packageName: r.packageName,
      appName: r.appName || previous?.appName,
      appIcon: icons[r.packageName],
      totalTimeInForeground: (previous?.totalTimeInForeground ?? 0) + r.totalTimeInForeground,
      firstTimeStamp: Math.min(previous?.firstTimeStamp ?? r.firstTimeStamp, r.firstTimeStamp),
      lastTimeStamp: Math.max(previous?.lastTimeStamp ?? 0, r.lastTimeStamp),
    });
  }
  const sorted = Array.from(apps.values()).sort((a,b) => b.totalTimeInForeground - a.totalTimeInForeground);
  const total = getTotalUsageTime(sorted);
  const periodTotal = records.reduce((sum, r) => sum + r.totalTimeInForeground, 0);
  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={ui.paint(colors.primary, 'accent')} />}>
      <Text style={styles.eyebrow}>DIGITAL WELLBEING</Text>
      <Text style={styles.title}>Usage History</Text>
      <Text style={styles.subtitle}>{range.startDate} – {range.endDate}</Text>
      {error !== '' && <View style={historyStyles.card}><Text style={styles.errorText}>{error}</Text><Pressable onPress={load}><Text style={historyStyles.link}>Retry</Text></Pressable></View>}
      {loading && records.length === 0 && <ActivityIndicator color={ui.paint(colors.primary, 'graphic')} size="large" />}
      {!loading && !error && records.length === 0 && <View style={historyStyles.card}><Text style={styles.emptyTitle}>No saved records</Text><Text style={styles.subtitle}>Missing history does not mean zero usage.</Text></View>}
      {records.length > 0 && <>
        <View style={historyStyles.card}>
          <Text style={styles.sectionTitle}>Recorded app usage</Text>
          <Text style={historyStyles.big}>{formatUsageTime(periodTotal)}</Text>
          <Text style={styles.subtitle}>{totals.size} of {days.length} days with records</Text>
          <Text style={styles.subtitle}>Average per recorded day: {formatUsageTime(periodTotal / totals.size)}</Text>
          <Text style={styles.subtitle}>{usageComparisonCaption(comparison)}</Text>
          <Text style={styles.subtitle}>{records.some(row => row.source === 'legacy-aggregate')
            ? 'Includes older totals for days without completed visit details.'
            : 'Completed app use. Tracking may be incomplete.'}</Text>
        </View>
        <View style={historyStyles.card}>
          <Text style={styles.sectionTitle}>Daily usage</Text>
          <Text style={styles.subtitle}>Tap a day to view its apps. Scroll for more dates.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={true}>
            <View style={historyStyles.chart}>
              {days.map(day => {
                const value = totals.get(day);
                return <Pressable key={day} accessibilityRole="button" accessibilityState={{selected: activeDate === day}}
                  accessibilityLabel={`${day}, ${value === undefined ? 'no records' : formatUsageTime(value)}`}
                  onPress={() => {setSelectedDate(day); setExpanded(false);}} style={[historyStyles.day, activeDate === day && historyStyles.selectedDay]}>
                  <Text style={historyStyles.dayText}>{value === undefined ? '—' : formatUsageTime(value)}</Text>
                  <View style={historyStyles.track}><View style={[historyStyles.bar, {height: value === undefined ? 0 : Math.max(2, 100 * value / max)}]} /></View>
                  <Text style={historyStyles.dayText}>{day.slice(5)}</Text>
                </Pressable>;
              })}
            </View>
          </ScrollView>
          <Text style={styles.subtitle}>— No saved records</Text>
        </View>
        <View style={historyStyles.card}>
          <Text style={styles.sectionTitle}>{activeDate ?? 'Most used apps'}</Text>
          {activeDate && <Pressable onPress={() => {setSelectedDate(null); setExpanded(false);}}><Text style={historyStyles.link}>Show entire period</Text></Pressable>}
          <Text style={styles.subtitle}>{sorted.length ? `${formatUsageTime(total)} • ${sorted.length} apps` : 'No saved records for this date'}</Text>
          {(expanded ? sorted : sorted.slice(0,5)).map((app,index) => <AnimatedAppRow key={app.packageName} app={app} appFeature={appFeature} index={index} percentage={sorted[0].totalTimeInForeground > 0 ? app.totalTimeInForeground / sorted[0].totalTimeInForeground : 0} totalUsage={total} initialPeriod={period === 'Week' ? 'week' : 'month'} />)}
          {sorted.length > 5 && <Pressable onPress={() => setExpanded(v => !v)}><Text style={historyStyles.link}>{expanded ? 'Show Less' : `View All Apps (${sorted.length})`}</Text></Pressable>}
        </View>
      </>}
      <Text style={styles.privacyNote}>Usage data is processed locally on your device.</Text>
    </ScrollView>
  );
}

function UsageTestScreen({route, navigation: tabs}: BottomTabScreenProps<MainTabParamList, 'Usage'>) {
  const styles = useThemedStyles(stylesBase);
  const historyStyles = useThemedStyles(historyStylesBase);
  const behaviourEntryStyles = useThemedStyles(behaviourEntryStylesBase);
  const contentEntryStyles = useThemedStyles(contentEntryStylesBase);
  const ui = useUiTheme();
  const insets = useSafeAreaInsets();

  const navigation =
    useNavigation<
      NativeStackNavigationProp<RootStackParamList>
    >();

  const period = route.params?.period ?? 'Today';
  const appFeature = route.params?.appFeature;

  const openBehaviourIntelligence = () => {
    navigation.navigate(
      'BehaviourIntelligence',
      {
        scope: 'overall',
        period:
          period === 'Today'
            ? 'today'
            : period === 'Week'
              ? 'week'
              : 'month',
      },
    );
  };

  return (
    <View
      style={[
        styles.container,
        {paddingTop: insets.top},
      ]}>

      {/* Existing period selector */}

      <View style={historyStyles.tabs}>

        {(['Today', 'Week', 'Month'] as const).map(
          item => (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityState={{
                selected: period === item,
              }}
              onPress={() => tabs.setParams({period: item})}
              style={[
                historyStyles.tab,
                period === item &&
                  historyStyles.activeTab,
              ]}>

              <Text
                style={[
                  historyStyles.tabText,
                  period === item &&
                    historyStyles.activeText,
                ]}>
                {item}
              </Text>

            </Pressable>
          ),
        )}

      </View>

      {/* Overall Behaviour Intelligence */}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Overall Behaviour Intelligence"
        accessibilityHint="Explore behavioural patterns across all recorded applications"
        onPress={openBehaviourIntelligence}
        style={({pressed}) => [
          behaviourEntryStyles.card,
          pressed &&
            behaviourEntryStyles.pressed,
        ]}>

        <View style={behaviourEntryStyles.icon}>

          <Svg
            width={25}
            height={25}
            viewBox="0 0 24 24">

            <Path
              d="M2 12h5l3-8 4 16 3-8h5"
              stroke={ui.paint("#B8DFCA", 'graphic')}
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />

          </Svg>

        </View>

        <View style={behaviourEntryStyles.content}>

          <Text style={behaviourEntryStyles.label}>
            ADVANCED ANALYTICS
          </Text>

          <Text style={behaviourEntryStyles.title}>
            Behaviour Intelligence
          </Text>

          <Text style={behaviourEntryStyles.description}>
            Understand your digital behaviour.
          </Text>

        </View>

        <Svg
          width={20}
          height={20}
          viewBox="0 0 24 24">

          <Path
            d="M5 12h14M12 5l7 7-7 7"
            stroke={ui.paint("#B8DFCA", 'graphic')}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />

        </Svg>

      </Pressable>

      {CONTENT_INTELLIGENCE_VISIBLE && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Short-form Content Intelligence"
          accessibilityHint="Opens content privacy and application settings"
          onPress={() => navigation.navigate('ContentConsent')}
          style={({pressed}) => [
            contentEntryStyles.card,
            pressed && behaviourEntryStyles.pressed,
          ]}>
          <View style={contentEntryStyles.icon}>
            <Svg width={24} height={24} viewBox="0 0 24 24">
              <Path
                d="M4 4h16v16H4z M10 8l6 4-6 4z"
                stroke={ui.paint(colors.primary, 'graphic')}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          </View>
          <View style={behaviourEntryStyles.content}>
            <Text style={contentEntryStyles.label}>SHORT-FORM VIDEO</Text>
            <Text style={contentEntryStyles.title}>Content Intelligence</Text>
            <Text style={contentEntryStyles.description}>
              Manage your content analysis preferences.
            </Text>
          </View>
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path
              d="M5 12h14M12 5l7 7-7 7"
              stroke={ui.paint(colors.primary, 'graphic')}
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Pressable>
      )}

      {/* Existing usage content */}

      <UsageAccessGate>
        {appFeature && (
          <View style={historyStyles.picker}>
            <View style={historyStyles.pickerCopy}>
              <Text accessibilityRole="header" style={styles.emptyTitle}>{appFeatureLabels[appFeature]}</Text>
              <Text style={styles.subtitle}>Choose an app below. You can switch to Week or Month to find more apps.</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Dismiss app selection"
              style={historyStyles.pickerDismiss} onPress={() => tabs.setParams({appFeature: undefined})}>
              <Text style={historyStyles.link}>Done</Text>
            </Pressable>
          </View>
        )}
        <MotionEntrance revision={period} animateInitial={false} style={styles.periodContent}>
        {period === 'Today' ? (
          <TodayUsageScreen appFeature={appFeature} />
        ) : (
          <HistoryView
            key={period}
            period={period}
            appFeature={appFeature}
          />
        )}
        </MotionEntrance>
      </UsageAccessGate>

    </View>
  );
}

const historyStylesBase = StyleSheet.create({
  picker: {flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: colors.primaryLight, borderRadius: 14, marginHorizontal: 16, marginBottom: 8, padding: 12},
  pickerCopy: {flex: 1},
  pickerDismiss: {minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center'},
  tabs: {flexDirection: 'row', marginHorizontal: 20, marginTop: 12, marginBottom: 4, padding: 4, borderRadius: 14, backgroundColor: '#E5F0E8'},
  tab: {flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10},
  activeTab: {backgroundColor: colors.primary},
  tabText: {color: '#35634A', fontWeight: '600'},
  activeText: {color: '#FFFFFF'},
  card: {backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, marginTop: 16, borderWidth: 1, borderColor: '#E0EBE3', gap: 8},
  big: {fontSize: 32, fontWeight: '700', color: '#164C30'},
  link: {color: colors.primary, fontWeight: '600', paddingVertical: 10, textAlign: 'center'},
  chart: {flexDirection: 'row', alignItems: 'flex-end', gap: 4},
  day: {width: 54, alignItems: 'center', paddingVertical: 6, borderRadius: 8},
  selectedDay: {backgroundColor: '#E5F0E8'},
  dayText: {fontSize: 10, color: '#35634A', textAlign: 'center'},
  track: {height: 100, width: 24, backgroundColor: '#EDF3EF', borderRadius: 5, justifyContent: 'flex-end', overflow: 'hidden', marginVertical: 6},
  bar: {backgroundColor: colors.primary, width: '100%', borderRadius: 5},
});

const behaviourEntryStylesBase = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    marginTop: 12,
    marginBottom: 2,
    padding: 15,
    borderRadius: 18,
    backgroundColor: '#173E35',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  pressed: {
    opacity: 0.85,
    transform: [{scale: 0.98}],
  },

  icon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: '#365F50',
    alignItems: 'center',
    justifyContent: 'center',
  },

  content: {
    flex: 1,
    gap: 4,
  },

  label: {
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#B8DFCA',
  },

  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  description: {
    fontSize: 10,
    lineHeight: 16,
    color: '#D5E9DB',
  },
});

const contentEntryStylesBase = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: 2,
    padding: 12,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    color: colors.primary,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  description: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
  },
});

export default UsageTestScreen;
