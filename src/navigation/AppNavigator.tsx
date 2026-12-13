import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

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
import StartupScreen from '../screens/startup/StartupScreen';
import type { StartupStatus } from '../screens/startup/StartupScreen';
import colors from '../theme/colors';

import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const onboardingSteps: OnboardingStep[] = ['Welcome', 'HowItWorks', 'PrivacyFirst', 'PermissionIntro'];
const STARTUP_TIMEOUT_MS = 8_000;

type Destination = {
  completed: boolean;
  step: OnboardingStep;
  generation: number;
};

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.background},
  navigator: {flex: 1},
});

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

function ApplicationRoutes({
  destination,
  onComplete,
  onStateChange,
  onReady,
}: {
  destination: Destination;
  onComplete: () => Promise<void>;
  onStateChange: () => void;
  onReady: () => void;
}) {
  const onboardingComplete = destination.completed;
  const stepIndex = onboardingSteps.indexOf(destination.step);
  const initialState = !onboardingComplete && stepIndex > 0
    ? {routes: [{name: 'Auth', state: {
      index: stepIndex,
      routes: onboardingSteps.slice(0, stepIndex + 1).map(name => ({name})),
    }}]}
    : undefined;
  return (
    <NavigationContainer initialState={initialState} onStateChange={onStateChange} onReady={onReady}>
      <Stack.Navigator
        initialRouteName={onboardingComplete ? 'Main' : 'Auth'}
        screenOptions={{headerShown: false}}>
        {!onboardingComplete ? (
          <Stack.Screen name="Auth">
            {() => <AuthNavigator onComplete={onComplete} />}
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

function ApplicationStack() {
  const { refreshPermissions } = usePermissions();
  const [destination, setDestination] = useState<Destination | null>(null);
  const [startupMode, setStartupMode] = useState<'launch' | 'completion' | null>('launch');
  const [status, setStatus] = useState<StartupStatus>('checking');
  const [navigationReady, setNavigationReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const current = ++generation.current;
    let active = true;
    const isCurrent = () => active && generation.current === current;
    async function readSetup() {
      try {
        const completed = await hasCompletedOnboarding();
        if (!isCurrent()) return;
        if (!completed) setStatus('reading-setup');
        const step = completed ? 'Welcome' : await getOnboardingStep();
        if (!isCurrent()) return;
        setStatus(completed ? 'returning' : 'opening-setup');
        setDestination({completed, step, generation: current});
      } catch {
        if (isCurrent()) setStatus('error');
      }
    }
    readSetup();
    return () => { active = false; };
  }, [attempt]);

  const startupFailed = status === 'error';
  // Mount onboarding after the overlay leaves so its own entrance stays visible.
  const handoffReady = destination !== null && (!destination.completed || navigationReady);
  useEffect(() => {
    if (startupMode === null || handoffReady || startupFailed) return;
    const timeout = setTimeout(() => {
      generation.current++;
      setDestination(null);
      setStatus('error');
    }, STARTUP_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [attempt, handoffReady, startupFailed, startupMode]);

  const retryStartup = useCallback(() => {
    setStartupMode('launch');
    setNavigationReady(false);
    setStatus('checking');
    setAttempt(value => value + 1);
  }, []);

  const finishStartup = useCallback(() => setStartupMode(null), []);

  const finishOnboarding = useCallback(async () => {
    await completeOnboarding();
    if (mounted.current) {
      const current = ++generation.current;
      setNavigationReady(false);
      setStatus('completed');
      setStartupMode('completion');
      setDestination({completed: true, step: 'Welcome', generation: current});
    }
  }, []);

  const refreshOnNavigation = useCallback(() => {
    refreshPermissions();
  }, [refreshPermissions]);

  const startupVisible = startupMode !== null;
  const onboardingComplete = destination?.completed === true;
  return (
    <View style={styles.root}>
      {destination && (destination.completed || !startupVisible) && (
        <View
          style={styles.navigator}
          pointerEvents={startupVisible ? 'none' : 'auto'}
          importantForAccessibility={startupVisible ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={startupVisible}>
          <ApplicationRoutes
            key={onboardingComplete ? 'main' : 'auth'}
            destination={destination}
            onComplete={finishOnboarding}
            onStateChange={refreshOnNavigation}
            onReady={() => {
              if (generation.current === destination.generation) setNavigationReady(true);
            }}
          />
        </View>
      )}
      {startupMode !== null && (
        <StartupScreen
          key={startupMode}
          mode={startupMode}
          status={status}
          ready={handoffReady}
          onFinished={finishStartup}
          onRetry={retryStartup}
        />
      )}
    </View>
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
