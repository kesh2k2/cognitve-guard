import { NativeModules, Platform } from 'react-native';
import type { AuthStackParamList } from '../../navigation/types';

export type OnboardingStep = keyof AuthStackParamList;

export async function hasCompletedOnboarding(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }
  const completed: unknown = await NativeModules.AppSettingsModule?.hasCompletedOnboarding?.();
  if (typeof completed !== 'boolean') {
    throw new Error('Onboarding status is unavailable.');
  }
  return completed;
}

export async function completeOnboarding(): Promise<void> {
  if (
    Platform.OS === 'android' &&
    (await NativeModules.AppSettingsModule?.completeOnboarding()) !== true
  ) {
    throw new Error('Failed to save onboarding completion.');
  }
}

export async function getOnboardingStep(): Promise<OnboardingStep> {
  const step = Platform.OS === 'android'
    ? await NativeModules.AppSettingsModule?.getOnboardingStep?.()
    : undefined;
  if (step === 'HowItWorks' || step === 'PrivacyFirst' || step === 'PermissionIntro') {
    return step;
  }
  return 'Welcome';
}

export function saveOnboardingStep(step: OnboardingStep): void {
  if (Platform.OS === 'android') {
    NativeModules.AppSettingsModule?.saveOnboardingStep?.(step);
  }
}
