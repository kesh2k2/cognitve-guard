import React, {useEffect, useRef} from 'react';
import {
  Animated,
  Easing,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import colors from '../../theme/colors';
import typography from '../../theme/typography';
import {useThemedStyles} from '../../theme/ThemeProvider';
import {useReducedMotion} from '../../components/motion';

type HowItWorksScreenProps = {
  navigation: {
    navigate: (screen: string) => void;
    goBack: () => void;
  };
};

function HowItWorksScreen({navigation}: HowItWorksScreenProps) {
  const styles = useThemedStyles(stylesBase);
  const reduceMotion = useReducedMotion();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(25)).current;

  useEffect(() => {
    if (reduceMotion) {
      fadeAnim.setValue(1);
      slideAnim.setValue(0);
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
    ]);
    transition.start();
    return () => transition.stop();
  }, [fadeAnim, slideAnim, reduceMotion]);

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
              <View style={[styles.progressFill, {width: '50%'}]} />
            </View>

            <Text style={styles.stepText}>2 of 4</Text>
          </View>
        </Animated.View>

        {/* Illustration */}
        <Animated.View
          style={[
            styles.illustrationSection,
            {
              opacity: fadeAnim,
              transform: [{translateY: slideAnim}],
            },
          ]}>
          <View style={styles.illustrationCircle}>
            {/* Phone */}
            <View style={styles.phone}>
              <View style={styles.phoneScreen}>
                <View style={styles.phoneHeader}>
                  <View style={styles.smallCircle} />
                  <View style={styles.smallLine} />
                </View>

                {/* Usage bars */}
                <View style={styles.chartContainer}>
                  <View style={[styles.chartBar, {height: 30}]} />
                  <View style={[styles.chartBar, {height: 48}]} />
                  <View style={[styles.chartBar, {height: 38}]} />
                  <View style={[styles.chartBar, {height: 65}]} />
                  <View style={[styles.chartBar, {height: 52}]} />
                  <View style={[styles.chartBar, {height: 75}]} />
                </View>

                <View style={styles.phoneBottomLine} />
              </View>
            </View>

            {/* Small floating cards */}
            <View style={styles.floatingCardTop}>
              <Text style={styles.floatingCardIcon}>◷</Text>
              <Text style={styles.floatingCardText}>Screen Time</Text>
            </View>

            <View style={styles.floatingCardBottom}>
              <View style={styles.greenDot} />
              <Text style={styles.floatingCardText}>Healthy habits</Text>
            </View>

            <View style={styles.circleDotOne} />
            <View style={styles.circleDotTwo} />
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
            Understand your{'\n'}
            digital habits.
          </Text>

          <Text style={styles.description}>
            CognitiveGuard helps you see how you spend time on your
            phone and recognize patterns that may affect your focus.
          </Text>

          {/* Feature cards */}
          <View style={styles.features}>
            <View style={styles.featureCard}>
              <View style={styles.featureIconContainer}>
                <Text style={styles.featureIcon}>◷</Text>
              </View>

              <View style={styles.featureTextContainer}>
                <Text style={styles.featureTitle}>Track usage</Text>
                <Text style={styles.featureDescription}>
                  Understand where your screen time goes.
                </Text>
              </View>
            </View>

            <View style={styles.featureCard}>
              <View style={styles.featureIconContainer}>
                <Text style={styles.featureIcon}>◈</Text>
              </View>

              <View style={styles.featureTextContainer}>
                <Text style={styles.featureTitle}>Recognize patterns</Text>
                <Text style={styles.featureDescription}>
                  Identify habits that may affect your attention.
                </Text>
              </View>
            </View>

            <View style={styles.featureCard}>
              <View style={styles.featureIconContainer}>
                <Text style={styles.featureIcon}>✓</Text>
              </View>

              <View style={styles.featureTextContainer}>
                <Text style={styles.featureTitle}>Build healthier habits</Text>
                <Text style={styles.featureDescription}>
                  Make small, practical changes at your own pace.
                </Text>
              </View>
            </View>
          </View>
        </Animated.View>

        {/* Bottom action */}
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
            onPress={() => navigation.navigate('PrivacyFirst')}>
            <Text style={styles.buttonText}>Continue</Text>

            <View style={styles.arrowCircle}>
              <Text style={styles.arrow}>→</Text>
            </View>
          </TouchableOpacity>

          <Text style={styles.bottomText}>
            You decide what happens next.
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
    paddingBottom: 18,
    justifyContent: 'space-between',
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

  illustrationSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },

  illustrationCircle: {
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  phone: {
    width: 92,
    height: 150,
    borderRadius: 18,
    backgroundColor: colors.primaryDark,
    padding: 6,
    transform: [{rotate: '-5deg'}],
  },

  phoneScreen: {
    flex: 1,
    borderRadius: 13,
    backgroundColor: colors.surface,
    padding: 10,
  },

  phoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  smallCircle: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primaryLight,
  },

  smallLine: {
    width: 34,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
  },

  chartContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
    paddingBottom: 8,
    paddingTop: 15,
  },

  chartBar: {
    width: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },

  phoneBottomLine: {
    width: 35,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
  },

  floatingCardTop: {
    position: 'absolute',
    top: 28,
    right: -18,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  floatingCardBottom: {
    position: 'absolute',
    bottom: 30,
    left: -18,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  floatingCardIcon: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: typography.fontWeight.bold,
  },

  floatingCardText: {
    color: colors.textPrimary,
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.medium,
  },

  greenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.success,
  },

  circleDotOne: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.primary,
    top: 42,
    left: 32,
  },

  circleDotTwo: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
    bottom: 32,
    right: 30,
  },

  content: {
    marginTop: 4,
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

  features: {
    marginTop: 14,
    gap: 8,
  },

  featureCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },

  featureIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  featureIcon: {
    color: colors.primary,
    fontSize: 17,
    fontWeight: typography.fontWeight.bold,
  },

  featureTextContainer: {
    flex: 1,
    marginLeft: 10,
  },

  featureTitle: {
    color: colors.textPrimary,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },

  featureDescription: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
  },

  bottomContainer: {
    alignItems: 'center',
    marginTop: 10,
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
    marginTop: 10,
    color: colors.textMuted,
    fontSize: typography.fontSize.xs,
  },
});

export default HowItWorksScreen;
