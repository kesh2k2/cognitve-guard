import {useCallback, useMemo, useState} from 'react';
import {createDashboardLoader} from '../services/dashboard/dashboardService';
import type {DashboardData} from '../services/dashboard/dashboardTypes';
import {usePermissions} from '../services/permissions/PermissionProvider';
import {getUsageClockKey} from '../services/usage/usageRangeService';
import {useFocusedUsageRefresh} from './useFocusedUsageRefresh';
import type {UsageRefreshMode} from './useFocusedUsageRefresh';

export const DASHBOARD_REFRESH_MS = 30_000;

type DashboardViewState =
  | {status: 'checking' | 'loading' | 'unavailable' | 'error'; refreshing: boolean}
  | {status: 'permission'; permission: 'denied' | 'revoked'; refreshing: false}
  | {status: 'ready'; data: DashboardData; refreshing: boolean; refreshFailed: boolean};

type RequestState = {key: string; view: DashboardViewState};

export function useDashboard() {
  const {usageAccess, usageAccessRevision, usageHistoryRevision, refreshPermissions} = usePermissions();
  const scope = `${usageAccess}:${usageAccessRevision}:${usageHistoryRevision}`;
  const read = useMemo(createDashboardLoader, [scope]);
  const [state, setState] = useState<RequestState | null>(null);

  const load = useCallback(async (mode: UsageRefreshMode, isFocused: () => boolean) => {
    if (usageAccess !== true) {
      setState(null);
      return;
    }
    const clock = getUsageClockKey();
    const key = `${scope}:${clock}`;
    const refreshing = mode === 'manual';
    setState(previous => {
      if (previous?.key === key && previous.view.status === 'permission') return previous;
      if (previous?.key === key && previous.view.status === 'ready') {
        return refreshing || previous.view.refreshing
          ? {key, view: {...previous.view, refreshing}}
          : previous;
      }
      return {key, view: {status: 'loading', refreshing}};
    });

    const isCurrent = () => isFocused() && clock === getUsageClockKey();
    const result = await read(isCurrent);
    if (!isFocused()) return;
    if (!isCurrent() || result.status === 'stale') {
      setState(null);
      return;
    }
    if (result.status === 'clock-changed') {
      setState({key, view: {status: 'unavailable', refreshing: false}});
    } else if (result.status === 'permission') {
      setState({key, view: {...result, refreshing: false}});
      refreshPermissions();
    } else if (result.status === 'ready') {
      setState({key, view: {...result, refreshing: false, refreshFailed: false}});
    } else if (result.status === 'error' || result.status === 'unavailable') {
      setState(previous => previous?.key === key && previous.view.status === 'ready'
        ? {key, view: {...previous.view, refreshing: false, refreshFailed: true}}
        : {key, view: {status: result.status, refreshing: false}});
    }
  }, [read, refreshPermissions, scope, usageAccess]);

  const refresh = useFocusedUsageRefresh(load, DASHBOARD_REFRESH_MS);
  const key = `${scope}:${getUsageClockKey()}`;
  let view: DashboardViewState;
  if (usageAccess === null) view = {status: 'checking', refreshing: false};
  else if (!usageAccess) view = {status: 'permission', permission: 'denied', refreshing: false};
  else if (state?.key === key) view = state.view;
  else view = {status: 'loading', refreshing: false};

  return {view, refresh};
}
