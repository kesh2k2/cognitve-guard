
import React, {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useAnimatedValue,
} from 'react-native';

import {
  SafeAreaView,
} from 'react-native-safe-area-context';

import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Rect,
  Circle,
} from 'react-native-svg';

import {
  StartupEmblem,
  StartupReadyIcon,
} from './StartupEmblem';

import colors from '../../theme/colors';
import typography from '../../theme/typography';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';

/* ----------------------------------------
   Startup types
---------------------------------------- */

export type StartupStatus =
  | 'checking'
  | 'reading-setup'
  | 'opening-setup'
  | 'returning'
  | 'completed'
  | 'error';

type Props = {
  mode: 'launch' | 'completion';
  status: StartupStatus;
  ready: boolean;
  onFinished: () => void;
  onRetry: () => void;
};

/* ----------------------------------------
   Configuration
---------------------------------------- */

const STATUS_MESSAGES: Record<StartupStatus, string> = {
  checking: 'Preparing your experience…',
  'reading-setup': 'Loading your onboarding progress…',
  'opening-setup': 'Opening onboarding…',
  returning: 'Preparing your experience…',
  completed: 'Preparing your experience…',
  error: 'CognitiveGuard couldn’t finish starting.',
};

const MOTION_READ_LIMIT_MS = 250;

const LAUNCH_ENTRANCE_MS = 580;
const COMPLETION_ENTRANCE_MS = 240;

const RETURNING_LOADING_MS = 3500;
const RETURNING_DISSOLVE_MS = 650;
const RETURNING_ARRIVAL_MS = 1600;
const COMPLETION_ARRIVAL_MS = 440;

const RETURNING_HOLD_MS = 1600;

const RETURNING_EXIT_MS = 800;
const LAUNCH_EXIT_MS = 280;
const COMPLETION_EXIT_MS = 240;

const ANIMATION_GRACE_MS = 120;

/* ----------------------------------------
   Reduced motion accessibility
---------------------------------------- */

function useStartupReduceMotion(): boolean | null {
  const [reducedMotion, setReducedMotion] =
    useState<boolean | null>(null);

  useEffect(() => {
    let current = true;
    let receivedChange = false;

    const fallback = setTimeout(() => {
      if (current) {
        setReducedMotion(true);
      }
    }, MOTION_READ_LIMIT_MS);

    const subscription =
      AccessibilityInfo.addEventListener(
        'reduceMotionChanged',
        enabled => {
          if (!current) {
            return;
          }

          receivedChange = true;
          clearTimeout(fallback);
          setReducedMotion(enabled);
        },
      );

    AccessibilityInfo.isReduceMotionEnabled().then(
      enabled => {
        if (current && !receivedChange) {
          clearTimeout(fallback);
          setReducedMotion(enabled);
        }
      },
      () => {
        if (current && !receivedChange) {
          clearTimeout(fallback);
          setReducedMotion(true);
        }
      },
    );

    return () => {
      current = false;
      clearTimeout(fallback);
      subscription.remove();
    };
  }, []);

  return reducedMotion;
}

/* ----------------------------------------
   Safe animation transition
---------------------------------------- */

function runTransition(
  animation: Animated.CompositeAnimation,
  duration: number,
  onFinished: () => void,
) {
  let pending = true;

  const finish = () => {
    if (!pending) {
      return;
    }

    pending = false;
    clearTimeout(fallback);
    onFinished();
  };

  const fallback = setTimeout(
    finish,
    duration + ANIMATION_GRACE_MS,
  );

  animation.start(({finished}) => {
    if (finished) {
      finish();
    }
  });

  return () => {
    pending = false;
    clearTimeout(fallback);
    animation.stop();
  };
}

/* ----------------------------------------
   Premium background
---------------------------------------- */

function StartupBackground() {
  const ui = useUiTheme();
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>

      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 400 800"
        preserveAspectRatio="xMidYMid slice">

        <Defs>
          <LinearGradient
            id="startupBackground"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%">

            <Stop
              offset="0%"
              stopColor={ui.background}
            />

            <Stop
              offset="48%"
              stopColor={ui.surface}
            />

            <Stop
              offset="100%"
              stopColor={ui.primaryLight}
            />
          </LinearGradient>
        </Defs>

        <Rect
          width={400}
          height={800}
          fill="url(#startupBackground)"
        />

        <Circle
          cx={370}
          cy={60}
          r={155}
          fill={ui.primaryLight}
          opacity={0.55}
        />

        <Circle
          cx={370}
          cy={60}
          r={195}
          fill="none"
          stroke={ui.border}
          strokeWidth={1}
        />

        <Circle
          cx={-35}
          cy={745}
          r={175}
          fill={ui.primaryLight}
          opacity={0.55}
        />

        <Circle
          cx={-35}
          cy={745}
          r={215}
          fill="none"
          stroke={ui.border}
          strokeWidth={1}
        />
      </Svg>
    </View>
  );
}

