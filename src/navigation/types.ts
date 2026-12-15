import type { NavigatorScreenParams } from '@react-navigation/native';
import type { SwitchingPeriod } from '../services/behaviour/switchingAnalytics';

export type AppAnalyticsParams = {
  packageName: string;
  appName: string;
  appIcon?: string;
  initialPeriod?: 'today' | 'week' | 'month';
};

export type DetailedAnalyticsParams = AppAnalyticsParams & {
  startDate: string;
  endDate: string;
  period: 'today' | 'week' | 'month';
};

export type TimeAnalyticsParams = Omit<DetailedAnalyticsParams, 'packageName'> & {
  packageName?: string;
};

export type BehaviourPattern =
  | 'fragmentation'
  | 'reopening'
  | 'checking'
  | 'switching'
  | 'continuous';
export type AppUsageFeature =
  | 'app'
  | 'visits'
  | 'hourly'
  | 'night'
  | 'timeline'
  | 'heatmap';

export type BehaviourIntelligenceParams = (
  | { scope: 'overall' }
  | (AppAnalyticsParams & { scope: 'application' })
) & {
  period?: 'today' | 'week' | 'month';
  openSummary?: boolean;
  section?: BehaviourPattern | 'baseline';
};

export type RootStackParamList = {
  Auth: undefined;
  Main: NavigatorScreenParams<MainTabParamList> | undefined;

  AppAnalytics: AppAnalyticsParams & {
    selectedPeriod?: AppAnalyticsParams['initialPeriod'];
  };

  SessionAnalytics: DetailedAnalyticsParams;

  HourlyAnalytics: TimeAnalyticsParams & { showHeatmap?: boolean };

  NightTimeAnalytics: TimeAnalyticsParams;

  UsageHistoryAnalytics: DetailedAnalyticsParams & {
    selectedPeriod?: DetailedAnalyticsParams['period'];
  };

  SessionTimeline: DetailedAnalyticsParams;
  BehaviourIntelligence: BehaviourIntelligenceParams;
  AppSwitchingPatterns: { period?: SwitchingPeriod } | undefined;
  DigitalReports: undefined;
  MyProfile: { edit?: boolean } | undefined;
  Settings: undefined;
  AppearanceThemes: undefined;

  ContentConsent: undefined;
};

export type AuthStackParamList = {
  Welcome: undefined;
  HowItWorks: undefined;
  PrivacyFirst: undefined;
  PermissionIntro: undefined;
};

export type MainTabParamList = {
  Dashboard: undefined;
  Usage:
    | { period?: 'Today' | 'Week' | 'Month'; appFeature?: AppUsageFeature }
    | undefined;
  Risk: undefined;
  Habits: undefined;
  Privacy: undefined;
};
