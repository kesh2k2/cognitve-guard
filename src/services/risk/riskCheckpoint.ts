import {
  domainIds,
  indicatorIds,
  validateRiskConfig,
  weightTolerance,
} from './riskConfig';
import type { RiskModelConfig } from './riskConfig';
import { riskReasonExplanations } from './riskExplanationService';
import { classifyRisk } from './riskNormalisation';
import { riskPeriodDates } from './riskEvidenceService';
import { checkpointVersion } from './riskHistoryTypes';
import type {
  HistoricalDomain,
  HistoricalReading,
  RiskCheckpoint,
  StoredCheckpoint,
} from './riskHistoryTypes';
import type { RiskAssessment } from './riskScoringService';
import { riskTargetIdentity, validRiskTarget } from './riskTargetService';
import type { RiskTargetConfig } from './riskTargetService';
import { freezeRisk } from './riskTypes';
import { NIGHT_TIME_CONFIG } from '../usage/nightTimeAnalyticsService';

type Plain = Record<string, unknown>;
function plain(value: unknown): value is Plain {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  return plain(value)
    ? Object.fromEntries(
        Object.keys(value)
          .sort()
          .map(key => [key, canonical(value[key])]),
      )
    : value;
}
const canonicalJson = (value: unknown) => JSON.stringify(canonical(value));
const time = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const bounded = (value: unknown, max: number): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= max;
const score = (value: unknown): value is number | null =>
  value === null || bounded(value, 100);
const near = (a: number, b: number) => Math.abs(a - b) <= 200 * weightTolerance;
export function isHistoryDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const instant = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(instant.getTime()) &&
    instant.toISOString().slice(0, 10) === value
  );
}
const hasReasons = (value: unknown) =>
  Array.isArray(value) &&
  value.length <= 30 &&
  value.every(
    reason =>
      typeof reason === 'string' &&
      Object.prototype.hasOwnProperty.call(riskReasonExplanations, reason),
  );
const measurementIdentity = (config: RiskModelConfig) =>
  canonicalJson({
    definitions: config.definitions,
    night: NIGHT_TIME_CONFIG,
    calendar: 'local-date-completed-v1',
  });

function identity(
  row: Pick<
    RiskCheckpoint,
    'period' | 'referenceDate' | 'timeZoneId' | 'model' | 'target' | 'origin'
  >,
) {
  return JSON.stringify([
    row.period,
    row.referenceDate,
    row.timeZoneId,
    row.model.configuration,
    row.model.measurements,
    row.target.identity,
    row.origin,
  ]);
}

export function createRiskCheckpoint(
  assessment: RiskAssessment,
  target: RiskTargetConfig,
  origin: RiskCheckpoint['origin'] = 'recorded',
): RiskCheckpoint | null {
  const { evidence, overall } = assessment;
  if (
    assessment.coverageAware ||
    evidence.period === 'today' ||
    assessment.target.durationMs !== target.durationMs
  )
    return null;
  const model = JSON.parse(
    assessment.model.configurationIdentity,
  ) as RiskModelConfig;
  const { startDate, endDate: referenceDate } = evidence.range;
  const endDate = evidence.days[evidence.days.length - 2].date;
  const row = {
    version: checkpointVersion,
    period: evidence.period,
    referenceDate,
    referenceAtMs: evidence.days[evidence.days.length - 1].startMs,
    startDate,
    endDate,
    dates: [...evidence.effectiveDates],
    timeZoneId: evidence.timeZoneId,
    scopeStartMs: evidence.collectionStartMs,
    historyRevision: evidence.authorisation.historyRevision,
    snapshotAtMs: evidence.snapshotAtMs,
    model: {
      id: model.id,
      version: model.version,
      configuration: canonicalJson(model),
      measurements: measurementIdentity(model),
    },
    target: { ...target },
    origin,
    assessmentState:
      assessment.status === 'descriptive' ? 'unavailable' : assessment.status,
    score: overall.score,
    band: overall.classification,
    quality: overall.quality.score,
    coverage:
      evidence.dayCoverage.expectedMs === 0
        ? 0
        : evidence.dayCoverage.observedMs / evidence.dayCoverage.expectedMs,
    reasons: [...overall.reasons],
    completedElapsedMs: evidence.completedElapsedMs,
    indicators: Object.fromEntries(
      indicatorIds.map(id => {
        const item = assessment.indicators[id];
        return [
          id,
          {
            score: item.score,
            band: item.classification,
            quality: item.quality.score,
            coverage: item.quality.coverage.ratio,
            dates: [...item.effectiveDates],
            reasons: [...item.reasons],
            values: item.components.map(component => component.value),
          },
        ];
      }),
    ) as unknown as Record<
      keyof RiskCheckpoint['indicators'],
      HistoricalReading
    >,
    domains: Object.fromEntries(
      domainIds.map(id => {
        const { score: value, weight, contribution } = overall.domains[id];
        return [
          id,
          {
            score: value,
            weight,
            contribution: overall.score === null ? null : contribution,
          },
        ];
      }),
    ) as Record<keyof RiskCheckpoint['domains'], HistoricalDomain>,
  } as const;
  return freezeRisk({ ...row, id: identity(row) });
}

