
export type AppAnalyticsParams = {
  packageName: string;
  appName: string;
  appIcon?: string;
};

export type DetailedAnalyticsParams =
  AppAnalyticsParams & {
    startDate: string;
    endDate: string;
    period: 'today' | 'week' | 'month';
  };

export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;

  AppAnalytics: AppAnalyticsParams;

  SessionAnalytics: DetailedAnalyticsParams;

  HourlyAnalytics: DetailedAnalyticsParams;

  NightTimeAnalytics: DetailedAnalyticsParams;

  UsageHistoryAnalytics: DetailedAnalyticsParams;

  SessionTimeline: DetailedAnalyticsParams;
};

export type AuthStackParamList = {
  Welcome: undefined;
  HowItWorks: undefined;
  PrivacyFirst: undefined;
  PermissionIntro: undefined;
};

export type MainTabParamList = {
  Dashboard: undefined;
  Usage: undefined;
  Risk: undefined;
  Habits: undefined;
  Privacy: undefined;
};