/* ----------------------------------------
   Main startup screen
---------------------------------------- */

export default function StartupScreen({
  mode,
  status,
  ready,
  onFinished,
  onRetry,
}: Props) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();

  const reducedMotion = useStartupReduceMotion();

  const entrance = useAnimatedValue(0);
  const arrival = useAnimatedValue(0);
  const overlay = useAnimatedValue(1);
  const progress = useAnimatedValue(0);
  const pulse = useAnimatedValue(0);

  const [entered, setEntered] = useState(false);
  const [launchStartedAt] = useState(Date.now);
  const [loadingElapsed, setLoadingElapsed] = useState(false);
  const [loadingDissolved, setLoadingDissolved] = useState(false);
  const [arrived, setArrived] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);

  const didFinish = useRef(false);

  const loading = status !== 'error';
  const returning = mode === 'launch' && status === 'returning';

  useEffect(() => {
    if (!returning || reducedMotion !== false) return;
    const remaining = RETURNING_LOADING_MS - (Date.now() - launchStartedAt);
    if (remaining <= 0) {
      setLoadingElapsed(true);
      return;
    }
    const timer = setTimeout(() => setLoadingElapsed(true), remaining);
    return () => clearTimeout(timer);
  }, [launchStartedAt, reducedMotion, returning]);

  useEffect(() => {
    if (!returning || !ready || !entered || !loadingElapsed ||
        loadingDissolved || reducedMotion !== false) return;

    return runTransition(Animated.timing(entrance, {
      toValue: 0,
      duration: RETURNING_DISSOLVE_MS,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }), RETURNING_DISSOLVE_MS, () => setLoadingDissolved(true));
  }, [entered, entrance, loadingDissolved, loadingElapsed, ready, reducedMotion, returning]);

  const showWelcome =
    ready &&
    (status === 'returning' || status === 'completed') &&
    (reducedMotion === true || (entered && (!returning || loadingDissolved)));

  /* ----------------------------------------
     Initial entrance animation
  ---------------------------------------- */

  useEffect(() => {
    if (reducedMotion === null) {
      return;
    }

    if (reducedMotion) {
      entrance.setValue(1);
      setEntered(true);
      return;
    }

    const duration =
      mode === 'completion'
        ? COMPLETION_ENTRANCE_MS
        : returning ? 1400 : LAUNCH_ENTRANCE_MS;

    return runTransition(
      Animated.timing(entrance, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      duration,
      () => setEntered(true),
    );
  }, [entrance, mode, reducedMotion, returning]);

  /* ----------------------------------------
     Animated loading indicator
  ---------------------------------------- */

  useEffect(() => {
    if (
      !loading ||
      reducedMotion !== false ||
      showWelcome
    ) {
      return;
    }

    const animation = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: returning ? 2600 : 1150,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );

    animation.start();

    return () => {
      animation.stop();
      progress.setValue(0);
    };
  }, [
    loading,
    progress,
    reducedMotion,
    returning,
    showWelcome,
  ]);

  /* ----------------------------------------
     Expanding logo rings
  ---------------------------------------- */

  useEffect(() => {
    if (!loading || reducedMotion !== false) {
      return;
    }

    const animation = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: returning ? (showWelcome ? 6200 : 3600) : 2200,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
        isInteraction: false,
      }),
    );

    animation.start();

    return () => {
      animation.stop();
      pulse.setValue(0);
    };
  }, [loading, pulse, reducedMotion, returning, showWelcome]);

  /* ----------------------------------------
     Welcome arrival animation
  ---------------------------------------- */

  useEffect(() => {
    if (
      !showWelcome ||
      reducedMotion !== false ||
      arrived
    ) {
      return;
    }

    const returning = status === 'returning';

    const duration = returning
      ? RETURNING_ARRIVAL_MS
      : COMPLETION_ARRIVAL_MS;

    return runTransition(
      Animated.timing(arrival, {
        toValue: 1,
        duration,
        easing: returning
          ? Easing.inOut(Easing.cubic)
          : Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      duration,
      () => setArrived(true),
    );
  }, [
    arrival,
    arrived,
    reducedMotion,
    showWelcome,
    status,
  ]);

  /* ----------------------------------------
     Exit and navigation callback
  ---------------------------------------- */

  useEffect(() => {
    if (
      !ready ||
      !loading ||
      reducedMotion === null ||
      didFinish.current
    ) {
      return;
    }

    const finish = () => {
      if (didFinish.current) {
        return;
      }

      didFinish.current = true;
      onFinished();
    };

    if (reducedMotion) {
      finish();
      return;
    }

    if (!entered || (returning && !showWelcome) || (showWelcome && !arrived)) {
      return;
    }

    const delay = returning
      ? RETURNING_HOLD_MS
      : 0;

    const duration = returning
      ? RETURNING_EXIT_MS
      : mode === 'completion'
        ? COMPLETION_EXIT_MS
        : LAUNCH_EXIT_MS;

    return runTransition(
      Animated.timing(overlay, {
        toValue: 0,
        duration,
        delay,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }),
      delay + duration,
      finish,
    );
  }, [
    arrived,
    entered,
    loading,
    mode,
    onFinished,
    overlay,
    ready,
    returning,
    reducedMotion,
    showWelcome,
    status,
  ]);

  /* ----------------------------------------
     Animated styles
  ---------------------------------------- */

  const contentAnimation =
    showWelcome ? arrival : entrance;

  const stageOpacity =
    reducedMotion === true
      ? 1
      : contentAnimation.interpolate({
          inputRange: [0, 1],
          outputRange: [0, 1],
        });

  const translateY =
    reducedMotion === true || (returning && showWelcome)
      ? 0
      : contentAnimation.interpolate({
          inputRange: [0, 1],
          outputRange: [14, 0],
        });

  const logoScale =
    reducedMotion === true || (returning && showWelcome)
      ? 1
      : contentAnimation.interpolate({
          inputRange: [0, 1],
          outputRange: [0.85, 1],
        });

  const ringScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.6],
  });

  const ringOpacity = pulse.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [0, 0.4, 0],
  });

  const progressTranslateX =
    reducedMotion === false && trackWidth > 0
      ? progress.interpolate({
          inputRange: [0, 1],
          outputRange: [
            -trackWidth * 0.65,
            trackWidth,
          ],
        })
      : trackWidth * 0.175;

  /* ----------------------------------------
     Render
  ---------------------------------------- */

  return (
    <Animated.View
      style={[
        styles.overlay,
        {opacity: overlay},
      ]}
      accessibilityViewIsModal>

      <StatusBar barStyle={ui.dark ? 'light-content' : 'dark-content'} />

      <Animated.View
        pointerEvents="none"
        style={[styles.background, {opacity: reducedMotion === true ? 1 : entrance}]}>
        <StartupBackground />
      </Animated.View>

      <SafeAreaView style={styles.safeArea}>

        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}>

          <Animated.View
            style={[
              styles.stage,
              {
                opacity: stageOpacity,
                transform: [{translateY}],
              },
            ]}>

            {/* Animated logo */}

            <View
              style={styles.emblemContainer}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden>

              <View style={styles.staticRingOuter} />
              <View style={styles.staticRingInner} />

              {reducedMotion === false && loading && (
                <Animated.View
                  style={[
                    styles.pulseRing,
                    {
                      opacity: ringOpacity,
                      transform: [{scale: ringScale}],
                    },
                  ]}
                />
              )}

              <Animated.View
                style={[
                  styles.emblem,
                  {
                    transform: [{scale: logoScale}],
                  },
                ]}>

                <StartupEmblem welcome={showWelcome} />

              </Animated.View>
            </View>

            {/* Application name */}

            <Animated.Text
              accessibilityRole="header"
              style={[
                styles.title,
                showWelcome && styles.welcomeTitle,
              ]}>

              {showWelcome
                ? status === 'completed'
                  ? 'Setup complete'
                  : 'Welcome back!'
                : 'CognitiveGuard'}

            </Animated.Text>

            {/* Tagline */}

            <Text style={styles.tagline}>
              {showWelcome
                ? 'A healthier digital life starts with awareness.'
                : 'Mindful technology. Healthier habits.'}
            </Text>

            {/* Loading / ready state */}

            <View style={styles.statusContainer}>

              {showWelcome ? (
                <View style={styles.readyPill}>

                  <View
                    importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden>

                    <StartupReadyIcon />

                  </View>

                  <Text
                    accessibilityLiveRegion="polite"
                    style={styles.readyText}>

                    {"You're ready to go"}

                  </Text>
                </View>
              ) : (
                <>
                  {loading && (
                    <View
                      style={styles.progressTrack}
                      importantForAccessibility="no-hide-descendants"
                      onLayout={event => {
                        setTrackWidth(
                          event.nativeEvent.layout.width,
                        );
                      }}>

                      <Animated.View
                        style={[
                          styles.progressFill,
                          {
                            transform: [
                              {
                                translateX:
                                  progressTranslateX,
                              },
                            ],
                          },
                        ]}
                      />

                    </View>
                  )}

                  <Text
                    accessibilityLiveRegion="polite"
                    style={styles.statusText}>

                    {STATUS_MESSAGES[status]}

                  </Text>

                  {!loading && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={onRetry}
                      style={({pressed}) => [
                        styles.retry,
                        pressed && styles.retryPressed,
                      ]}>

                      <Text style={styles.retryText}>
                        Try again
                      </Text>

                    </Pressable>
                  )}
                </>
              )}

            </View>
          </Animated.View>

        </ScrollView>

        {/* Minimal footer */}

        <Animated.View
          style={[
            styles.footer,
            {opacity: stageOpacity},
          ]}>

          <View style={styles.footerLine} />

          <Text style={styles.footerText}>
            Designed for your digital wellbeing
          </Text>

          <View style={styles.footerLine} />

        </Animated.View>

      </SafeAreaView>
    </Animated.View>
  );
}

