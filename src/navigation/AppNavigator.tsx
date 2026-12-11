import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';

import { NavigationContainer } from '@react-navigation/native';

import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { CONTENT_INTELLIGENCE_VISIBLE } from '../config/featureFlags';

import AuthNavigator from './AuthNavigator';
import MainTabNavigator from './MainTabNavigator';

import AppAnalyticsScreen from '../screens/usage/AppAnalyticsScreen';

import SessionAnalyticsScreen from '../screens/usage/SessionAnalyticsScreen';

import HourlyAnalyticsScreen from '../screens/usage/HourlyAnalyticsScreen';

import NightTimeAnalyticsScreen from '../screens/usage/NightTimeAnalyticsScreen';

import UsageHistoryAnalyticsScreen from '../screens/usage/UsageHistoryAnalyticsScreen';

import SessionTimelineScreen from '../screens/usage/SessionTimelineScreen';
import BehaviourIntelligenceScreen from '../screens/usage/BehaviourIntelligenceScreen';
import ContentConsentScreen from '../screens/content/ContentConsentScreen';
import UsageAccessGate from '../screens/usage/UsageAccessGate';
import {
  PermissionProvider,
  usePermissions,
} from '../services/permissions/PermissionProvider';
import {
  completeOnboarding,
  getOnboardingStep,
  hasCompletedOnboarding,
} from '../services/permissions/onboardingService';
import type { OnboardingStep } from '../services/permissions/onboardingService';
import colors from '../theme/colors';

import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const onboardingSteps: OnboardingStep[] = ['Welcome', 'HowItWorks', 'PrivacyFirst', 'PermissionIntro'];

function renderUsageAccess({
  children,
  navigation,
}: {
  children: React.ReactNode;
  navigation: { goBack: () => void };
}) {
  return (
    <UsageAccessGate onGoBack={navigation.goBack}>{children}</UsageAccessGate>
  );
}

function ApplicationStack() {
  const { refreshPermissions } = usePermissions();
  const [onboardingComplete, setOnboardingComplete] = useState<boolean | null>(
    null,
  );
  const [initialStep, setInitialStep] = useState<OnboardingStep>('Welcome');
  const [startupError, setStartupError] = useState(false);
  const [startupAttempt, setStartupAttempt] = useState(0);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    hasCompletedOnboarding()
      .then(async completed => {
        const step = completed ? 'Welcome' : await getOnboardingStep();
        if (current) {
          setInitialStep(step);
          setOnboardingComplete(completed);
        }
      })
      .catch(error => {
        console.error('Failed to read onboarding completion:', error);
        if (current) {
          setStartupError(true);
        }
      });
    return () => {
      current = false;
      mounted.current = false;
    };
  }, [startupAttempt]);

  const finishOnboarding = useCallback(async () => {
    await completeOnboarding();
    if (mounted.current) {
      setOnboardingComplete(true);
    }
  }, []);

  const refreshOnNavigation = useCallback(() => {
    refreshPermissions();
  }, [refreshPermissions]);

  if (onboardingComplete === null) {
    if (startupError) {
      return (
        <Pressable accessibilityRole="button" onPress={() => {
          setStartupError(false);
          setStartupAttempt(attempt => attempt + 1);
        }}>
          <Text>Unable to open CognitiveGuard. Tap to retry.</Text>
        </Pressable>
      );
    }
    return (
      <ActivityIndicator
        color={colors.primary}
        accessibilityLabel="Loading CognitiveGuard"
      />
    );
  }

  const stepIndex = onboardingSteps.indexOf(initialStep);
  const initialState = !onboardingComplete && stepIndex > 0
    ? {routes: [{name: 'Auth', state: {
      index: stepIndex,
      routes: onboardingSteps.slice(0, stepIndex + 1).map(name => ({name})),
    }}]}
    : undefined;
  return (
    <NavigationContainer initialState={initialState} onStateChange={refreshOnNavigation}>
      <Stack.Navigator
        initialRouteName={onboardingComplete ? 'Main' : 'Auth'}
        screenOptions={{
          headerShown: false,
        }}
      >
        {!onboardingComplete ? (
          <Stack.Screen name="Auth">
            {() => <AuthNavigator onComplete={finishOnboarding} />}
          </Stack.Screen>
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabNavigator} />

            <Stack.Group screenLayout={renderUsageAccess}>
              <Stack.Screen
                name="AppAnalytics"
                component={AppAnalyticsScreen}
                options={{
                  animation: 'slide_from_right',
                  gestureEnabled: true,
                }}
              />

              <Stack.Screen
                name="SessionAnalytics"
                component={SessionAnalyticsScreen}
                options={{
                  animation: 'slide_from_right',
                  gestureEnabled: true,
                }}
              />

              <Stack.Screen
                name="HourlyAnalytics"
                component={HourlyAnalyticsScreen}
                options={{
                  animation: 'slide_from_right',
                  gestureEnabled: true,
                }}
              />

              <Stack.Screen
                name="NightTimeAnalytics"
                component={NightTimeAnalyticsScreen}
                options={{
                  animation: 'slide_from_right',
                  gestureEnabled: true,
                }}
              />

              <Stack.Screen
                name="UsageHistoryAnalytics"
                component={UsageHistoryAnalyticsScreen}
                options={{
                  animation: 'slide_from_right',
                  gestureEnabled: true,
                }}
              />

              <Stack.Screen
                name="SessionTimeline"
                component={SessionTimelineScreen}
                options={{
                  animation: 'slide_from_right',
                  gestureEnabled: true,
                }}
              />

              <Stack.Screen
                name="BehaviourIntelligence"
                component={BehaviourIntelligenceScreen}
                options={{
                  animation: 'slide_from_right',
                  gestureEnabled: true,
                }}
              />
            </Stack.Group>

            {CONTENT_INTELLIGENCE_VISIBLE && (
              <Stack.Screen
                name="ContentConsent"
                component={ContentConsentScreen}
                options={{
                  animation: 'slide_from_right',
                  gestureEnabled: true,
                }}
              />
            )}
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

function AppNavigator() {
  return (
    <PermissionProvider>
      <ApplicationStack />
    </PermissionProvider>
  );
}

export default AppNavigator;
