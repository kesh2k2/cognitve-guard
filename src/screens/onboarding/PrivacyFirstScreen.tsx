import React, {useEffect, useRef} from 'react';

import {
  Animated,
  Easing,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import colors from '../../theme/colors';
import typography from '../../theme/typography';
import {useThemedStyles} from '../../theme/ThemeProvider';
import {useReducedMotion} from '../../components/motion';

type PrivacyFirstScreenProps = {
  navigation: {
    navigate: (screen: string) => void;
    goBack: () => void;
  };
};

function PrivacyFirstScreen({navigation}: PrivacyFirstScreenProps) {
  const styles = useThemedStyles(stylesBase);
  const reduceMotion = useReducedMotion();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(25)).current;
  const scaleAnim = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    if (reduceMotion) {
      fadeAnim.setValue(1);
      slideAnim.setValue(0);
      scaleAnim.setValue(1);
      return;
    }
    const transition = Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),

      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),

      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 7,
        tension: 45,
        useNativeDriver: true,
      }),
    ]);
    transition.start();
    return () => transition.stop();
  }, [fadeAnim, slideAnim, scaleAnim, reduceMotion]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>

        {/* Top navigation */}
        <Animated.View
          style={[
            styles.topBar,
            {
              opacity: fadeAnim,
            },
          ]}>
          <TouchableOpacity
            style={styles.backButton}
            activeOpacity={0.75}
            onPress={() => navigation.goBack()}>
            <Text style={styles.backArrow}>‹</Text>
          </TouchableOpacity>

          <View style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: '75%',
                  },
                ]}
              />
            </View>

            <Text style={styles.stepText}>3 of 4</Text>
          </View>
        </Animated.View>

        {/* Scrollable content */}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces={false}>

          {/* Privacy illustration */}
          <Animated.View
            style={[
              styles.illustrationSection,
              {
                opacity: fadeAnim,
                transform: [{scale: scaleAnim}],
              },
            ]}>
            <View style={styles.illustrationCircle}>

              <View style={styles.shieldOuter}>
                <View style={styles.shieldInner}>
                  <View style={styles.lockBody}>
                    <View style={styles.lockShackle} />
                    <View style={styles.lockKeyhole} />
                  </View>
                </View>
              </View>

              <View style={styles.privacyBadge}>
                <Text style={styles.privacyBadgeText}>
                  PRIVATE
                </Text>
              </View>

              <View style={[styles.smallDot, styles.dotOne]} />
              <View style={[styles.smallDot, styles.dotTwo]} />
              <View style={[styles.smallDot, styles.dotThree]} />

            </View>
          </Animated.View>

          {/* Main content */}
          <Animated.View
            style={[
              styles.content,
              {
                opacity: fadeAnim,
                transform: [{translateY: slideAnim}],
              },
            ]}>

            <Text style={styles.heading}>
              Your privacy comes{'\n'}
              first.
            </Text>

            <Text style={styles.description}>
              CognitiveGuard is designed to work with the minimum
              information needed to understand your digital habits.
            </Text>

            {/* Privacy points */}
            <View style={styles.pointsContainer}>

              <View style={styles.pointCard}>
                <View style={styles.iconContainer}>
                  <Text style={styles.icon}>✓</Text>
                </View>

                <View style={styles.pointContent}>
                  <Text style={styles.pointTitle}>
                    Local by default
                  </Text>

                  <Text style={styles.pointDescription}>
                    Your usage information stays on your device by default.
                  </Text>
                </View>
              </View>

              <View style={styles.pointCard}>
                <View style={styles.iconContainer}>
                  <Text style={styles.icon}>◉</Text>
                </View>

                <View style={styles.pointContent}>
                  <Text style={styles.pointTitle}>
                    Usage metadata only
                  </Text>

                  <Text style={styles.pointDescription}>
                    We focus on app usage patterns, not your private content.
                  </Text>
                </View>
              </View>

              <View style={styles.pointCard}>
                <View style={styles.iconContainer}>
                  <Text style={styles.icon}>↗</Text>
                </View>

                <View style={styles.pointContent}>
                  <Text style={styles.pointTitle}>
                    You stay in control
                  </Text>

                  <Text style={styles.pointDescription}>
                    You can review permissions and manage your data anytime.
                  </Text>
                </View>
              </View>

            </View>

            {/* Privacy note */}
            <View style={styles.note}>
              <View style={styles.noteIndicator} />

              <Text style={styles.noteText}>
                CognitiveGuard does not need your messages, photos,
                passwords, contacts, or keyboard input.
              </Text>
            </View>

          </Animated.View>

        </ScrollView>

        {/* Fixed bottom action */}
        <Animated.View
          style={[
            styles.bottomContainer,
            {
              opacity: fadeAnim,
            },
          ]}>

          <TouchableOpacity
            style={styles.button}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('PermissionIntro')}>

            <Text style={styles.buttonText}>
              Continue
            </Text>

            <View style={styles.arrowCircle}>
              <Text style={styles.arrow}>
                →
              </Text>
            </View>

          </TouchableOpacity>

          <Text style={styles.bottomText}>
            Clear information. Your choice.
          </Text>

        </Animated.View>

      </View>
    </SafeAreaView>
  );
}

