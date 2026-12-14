import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { getRecentDateRange } from '../services/usage/usageHistoryService';
import type {
  AppAnalyticsParams,
  AppUsageFeature,
  RootStackParamList,
} from './types';

export const appFeatureLabels: Record<AppUsageFeature, string> = {
  app: 'App Usage Analytics',
  visits: 'App Visits',
  hourly: 'Hourly Usage Patterns',
  night: 'Night-time Habits',
  timeline: 'Session Timeline',
  heatmap: 'Usage Heatmap',
};

const detailedRoutes = {
  visits: 'SessionAnalytics',
  hourly: 'HourlyAnalytics',
  night: 'NightTimeAnalytics',
  timeline: 'SessionTimeline',
  heatmap: 'HourlyAnalytics',
} as const;

export function openAppUsage(
  navigation: NativeStackNavigationProp<RootStackParamList>,
  app: AppAnalyticsParams,
  feature: AppUsageFeature = 'app',
  period = app.initialPeriod ?? 'today',
): void {
  if (feature === 'app') {
    navigation.navigate('AppAnalytics', app);
    return;
  }
  const dates = getRecentDateRange(
    period === 'today' ? 1 : period === 'week' ? 7 : 30,
  );
  const params = { ...app, ...dates, period };
  if (feature === 'heatmap')
    navigation.navigate('HourlyAnalytics', { ...params, showHeatmap: true });
  else navigation.navigate(detailedRoutes[feature], params);
}
