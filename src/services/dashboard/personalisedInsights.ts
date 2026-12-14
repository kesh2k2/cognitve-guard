import type { DashboardData } from './dashboardTypes';
import { formatHourRange } from '../usage/hourlyAnalyticsService';
import { usageComparisonCaption } from '../usage/usageComparisonService';

export type InsightDestination =
  | 'activity'
  | 'switching'
  | 'story'
  | 'baseline'
  | 'night'
  | 'hourly';
export type PersonalInsight = {
  id: string;
  category: 'connections' | 'habits' | 'timing' | 'comparison' | 'activity';
  title: string;
  observation: string;
  measurement: string;
  period: string;
  why: string;
  limitation: string;
  optionalAction?: string;
  destination: InsightDestination;
};

export function personalisedInsights(
  data: DashboardData,
  format: (ms: number) => string,
): PersonalInsight[] {
  const { today, quality, behaviour, switching, comparisons } = data;
  const date = data.date;
  const period = `Today · ${date}`;
  const limitation =
    quality.coverage === 'observed'
      ? 'These measurements describe recorded app activity.'
      : 'Tracking was incomplete. These measurements describe the activity we could record.';
  const recorded = 'Based on completed app visits.';
  const items: PersonalInsight[] = [];
  if (switching.pair && switching.sufficient && switching.total) {
    const { a, b, total } = switching.pair;
    items.push({
      id: 'pair',
      category: 'connections',
      title: `${a.name} and ${b.name}`,
      observation: switching.tied
        ? 'These apps tied for your most frequent recorded connection.'
        : 'This was your most frequent recorded app connection.',
      measurement: `${total} of ${switching.total} recorded switches`,
      period,
      why: 'Reviewing this pair can help you see which apps you used together.',
      optionalAction: 'Open the map to see when you moved between these apps.',
      limitation,
      destination: 'switching',
    });
  }
  const suggestion = behaviour.week.recommendations[0];
  if (suggestion) {
    items.push({
      id: suggestion.id,
      category: 'habits',
      title: suggestion.title,
      observation: suggestion.action,
      measurement: suggestion.evidence,
      period: `${behaviour.week.startDate} to ${behaviour.week.endDate}`,
      why: 'It gives you one specific pattern to reflect on.',
      optionalAction: suggestion.smallStep,
      limitation: `${recorded} ${
        data.trends.weekly.coverage === 'observed'
          ? ''
          : 'Some of this period had incomplete tracking.'
      }`.trim(),
      destination: 'story',
    });
  }
  const comparison = comparisons.daily;
  if (
    comparison.change &&
    comparison.matchedMs > 0 &&
    comparison.change.differenceMs !== 0
  ) {
    items.push({
      id: 'comparison',
      category: 'comparison',
      title: 'Today compared with yesterday',
      observation: usageComparisonCaption(comparison),
      measurement: `${format(comparison.change.currentMs)} today · ${format(
        comparison.change.previousMs,
      )} yesterday`,
      period,
      why: 'Comparing the same tracked part of each day gives the change context.',
      limitation:
        'This compares completed app time in matched windows. Overlapping apps can both contribute.',
      destination: 'activity',
    });
  }
  const usual = behaviour.baselineComparisons.find(
    item => item.metric === 'averageDailyUsageMs',
  );
  if (
    behaviour.personalBaseline.hasSufficientData &&
    usual?.currentValue != null &&
    usual.baselineValue != null
  ) {
    items.push({
      id: 'usual',
      category: 'comparison',
      title: 'How this week compares with your usual usage',
      observation:
        'Your recorded daily average is available for comparison with your earlier activity.',
      measurement: `${format(
        usual.currentValue,
      )} recent daily average · ${format(
        usual.baselineValue,
      )} earlier daily average`,
      period: `${behaviour.week.startDate} to ${behaviour.week.endDate}`,
      why: 'Your own earlier days give you a personal reference.',
      limitation:
        'The comparison uses eligible completed days and leaves out today.',
      destination: 'baseline',
    });
  }
  if (today.night.completedMs !== null && today.night.completedMs > 0) {
    items.push({
      id: 'night',
      category: 'timing',
      title: 'App use during night hours',
      observation: 'Some completed visits fell in the local night hours.',
      measurement: format(today.night.completedMs),
      period,
      why: 'You can see when app use was part of your evening or early-morning routine.',
      limitation: `${
        today.night.coverage === 'observed'
          ? recorded
          : 'Night-hour tracking was partial.'
      } This measures app use.`,
      destination: 'night',
    });
  }
  if (today.peakHours.length > 0) {
    const key = today.peakHours[0];
    const peak = today.hours.find(hour => hour.hour === key)?.completedMs;
    if (peak != null && peak > 0)
      items.push({
        id: 'peak',
        category: 'timing',
        title: 'When app use was busiest',
        observation: today.peakHours.map(formatHourRange).join(', '),
        measurement: `${format(peak)} of completed app use per busiest hour`,
        period,
        why: 'You can compare these times with your usual daily routine.',
        limitation,
        destination: 'hourly',
      });
  }
  const patterns = [
    {
      id: 'checks',
      title: 'Short visits after returning',
      value: behaviour.today.repeatedChecks,
      units: 'repeated app checks',
    },
    {
      id: 'reopens',
      title: 'Returning to the same app',
      value: behaviour.today.rapidReturns,
      units: 'quick app reopens',
    },
    {
      id: 'short',
      title: 'How often visits were brief',
      value: behaviour.today.fragmentationIndex,
      units: '% of eligible visits were brief',
    },
  ];
  for (const pattern of patterns) {
    if (pattern.value == null || pattern.value <= 0) continue;
    items.push({
      id: pattern.id,
      category: 'habits',
      title: pattern.title,
      observation: 'This appeared in your completed visits.',
      measurement: `${pattern.value}${pattern.id === 'short' ? '' : ' '}${
        pattern.units
      }`,
      period,
      why: 'It can help you see whether your activity was made up of quick visits.',
      limitation,
      destination: 'story',
    });
  }
  if (
    behaviour.today.longestContinuousMs != null &&
    behaviour.today.longestContinuousMs > 0
  ) {
    items.push({
      id: 'stretch',
      category: 'activity',
      title: 'Your longest period of active use',
      observation:
        'This was your longest recorded stretch across one or more apps.',
      measurement: format(behaviour.today.longestContinuousMs),
      period,
      why: 'A continuous stretch gives context to your daily total.',
      limitation: `Breaks between visits are excluded. ${limitation}`,
      destination: 'story',
    });
  }
  if (today.screenTimeMs != null && today.screenTimeMs > 0) {
    const visits = today.completedSessionCount;
    items.push({
      id: 'time',
      category: 'activity',
      title: 'Your recorded activity today',
      observation:
        visits != null && visits > 0
          ? `${visits} completed app visits`
          : 'Recorded time on your phone',
      measurement: `${format(today.screenTimeMs)} elapsed${
        today.averageSessionMs != null
          ? ` · ${format(today.averageSessionMs)} average completed visit`
          : ''
      }`,
      period,
      why: 'Visit frequency and elapsed time describe different parts of your day.',
      limitation: quality.hasProvisionalUsage
        ? `${limitation} Elapsed time includes a live estimate.`
        : limitation,
      destination: 'activity',
    });
  }
  return items;
}
