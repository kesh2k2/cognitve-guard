import { useCallback, useState } from 'react';
import { usePermissions } from '../services/permissions/PermissionProvider';
import {
  getUsageClockKey,
  getUsageRangeSnapshot,
  StaleUsageSnapshotError,
} from '../services/usage/usageRangeService';
import { agreesWithLocalClock } from '../services/usage/usageObservation';
import { usagePermissionError } from '../services/usage/usageMetadata';
import {
  buildSwitchingAnalytics,
  switchingRange,
} from '../services/behaviour/switchingAnalytics';
import type {
  SwitchingAnalytics,
  SwitchingPeriod,
} from '../services/behaviour/switchingAnalytics';
import { useFocusedUsageRefresh } from './useFocusedUsageRefresh';
import type { UsageRefreshMode } from './useFocusedUsageRefresh';

type View = {
  key: string;
  data: SwitchingAnalytics | null;
  busy: boolean;
  error?: string;
  blocked?: boolean;
};

export function useSwitchingAnalytics(period: SwitchingPeriod) {
  const {
    usageAccess,
    usageAccessRevision,
    usageHistoryRevision,
    refreshPermissions,
  } = usePermissions();
  const scope = `${usageAccessRevision}:${usageHistoryRevision}:${period}`;
  const [view, setView] = useState<View | null>(null);
  const load = useCallback(
    async (mode: UsageRefreshMode, focused: () => boolean) => {
      if (usageAccess !== true) return;
      const clock = getUsageClockKey();
      const key = `${scope}:${clock}`;
      const current = () => focused() && clock === getUsageClockKey();
      const { startDate, endDate } = switchingRange(period);
      setView(previous =>
        previous?.key === key
          ? { ...previous, busy: mode === 'manual' || previous.data === null }
          : { key, data: null, busy: true },
      );
      try {
        const raw = await getUsageRangeSnapshot(startDate, endDate, true);
        if (!current()) return;
        if (!raw) throw new Error('Local switching records are unavailable.');
        if (!agreesWithLocalClock(raw, endDate)) {
          setView({
            key,
            data: null,
            busy: false,
            error:
              'Waiting for Android and the app to agree on the local date.',
          });
          return;
        }
        setView({
          key,
          data: buildSwitchingAnalytics(raw, period),
          busy: false,
        });
      } catch (error) {
        if (!current()) return;
        if (error instanceof StaleUsageSnapshotError) {
          setView(null);
        } else if (usagePermissionError(error)) {
          setView({ key, data: null, busy: false, blocked: true });
          refreshPermissions();
        } else {
          setView(previous => ({
            key,
            data: previous?.key === key ? previous.data : null,
            busy: false,
            error: 'Could not refresh switching records.',
          }));
        }
      }
    },
    [period, refreshPermissions, scope, usageAccess],
  );
  const refresh = useFocusedUsageRefresh(load, 30_000);
  const visible =
    usageAccess === true && view?.key === `${scope}:${getUsageClockKey()}`
      ? view
      : null;
  return {
    data: visible?.data ?? null,
    loading: visible === null || visible.busy,
    blocked: visible?.blocked === true,
    error: visible?.error,
    refresh,
  };
}
