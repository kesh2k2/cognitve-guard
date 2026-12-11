import {useCallback, useRef} from 'react';
import {AppState} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';

export const USAGE_REFRESH_MS = 5_000;
export type UsageRefreshMode = 'focus' | 'manual' | 'poll';
type Load = (mode: UsageRefreshMode, isCurrent: () => boolean) => Promise<void>;

/** Serialize refreshes and invalidate their results when the foreground context ends. */
export function useFocusedUsageRefresh(load: Load, interval = USAGE_REFRESH_MS): () => void {
  const dispatch = useRef<((mode: UsageRefreshMode) => void) | null>(null);
  const pending = useRef<(() => Promise<void>) | null>(null);
  const running = useRef(false);

  const drain = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      while (pending.current) {
        const request = pending.current;
        pending.current = null;
        await request();
      }
    } finally {
      running.current = false;
    }
  }, []);

  useFocusEffect(useCallback(() => {
    let cycle = 0;
    let active = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const request = (mode: UsageRefreshMode) => {
      if (!active || (mode === 'poll' && running.current)) return;
      const generation = cycle;
      const isCurrent = () => active && cycle === generation;
      pending.current = async () => {
        if (isCurrent()) await load(mode, isCurrent);
      };
      drain();
    };
    const stop = () => {
      active = false;
      cycle++;
      pending.current = null;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const start = () => {
      if (active) return;
      active = true;
      request('focus');
      if (interval > 0) timer = setInterval(() => request('poll'), interval);
    };

    dispatch.current = request;
    if (AppState.currentState === 'active' || AppState.currentState === null) start();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') start();
      else stop();
    });
    return () => {
      stop();
      dispatch.current = null;
      subscription.remove();
    };
  }, [drain, interval, load]));

  return useCallback(() => dispatch.current?.('manual'), []);
}
