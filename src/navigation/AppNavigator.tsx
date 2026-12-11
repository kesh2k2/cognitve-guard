import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';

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
  hasCompletedOnboarding,
} from '../services/permissions/onboardingService';
import colors from '../theme/colors';

import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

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
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    hasCompletedOnboarding()
      .then(completed => {
        if (current) {
          setOnboardingComplete(completed);
        }
      })
      .catch(error => {
        console.error('Failed to read onboarding completion:', error);
        if (current) {
          setOnboardingComplete(false);
        }
      });
    return () => {
      current = false;
      mounted.current = false;
    };
  }, []);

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
    return (
      <ActivityIndicator
        color={colors.primary}
        accessibilityLabel="Loading CognitiveGuard"
      />
    );
  }

  return (
    <NavigationContainer onStateChange={refreshOnNavigation}>
      <Stack.Navigator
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
