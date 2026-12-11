import React, {useEffect} from 'react';
import {
  Text,
  View,
  StyleSheet,
  Platform,
  DeviceEventEmitter,
} from 'react-native';

import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import colors from '../theme/colors';
import typography from '../theme/typography';

import UsageTestScreen from '../screens/usage/UsageTestScreen';

import type {MainTabParamList, RootStackParamList} from './types';

const Tab =
  createBottomTabNavigator<MainTabParamList>();

function PlaceholderScreen({
  title,
}: {
  title: string;
}) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>

      <Text style={styles.subtitle}>
        CognitiveGuard
      </Text>
    </View>
  );
}

/**
 * Simple icon component for the bottom navigation.
 * Uses native text symbols/shapes instead of emoji.
 */
function TabIcon({
  type,
  focused,
}: {
  type:
    | 'home'
    | 'usage'
    | 'risk'
    | 'habits'
    | 'privacy';
  focused: boolean;
}) {
  const color = focused
    ? colors.primary
    : colors.textMuted;

  if (type === 'home') {
    return (
      <View style={styles.iconContainer}>
        <View
          style={[
            styles.homeRoof,
            {borderBottomColor: color},
          ]}
        />

        <View
          style={[
            styles.homeBody,
            {
              backgroundColor: color,
            },
          ]}>
          <View style={styles.homeDoor} />
        </View>
      </View>
    );
  }

  if (type === 'usage') {
    return (
      <View style={styles.chartIcon}>
        <View
          style={[
            styles.chartBarSmall,
            {backgroundColor: color},
          ]}
        />

        <View
          style={[
            styles.chartBarMedium,
            {backgroundColor: color},
          ]}
        />

        <View
          style={[
            styles.chartBarLarge,
            {backgroundColor: color},
          ]}
        />
      </View>
    );
  }

  if (type === 'risk') {
    return (
      <View
        style={[
          styles.shieldIcon,
          {
            borderColor: color,
          },
        ]}>
        <View
          style={[
            styles.shieldCheck,
            {
              borderColor: color,
            },
          ]}
        />
      </View>
    );
  }

  if (type === 'habits') {
    return (
      <View
        style={[
          styles.habitIcon,
          {
            borderColor: color,
          },
        ]}>
        <View
          style={[
            styles.habitCheck,
            {
              borderColor: color,
            },
          ]}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.lockIcon,
        {
          borderColor: color,
        },
      ]}>
      <View
        style={[
          styles.lockTop,
          {
            borderColor: color,
          },
        ]}
      />

      <View
        style={[
          styles.lockKeyhole,
          {
            backgroundColor: color,
          },
        ]}
      />
    </View>
  );
}