/* ----------------------------------------
   Styles
---------------------------------------- */

const stylesBase = StyleSheet.create({

  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.white,
  },

  background: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#F8FBF9',
  },

  safeArea: {
    flex: 1,
  },

  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },

  stage: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    justifyContent: 'center',
  },

  emblemContainer: {
    width: 190,
    height: 190,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },

  emblem: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
  },

  staticRingOuter: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    borderWidth: 1,
    borderColor: '#DDEDE3',
  },

  staticRingInner: {
    position: 'absolute',
    width: 146,
    height: 146,
    borderRadius: 73,
    borderWidth: 1,
    borderColor: '#CDE7D8',
    backgroundColor: '#EAF5EE',
  },

  pulseRing: {
    position: 'absolute',
    width: 124,
    height: 124,
    borderRadius: 62,
    borderWidth: 1.5,
    borderColor: '#79BF98',
  },

  title: {
    color: colors.primaryDark,
    fontSize: 30,
    lineHeight: 38,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: -1,
    textAlign: 'center',
  },

  welcomeTitle: {
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -0.8,
  },

  tagline: {
    marginTop: 12,
    maxWidth: 290,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 23,
    fontWeight: typography.fontWeight.regular,
    textAlign: 'center',
  },

  statusContainer: {
    width: '100%',
    maxWidth: 300,
    minHeight: 100,
    alignItems: 'center',
    marginTop: 32,
  },

  progressTrack: {
    width: '76%',
    height: 4,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#D6E7DF',
  },

  progressFill: {
    width: '65%',
    height: 4,
    borderRadius: 20,
    backgroundColor: colors.primary,
  },

  statusText: {
    marginTop: 16,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 20,
    textAlign: 'center',
    letterSpacing: 0.15,
  },

  readyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 30,
    backgroundColor: '#E4F3E9',
    borderWidth: 1,
    borderColor: '#D0E8D9',
    gap: 8,
  },

  readyText: {
    flexShrink: 1,
    color: colors.primary,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: typography.fontWeight.medium,
  },

  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 24,
    gap: 12,
  },

  footerLine: {
    width: 20,
    height: 1,
    backgroundColor: '#C6DFCF',
  },

  footerText: {
    flexShrink: 1,
    color: '#718B7B',
    fontSize: 10,
    lineHeight: 16,
    letterSpacing: 0.3,
    textAlign: 'center',
  },

  retry: {
    marginTop: 18,
    paddingHorizontal: 30,
    paddingVertical: 13,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.primary,
  },

  retryPressed: {
    backgroundColor: colors.primaryDark,
  },

  retryText: {
    color: colors.textWhite,
    fontSize: 15,
    fontWeight: typography.fontWeight.semibold,
  },
});
