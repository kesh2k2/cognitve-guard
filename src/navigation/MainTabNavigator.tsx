import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LineIcon from '../components/icons/LineIcon';
import type { LineIconName } from '../components/icons/LineIcon';
import DashboardScreen from '../screens/dashboard/DashboardScreen';
import UsageTestScreen from '../screens/usage/UsageTestScreen';
import RiskScreen from '../screens/risk/RiskScreen';
import { PrivacyScreen } from '../screens/settings/SettingsScreen';
import {
  ThemeAreaProvider,
  useUiTheme,
  useThemedStyles,
} from '../theme/ThemeProvider';
import { MotionEntrance } from '../components/motion';
import theme from '../theme/theme';
import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();
const { colors, typography } = theme;

function PlaceholderScreen({ title }: { title: string }) {
  const current = useThemedStyles(styles);
  return (
    <View style={current.container}>
      <Text style={current.title}>{title}</Text>
      <Text style={current.subtitle}>CognitiveGuard</Text>
    </View>
  );
}

const HabitsScreen = () => <PlaceholderScreen title="Habits" />;

function tabIcon(name: LineIconName) {
  return ({ color, focused }: { color: string; focused: boolean }) => (
    <LineIcon
      name={name}
      size={24}
      color={color}
      filled={focused && name === 'home'}
    />
  );
}

const icons = {
  Dashboard: tabIcon('home'),
  Usage: tabIcon('chart'),
  Risk: tabIcon('shield'),
  Habits: tabIcon('calendar'),
  Privacy: tabIcon('lock'),
};

function renderTabLabel({
  focused,
  color,
  children,
}: {
  focused: boolean;
  color: string;
  children: string;
}) {
  return (
    <View style={styles.tabLabelContainer}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={1.25}
        style={[styles.tabLabel, { color }, focused && styles.selectedLabel]}
      >
        {children}
      </Text>
      <View style={styles.indicator}>
        {focused && (
          <MotionEntrance distance={2}>
            <View style={[styles.indicator, { backgroundColor: color }]} />
          </MotionEntrance>
        )}
      </View>
    </View>
  );
}

function DashboardArea({ children }: React.PropsWithChildren) {
  return <ThemeAreaProvider area="dashboard">{children}</ThemeAreaProvider>;
}

function UsageArea({ children }: React.PropsWithChildren) {
  return <ThemeAreaProvider area="usage">{children}</ThemeAreaProvider>;
}

export default function MainTabNavigator() {
  const ui = useUiTheme('shared');
  const dashboard = useUiTheme('dashboard');
  const usage = useUiTheme('usage');
  const insets = useSafeAreaInsets();
  const bottomInset =
    Platform.OS === 'android' ? Math.max(insets.bottom, 6) : insets.bottom;
  return (
    <Tab.Navigator
      initialRouteName="Dashboard"
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarAccessibilityLabel: route.name,
        tabBarActiveTintColor:
          route.name === 'Dashboard' || route.name === 'Risk'
            ? dashboard.tabActive
            : route.name === 'Usage'
            ? usage.tabActive
            : ui.tabActive,
        tabBarInactiveTintColor: ui.tabInactive,
        tabBarHideOnKeyboard: true,
        tabBarLabelPosition: 'below-icon',
        tabBarLabelVisibilityMode: 'labeled',
        tabBarLabel: renderTabLabel,
        tabBarIcon: icons[route.name],
        tabBarItemStyle: styles.tabItem,
        tabBarStyle: [
          styles.tabBar,
          {
            height: 62 + bottomInset,
            paddingBottom: bottomInset + 2,
            backgroundColor: ui.tabBackground,
            borderTopColor: ui.border,
          },
        ],
      })}
    >
      <Tab.Screen
        name="Dashboard"
        component={DashboardScreen}
        layout={DashboardArea}
      />
      <Tab.Screen name="Usage" component={UsageTestScreen} layout={UsageArea} />
      <Tab.Screen name="Risk" component={RiskScreen} layout={DashboardArea} />
      <Tab.Screen name="Habits" component={HabitsScreen} />
      <Tab.Screen name="Privacy" component={PrivacyScreen} />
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
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  subtitle: {
    marginTop: 8,
    fontSize: typography.fontSize.md,
    color: colors.textSecondary,
  },
  tabBar: {
    backgroundColor: '#FCFEFC',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 4,
    elevation: 4,
    shadowOpacity: 0.07,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
  },
  tabItem: { minWidth: 0 },
  tabLabelContainer: {
    alignItems: 'center',
    alignSelf: 'stretch',
    marginHorizontal: 1,
    gap: 3,
  },
  tabLabel: {
    textAlign: 'center',
    alignSelf: 'stretch',
    fontSize: 11,
    fontWeight: typography.fontWeight.medium,
  },
  selectedLabel: { fontWeight: typography.fontWeight.bold },
  indicator: { width: 20, height: 3, borderRadius: 2 },
});
