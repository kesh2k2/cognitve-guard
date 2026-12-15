import React, { useState } from 'react';
import {MotionEntrance} from '../../components/motion';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LineIcon from '../../components/icons/LineIcon';
import { useDashboard } from '../../hooks/useDashboard';
import type {
  MainTabParamList,
  RootStackParamList,
} from '../../navigation/types';
import type { DashboardApplication } from '../../services/dashboard/dashboardTypes';
import type {InsightPeriod} from '../../services/recommendations/recommendationTypes';
import theme from '../../theme/theme';
import UsageAccessGate from '../usage/UsageAccessGate';
import { HeaderLeaves } from './components/DashboardArt';
import { DashboardApps } from './components/DashboardDetails';
import {
  DashboardEvidence,
  DashboardSwitchingPreview,
} from './components/DashboardEvidence';
import DashboardExplore from './components/DashboardExplore';
import type { ExploreDestination } from './components/DashboardExplore';
import DashboardHeader from './components/DashboardHeader';
import {
  DashboardBehaviourOverview,
  DashboardHero,
  DashboardMetricGrid,
} from './components/DashboardMetrics';
import { DashboardHeading, DashboardNotice, DashboardPanel } from './components/DashboardPanel';
import DashboardTrend from './components/DashboardTrend';
import type { TrendPeriod } from './components/DashboardTrend';
import { dashboardColors } from './dashboardTheme';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';

const { spacing, typography } = theme;
type DashboardNavigation = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Dashboard'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export default function DashboardScreen() {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const navigation = useNavigation<DashboardNavigation>();
  const { view, refresh } = useDashboard();
  const [trendPeriod, setTrendPeriod] = useState<TrendPeriod>('Week');
  const wide = width - insets.left - insets.right >= 570 && fontScale <= 1.25;
  const gated = view.status === 'permission' || view.status === 'checking';
  const now = new Date();

  const openUsage = () => navigation.navigate('Usage', { period: 'Today' });
  const openMap = () => navigation.navigate('AppSwitchingPatterns');
  const openProfile = () => navigation.navigate('MyProfile');
  const openSettings = () => navigation.navigate('Settings');
  const openSummary = (period: InsightPeriod = 'week') =>
    navigation.navigate('BehaviourIntelligence', {
      scope: 'overall',
      period,
      openSummary: true,
    });
  const openApp = (app: DashboardApplication) =>
    navigation.navigate('AppAnalytics', {
      packageName: app.packageName,
      appName: app.name,
      appIcon: app.iconUri ?? undefined,
      initialPeriod: 'today',
    });
  const openFeature = (destination: ExploreDestination) => {
    switch (destination.kind) {
      case 'activity':
        return openUsage();
      case 'story':
        return openSummary();
      case 'switching':
        return openMap();
      case 'app':
        return navigation.navigate('Usage', {
          period: 'Today',
          appFeature: destination.feature,
        });
      case 'history':
        return navigation.navigate('Usage', { period: 'Week' });
      case 'behaviour':
        return navigation.navigate('BehaviourIntelligence', {
          scope: 'overall',
        });
      case 'baseline':
        return navigation.navigate('BehaviourIntelligence', {
          scope: 'overall',
          section: 'baseline',
          period: 'week',
        });
      case 'pattern':
        return navigation.navigate('BehaviourIntelligence', {
          scope: 'overall',
          section: destination.pattern,
        });
    }
  };
  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {gated && (
        <View>
          <HeaderLeaves />
          <View style={styles.gatedHeader}>
            <MotionEntrance><DashboardHeader
              now={now}
              onProfile={openProfile}
              onSettings={openSettings}
            /></MotionEntrance>
          </View>
        </View>
      )}
      <UsageAccessGate blocked={view.status === 'permission'}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={view.refreshing}
              onRefresh={refresh}
              tintColor={ui.paint(dashboardColors.emerald, 'accent')}
              colors={[ui.paint(dashboardColors.emerald, 'accent')]}
            />
          }
        >
          <HeaderLeaves />
          <View style={styles.page}>
            <MotionEntrance><DashboardHeader
              now={now}
              onProfile={openProfile}
              onSettings={openSettings}
            /></MotionEntrance>
            {view.status === 'loading' && (
              <DashboardPanel>
                <View style={styles.state}>
                  <ActivityIndicator
                    color={ui.paint(dashboardColors.emerald, 'graphic')}
                    accessibilityLabel="Loading dashboard"
                  />
                  <Text style={styles.stateText}>Loading today’s usage…</Text>
                </View>
              </DashboardPanel>
            )}
            {(view.status === 'error' || view.status === 'unavailable') && (
              <DashboardPanel>
                <View style={styles.state}>
                  <LineIcon
                    name="alert"
                    size={26}
                    color={ui.paint(dashboardColors.emerald, 'graphic')}
                  />
                  <Text accessibilityRole="alert" style={styles.stateText}>
                    {view.status === 'error'
                      ? 'Could not load the dashboard.'
                      : 'Local usage data is unavailable.'}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={refresh}
                    style={({ pressed }) => [
                      styles.retry,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.retryText}>Try again</Text>
                  </Pressable>
                </View>
              </DashboardPanel>
            )}
            {view.status === 'ready' && (
              <>
                {view.refreshFailed && (
                  <DashboardNotice>
                    Could not refresh. Showing the last available snapshot.
                  </DashboardNotice>
                )}
                <MotionEntrance><DashboardHero data={view.data} /></MotionEntrance>
                <DashboardMetricGrid
                  data={view.data}
                  wide={wide}
                  onOpen={openFeature}
                />
                <DashboardBehaviourOverview data={view.data} wide={wide} />
                <DashboardTrend
                  data={view.data}
                  period={trendPeriod}
                  onPeriodChange={setTrendPeriod}
                />
                <DashboardApps
                  apps={view.data.today.mostUsedApps}
                  onViewAll={openUsage}
                  onAppPress={openApp}
                  wide={wide}
                />
                <DashboardSwitchingPreview data={view.data} onOpen={openMap} />
                <DashboardEvidence data={view.data} onOpen={openSummary} />
              </>
            )}
            {view.status !== 'loading' && (
              <>
                <DashboardPanel>
                  <DashboardHeading title="Digital Behaviour Reports" icon="report" action={{
                    label: 'Open reports', accessibilityLabel: 'Open Digital Behaviour Reports',
                    onPress: () => navigation.navigate('DigitalReports'),
                  }} />
                </DashboardPanel>
                <DashboardExplore onOpen={openFeature} />
              </>
            )}
          </View>
        </ScrollView>
      </UsageAccessGate>
    </View>
  );
}

const pageWidth = {
  width: '100%',
  maxWidth: 720,
  alignSelf: 'center',
  paddingHorizontal: spacing.lg,
} as const;
const stylesBase = StyleSheet.create({
  screen: { flex: 1, backgroundColor: dashboardColors.background },
  scrollContent: { flexGrow: 1 },
  page: { ...pageWidth, paddingTop: 9, paddingBottom: spacing.xxl, gap: 11 },
  gatedHeader: { ...pageWidth, paddingTop: 9, paddingBottom: spacing.sm },
  state: {
    minHeight: 120,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.md,
  },
  stateText: {
    fontSize: typography.fontSize.sm,
    color: dashboardColors.secondary,
    textAlign: 'center',
  },
  retry: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: 14,
    backgroundColor: '#E4F4EA',
  },
  retryText: {
    color: dashboardColors.darkGreen,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },
  pressed: { opacity: 0.7 },
});
