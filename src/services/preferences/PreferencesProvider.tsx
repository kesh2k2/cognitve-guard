import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  defaultPreferences,
  initialPreferences,
  loadLocalPreferences,
  persistDuration,
  persistProfile,
  persistAppearance,
  persistRecommendationFeedback,
  supportsRecommendationFeedback,
  preferredDuration,
} from './localPreferences';
import type {
  DurationPreferences,
  LocalProfile,
  PhotoChange,
} from './localPreferences';
import type { AppearancePreferences } from '../../theme/appearance';
import type {FeedbackChoice} from '../recommendations/recommendationFeedback';

type ContextValue = {
  preferences: typeof defaultPreferences;
  loading: boolean;
  loadError: string | null;
  retryPreferences: () => void;
  saveProfile: (profile: LocalProfile, photo?: PhotoChange) => Promise<void>;
  saveDuration: (duration: DurationPreferences) => Promise<void>;
  saveAppearance: (appearance: AppearancePreferences) => Promise<void>;
  saveFeedback?: (id?: string, choice?: FeedbackChoice | 'clear') => Promise<void>;
};
const PreferenceContext = createContext<ContextValue>({
  preferences: defaultPreferences,
  loading: false,
  loadError: null,
  retryPreferences: () => undefined,
  saveProfile: async () => {
    throw new Error('Profile storage is unavailable.');
  },
  saveDuration: async () => {
    throw new Error('Display settings are unavailable.');
  },
  saveAppearance: async () => {
    throw new Error('Appearance settings are unavailable.');
  },
});

export function PreferencesProvider({ children }: React.PropsWithChildren) {
  const [preferences, setPreferences] = useState(initialPreferences);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retryPreferences = useCallback(
    () => setAttempt(value => value + 1),
    [],
  );
  const initial = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    initial.current = loadLocalPreferences()
      .then(value => {
        if (active) setPreferences(value);
        return true;
      })
      .catch(() => {
        if (active)
          setLoadError(
            'Could not load local preferences. Try again before making changes.',
          );
        return false;
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const awaitPreferences = useCallback(async () => {
    if ((await initial.current) !== true)
      throw new Error('Could not load the saved preferences. Try again.');
  }, []);
  const saveProfile = useCallback(
    async (profile: LocalProfile, photo?: PhotoChange) => {
      await awaitPreferences();
      const saved = await persistProfile(profile, photo);
      setPreferences(previous => ({ ...previous, ...saved }));
    },
    [awaitPreferences],
  );
  const saveAppearance = useCallback(
    async (appearance: AppearancePreferences) => {
      await awaitPreferences();
      const saved = await persistAppearance(appearance);
      setPreferences(previous => ({ ...previous, ...saved }));
    },
    [awaitPreferences],
  );
  const saveDuration = useCallback(
    async (duration: DurationPreferences) => {
      await awaitPreferences();
      const saved = await persistDuration(duration);
      setPreferences(previous => ({ ...previous, ...saved }));
    },
    [awaitPreferences],
  );
  const saveFeedback = useCallback(async (id?: string, choice?: FeedbackChoice | 'clear') => {
    await awaitPreferences();
    const recommendationFeedback = await persistRecommendationFeedback(id, choice);
    setPreferences(previous => ({...previous, recommendationFeedback}));
  }, [awaitPreferences]);
  const context = useMemo(
    () => ({
      preferences,
      loading,
      loadError,
      retryPreferences,
      saveProfile,
      saveDuration,
      saveAppearance,
      saveFeedback: supportsRecommendationFeedback() ? saveFeedback : undefined,
    }),
    [
      preferences,
      loading,
      loadError,
      retryPreferences,
      saveProfile,
      saveDuration,
      saveAppearance,
      saveFeedback,
    ],
  );
  return (
    <PreferenceContext.Provider value={context}>
      {children}
    </PreferenceContext.Provider>
  );
}

export function usePreferences() {
  return useContext(PreferenceContext);
}

export function useDurationFormat() {
  const {
    preferences: { durationStyle, showSeconds },
  } = usePreferences();
  return useCallback(
    (ms: number | null) =>
      ms === null ? '—' : preferredDuration(ms, { durationStyle, showSeconds }),
    [durationStyle, showSeconds],
  );
}
