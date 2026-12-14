import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { AuthStackParamList } from './types';

import WelcomeScreen from '../screens/onboarding/WelcomeScreen';

import HowItWorksScreen from '../screens/onboarding/HowItWorksScreen';

import PrivacyFirstScreen from '../screens/onboarding/PrivacyFirstScreen';

import PermissionIntroScreen from '../screens/onboarding/PermissionIntroScreen';
import {saveOnboardingStep} from '../services/permissions/onboardingService';
import {useReducedMotion} from '../components/motion';

const Stack = createNativeStackNavigator<AuthStackParamList>();

function AuthNavigator({ onComplete }: { onComplete: () => Promise<void> }) {
  const reduceMotion = useReducedMotion();
  return (
    <Stack.Navigator
      initialRouteName="Welcome"
      screenListeners={({route}) => ({focus: () => saveOnboardingStep(route.name)})}
      screenOptions={{
        headerShown: false,
        animation: reduceMotion ? 'none' : 'default',
      }}
    >
      <Stack.Screen name="Welcome" component={WelcomeScreen} />

      <Stack.Screen name="HowItWorks" component={HowItWorksScreen} />

      <Stack.Screen name="PrivacyFirst" component={PrivacyFirstScreen} />

      <Stack.Screen name="PermissionIntro">
        {({ navigation }) => (
          <PermissionIntroScreen
            navigation={navigation}
            onComplete={onComplete}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

export default AuthNavigator;
