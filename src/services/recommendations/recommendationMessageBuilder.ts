import { formatHourRange } from '../usage/hourlyAnalyticsService';
import type {
  EvidencePeriod,
  Recommendation,
  RecommendationEvidence,
} from './recommendationTypes';

type DurationFormat = (ms: number) => string;
const number = (value: number) => Number(value.toFixed(1)).toString();
const date = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

export function insightPeriodLabel(period: EvidencePeriod) {
  return period.startDate === period.endDate
    ? date(period.startDate)
    : `${date(period.startDate)} – ${date(period.endDate)}`;
}

export function evidenceValue(
  value: number,
  unit: RecommendationEvidence['unit'],
  format: DurationFormat,
) {
  switch (unit) {
    case 'ms':
      return format(value);
    case 'gap-ms':
      return `${number(value / 1000)} seconds`;
    case 'ms/day':
      return `${format(value)} per day`;
    case 'count/day':
      return `${number(value)} per day`;
    case 'percent':
      return `${number(value)}%`;
    case 'days':
      return `${value} ${value === 1 ? 'day' : 'days'}`;
    case 'hour':
      return `${value} ${value === 1 ? 'hour' : 'hours'}`;
    default:
      return number(value);
  }
}

export function buildRecommendationMessage(
  item: Recommendation,
  names: ReadonlyMap<string, string>,
  format: DurationFormat,
) {
  const appName = (id: string) => names.get(id) ?? id;
  const apps =
    item.evidence.find(evidence => evidence.apps.includes(item.targetApp ?? ''))
      ?.apps ??
    item.evidence.find(evidence => evidence.apps.length > 0)?.apps ??
    [];
  const hour = item.evidence.find(
    evidence => evidence.hour !== undefined,
  )?.hour;
  const earlier = item.evidence.find(
    evidence => evidence.comparison?.earlierHour !== undefined,
  )?.comparison?.earlierHour;
  const [primary] = item.evidence;
  const withLimit = item.evidence.find(
    evidence => evidence.timing?.limitMs !== undefined,
  )?.timing;
  const tokens: Record<string, string> = {
    app: apps[0] ? appName(apps[0]) : 'this app',
    second: apps[1] ? appName(apps[1]) : 'the other app',
    pair: apps.slice(0, 2).map(appName).join(' and '),
    earlierPair: apps.slice(2, 4).map(appName).join(' and '),
    hour: hour === undefined ? 'that hour' : formatHourRange(hour),
    earlierHour:
      earlier === undefined ? 'the earlier hour' : formatHourRange(earlier),
    value: evidenceValue(primary.value, primary.unit, format),
    before: primary.comparison
      ? evidenceValue(primary.comparison.value, primary.unit, format)
      : 'the earlier value',
    quick: String(primary.numerator ?? primary.value),
    total: String(primary.denominator ?? primary.eligibleRecords),
    limit:
      withLimit?.limitMs === undefined
        ? 'the recorded gap limit'
        : evidenceValue(withLimit.limitMs, 'gap-ms', format),
  };
  const fill = (copy: string) =>
    copy.replace(/\{(\w+)\}/g, (token, key: string) => tokens[key] ?? token);
  const lines = item.evidence.map(reading => {
    const { comparison, numerator, denominator, pair, network } = reading;
    const value = evidenceValue(reading.value, reading.unit, format);
    const previous =
      comparison &&
      (comparison.earlierHour !== undefined
        ? formatHourRange(comparison.earlierHour)
        : evidenceValue(comparison.value, reading.unit, format));
    const earlierLabel =
      reading.metric === 'pairChanged' ? 'earlier leading pair' : 'earlier';
    const measurement =
      reading.metric === 'peakShift'
        ? `${value} between typical peak hours`
        : `${reading.label} · ${value}${
            previous && reading.unit !== 'days'
              ? ` · ${earlierLabel} ${previous}`
              : ''
          }`;
    const details = [
      `${reading.source} · ${insightPeriodLabel(reading.period)}${
        reading.hour === undefined ? '' : ` · ${formatHourRange(reading.hour)}`
      }`,
      reading.apps.length && reading.metric !== 'pairChanged'
        ? reading.apps.map(appName).join(', ')
        : null,
      numerator !== undefined && denominator !== undefined
        ? `${numerator} of ${denominator} ${reading.denominatorLabel}`
        : null,
      pair
        ? `${appName(pair.a)} → ${appName(pair.b)} ${pair.aToB} · ${appName(
            pair.b,
          )} → ${appName(pair.a)} ${pair.bToA} · ${
            pair.aToB + pair.bToA
          } combined`
        : null,
      network
        ? `${network.incoming} incoming · ${network.outgoing} outgoing · ${network.neighbors} distinct apps in this direction`
        : null,
      reading.metric === 'transitionsInBlock' && numerator !== undefined
        ? `${format(numerator)} active use in this block`
        : null,
      reading.timing?.activeMs === undefined
        ? null
        : `${format(reading.timing.activeMs)} active use in this stretch`,
      reading.timing?.limitMs === undefined
        ? null
        : `Short gap threshold · ${evidenceValue(
            reading.timing.limitMs,
            'gap-ms',
            format,
          )}`,
      `${Math.floor(
        reading.coverage * 100,
      )}% tracking coverage in the relevant window · ${
        reading.eligibleRecords
      } eligible records`,
      reading.reliableDays > 0
        ? `${reading.reliableDays} fully tracked days with recorded visits`
        : null,
      comparison
        ? `Earlier period · ${insightPeriodLabel(comparison.period)}${
            comparison.reliableDays
              ? ` · ${comparison.reliableDays} eligible days`
              : ''
          }`
        : null,
      comparison?.percentage != null &&
      reading.metric !== 'pairChanged' &&
      reading.unit !== 'days'
        ? `Relative change · ${comparison.percentage > 0 ? '+' : ''}${number(
            comparison.percentage,
          )}%`
        : null,
      ...reading.limitations,
    ].filter((line): line is string => typeof line === 'string');
    return { metric: reading.metric, measurement, details };
  });
  const appContext =
    apps.length > 0
      ? [...new Set(apps.map(appName))].slice(0, 3).join(' · ')
      : undefined;
  const compares = item.evidence.some(
    reading => reading.source === 'Personal baseline' || reading.comparison,
  );
  const multiDay = item.evidence.some(
    reading => (reading.supportingDays ?? 0) >= 2,
  );
  const limited = item.evidence.some(reading => reading.coverage < 1);
  const label = compares
    ? item.evidence.some(
        reading => reading.source === 'Matched usage comparison',
      )
      ? 'Compared with the same part of yesterday'
      : 'Compared with earlier tracked days'
    : multiDay
    ? 'Observed across several days'
    : item.period.startDate === item.period.endDate
    ? 'Based on the selected day’s records'
    : 'Based on the selected period';
  const title = fill(item.title);
  const observation = fill(item.observation);
  return {
    ...item,
    title,
    observation,
    action: fill(item.action),
    supportingActions: item.supportingActions?.map(fill),
    label,
    limited,
    lines,
    appContext: apps.some(app =>
      `${title} ${observation}`.includes(appName(app)),
    )
      ? undefined
      : appContext,
  };
}
