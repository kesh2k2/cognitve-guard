export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;

  AppAnalytics: {
    packageName: string;
    appName: string;
    appIcon?: string;
  };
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