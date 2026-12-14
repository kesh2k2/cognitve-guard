import {
  BEHAVIOUR_CONFIG,
  BEHAVIOUR_TIME,
} from '../../services/behaviour/behaviourConfig';
import { NIGHT_TIME_CONFIG } from '../../services/usage/nightTimeAnalyticsService';
import { formatHour } from '../../services/usage/hourlyAnalyticsService';

export const metricLabels = {
  phone: 'Time on Your Phone',
  visits: 'App Visits',
  reopens: 'Quick App Reopens',
  checking: 'Repeated App Checking',
  stretch: 'Longest Usage Period',
  short: 'Short Usage Patterns',
  peak: 'Busiest Hour',
  coverage: 'Tracking Coverage',
  live: 'Live Usage Estimate',
  usual: 'Your Usual Usage',
  night: 'Night-time Usage',
  average: 'Average App Visit',
  switching: 'App Switching',
  quickSwitches: 'Quick Switches',
  trend: 'Completed App Use',
} as const;

export type MetricId = keyof typeof metricLabels;
type Explanation = {
  meaning: string;
  measurement: string;
  relevance: string;
  limits: string;
  example?: string;
};
const {
  reopening,
  continuousUsage,
  session,
  fragmentation,
  baseline,
  appSwitching,
} = BEHAVIOUR_CONFIG;
function time(ms: number): string {
  const minutes = ms / BEHAVIOUR_TIME.minuteMs;
  if (Number.isInteger(minutes))
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  const seconds = ms / BEHAVIOUR_TIME.secondMs;
  return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
}

