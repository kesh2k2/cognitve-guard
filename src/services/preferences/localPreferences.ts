import { NativeModules } from 'react-native';
import { formatHourlyDuration } from '../usage/hourlyAnalyticsService';
import { defaultAppearance, normaliseAppearance } from '../../theme/appearance';
import type { AppearancePreferences } from '../../theme/appearance';
import {normalizeRecommendationFeedback} from '../recommendations/recommendationFeedback';
import type {FeedbackChoice, RecommendationFeedback} from '../recommendations/recommendationFeedback';

export const avatars = ['leaf', 'sun', 'moon', 'shield'] as const;
export type Avatar = (typeof avatars)[number];
export type LocalProfile = {
  displayName: string;
  occupation: string;
  avatar: Avatar;
  photoUri?: string | null;
};
export type DurationPreferences = {
  durationStyle: 'compact' | 'words';
  showSeconds: boolean;
};
export type LocalPreferences = LocalProfile &
  DurationPreferences &
  AppearancePreferences & { version: string | null; recommendationFeedback?: RecommendationFeedback };
export const defaultProfile: LocalProfile = {
  displayName: '',
  occupation: '',
  avatar: 'leaf',
};
export const defaultPreferences: LocalPreferences = {
  ...defaultProfile,
  ...defaultAppearance,
  durationStyle: 'compact',
  showSeconds: true,
  version: null,
};
export const profileLimits = { displayName: 36, occupation: 48 };
export type PhotoChange =
  | { kind: 'keep' | 'remove' }
  | { kind: 'replace'; id: string };
export type PhotoDraft = { id: string; uri: string };
export type PhotoPreview = PhotoDraft & {
  width: number;
  height: number;
  maxZoom: number;
};

export function initialPreferences(): LocalPreferences {
  const native = NativeModules.AppSettingsModule;
  return {
    ...defaultPreferences,
    ...normaliseAppearance({
      appearanceMode: native?.initialAppearanceMode,
      dashboardTheme: native?.initialDashboardTheme,
      usageTheme: native?.initialUsageTheme,
    }),
  };
}

function photoUri(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith('file:') ? value : null;
}

function readProfile(
  raw: Partial<Record<keyof LocalProfile, unknown>>,
): LocalProfile {
  const field = (value: unknown, limit: number) =>
    typeof value === 'string' &&
    value.trim().length <= limit &&
    !/[\r\n]/.test(value.trim())
      ? value.trim()
      : '';
  return {
    displayName: field(raw.displayName, profileLimits.displayName),
    occupation: field(raw.occupation, profileLimits.occupation),
    avatar: avatars.includes(raw.avatar as Avatar)
      ? (raw.avatar as Avatar)
      : 'leaf',
    photoUri: photoUri(raw.photoUri),
  };
}

export function normalizeProfile(input: LocalProfile): LocalProfile {
  const displayName = input.displayName.trim();
  const occupation = input.occupation.trim();
  if (
    displayName.length > profileLimits.displayName ||
    occupation.length > profileLimits.occupation ||
    !avatars.includes(input.avatar) ||
    /[\r\n]/.test(displayName) ||
    /[\r\n]/.test(occupation)
  ) {
    throw new Error('Use a single line and stay within the character limits.');
  }
  return { displayName, occupation, avatar: input.avatar };
}

export async function loadLocalPreferences(): Promise<LocalPreferences> {
  const raw = await NativeModules.AppSettingsModule?.getLocalPreferences?.();
  if (!raw) return initialPreferences();
  return {
    ...readProfile(raw),
    ...normaliseAppearance(raw),
    durationStyle: raw.durationStyle === 'words' ? 'words' : 'compact',
    showSeconds: raw.showSeconds !== false,
    version: typeof raw.version === 'string' ? raw.version : null,
    ...(raw.recommendationFeedback && {recommendationFeedback: normalizeRecommendationFeedback(raw.recommendationFeedback)}),
  };
}

export function supportsRecommendationFeedback() {
  const native = NativeModules.AppSettingsModule;
  return typeof native?.saveRecommendationFeedback === 'function' && typeof native?.resetRecommendationFeedback === 'function';
}

export async function persistRecommendationFeedback(id?: string, choice?: FeedbackChoice | 'clear'): Promise<RecommendationFeedback> {
  const native = NativeModules.AppSettingsModule;
  if (!supportsRecommendationFeedback()) throw new Error('Insight feedback is unavailable.');
  const stored = id && choice ? await native.saveRecommendationFeedback(id, choice) : await native.resetRecommendationFeedback();
  if (!stored || typeof stored !== 'object') throw new Error('Could not save insight feedback.');
  return normalizeRecommendationFeedback(stored);
}

