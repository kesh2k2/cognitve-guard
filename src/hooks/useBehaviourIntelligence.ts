
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  AppState,
} from 'react-native';

import {
  useIsFocused,
} from '@react-navigation/native';

import {
  getBehaviourIntelligence,
} from '../services/behaviour/behaviourIntelligenceService';
import {usePermissions} from '../services/permissions/PermissionProvider';
import {usagePermissionError} from '../services/usage/usageMetadata';
import {getUsageSnapshotGeneration, StaleUsageSnapshotError} from '../services/usage/usageRangeService';

import type {
  BehaviourQuery,
  BehaviourIntelligenceResult,
} from '../services/behaviour/behaviourTypes';

/**
 * CognitiveGuard
 *
 * Behaviour Intelligence UI
 * data management hook.
 *
 * Responsibilities:
 *
 * - Initial data loading
 * - Automatic refresh
 * - Manual refresh
 * - Navigation lifecycle
 * - Application lifecycle
 * - Request serialization
 * - Stale response protection
 * - Error recovery
 */

export const BEHAVIOUR_REFRESH_INTERVAL =
  15_000;

type RefreshMode =
  | 'initial'
  | 'silent'
  | 'manual';

type AnalysisState = {
  key: string;
  data: BehaviourIntelligenceResult | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastUpdated: Date | null;
};

type AnalysisContext = {
  key: string;
  query: BehaviourQuery;
  generation: number;
  includeRecommendations: boolean;
};

type PendingRequest = {
  context: AnalysisContext;
  mode: RefreshMode;
};

export type UseBehaviourIntelligenceResult = {
  data: BehaviourIntelligenceResult | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastUpdated: Date | null;
  refresh: () => void;
  retry: () => void;
};

/**
 * Create an isolated state for
 * a selected analysis query.
 */
const createInitialState = (
  key: string,
): AnalysisState => ({
  key,
  data: null,
  loading: true,
  refreshing: false,
  error: null,
  lastUpdated: null,
});

/**
 * Main Behaviour Intelligence Hook.
 */