const stylesBase = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },

  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 12,
  },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  backArrow: {
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 32,
    marginTop: -3,
  },

  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  progressTrack: {
    width: 90,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },

  progressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: colors.primary,
  },

  stepText: {
    fontSize: typography.fontSize.xs,
    color: colors.textMuted,
    fontWeight: typography.fontWeight.medium,
  },

  scrollView: {
    flex: 1,
  },

  scrollContent: {
    paddingTop: 8,
    paddingBottom: 12,
  },

  illustrationSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 8,
  },

  illustrationCircle: {
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  shieldOuter: {
    width: 105,
    height: 120,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopLeftRadius: 52,
    borderTopRightRadius: 52,
    borderBottomLeftRadius: 45,
    borderBottomRightRadius: 45,
  },

  shieldInner: {
    width: 88,
    height: 102,
    borderRadius: 40,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  lockBody: {
    width: 40,
    height: 32,
    borderRadius: 8,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },

  lockShackle: {
    position: 'absolute',
    width: 24,
    height: 26,
    borderWidth: 5,
    borderBottomWidth: 0,
    borderColor: colors.primaryDark,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    top: -20,
  },

  lockKeyhole: {
    width: 7,
    height: 10,
    borderRadius: 4,
    backgroundColor: colors.textWhite,
  },

  privacyBadge: {
    position: 'absolute',
    right: -16,
    top: 30,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },

  privacyBadgeText: {
    fontSize: 9,
    color: colors.primary,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: 0.6,
  },

  smallDot: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },

  dotOne: {
    top: 32,
    left: 32,
  },

  dotTwo: {
    bottom: 32,
    right: 30,
  },

  dotThree: {
    bottom: 46,
    left: 25,
  },

  content: {
    marginTop: 2,
  },

  heading: {
    textAlign: 'center',
    color: colors.textPrimary,
    fontSize: typography.fontSize.xxl,
    lineHeight: typography.lineHeight.xxl,
    fontWeight: typography.fontWeight.bold,
  },

  description: {
    marginTop: 10,
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    lineHeight: typography.lineHeight.md,
  },

  pointsContainer: {
    marginTop: 14,
    gap: 8,
  },

  pointCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },

  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  icon: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: typography.fontWeight.bold,
  },

  pointContent: {
    flex: 1,
    marginLeft: 10,
  },

  pointTitle: {
    color: colors.textPrimary,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },

  pointDescription: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: typography.lineHeight.sm,
  },

  note: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingHorizontal: 4,
  },

  noteIndicator: {
    width: 4,
    height: 32,
    borderRadius: 2,
    backgroundColor: colors.primary,
    marginRight: 10,
  },

  noteText: {
    flex: 1,
    color: colors.textMuted,
    fontSize: typography.fontSize.xs,
    lineHeight: typography.lineHeight.sm,
  },

  bottomContainer: {
    paddingTop: 8,
    paddingBottom: 18,
    backgroundColor: colors.background,
  },

  button: {
    width: '100%',
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },

  buttonText: {
    color: colors.textWhite,
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
  },

  arrowCircle: {
    position: 'absolute',
    right: 8,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },

  arrow: {
    color: colors.textWhite,
    fontSize: 22,
    marginTop: -2,
  },

  bottomText: {
    marginTop: 8,
    textAlign: 'center',
    color: colors.textMuted,
    fontSize: typography.fontSize.xs,
  },
});

export default PrivacyFirstScreen;
