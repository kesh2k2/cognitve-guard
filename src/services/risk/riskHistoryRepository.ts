import { NativeModules, Platform } from 'react-native';
import { formatLocalDate } from '../usage/usageHistoryService';
import {
  getUsageClockKey,
  getUsageSnapshotGeneration,
} from '../usage/usageRangeService';
import { decodeRiskCheckpoint, isHistoryDate } from './riskCheckpoint';
import { historyRules } from './riskHistoryTypes';
import type {
  CheckpointCursor,
  RiskCheckpoint,
  StoredCheckpoint,
} from './riskHistoryTypes';
import {
  riskTargetChangePending,
  riskTargetGeneration,
} from './riskTargetService';
import type { AssessmentPeriod, RiskReason } from './riskTypes';

export class RiskHistoryError extends Error {
  constructor(readonly reason: RiskReason) {
    super(reason);
  }
}

function nativeHistory() {
  const native = NativeModules.UsageStatsModule;
  if (
    Platform.OS !== 'android' ||
    typeof native?.getRiskCheckpointPage !== 'function'
  )
    throw new RiskHistoryError('SOURCE_UNAVAILABLE');
  return native;
}

export async function advanceCheckpointGeneration(): Promise<string> {
  const value: unknown =
    await nativeHistory().advanceRiskCheckpointGeneration();
  if (typeof value !== 'string' || !/^\d+$/.test(value))
    throw new RiskHistoryError('SOURCE_UNAVAILABLE');
  return value;
}

export function captureRiskLifecycle() {
  const revision = getUsageSnapshotGeneration();
  const target = riskTargetGeneration();
  const clock = getUsageClockKey();
  return () => {
    if (
      revision !== getUsageSnapshotGeneration() ||
      target !== riskTargetGeneration() ||
      riskTargetChangePending() ||
      clock !== getUsageClockKey()
    ) {
      throw new RiskHistoryError('STALE_ASSESSMENT');
    }
  };
}

export function riskHistoryFailure(error: unknown): RiskReason {
  if (error instanceof RiskHistoryError) return error.reason;
  const code = (error as { code?: string } | null)?.code;
  if (code === 'USAGE_ACCESS_REQUIRED' || code === 'USAGE_ACCESS_REVOKED')
    return 'PERMISSION_UNAVAILABLE';
  if (code === 'REPORT_CANCELLED' || code === 'STALE_RISK_HISTORY')
    return 'STALE_ASSESSMENT';
  return 'SOURCE_UNAVAILABLE';
}

export async function recheckRiskPermit(permit: string): Promise<void> {
  const native = NativeModules.DigitalReportModule;
  if (Platform.OS !== 'android' || typeof native?.recheck !== 'function')
    throw new RiskHistoryError('SOURCE_UNAVAILABLE');
  await native.recheck(permit);
}

function cursor(value: unknown): CheckpointCursor | null {
  const row = value as Partial<CheckpointCursor> | null;
  return row &&
    typeof row.id === 'string' &&
    row.id.length <= 8_192 &&
    row.id.length > 0 &&
    isHistoryDate(row.referenceDate)
    ? { id: row.id, referenceDate: row.referenceDate }
    : null;
}

export async function readCheckpointPage(
  permit: string,
  period: AssessmentPeriod,
  before?: CheckpointCursor,
  limit = historyRules.pageSize as number,
) {
  if (
    (before && !cursor(before)) ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > historyRules.pageSize
  )
    throw new RangeError('Invalid checkpoint page.');
  const payload: { rows?: unknown; next?: unknown } | null =
    await nativeHistory().getRiskCheckpointPage(
      permit,
      period,
      before?.referenceDate ?? null,
      before?.id ?? null,
      limit,
    );
  if (!Array.isArray(payload?.rows) || payload.rows.length > limit)
    throw new RiskHistoryError('INVALID_EVIDENCE');
  const today = formatLocalDate(new Date());
  const records: StoredCheckpoint[] = [];
  let invalidRecords = 0;
  for (const row of payload.rows) {
    const checkpoint = decodeRiskCheckpoint(row, today);
    if (checkpoint?.period === period) records.push(checkpoint);
    else invalidRecords++;
  }
  const next = cursor(payload.next);
  if (payload.next != null && (!next || (before && next.id === before.id)))
    throw new RiskHistoryError('INVALID_EVIDENCE');
  return { records, invalidRecords, next };
}

/** Consumer entry point for a bounded page of protected recorded history. */
export async function readRiskHistoryPage(
  period: AssessmentPeriod,
  before?: CheckpointCursor,
  limit?: number,
) {
  const assertCurrent = captureRiskLifecycle();
  try {
    assertCurrent();
    const native = NativeModules.DigitalReportModule;
    if (Platform.OS !== 'android' || typeof native?.authorise !== 'function')
      throw new RiskHistoryError('SOURCE_UNAVAILABLE');
    const permit: string = await native.authorise();
    assertCurrent();
    const page = await readCheckpointPage(permit, period, before, limit);
    await recheckRiskPermit(permit);
    assertCurrent();
    return { status: 'available', period, ...page } as const;
  } catch (error) {
    const reason = riskHistoryFailure(error);
    return {
      status: reason === 'STALE_ASSESSMENT' ? 'stale' : 'unavailable',
      period,
      reasons: [reason],
    } as const;
  }
}

export async function writeRiskCheckpoint(
  permit: string,
  generation: string,
  checkpoint: RiskCheckpoint,
): Promise<'saved' | 'unchanged'> {
  if (checkpoint.origin !== 'recorded')
    throw new RiskHistoryError('INCOMPATIBLE_HISTORY');
  const status: unknown = await nativeHistory().saveRiskCheckpoint(
    permit,
    checkpoint.target.revision,
    generation,
    JSON.stringify(checkpoint),
  );
  if (status === 'superseded') throw new RiskHistoryError('STALE_ASSESSMENT');
  if (status !== 'saved' && status !== 'unchanged')
    throw new RiskHistoryError('SOURCE_UNAVAILABLE');
  return status;
}
