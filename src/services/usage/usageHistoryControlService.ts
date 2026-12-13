import {NativeModules, Platform} from 'react-native';
import {invalidateUsageSnapshots} from './usageRangeService';

export type HistoricalImportChoice = 'import' | 'from-now';
export type UsageHistoryControl = {
  importChoice: HistoricalImportChoice | 'existing';
  collectionStartMs: number;
};

function nativeHistoryControl() {
  if (Platform.OS !== 'android' || !NativeModules.UsageStatsModule) {
    throw new Error('Local usage history is unavailable.');
  }
  return NativeModules.UsageStatsModule;
}

function readPolicy(value: UsageHistoryControl): UsageHistoryControl {
  if (!value || !['import', 'from-now', 'existing'].includes(value.importChoice) ||
      !Number.isSafeInteger(value.collectionStartMs) || value.collectionStartMs < 0) {
    throw new Error('Invalid usage history configuration.');
  }
  return value;
}

export async function configureUsageHistory(choice: HistoricalImportChoice): Promise<UsageHistoryControl> {
  invalidateUsageSnapshots();
  try {
    return readPolicy(await nativeHistoryControl().configureUsageHistory(choice));
  } finally {
    invalidateUsageSnapshots();
  }
}

export async function getUsageHistoryControl(): Promise<UsageHistoryControl | null> {
  const policy = await nativeHistoryControl().getUsageHistoryControl();
  return policy === null ? null : readPolicy(policy);
}

/** Call after the user explicitly confirms deletion of all local usage history. */
export async function deleteLocalUsageHistory(): Promise<UsageHistoryControl> {
  invalidateUsageSnapshots();
  try {
    return readPolicy(await nativeHistoryControl().deleteLocalUsageHistory());
  } finally {
    invalidateUsageSnapshots();
  }
}
