
import React from 'react';

import {NavigationContainer} from '@react-navigation/native';

import {createNativeStackNavigator} from '@react-navigation/native-stack';

import AuthNavigator from './AuthNavigator';
import MainTabNavigator from './MainTabNavigator';

import AppAnalyticsScreen from '../screens/usage/AppAnalyticsScreen';

import {RootStackParamList} from './types';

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

      </Stack.Navigator>

    </NavigationContainer>
  );
}

export default AppNavigator;