function datesWithin(
  value: unknown,
  from: string,
  to: string,
): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 29 &&
    value.every(
      (date, i) =>
        isHistoryDate(date) &&
        date >= from &&
        date <= to &&
        (i === 0 || value[i - 1] < date),
    )
  );
}

function projectRecord(value: unknown): RiskCheckpoint | null {
  if (!plain(value)) return null;
  const row = value as unknown as RiskCheckpoint;
  if (
    row.version !== checkpointVersion ||
    row.origin !== 'recorded' ||
    (row.period !== 'week' && row.period !== 'month') ||
    !isHistoryDate(row.referenceDate) ||
    !isHistoryDate(row.startDate) ||
    !isHistoryDate(row.endDate) ||
    !datesWithin(row.dates, row.startDate, row.endDate) ||
    !time(row.referenceAtMs) ||
    !time(row.snapshotAtMs) ||
    row.referenceAtMs > row.snapshotAtMs ||
    row.snapshotAtMs - row.referenceAtMs > 26 * 3_600_000 ||
    !time(row.scopeStartMs) ||
    row.scopeStartMs > row.snapshotAtMs ||
    !time(row.historyRevision) ||
    !time(row.completedElapsedMs) ||
    row.completedElapsedMs > row.dates.length * 26 * 3_600_000 ||
    typeof row.timeZoneId !== 'string' ||
    row.timeZoneId.length > 80 ||
    !plain(row.model) ||
    typeof row.model.configuration !== 'string' ||
    !plain(row.target) ||
    !time(row.target.revision) ||
    (row.target.durationMs !== null &&
      !validRiskTarget(row.target.durationMs)) ||
    row.target.identity !==
      riskTargetIdentity(row.target.durationMs, row.target.revision) ||
    !plain(row.indicators) ||
    !plain(row.domains) ||
    !score(row.score) ||
    !bounded(row.quality, 100) ||
    !bounded(row.coverage, 1) ||
    !hasReasons(row.reasons) ||
    !['available', 'unavailable', 'no-observed-activity'].includes(
      row.assessmentState,
    ) ||
    (row.assessmentState === 'available') !== (row.score !== null)
  )
    return null;

  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone: row.timeZoneId,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = format.formatToParts(row.referenceAtMs);
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  const snapshotParts = format.formatToParts(row.snapshotAtMs);
  const snapshotPart = (type: string) =>
    snapshotParts.find(item => item.type === type)?.value;
  if (
    row.referenceDate !== `${part('year')}-${part('month')}-${part('day')}` ||
    row.referenceDate !==
      `${snapshotPart('year')}-${snapshotPart('month')}-${snapshotPart('day')}`
  )
    return null;
  // Derive calendar offsets in UTC so stored dates remain valid after a zone change.
  const reference = Date.parse(`${row.referenceDate}T00:00:00Z`);
  const prior = (days: number) =>
    new Date(reference - days * 86_400_000).toISOString().slice(0, 10);
  const config = JSON.parse(row.model.configuration) as RiskModelConfig;
  validateRiskConfig(config);
  if (
    row.startDate !==
      prior(riskPeriodDates(row.period, row.referenceDate).dates - 1) ||
    row.endDate !== prior(1) ||
    row.model.configuration !== canonicalJson(config) ||
    row.model.id !== config.id ||
    row.model.version !== config.version ||
    row.model.measurements !== measurementIdentity(config) ||
    row.band !== classifyRisk(row.score, config) ||
    row.id !== identity(row)
  )
    return null;

  const indicators = {} as Record<
    keyof RiskCheckpoint['indicators'],
    HistoricalReading
  >;
  for (const id of indicatorIds) {
    const item = row.indicators[id];
    if (
      !plain(item) ||
      !score(item.score) ||
      item.band !== classifyRisk(item.score, config) ||
      !bounded(item.quality, 100) ||
      !bounded(item.coverage, 1) ||
      !hasReasons(item.reasons) ||
      !datesWithin(item.dates, row.startDate, row.endDate) ||
      !Array.isArray(item.values) ||
      item.values.length !== config.components[id].length ||
      !item.values.every(
        v => v === null || (typeof v === 'number' && Number.isFinite(v)),
      )
    )
      return null;
    indicators[id] = {
      score: item.score,
      band: item.band,
      quality: item.quality,
      coverage: item.coverage,
      dates: item.dates,
      reasons: item.reasons,
      values: item.values,
    };
  }
  const domains = {} as Record<
    keyof RiskCheckpoint['domains'],
    HistoricalDomain
  >;
  let points = 0;
  for (const id of domainIds) {
    const item = row.domains[id];
    if (
      !plain(item) ||
      !score(item.score) ||
      item.weight !== config.domains[id] ||
      !score(item.contribution)
    )
      return null;
    if (
      row.score === null
        ? item.contribution !== null
        : item.score === null ||
          item.contribution === null ||
          !near(item.score * item.weight, item.contribution)
    )
      return null;
    points += item.contribution ?? 0;
    domains[id] = {
      score: item.score,
      weight: item.weight,
      contribution: item.contribution,
    };
  }
  if (row.score !== null && !near(points, row.score)) return null;
  const {
    id,
    period,
    referenceDate,
    referenceAtMs,
    startDate,
    endDate,
    dates,
    snapshotAtMs,
    timeZoneId,
    scopeStartMs,
    historyRevision,
    origin,
    assessmentState,
    band,
    quality,
    coverage,
    reasons,
    completedElapsedMs,
  } = row;
  const model = {
    id: row.model.id,
    version: row.model.version,
    configuration: row.model.configuration,
    measurements: row.model.measurements,
  };
  const target = {
    durationMs: row.target.durationMs,
    revision: row.target.revision,
    identity: row.target.identity,
  };
  return {
    id,
    period,
    referenceDate,
    referenceAtMs,
    startDate,
    endDate,
    dates,
    snapshotAtMs,
    timeZoneId,
    scopeStartMs,
    historyRevision,
    origin,
    assessmentState,
    band,
    quality,
    coverage,
    reasons,
    completedElapsedMs,
    version: checkpointVersion,
    model,
    target,
    score: row.score,
    indicators,
    domains,
  };
}

export function decodeRiskCheckpoint(
  envelope: unknown,
  today: string,
): StoredCheckpoint | null {
  if (
    !plain(envelope) ||
    envelope.version !== checkpointVersion ||
    typeof envelope.payload !== 'string' ||
    envelope.payload.length > 32_768 ||
    !time(envelope.createdAtMs) ||
    !time(envelope.updatedAtMs) ||
    envelope.createdAtMs > envelope.updatedAtMs
  )
    return null;
  try {
    const record = projectRecord(JSON.parse(envelope.payload));
    if (
      !record ||
      record.id !== envelope.id ||
      record.referenceDate !== envelope.referenceDate ||
      record.referenceDate > today ||
      envelope.updatedAtMs < record.snapshotAtMs
    )
      return null;
    return freezeRisk({
      ...record,
      origin: 'recorded',
      finalisation:
        today === record.referenceDate
          ? 'current-mutable'
          : 'historical-recorded',
      createdAtMs: envelope.createdAtMs,
      updatedAtMs: envelope.updatedAtMs,
    });
  } catch {
    return null;
  }
}
