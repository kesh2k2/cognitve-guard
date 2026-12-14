import { NativeModules } from 'react-native';
import {
  getUsageSnapshotGeneration,
  StaleUsageSnapshotError,
} from './usageRangeService';

export type UsageAppMetadata = {
  packageName: string;
  appName: string | null;
  appIcon: string | null;
};
const limit = 32;
const ttl = 5 * 60_000;
const cache = new Map<string, { value: UsageAppMetadata; expires: number }>();
const pending = new Map<string, Promise<void>>();
let generation = -1;

export function usagePermissionError(
  error: unknown,
): 'denied' | 'revoked' | null {
  const code = (error as { code?: string } | null)?.code;
  return code === 'USAGE_ACCESS_REQUIRED'
    ? 'denied'
    : code === 'USAGE_ACCESS_REVOKED'
    ? 'revoked'
    : null;
}

/** A metadata-only batch, shared between the Dashboard and switching views. */
export async function readUsageMetadata(
  packages: readonly string[],
): Promise<Map<string, UsageAppMetadata>> {
  const expected = getUsageSnapshotGeneration();
  if (generation !== expected) {
    generation = expected;
    cache.clear();
    pending.clear();
  }
  const ids = Array.from(new Set(packages)).slice(0, limit);
  const now = Date.now();
  const missing = ids.filter(id => {
    const entry = cache.get(id);
    return !entry || entry.expires <= now;
  });
  const native = NativeModules.UsageStatsModule;
  if (missing.length > 0 && typeof native?.getUsageAppMetadata === 'function') {
    const unrequested = missing.filter(id => !pending.has(id));
    if (unrequested.length > 0) {
      const request = Promise.resolve()
        .then(() => native.getUsageAppMetadata(unrequested))
        .then((rows: UsageAppMetadata[]) => {
          if (expected !== getUsageSnapshotGeneration())
            throw new StaleUsageSnapshotError();
          for (const row of Array.isArray(rows) ? rows : []) {
            if (!row || !unrequested.includes(row.packageName)) continue;
            const value = {
              packageName: row.packageName,
              appName:
                typeof row.appName === 'string'
                  ? row.appName.trim() || null
                  : null,
              appIcon:
                typeof row.appIcon === 'string' &&
                row.appIcon.startsWith('data:image/png;base64,')
                  ? row.appIcon
                  : null,
            };
            cache.delete(row.packageName);
            cache.set(row.packageName, { value, expires: now + ttl });
          }
          while (cache.size > 64) cache.delete(cache.keys().next().value!);
        })
        .catch(error => {
          if (
            usagePermissionError(error) ||
            error instanceof StaleUsageSnapshotError
          )
            throw error;
        })
        .finally(() => {
          for (const id of unrequested)
            if (pending.get(id) === request) pending.delete(id);
        });
      for (const id of unrequested) pending.set(id, request);
    }
    await Promise.all(new Set(missing.map(id => pending.get(id))));
  }
  if (expected !== getUsageSnapshotGeneration())
    throw new StaleUsageSnapshotError();
  const result = new Map<string, UsageAppMetadata>();
  for (const id of ids) {
    const entry = cache.get(id);
    if (entry && entry.expires > now) result.set(id, entry.value);
  }
  return result;
}

/** The explorer can request every connected app through the existing native batch limit. */
export async function readConnectedAppMetadata(
  packages: readonly string[],
): Promise<Map<string, UsageAppMetadata>> {
  const expected = getUsageSnapshotGeneration();
  const result = new Map<string, UsageAppMetadata>();
  for (let index = 0; index < packages.length; index += limit) {
    const batch = await readUsageMetadata(packages.slice(index, index + limit));
    if (expected !== getUsageSnapshotGeneration()) throw new StaleUsageSnapshotError();
    for (const [id, detail] of batch) result.set(id, detail);
  }
  return result;
}
