import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type {
  InsightPeriod,
  Recommendation,
} from '../services/recommendations/recommendationTypes';
import type { AppAnalyticsParams, RootStackParamList } from './types';

export function openRecommendationEvidence(
  navigation: Pick<
    NativeStackNavigationProp<RootStackParamList>,
    'popTo' | 'push'
  >,
  item: Recommendation,
  period: InsightPeriod,
  names: ReadonlyMap<string, string>,
  currentApp?: AppAnalyticsParams,
) {
  const { startDate, endDate } = item.period;
  const app = item.targetApp ?? item.evidence[0].apps[0];
  const identified = app
    ? { packageName: app, appName: names.get(app) ?? app }
    : undefined;
  const scopedApp = currentApp ?? (item.targetApp ? identified : undefined);
  const scope = scopedApp
    ? { ...scopedApp, scope: 'application' as const }
    : { scope: 'overall' as const };
  switch (item.destination) {
    case 'usage':
      if (currentApp)
        navigation.push('AppAnalytics', {
          ...currentApp,
          initialPeriod: period,
        });
      else {
        const tabs = { today: 'Today', week: 'Week', month: 'Month' } as const;
        navigation.popTo('Main', {
          screen: 'Usage',
          params: { period: tabs[period] },
        });
      }
      break;
    case 'switching-map':
      navigation.push('AppSwitchingPatterns', { period });
      break;
    case 'visits': {
      const target = currentApp ?? identified;
      if (target)
        navigation.push('SessionAnalytics', {
          ...target,
          startDate,
          endDate,
          period,
        });
      break;
    }
    case 'hourly':
    case 'night': {
      const target =
        currentApp ?? (item.id === 'night-app' ? identified : undefined);
      const route =
        item.destination === 'hourly'
          ? 'HourlyAnalytics'
          : 'NightTimeAnalytics';
      const params = {
        ...(target ?? { appName: 'All recorded apps' }),
        startDate,
        endDate,
        period,
      };
      navigation.push(route, params);
      break;
    }
    default:
      navigation.push('BehaviourIntelligence', {
        ...scope,
        section: item.destination,
        period,
      });
      break;
  }
}
