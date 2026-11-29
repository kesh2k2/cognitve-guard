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

type WelcomeScreenProps = {
  navigation: {
    navigate: (screen: string) => void;
  };
};

function WelcomeScreen({navigation}: WelcomeScreenProps) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 700,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),

      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 700,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),

      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 7,
        tension: 45,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, slideAnim, scaleAnim]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Top Branding */}
        <Animated.View
          style={[
            styles.brandContainer,
            {
              opacity: fadeAnim,
              transform: [{translateY: slideAnim}],
            },
          ]}>
          <View style={styles.logoOuter}>
            <View style={styles.logoInner}>
              <Text style={styles.logoText}>C</Text>
            </View>
          </View>

          <Text style={styles.appName}>CognitiveGuard</Text>

          <Text style={styles.tagline}>
            Designed to inform, not to nag.
          </Text>
        </Animated.View>

        {/* Main Illustration */}
        <Animated.View
          style={[
            styles.illustrationContainer,
            {
              opacity: fadeAnim,
              transform: [{scale: scaleAnim}],
            },
          ]}>
          <View style={styles.illustrationCircle}>
            <View style={styles.shield}>
              <View style={styles.shieldTop} />

              <View style={styles.shieldBody}>
                <View style={styles.shieldCheck}>
                  <View style={styles.checkShort} />
                  <View style={styles.checkLong} />
                </View>
              </View>
            </View>

            <View style={[styles.dot, styles.dotOne]} />
            <View style={[styles.dot, styles.dotTwo]} />
            <View style={[styles.dot, styles.dotThree]} />
          </View>
        </Animated.View>

        {/* Main Content */}
        <Animated.View
          style={[
            styles.content,
            {
              opacity: fadeAnim,
              transform: [{translateY: slideAnim}],
            },
          ]}>
          <Text style={styles.heading}>
            Take control of your{'\n'}
            digital habits.
          </Text>

          <Text style={styles.description}>
            CognitiveGuard helps you understand your screen time,
            recognize unhealthy usage patterns, and build healthier
            digital habits.
          </Text>
        </Animated.View>

        {/* Bottom Action */}
        <Animated.View
          style={[
            styles.bottomContainer,
            {
              opacity: fadeAnim,
              transform: [{translateY: slideAnim}],
            },
          ]}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.button}
            onPress={() => navigation.navigate('HowItWorks')}>
            <Text style={styles.buttonText}>Get Started</Text>

            <View style={styles.arrowCircle}>
              <Text style={styles.arrow}>→</Text>
            </View>
          </TouchableOpacity>

          <Text style={styles.privacyText}>
            Your data stays under your control.
          </Text>
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },

  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 18,
    justifyContent: 'space-between',
  },

  brandContainer: {
    alignItems: 'center',
  },

  logoOuter: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  logoInner: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },

  logoText: {
    color: colors.textWhite,
    fontSize: 25,
    fontWeight: typography.fontWeight.bold,
  },

  appName: {
    marginTop: 12,
    color: colors.textPrimary,
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
  },

  tagline: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
  },

  illustrationContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },

  illustrationCircle: {
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  shield: {
    width: 96,
    height: 112,
    alignItems: 'center',
  },

  shieldTop: {
    width: 78,
    height: 78,
    backgroundColor: colors.primary,
    borderTopLeftRadius: 42,
    borderTopRightRadius: 42,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    transform: [{rotate: '45deg'}],
    position: 'absolute',
    top: 8,
  },

  shieldBody: {
    width: 72,
    height: 82,
    backgroundColor: colors.primary,
    position: 'absolute',
    top: 18,
    borderBottomLeftRadius: 42,
    borderBottomRightRadius: 42,
  },

  shieldCheck: {
    position: 'absolute',
    width: 38,
    height: 38,
    top: 22,
    left: 17,
  },

  checkShort: {
    position: 'absolute',
    width: 10,
    height: 4,
    backgroundColor: colors.textWhite,
    borderRadius: 2,
    left: 3,
    top: 20,
    transform: [{rotate: '45deg'}],
  },

  checkLong: {
    position: 'absolute',
    width: 22,
    height: 4,
    backgroundColor: colors.textWhite,
    borderRadius: 2,
    left: 14,
    top: 16,
    transform: [{rotate: '-45deg'}],
  },

  dot: {
    position: 'absolute',
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },

  dotOne: {
    top: 35,
    right: 35,
  },

  dotTwo: {
    bottom: 38,
    left: 32,
  },

  dotThree: {
    bottom: 52,
    right: 28,
  },

  content: {
    alignItems: 'center',
    paddingHorizontal: 4,
  },

  heading: {
    textAlign: 'center',
    color: colors.textPrimary,
    fontSize: typography.fontSize.xxl,
    lineHeight: typography.lineHeight.xxl,
    fontWeight: typography.fontWeight.bold,
  },

  description: {
    marginTop: 12,
    textAlign: 'center',
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    lineHeight: typography.lineHeight.md,
    maxWidth: 340,
  },

  bottomContainer: {
    alignItems: 'center',
  },

  button: {
    width: '100%',
    height: 58,
    borderRadius: 18,
    backgroundColor: colors.primary,
    flexDirection: 'row',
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
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },

  arrow: {
    color: colors.textWhite,
    fontSize: 23,
    marginTop: -2,
  },

  privacyText: {
    marginTop: 12,
    color: colors.textMuted,
    fontSize: typography.fontSize.xs,
  },
});

export default WelcomeScreen;