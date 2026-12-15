import { NativeModules, Platform } from 'react-native';
import type { DailyUsageTarget } from './riskTypes';

export type RiskTargetConfig = Readonly<{
  durationMs: number | null;
  revision: number;
  identity: string;
}>;

let targetGeneration = 0;
let targetChanges = 0;

export const riskTargetGeneration = () => targetGeneration;
export const riskTargetChangePending = () => targetChanges > 0;

function nativeSettings() {
  const native = NativeModules.AppSettingsModule;
  if (
    Platform.OS !== 'android' ||
    typeof native?.getRiskDailyTarget !== 'function'
  ) {
    throw new Error('Local risk target settings are unavailable.');
  }
  return native;
}

export function riskTargetIdentity(
  durationMs: number | null,
  revision: number,
): string {
  return `daily-ms:${durationMs ?? 'absent'}:revision:${revision}`;
}

export function validRiskTarget(durationMs: unknown): durationMs is number {
  return (
    typeof durationMs === 'number' &&
    Number.isSafeInteger(durationMs) &&
    durationMs > 0 &&
    durationMs <= 86_400_000
  );
}

function parseTarget(value: unknown): RiskTargetConfig {
  const row = value as RiskTargetConfig | null;
  if (
    !row ||
    !Number.isSafeInteger(row.revision) ||
    row.revision < 0 ||
    (row.durationMs !== null && !validRiskTarget(row.durationMs))
  ) {
    throw new Error('The local risk target is invalid.');
  }
  return Object.freeze({
    durationMs: row.durationMs,
    revision: row.revision,
    identity: riskTargetIdentity(row.durationMs, row.revision),
  });
}

export async function readRiskTarget(): Promise<RiskTargetConfig> {
  return parseTarget(await nativeSettings().getRiskDailyTarget());
}

async function changeTarget(
  durationMs: number | null,
): Promise<RiskTargetConfig> {
  targetChanges++;
  targetGeneration++;
  try {
    const settings = nativeSettings();
    return parseTarget(
      await (durationMs === null
        ? settings.clearRiskDailyTarget()
        : settings.setRiskDailyTarget(durationMs)),
    );
  } finally {
    targetChanges--;
    targetGeneration++;
  }
}

export function setRiskTarget(
  target: DailyUsageTarget,
): Promise<RiskTargetConfig> {
  if (!validRiskTarget(target.durationMs))
    return Promise.reject(
      new RangeError(
        'Enter a whole millisecond duration from one millisecond to 24 hours.',
      ),
    );
  return changeTarget(target.durationMs);
}

export function clearRiskTarget(): Promise<RiskTargetConfig> {
  return changeTarget(null);
}