function MainTabNavigator() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  useEffect(() => {
    const launcher = DeviceEventEmitter.addListener('CognitiveGuardLauncherOpened', () => {
      navigation.reset({index: 0, routes: [{name: 'Main'}]});
    });
    return () => launcher.remove();
  }, [navigation]);

  const bottomInset =
    Platform.OS === 'android'
      ? Math.max(insets.bottom, 8)
      : insets.bottom;

  return (
    <Tab.Navigator
      initialRouteName="Dashboard"
      screenOptions={({route}) => ({
        headerShown: false,

        tabBarActiveTintColor: colors.primary,

        tabBarInactiveTintColor:
          colors.textMuted,

        tabBarStyle: [
          styles.tabBar,
          {
            height: 62 + bottomInset,
            paddingBottom: bottomInset + 4,
          },
        ],

        tabBarLabelStyle:
          styles.tabBarLabel,

        tabBarIconStyle:
          styles.tabBarIcon,

        tabBarHideOnKeyboard: true,

        tabBarIcon: ({focused}) => {
          let iconType:
            | 'home'
            | 'usage'
            | 'risk'
            | 'habits'
            | 'privacy';

          switch (route.name) {
            case 'Dashboard':
              iconType = 'home';
              break;

            case 'Usage':
              iconType = 'usage';
              break;

            case 'Risk':
              iconType = 'risk';
              break;

            case 'Habits':
              iconType = 'habits';
              break;

            default:
              iconType = 'privacy';
          }

          return (
            <TabIcon
              type={iconType}
              focused={focused}
            />
          );
        },
      })}>
      <Tab.Screen
        name="Dashboard"
        children={() => (
          <PlaceholderScreen
            title="Dashboard"
          />
        )}
      />

      <Tab.Screen
        name="Usage"
        component={UsageTestScreen}
      />

      <Tab.Screen
        name="Risk"
        children={() => (
          <PlaceholderScreen
            title="Cognitive Risk"
          />
        )}
      />

      <Tab.Screen
        name="Habits"
        children={() => (
          <PlaceholderScreen
            title="Habits"
          />
        )}
      />

      <Tab.Screen
        name="Privacy"
        children={() => (
          <PlaceholderScreen
            title="Privacy"
          />
        )}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },

  title: {
    fontSize: typography.fontSize.xxl,
    fontWeight:
      typography.fontWeight.bold,
    color: colors.textPrimary,
  },

  subtitle: {
    marginTop: 8,
    fontSize: typography.fontSize.md,
    color: colors.textSecondary,
  },

  tabBar: {
    backgroundColor: colors.surface,

    borderTopWidth: 1,
    borderTopColor: colors.border,

    elevation: 8,

    paddingTop: 6,

    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: {
      width: 0,
      height: -2,
    },
  },

  tabBarLabel: {
    fontSize: typography.fontSize.xs,

    fontWeight:
      typography.fontWeight.medium,

    marginTop: 1,
  },

  tabBarIcon: {
    marginBottom: 0,
  },

  iconContainer: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },

  homeRoof: {
    width: 0,
    height: 0,

    borderLeftWidth: 11,
    borderRightWidth: 11,
    borderBottomWidth: 10,

    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',

    marginBottom: -2,
  },

  homeBody: {
    width: 17,
    height: 13,

    borderRadius: 2,

    alignItems: 'center',
    justifyContent: 'flex-end',
  },

  homeDoor: {
    width: 5,
    height: 8,

    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,

    backgroundColor: colors.surface,
  },

  chartIcon: {
    width: 24,
    height: 24,

    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',

    gap: 3,
  },

  chartBarSmall: {
    width: 5,
    height: 9,
    borderRadius: 2,
  },

  chartBarMedium: {
    width: 5,
    height: 15,
    borderRadius: 2,
  },

  chartBarLarge: {
    width: 5,
    height: 21,
    borderRadius: 2,
  },

  shieldIcon: {
    width: 20,
    height: 23,

    borderWidth: 2,

    borderRadius: 7,

    alignItems: 'center',
    justifyContent: 'center',
  },

  shieldCheck: {
    width: 8,
    height: 5,

    borderLeftWidth: 2,
    borderBottomWidth: 2,

    transform: [
      {
        rotate: '-45deg',
      },
    ],
  },

  habitIcon: {
    width: 21,
    height: 21,

    borderWidth: 2,

    borderRadius: 6,

    alignItems: 'center',
    justifyContent: 'center',
  },

  habitCheck: {
    width: 8,
    height: 5,

    borderLeftWidth: 2,
    borderBottomWidth: 2,

    transform: [
      {
        rotate: '-45deg',
      },
    ],
  },

  lockIcon: {
    width: 19,
    height: 15,

    borderWidth: 2,

    borderRadius: 4,

    marginTop: 7,

    alignItems: 'center',
    justifyContent: 'center',
  },

  lockTop: {
    position: 'absolute',

    width: 11,
    height: 10,

    borderWidth: 2,

    borderBottomWidth: 0,

    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,

    top: -9,
  },

  lockKeyhole: {
    width: 4,
    height: 6,

    borderRadius: 2,
  },
});

export default MainTabNavigator;
