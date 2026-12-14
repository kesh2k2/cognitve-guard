import type { AppUsageSession } from '../usage/usageSessionService';
import { visitLocalHours } from '../usage/sessionAnalyticsService';
import type { HourlyUsageAnalytics } from '../usage/hourlyAnalyticsService';
import type { NightTimeAnalytics } from '../usage/nightTimeAnalyticsService';
import { recommendationConfig } from './recommendationConfig';
import {
  eventDates,
  groupBy,
  percent,
  strongest,
} from './recommendationEvidenceHelpers';
import type { Reading } from './recommendationEvidenceHelpers';
import { nightOverlap } from './recommendationPatternEvidence';

export function timingEvidence(
  sessions: readonly Pick<
    AppUsageSession,
    'packageName' | 'startTimestamp' | 'endTimestamp'
  >[],
  hourly: HourlyUsageAnalytics,
  night: NightTimeAnalytics,
  reliable: ReadonlySet<string>,
  dailyPeaks: readonly { date: string; hour: number | null }[],
): Reading[] {
  const nightSource = 'Night-time analytics';
  const hourSource = 'Hourly analytics';
  const nightNote = [
    'Night hours are 22:00–06:00 on the device clock. Sleep and work schedules are unknown.',
  ];
  const nightVisits = sessions.filter(
    session => nightOverlap(session.startTimestamp, session.endTimestamp) > 0,
  );
  const nightDays = eventDates(
    nightVisits.map(session => session.startTimestamp),
    reliable,
  );
  const morningNightVisits = nightVisits.filter(session => {
    let touches = false;
    visitLocalHours(session.startTimestamp, session.endTimestamp, hour => {
      if (hour < 6) touches = true;
    });
    return touches;
  });
  const readings: Reading[] = [
    {
      metric: 'nightDuration',
      label: 'Recorded use during night hours',
      value: night.nightDurationMs,
      unit: 'ms',
      eligibleRecords: night.nightSessionCount,
      source: nightSource,
      ...nightDays,
      limitations: nightNote,
    },
    {
      metric: 'nightShare',
      label: 'Recorded use during night hours',
      value: night.nightPercentage,
      unit: 'percent',
      eligibleRecords: sessions.length,
      source: nightSource,
      ...nightDays,
      limitations: nightNote,
    },
    {
      metric: 'afterMidnight',
      label: 'Recorded use between midnight and 06:00',
      value: night.afterMidnightDurationMs,
      unit: 'ms',
      eligibleRecords: morningNightVisits.length,
      source: nightSource,
      ...eventDates(
        morningNightVisits.map(session => session.startTimestamp),
        reliable,
      ),
      limitations: nightNote,
    },
  ];
  const byApp = new Map<string, { duration: number; times: number[] }>();
  const byNightDate = new Set<string>();
  for (const session of nightVisits) {
    const duration = nightOverlap(session.startTimestamp, session.endTimestamp);
    const current = byApp.get(session.packageName) ?? {
      duration: 0,
      times: [],
    };
    current.duration += duration;
    current.times.push(session.startTimestamp);
    byApp.set(session.packageName, current);
    const cursor = new Date(session.startTimestamp);
    cursor.setHours(0, 0, 0, 0);
    while (cursor.getTime() < session.endTimestamp) {
      const start = cursor.getTime();
      const date = eventDates([start], reliable);
      cursor.setDate(cursor.getDate() + 1);
      if (
        date.supportingDays &&
        date.latestDate &&
        nightOverlap(
          Math.max(start, session.startTimestamp),
          Math.min(cursor.getTime(), session.endTimestamp),
        ) > 0
      )
        byNightDate.add(date.latestDate);
    }
  }
  const sortedNightDates = [...byNightDate].sort();
  readings.push({
    metric: 'nightDays',
    label: 'Fully tracked dates with night use',
    value: byNightDate.size,
    unit: 'days',
    eligibleRecords: night.nightSessionCount,
    source: nightSource,
    supportingDays: byNightDate.size,
    latestDate: sortedNightDates.at(-1),
    limitations: [
      ...nightNote,
      'Dates use midnight boundaries. One night can span two dates.',
    ],
  });
  const nightApp = strongest(byApp, app => app.duration);
  if (nightApp) {
    const [app, value] = nightApp;
    readings.push({
      metric: 'nightApp',
      label: 'Night use in this app',
      value: value.duration,
      unit: 'ms',
      apps: [app],
      eligibleRecords: value.times.length,
      source: nightSource,
      ...eventDates(value.times, reliable),
      limitations: nightNote,
    });
  }

  const peak = hourly.peakHours.length === 1 ? hourly.peakHours[0] : undefined;
  if (peak) {
    const apps = new Map<string, { duration: number; times: number[] }>();
    const peakTimes: number[] = [];
    for (const session of sessions) {
      let duration = 0;
      visitLocalHours(
        session.startTimestamp,
        session.endTimestamp,
        (hour, ms) => {
          if (hour === peak.hour) duration += ms;
        },
      );
      if (duration === 0) continue;
      const current = apps.get(session.packageName) ?? {
        duration: 0,
        times: [],
      };
      current.duration += duration;
      current.times.push(session.startTimestamp);
      apps.set(session.packageName, current);
      peakTimes.push(session.startTimestamp);
    }
    readings.push({
      metric: 'peakHour',
      label: 'Recorded use in the busiest hour',
      value: peak.durationMs,
      unit: 'ms',
      hour: peak.hour,
      eligibleRecords: peak.sessionCount,
      source: hourSource,
      ...eventDates(peakTimes, reliable),
    });
    const leading = strongest(apps, app => app.duration);
    if (leading && apps.size >= 2) {
      const [app, value] = leading;
      readings.push({
        metric: 'hourApp',
        label: 'Share of app use in the busiest hour',
        value: percent(value.duration, peak.durationMs),
        unit: 'percent',
        hour: peak.hour,
        apps: [app],
        eligibleRecords: value.times.length,
        source: hourSource,
        ...eventDates(value.times, reliable),
      });
    }
  }
  const peakDays = strongest(
    groupBy(
      dailyPeaks.filter(day => day.hour !== null),
      day => day.hour!,
    ),
    items => items.length,
  );
  if (peakDays) {
    const [hour, days] = peakDays;
    readings.push({
      metric: 'recurringPeak',
      label: 'Fully tracked days with the same busiest hour',
      value: days.length,
      unit: 'days',
      hour,
      eligibleRecords: dailyPeaks.length,
      supportingDays: days.length,
      latestDate: days.at(-1)?.date,
      source: hourSource,
    });
  }
  for (const [metric, label, band] of [
    [
      'morningShare',
      'Share of use from 06:00 to 12:00',
      recommendationConfig.morning,
    ],
    [
      'eveningShare',
      'Share of use from 18:00 to 22:00',
      recommendationConfig.evening,
    ],
  ] as const) {
    const duration = hourly.hours
      .slice(band.start, band.end)
      .reduce((sum, hour) => sum + hour.durationMs, 0);
    readings.push({
      metric,
      label,
      value: percent(duration, hourly.totalDurationMs),
      unit: 'percent',
      eligibleRecords: sessions.length,
      source: hourSource,
    });
  }
  return readings;
}