export const metricHelp: Record<MetricId, Explanation> = {
  phone: {
    meaning: 'Time spent using the apps CognitiveGuard can observe.',
    measurement:
      'We add up the time that recorded apps were active, counting overlapping minutes once. The total can include an estimate for an app visit still under way.',
    relevance:
      'It gives you a sense of how much of your day recorded app use took up.',
    limits:
      'Android can miss parts of the day. This also leaves out some system activity.',
    example:
      'Two apps active during the same 10 minutes contribute 10 minutes to this total.',
  },
  visits: {
    meaning: 'How many completed visits to apps Android recorded.',
    measurement:
      'An app visit runs from when the app comes to the foreground until that recorded visit ends. Parts of completed visits inside the time range are included.',
    relevance:
      'It shows how often you used apps, alongside how long you used them.',
    limits:
      'An open visit can appear after it ends. Missing records can lower the count.',
  },
  reopens: {
    meaning: 'How often you came back to the same app soon after leaving.',
    measurement: `We count a return when the next eligible visit to the same app starts within ${time(
      reopening.rapidReturnThresholdMs,
    )} of the previous visit ending.`,
    relevance: 'It can help you notice apps you return to frequently.',
    limits: `We need at least ${reopening.minimumEligibleReturns} eligible returns for this measure. Visits cut by date boundaries and unclear overlapping records can limit what we show.`,
    example:
      'Leaving an app at 10:00 and coming back at 10:03 counts as a quick reopen.',
  },
  checking: {
    meaning: 'Quick returns followed by a short visit to the same app.',
    measurement: `A return counts when you come back within ${time(
      reopening.repeatedCheckGapMs,
    )} and the new visit lasts ${time(
      reopening.repeatedCheckSessionMs,
    )} or less.`,
    relevance:
      'It helps you spot brief check-ins you might otherwise overlook.',
    limits: `We need at least ${reopening.minimumEligibleReturns} eligible returns. A short visit gives no information about what you did inside an app.`,
    example:
      'Leaving an app at 10:00, returning at 10:01 and leaving again at 10:02 counts.',
  },
  stretch: {
    meaning: 'The most active app time in one stretch of recorded use.',
    measurement: `Recorded visits can form one stretch when the gap is ${time(
      continuousUsage.maximumSessionGapMs,
    )} or less. The displayed duration excludes the gaps and counts overlapping time once.`,
    relevance:
      'It shows where app use stayed continuous across one or more apps.',
    limits:
      'Missing records can split a stretch. The duration describes recorded app activity.',
    example:
      'Two 10-minute visits with a 15-second gap add up to 20 active minutes in one stretch.',
  },
  short: {
    meaning: 'The share of eligible visits that were brief.',
    measurement: `We count visits lasting ${time(
      session.briefSessionMs,
    )} or less and divide by the number of eligible visits.`,
    relevance: 'It shows whether your recorded use includes many short visits.',
    limits: `We need at least ${fragmentation.minimumSessionCount} eligible visits. This measure describes app use and cannot tell how focused you were.`,
    example: 'If 6 out of 10 eligible visits were brief, the share is 60%.',
  },
  peak: {
    meaning: 'The hour with the most completed app use.',
    measurement:
      'A visit that crosses an hour boundary contributes only the minutes in each hour. Hours with the same highest total are tied.',
    relevance: 'It helps you see when your recorded use was concentrated.',
    limits:
      'Ongoing visits are left out. Missing records can affect the result.',
  },
  coverage: {
    meaning: 'How much of the time window Android could observe.',
    measurement:
      'We compare the length of the observed time windows with the time that had already passed.',
    relevance:
      'It helps you tell a measured zero apart from a gap in tracking.',
    limits:
      'Newly enabled access and missing Android events can leave gaps. A partial total shows the activity we could measure.',
    example:
      'If Android tracked four of the first eight hours, coverage is partial.',
  },
  live: {
    meaning: 'An estimate for an app visit still under way.',
    measurement:
      'Android can report when an app became active before it reports when that visit ended. We use the observed portion so far.',
    relevance: 'It gives you a more current view of time on your phone.',
    limits:
      'The estimate can change. Counts of completed visits and charts of completed app use exclude it.',
  },
  usual: {
    meaning: 'Your own average from earlier recorded days.',
    measurement: `We look at the ${baseline.historyDays} days before the selected period and need at least ${baseline.minimumRecordedDays} usable days to build your usual usage. The Dashboard’s comparison uses fully tracked days and leaves out today.`,
    relevance:
      'It helps you compare your recent activity with your own habits.',
    limits:
      'Some measures need more activity before a comparison is available. A zero or missing reference gives no percentage change.',
  },
  night: {
    meaning: 'Completed app use during the night hours of the selected day.',
    measurement: `We count the part of recorded visits that falls between ${formatHour(
      NIGHT_TIME_CONFIG.startHour,
    )} and ${formatHour(NIGHT_TIME_CONFIG.endHour)} in local time.`,
    relevance:
      'It gives you a way to review your evening and early-morning app habits.',
    limits:
      'The total describes app use. It cannot measure sleep, and incomplete tracking can leave gaps.',
  },
  average: {
    meaning:
      'The typical length of a recorded app visit, using the arithmetic average.',
    measurement:
      'We divide the total duration of completed app visits in the time range by the number of those visits.',
    relevance: 'It helps you compare frequent brief visits with longer visits.',
    limits:
      'A few long visits can raise the average. The result is unavailable without any completed visits.',
  },
  switching: {
    meaning: 'Recorded moves from one app to a different app.',
    measurement: `We look at consecutive completed visits. A different app counts when it starts within ${time(
      appSwitching.maximumTransitionGapMs,
    )} of the previous visit ending and tracking covers the gap.`,
    relevance:
      'It helps you see how often recorded activity moved between apps.',
    limits: `We need at least ${appSwitching.minimumEligibleTransitions} usable transitions to describe a pattern. Overlapping records make the order uncertain.`,
  },
  quickSwitches: {
    meaning: 'An eligible switch with a short gap between visits to two different apps.',
    measurement: `A switch counts as quick when the next app visit begins within ${time(appSwitching.rapidSwitchThresholdMs)} of the previous one ending.`,
    relevance: 'It shows how often one recorded app visit followed another almost immediately.',
    limits: 'The count uses completed, tracked visits and gives no information about your reason for switching.',
    example: 'Leaving an app at 10:00 and opening a different one at 10:00:15 is a quick switch.',
  },
  trend: {
    meaning: 'Time recorded in app visits that already ended.',
    measurement:
      'We add the completed time for each app in the selected hour or day. Two apps used at once can both contribute. Period comparisons use equivalent tracked time in both periods.',
    relevance:
      'The chart helps you see how recorded app use changed over time.',
    limits:
      'The live estimate and older totals without visit details are left out. Missing periods remain blank. Today’s visible points cover time that has already passed.',
  },
};
