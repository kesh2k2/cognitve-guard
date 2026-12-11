import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import {
  checkAccessibilityPermission,
  checkNotificationPermission,
  checkOverlayPermission,
  checkUsageAccessPermission,
} from './permissionStatus';
import type { PermissionStatus } from './permissionStatus';

type PermissionContextValue = {
  permissions: PermissionStatus | null;
  usageAccess: boolean | null;
  refreshPermissions: (afterChange?: boolean) => Promise<void>;
};

const PermissionContext = createContext<PermissionContextValue | null>(null);

export function PermissionProvider({ children }: React.PropsWithChildren) {
  const [optional, setOptional] = useState<Omit<PermissionStatus, 'usageAccess'> | null>(null);
  const [usageAccess, setUsageAccess] = useState<boolean | null>(null);
  const usageRead = useRef<Promise<void> | null>(null);
  const optionalRead = useRef<Promise<void> | null>(null);
  const mounted = useRef(false);
  const active = useRef(false);

  const refreshUsageAccess = useCallback(() => {
    if (!mounted.current || !active.current) return Promise.resolve();
    if (usageRead.current) return usageRead.current;

    const request = checkUsageAccessPermission()
      .then(granted => {
        if (usageRead.current === request) setUsageAccess(granted);
      })
      .finally(() => {
        if (usageRead.current === request) usageRead.current = null;
      });
    usageRead.current = request;
    return request;
  }, []);

  const refreshPermissions = useCallback(async (afterChange = false) => {
    if (!mounted.current || !active.current) return;
    const usage = refreshUsageAccess();
    if (!optionalRead.current || afterChange) {
      const request = Promise.all([
        checkNotificationPermission(),
        checkAccessibilityPermission(),
        checkOverlayPermission(),
      ]).then(([notifications, accessibility, overlay]) => {
        if (optionalRead.current === request) {
          setOptional({notifications, accessibility, overlay});
        }
      }).finally(() => {
        if (optionalRead.current === request) optionalRead.current = null;
      });
      optionalRead.current = request;
    }
    await Promise.all([usage, optionalRead.current]);
  }, [refreshUsageAccess]);

  useEffect(() => {
    mounted.current = true;
    let appState = AppState.currentState;
    active.current = appState === 'active' || appState === null;

    const invalidateUsage = () => {
      usageRead.current = null;
      setUsageAccess(null);
    };
    const appStateSubscription = AppState.addEventListener('change', nextState => {
      if (nextState === appState) return;
      appState = nextState;
      active.current = nextState === 'active';
      optionalRead.current = null;
      invalidateUsage();
      if (active.current) refreshPermissions();
    });
    const usageSubscription = DeviceEventEmitter.addListener('CognitiveGuardUsageAccessChanged', () => {
      invalidateUsage();
      refreshUsageAccess();
    });
    refreshPermissions();

    return () => {
      mounted.current = false;
      active.current = false;
      usageRead.current = null;
      optionalRead.current = null;
      appStateSubscription.remove();
      usageSubscription.remove();
    };
  }, [refreshPermissions, refreshUsageAccess]);

  const value = useMemo(
    () => ({
      permissions: optional === null ? null : {...optional, usageAccess: usageAccess === true},
      usageAccess,
      refreshPermissions,
    }),
    [optional, usageAccess, refreshPermissions],
  );
  return (
    <PermissionContext.Provider value={value}>
      {children}
    </PermissionContext.Provider>
  );
}

export function usePermissions(): PermissionContextValue {
  const context = useContext(PermissionContext);
  if (!context) {
    throw new Error('PermissionProvider is required.');
  }
  return context;
}
