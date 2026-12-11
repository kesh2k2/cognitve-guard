import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { getPermissionStatus } from './permissionService';
import type { PermissionStatus } from './permissionStatus';

type PermissionContextValue = {
  permissions: PermissionStatus | null;
  refreshPermissions: (afterChange?: boolean) => Promise<void>;
};

const PermissionContext = createContext<PermissionContextValue | null>(null);

export function PermissionProvider({ children }: React.PropsWithChildren) {
  const [permissions, setPermissions] = useState<PermissionStatus | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const mounted = useRef(false);

  const refreshPermissions = useCallback((afterChange = false) => {
    if (!mounted.current) {
      return Promise.resolve();
    }
    if (inFlight.current && !afterChange) {
      return inFlight.current;
    }

    const request = getPermissionStatus()
      .then(status => {
        if (inFlight.current === request) {
          setPermissions(status);
        }
      })
      .catch(error => {
        if (inFlight.current === request) {
          console.error('Failed to refresh Android permissions:', error);
        }
      })
      .finally(() => {
        if (inFlight.current === request) {
          inFlight.current = null;
        }
      });
    inFlight.current = request;
    return request;
  }, []);

  useEffect(() => {
    mounted.current = true;
    let appState = AppState.currentState;
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState !== appState) {
        // A check started before visiting Android Settings cannot update the new foreground state.
        inFlight.current = null;
        appState = nextState;
      }
      if (nextState === 'active') {
        refreshPermissions();
      }
    });
    refreshPermissions();

    return () => {
      mounted.current = false;
      inFlight.current = null;
      subscription.remove();
    };
  }, [refreshPermissions]);

  const value = useMemo(
    () => ({ permissions, refreshPermissions }),
    [permissions, refreshPermissions],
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
