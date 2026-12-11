import { NativeModules, Platform } from 'react-native';

export async function hasCompletedOnboarding(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return false;
  }
  return (
    (await NativeModules.AppSettingsModule?.hasCompletedOnboarding()) === true
  );
}

export async function completeOnboarding(): Promise<void> {
  if (
    Platform.OS === 'android' &&
    (await NativeModules.AppSettingsModule?.completeOnboarding()) !== true
  ) {
    throw new Error('Failed to save onboarding completion.');
  }
}
