import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {useFocusEffect} from '@react-navigation/native';

import {
  AppUsage,
  getTodayUsage,
  getTotalUsageTime,
} from '../../services/usage/usageService';

import colors from '../../theme/colors';
import typography from '../../theme/typography';

function formatUsageTime(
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

function UsageTestScreen() {
  const [usage, setUsage] = useState<
    AppUsage[]
  >([]);

  const [loading, setLoading] =
    useState(false);

  const [refreshing, setRefreshing] =
    useState(false);

  const [error, setError] = useState('');

  const isLoadingUsage = useRef(false);
  const hasLoadedUsage = useRef(false);

  const fadeAnimation = useRef(
    new Animated.Value(0),
  ).current;

  const slideAnimation = useRef(
    new Animated.Value(30),
  ).current;

  const progressAnimation = useRef(
    new Animated.Value(0),
  ).current;

  const loadUsage = useCallback(
    async (isRefresh = false, isSilent = false) => {
      if (isLoadingUsage.current) {
        return;
      }

      isLoadingUsage.current = true;
      const shouldAnimate = !isSilent || !hasLoadedUsage.current;

      if (!isSilent) {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }
      }

      setError('');

      try {
        const data =
          await getTodayUsage();

        setUsage(data);

        if (shouldAnimate) {
          fadeAnimation.setValue(0);
          slideAnimation.setValue(30);
          progressAnimation.setValue(0);

          Animated.parallel([
            Animated.timing(
              fadeAnimation,
              {
                toValue: 1,
                duration: 550,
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
                duration: 550,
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
                duration: 900,
                easing:
                  Easing.out(
                    Easing.cubic,
                  ),
                useNativeDriver: false,
              },
            ),
          ]).start();
        }
        hasLoadedUsage.current = true;
      } catch (err) {
        console.error(
          'Usage loading failed:',
          err,
        );

        setError(
          'Failed to load application usage.',
        );
      } finally {
        isLoadingUsage.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      fadeAnimation,
      slideAnimation,
      progressAnimation,
    ],
  );

  useFocusEffect(
    useCallback(() => {
      let refreshTimer: ReturnType<typeof setInterval> | null = null;

      const stopAutoRefresh = () => {
        if (refreshTimer !== null) {
          clearInterval(refreshTimer);
          refreshTimer = null;
        }
      };

      const startAutoRefresh = () => {
        stopAutoRefresh();
        refreshTimer = setInterval(() => {
          if (AppState.currentState === 'active') {
            void loadUsage(false, true);
          }
        }, 5000);
      };

      if (AppState.currentState === 'active') {
        void loadUsage(false, hasLoadedUsage.current);
        startAutoRefresh();
      }

      const subscription = AppState.addEventListener(
        'change',
        nextAppState => {
          if (nextAppState === 'active') {
            void loadUsage(false, hasLoadedUsage.current);
            startAutoRefresh();
          } else {
            stopAutoRefresh();
          }
        },
      );

      return () => {
        stopAutoRefresh();
        subscription.remove();
      };
    }, [loadUsage]),
  );

  const totalUsage =
    getTotalUsageTime(usage);

  const topApps = usage.slice(0, 5);

  const highestUsage =
    topApps.length > 0
      ? topApps[0]
          .totalTimeInForeground
      : 0;

  const averageUsage =
    usage.length > 0
      ? totalUsage / usage.length
      : 0;

  const handleRefresh = () => {
    loadUsage(true);
  };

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
            tintColor={colors.primary}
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
                styles.totalCardHeader
              }>
              <View>
                <Text
                  style={
                    styles.totalLabel
                  }>
                  Total Screen Time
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
                of app activity today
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
              <View>
                <Text
                  style={
                    styles.footerValue
                  }>
                  {usage.length}
                </Text>

                <Text
                  style={
                    styles.footerLabel
                  }>
                  tracked apps
                </Text>
              </View>

              <View
                style={
                  styles.footerDivider
                }
              />

              <View>
                <Text
                  style={
                    styles.footerValue
                  }>
                  {formatUsageTime(
                    highestUsage,
                  )}
                </Text>

                <Text
                  style={
                    styles.footerLabel
                  }>
                  highest usage
                </Text>
              </View>

              <View
                style={
                  styles.footerDivider
                }
              />

              <View>
                <Text
                  style={
                    styles.footerValue
                  }>
                  {formatUsageTime(
                    averageUsage,
                  )}
                </Text>

                <Text
                  style={
                    styles.footerLabel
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
              color={colors.primary}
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
                loadUsage()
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
                No usage data yet
              </Text>

              <Text
                style={
                  styles.emptyText
                }>
                Use some applications and
                refresh this screen to see
                your activity.
              </Text>

              <Pressable
                onPress={() =>
                  loadUsage()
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
                  Most Used Apps
                </Text>

                <Text
                  style={
                    styles.sectionSubtitle
                  }>
                  Your top activity today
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
                  TOP {topApps.length}
                </Text>
              </View>
            </View>

            <View
              style={
                styles.appsCard
              }>
              {topApps.map(
                (app, index) => {
                  const percentage =
                    highestUsage > 0
                      ? app.totalTimeInForeground /
                        highestUsage
                      : 0;

                  return (
                    <AnimatedAppRow
                      key={`${app.packageName}-${index}`}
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
                  ? `${getAppName(
                      topApps[0]
                        .packageName,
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
}: {
  app: AppUsage;
  index: number;
  percentage: number;
  totalUsage: number;
}) {
  const rowAnimation = useRef(
    new Animated.Value(0),
  ).current;

  const barAnimation = useRef(
    new Animated.Value(0),
  ).current;

  useEffect(() => {
    const delay = index * 90;

    Animated.parallel([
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
    ]).start();
  }, [
    rowAnimation,
    barAnimation,
    index,
    percentage,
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

  const appName = getAppName(
    app.packageName,
  );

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

      <View
        style={
          styles.appTopRow
        }>
        <View
          style={
            styles.appIdentity
          }>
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
    </Animated.View>
  );
}

const styles = StyleSheet.create({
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

export default UsageTestScreen;