export async function persistProfile(
  input: LocalProfile,
  photo: PhotoChange = { kind: 'keep' },
): Promise<LocalProfile> {
  const profile = normalizeProfile(input);
  const native = NativeModules.AppSettingsModule;
  if (typeof native?.saveProfileWithPhoto === 'function') {
    const saved = await native.saveProfileWithPhoto(
      profile.displayName,
      profile.occupation,
      profile.avatar,
      photo.kind,
      photo.kind === 'replace' ? photo.id : null,
    );
    if (!saved || typeof saved.displayName !== 'string')
      throw new Error('Could not save your profile.');
    return readProfile(saved);
  }
  if (photo.kind !== 'keep')
    throw new Error(
      'Profile photos require the updated CognitiveGuard Android app.',
    );
  if (typeof native?.saveLocalProfile !== 'function') {
    throw new Error(
      'Profile saving requires the updated CognitiveGuard Android app.',
    );
  }
  if (
    (await native.saveLocalProfile(
      profile.displayName,
      profile.occupation,
      profile.avatar,
    )) !== true
  ) {
    throw new Error('Could not save your profile.');
  }
  return profile;
}

export async function persistAppearance(
  input: AppearancePreferences,
): Promise<AppearancePreferences> {
  const selection = normaliseAppearance(input);
  if (
    (await NativeModules.AppSettingsModule?.saveAppearance?.(
      selection.appearanceMode,
      selection.dashboardTheme,
      selection.usageTheme,
    )) !== true
  )
    throw new Error(
      'Could not save appearance settings. Your previous settings are still active.',
    );
  return selection;
}

const draftId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function validDraft(raw: unknown): raw is PhotoDraft {
  const value = raw as PhotoDraft | null;
  return (
    value != null &&
    typeof value.id === 'string' &&
    draftId.test(value.id) &&
    photoUri(value.uri) !== null
  );
}

export async function pickProfilePhoto(): Promise<PhotoPreview | null> {
  const native = NativeModules.AppSettingsModule;
  if (typeof native?.pickProfilePhoto !== 'function')
    throw new Error(
      'Profile photos require the updated CognitiveGuard Android app.',
    );
  const raw: PhotoPreview | null = await native.pickProfilePhoto();
  if (raw === null) return null;
  if (
    !validDraft(raw) ||
    !Number.isSafeInteger(raw.width) ||
    raw.width <= 0 ||
    !Number.isSafeInteger(raw.height) ||
    raw.height <= 0 ||
    !Number.isFinite(raw.maxZoom) ||
    raw.maxZoom < 1
  ) {
    if (raw?.id) await discardProfilePhoto(raw.id);
    throw new Error('The picture preview could not be opened.');
  }
  return raw;
}

export async function cropProfilePhoto(
  preview: PhotoPreview,
  x: number,
  y: number,
  zoom: number,
): Promise<PhotoDraft> {
  if (
    !validDraft(preview) ||
    [x, y, zoom].some(value => !Number.isFinite(value)) ||
    x < 0 ||
    x > 1 ||
    y < 0 ||
    y > 1 ||
    zoom < 1 ||
    zoom > preview.maxZoom
  )
    throw new Error('Choose a valid photo crop.');
  const raw = await NativeModules.AppSettingsModule?.cropProfilePhoto?.(
    preview.id,
    x,
    y,
    zoom,
  );
  if (!validDraft(raw)) throw new Error('Could not crop the picture.');
  return raw;
}

export async function discardProfilePhoto(id: string): Promise<void> {
  if (draftId.test(id))
    await NativeModules.AppSettingsModule?.discardProfilePhoto?.(id);
}

export async function persistDuration(
  input: DurationPreferences,
): Promise<DurationPreferences> {
  if (
    (await NativeModules.AppSettingsModule?.saveDurationPreferences?.(
      input.durationStyle,
      input.showSeconds,
    )) !== true
  ) {
    throw new Error('Could not save display preferences.');
  }
  return input;
}

export function preferredDuration(
  ms: number,
  options: DurationPreferences,
): string {
  if (options.durationStyle === 'compact' && options.showSeconds)
    return formatHourlyDuration(ms);
  if (!options.showSeconds && ms > 0 && ms < 60_000)
    return options.durationStyle === 'words' ? 'Less than 1 minute' : '<1m';
  if (ms > 0 && ms < 1000) return 'Less than 1 second';
  const seconds = Math.floor(ms / 1000);
  const values = [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    options.showSeconds ? seconds % 60 : 0,
  ];
  const words = ['hour', 'minute', 'second'];
  const short = ['h', 'm', 's'];
  const parts = values.flatMap((value, index) =>
    value === 0
      ? []
      : [
          options.durationStyle === 'words'
            ? `${value} ${words[index]}${value === 1 ? '' : 's'}`
            : `${value}${short[index]}`,
        ],
  );
  return (
    parts.join(' ') ||
    (options.durationStyle === 'words'
      ? `0 ${options.showSeconds ? 'seconds' : 'minutes'}`
      : options.showSeconds
      ? '0s'
      : '0m')
  );
}
