
export type AppAnalyticsParams = {
  packageName: string;
  appName: string;
  appIcon?: string;
  initialPeriod?: 'today' | 'week' | 'month';
};

export type DetailedAnalyticsParams =
  AppAnalyticsParams & {
    startDate: string;
    endDate: string;
    period: 'today' | 'week' | 'month';
  };

export type BehaviourIntelligenceParams =
  | {
      scope: 'overall';
      period?: 'today' | 'week' | 'month';
    }
  | (AppAnalyticsParams & {
      scope: 'application';
      period?: 'today' | 'week' | 'month';
    });

export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;

  AppAnalytics: AppAnalyticsParams;

  SessionAnalytics: DetailedAnalyticsParams;

  HourlyAnalytics: DetailedAnalyticsParams;

  NightTimeAnalytics: DetailedAnalyticsParams;

  UsageHistoryAnalytics: DetailedAnalyticsParams;

  SessionTimeline: DetailedAnalyticsParams;
  BehaviourIntelligence: BehaviourIntelligenceParams;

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
  Usage: undefined;
  Risk: undefined;
  Habits: undefined;
  Privacy: undefined;
};