export const useBehaviourIntelligence = (
  query: BehaviourQuery,
  includeRecommendations = false,
): UseBehaviourIntelligenceResult => {
  const focused =
    useIsFocused();

  const {
    scope,
    startDate,
    endDate,
  } = query;
  const {usageAccessRevision, usageHistoryRevision, refreshPermissions} = usePermissions();

  const packageName =
    query.scope === 'application'
      ? query.packageName
      : undefined;

  /**
   * Stabilize the query so ordinary
   * component renders do not trigger
   * unnecessary analysis requests.
   */
  const stableQuery =
    useMemo<BehaviourQuery>(
      () => {
        if (scope === 'application') {
          return {
            scope: 'application',
            packageName:
              packageName ?? '',
            startDate,
            endDate,
          };
        }

        return {
          scope: 'overall',
          startDate,
          endDate,
        };
      },
      [
        scope,
        packageName,
        startDate,
        endDate,
      ],
    );

  /**
   * Unique identity for the selected
   * scope and date range.
   */
  const queryKey =
    useMemo(
      () =>
        JSON.stringify([
          stableQuery.scope,
          stableQuery.packageName ??
            null,
          stableQuery.startDate,
          stableQuery.endDate,
          includeRecommendations,
          usageAccessRevision,
          usageHistoryRevision,
        ]),
      [stableQuery, includeRecommendations, usageAccessRevision, usageHistoryRevision],
    );

  const [state, setState] =
    useState<AnalysisState>(
      () =>
        createInitialState(
          queryKey,
        ),
    );

  /**
   * Lifecycle and request management.
   */

  const mountedRef =
    useRef(false);

  const activeRef =
    useRef(false);

  const runningRef =
    useRef(false);

  const generationRef =
    useRef(0);

  const contextRef =
    useRef<AnalysisContext | null>(
      null,
    );

  const pendingRef =
    useRef<PendingRequest | null>(
      null,
    );

  /**
   * Check whether a response belongs
   * to the current active analysis.
   */
  const isContextValid =
    useCallback(
      (
        context: AnalysisContext,
      ): boolean => {
        const current =
          contextRef.current;

        return (
          mountedRef.current &&
          activeRef.current &&
          AppState.currentState ===
            'active' &&
          current !== null &&
          current.key ===
            context.key &&
          current.generation ===
            context.generation
        );
      },
      [],
    );

  /**
   * Process queued requests one
   * at a time.
   *
   * The running lock is released
   * only when the current processing
   * loop has actually finished.
   */
  const processQueue =
    useCallback(
      async (): Promise<void> => {
        if (
          runningRef.current ||
          !mountedRef.current ||
          !activeRef.current
        ) {
          return;
        }

        runningRef.current = true;

        try {
          while (
            mountedRef.current &&
            activeRef.current &&
            pendingRef.current !== null
          ) {
            const request =
              pendingRef.current;

            pendingRef.current =
              null;

            const {
              context,
              mode,
            } = request;

            if (
              !isContextValid(
                context,
              )
            ) {
              continue;
            }

            /**
             * Update loading indicators.
             *
             * Existing data remains
             * visible during refresh.
             */
            setState(previous => {
              const current =
                previous.key ===
                context.key
                  ? previous
                  : createInitialState(
                      context.key,
                    );

              return {
                ...current,

                loading:
                  current.data === null,

                refreshing:
                  mode === 'manual' ||
                  current.refreshing,

                error:
                  mode === 'initial'
                    ? null
                    : current.error,
              };
            });

            try {
              const generation = getUsageSnapshotGeneration();
              const data =
                await getBehaviourIntelligence(
                  context.query,
                  context.includeRecommendations,
                );
              if (generation !== getUsageSnapshotGeneration()) throw new StaleUsageSnapshotError();

              /**
               * Discard results from
               * outdated analysis requests.
               */
              if (
                !isContextValid(
                  context,
                )
              ) {
                continue;
              }

              setState({
                key: context.key,
                data,
                loading: false,
                refreshing: false,
                error: null,
                lastUpdated:
                  new Date(),
              });

            } catch (err) {
              if (
                !isContextValid(
                  context,
                )
              ) {
                continue;
              }

              /**
               * Preserve the last
               * successful result.
               */
              const permission = usagePermissionError(err);
              const stale = err instanceof StaleUsageSnapshotError;
              if (permission) refreshPermissions();
              setState(previous => {
                const current =
                  previous.key ===
                  context.key
                    ? previous
                    : createInitialState(
                        context.key,
                      );

                return {
                  ...current,
                  data: permission || stale ? null : current.data,
                  loading: false,
                  refreshing: false,
                  error:
                    'Unable to refresh behaviour analysis. Please try again.',
                };
              });

              if (__DEV__) {
                console.error(
                  'Behaviour intelligence refresh failed:',
                  err,
                );
              }
            }
          }
        } finally {
          /**
           * Never release this lock
           * during effect cleanup.
           *
           * An asynchronous service
           * request may still be running.
           */
          runningRef.current =
            false;
        }
      },
      [isContextValid, refreshPermissions],
    );

  /**
   * Schedule an analysis request.
   *
   * Silent refresh requests are
   * skipped while processing.
   *
   * Manual and initial requests
   * can replace pending requests.
   */
  const requestAnalysis =
    useCallback(
      (
        mode: RefreshMode =
          'silent',
      ): void => {
        const context =
          contextRef.current;

        if (
          context === null ||
          !isContextValid(
            context,
          )
        ) {
          return;
        }

        /**
         * Avoid unnecessary automatic
         * requests while processing.
         */
        if (
          mode === 'silent' &&
          (
            runningRef.current ||
            pendingRef.current !== null
          )
        ) {
          return;
        }

        pendingRef.current = {
          context,
          mode,
        };

        if (mode === 'manual') {
          setState(previous => {
            const current =
              previous.key ===
              context.key
                ? previous
                : createInitialState(
                    context.key,
                  );

            return {
              ...current,
              refreshing: true,
            };
          });
        }

        void processQueue();
      },
      [
        isContextValid,
        processQueue,
      ],
    );

  /**
   * Track the actual component
   * mounting lifecycle.
   */
  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      activeRef.current = false;

      generationRef.current += 1;

      contextRef.current = null;
      pendingRef.current = null;

      /**
       * Do not reset runningRef.
       *
       * Existing asynchronous work
       * must finish naturally.
       */
    };
  }, []);

  /**
   * Manage screen focus, selected
   * analysis query and app lifecycle.
   */
  useEffect(() => {
    if (!focused) {
      return;
    }

    /**
     * Establish a new generation
     * for this analysis context.
     */
    const activate = (): void => {
      if (
        !mountedRef.current ||
        activeRef.current ||
        AppState.currentState !==
          'active'
      ) {
        return;
      }

      activeRef.current = true;

      contextRef.current = {
        key: queryKey,
        query: stableQuery,
        includeRecommendations,
        generation:
          ++generationRef.current,
      };

      setState(previous => {
        if (
          previous.key !== queryKey
        ) {
          return createInitialState(
            queryKey,
          );
        }

        return {
          ...previous,
          loading:
            previous.data === null,
          refreshing: false,
        };
      });

      requestAnalysis('initial');
    };

    /**
     * Invalidate requests when
     * the app becomes inactive.
     */
    const deactivate = (): void => {
      activeRef.current = false;

      generationRef.current += 1;

      contextRef.current = null;
      pendingRef.current = null;

      if (mountedRef.current) {
        setState(previous => ({
          ...previous,
          refreshing: false,
        }));
      }
    };

    /**
     * Observe foreground and
     * background transitions.
     */
    const subscription =
      AppState.addEventListener(
        'change',
        nextState => {
          if (
            nextState === 'active'
          ) {
            activate();
          } else {
            deactivate();
          }
        },
      );

    /**
     * Start initial analysis.
     */
    activate();

    /**
     * Refresh recorded behaviour
     * while the screen is active.
     */
    const interval =
      setInterval(
        () => {
          requestAnalysis(
            'silent',
          );
        },
        BEHAVIOUR_REFRESH_INTERVAL,
      );

    return () => {
      clearInterval(interval);

      subscription.remove();

      deactivate();
    };
  }, [
    focused,
    includeRecommendations,
    queryKey,
    stableQuery,
    requestAnalysis,
  ]);

  /**
   * Public manual refresh action.
   */
  const refresh =
    useCallback(() => {
      requestAnalysis('manual');
    }, [requestAnalysis]);

  /**
   * Public error recovery action.
   */
  const retry =
    useCallback(() => {
      requestAnalysis('manual');
    }, [requestAnalysis]);

  /**
   * Never expose results belonging
   * to a previously selected query.
   */
  const currentState =
    state.key === queryKey
      ? state
      : null;

  return {
    data:
      currentState?.data ?? null,

    loading:
      currentState?.loading ??
      true,

    refreshing:
      currentState?.refreshing ??
      false,

    error:
      currentState?.error ?? null,

    lastUpdated:
      currentState?.lastUpdated ??
      null,

    refresh,

    retry,
  };
};
