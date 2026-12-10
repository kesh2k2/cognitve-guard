
import React from 'react';

import {
  NavigationContainer,
} from '@react-navigation/native';

import {
  createNativeStackNavigator,
} from '@react-navigation/native-stack';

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

import type {
  RootStackParamList,
} from './types';

const Stack =
  createNativeStackNavigator<RootStackParamList>();

function AppNavigator() {
  return (
    <NavigationContainer>

      <Stack.Navigator
        initialRouteName="Auth"
        screenOptions={{
          headerShown: false,
        }}>

        <Stack.Screen
          name="Auth"
          component={AuthNavigator}
        />

        <Stack.Screen
          name="Main"
          component={MainTabNavigator}
        />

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

        <Stack.Screen
          name="ContentConsent"
          component={ContentConsentScreen}
          options={{
            animation: 'slide_from_right',
            gestureEnabled: true,
          }}
        />

      </Stack.Navigator>

    </NavigationContainer>
  );
}

export default AppNavigator;
