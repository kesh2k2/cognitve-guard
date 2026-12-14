import { actionTemplates } from './recommendationActions';
import type { ActionTemplateId } from './recommendationActions';
import { recommendationRegistry } from './recommendationRegistry';
import type { BehaviourRuleId } from './recommendationRegistry';
import type {
  InsightPeriod,
  MetricId,
  RecommendationCategory,
  RecommendationDestination,
  ScientificSupport,
} from './recommendationTypes';

type MatchContext = {
  alternatives?: readonly BehaviourRuleId[];
  sameApp?: readonly [MetricId, MetricId];
  sameHour?: readonly [MetricId, MetricId];
  periods?: readonly InsightPeriod[];
  optionalMetric?: MetricId;
  restrictions?: readonly string[];
  supportingActions?: readonly string[];
  conflicts?: readonly string[];
  feedbackAliases?: readonly string[];
  actionability?: number;
};

export type KnowledgeEntry = {
  id: string;
  category: RecommendationCategory;
  ruleIds: readonly BehaviourRuleId[];
  destination: RecommendationDestination;
  title: string;
  observation: string;
  action: string;
  why: string;
  actionGroup: string;
  groups: readonly string[];
  referenceIds: readonly string[];
  support: ScientificSupport;
  context: MatchContext & {
    minimumApps: number;
    requiresHour: boolean;
    historical: boolean;
    night: boolean;
  };
  actionability: number;
};

function category(categoryId: RecommendationCategory) {
  return (
    id: BehaviourRuleId,
    destination: RecommendationDestination,
    template: ActionTemplateId,
    groups: string,
    title: string,
    observation: string,
    action: string,
    options: MatchContext = {},
  ): KnowledgeEntry => {
    const content = actionTemplates[template];
    const text = [
      title,
      observation,
      action,
      ...(options.supportingActions ?? []),
    ].join(' ');
    const minimumApps = text.includes('{earlierPair}')
      ? 4
      : /\{(pair|second)\}/.test(text)
      ? 2
      : text.includes('{app}')
      ? 1
      : 0;
    const ruleIds = [id, ...(options.alternatives ?? [])];
    return {
      id,
      category: categoryId,
      ruleIds,
      destination,
      title,
      observation,
      action,
      why: content.why,
      actionGroup: content.group,
      groups: groups.split(' ').filter(Boolean),
      referenceIds: content.refs,
      support: content.support,
      actionability: options.actionability ?? 0.84,
      context: {
        ...options,
        minimumApps,
        requiresHour: text.includes('{hour}'),
        historical: ruleIds.every(rule =>
          recommendationRegistry[rule].some(
            req =>
              req.minimumComparisonDays !== undefined ||
              ['increase', 'decrease', 'emerging'].includes(req.operator),
          ),
        ),
        night:
          categoryId === 'night' ||
          ruleIds.every(rule =>
            recommendationRegistry[rule].some(req =>
              /^(night|dailyNight|afterMidnight)/.test(req.metric),
            ),
          ),
        restrictions: [
          ...('limits' in content ? content.limits : []),
          ...(options.restrictions ?? []),
        ],
      },
    };
  };
}

const usage = category('activity');
const night = category('night');
const stretch = category('continuous');
const switchApps = category('switching');
const pair = category('connections');
const check = category('checking');
const brief = category('fragmentation');
const time = category('timing');
const history = category('history');
const keep = category('supportive');
const together = category('combined');

export const recommendationKnowledgeBase: readonly KnowledgeEntry[] = [
  usage(
    'usage-matched-rise',
    'usage',
    'replace',
    'usage-change',
    'Swap one optional phone activity',
    'You used apps longer than in the same tracked part of yesterday.',
    'If you want less phone time, swap one optional activity for something you would enjoy offline.',
  ),
  usage(
    'usage-usual-rise',
    'baseline',
    'planUse',
    'usage-change',
    'Pick a stop for optional phone time',
    'You used apps longer per tracked day than in the earlier period.',
    'If you want to cut back, pick one optional app activity and decide when you will stop before you start it.',
    { optionalMetric: 'dailyVisits' },
  ),
  usage(
    'usage-recurring-rise',
    'baseline',
    'planOffline',
    'usage-change',
    'Make space for something offline',
    'You used apps longer than usual on {value} in the selected period.',
    'On one busy phone day, set aside time for one offline activity you want to fit in.',
  ),
  usage(
    'app-time-concentration',
    'visits',
    'stopCue',
    'app-time',
    'Pick an end point in {app}',
    '{app} accounted for {value} of the app time we recorded.',
    'If this app takes more time than you want, stop after a clear point, like finishing what you opened it for.',
  ),
  history(
    'usage-consistent',
    'baseline',
    'maintain',
    'usage-change',
    'Keep one part of a steady routine',
    'Your app time stayed close to your earlier average on {value}.',
    'If this routine works for you, pick one part of your day to keep as it is.',
  ),
  history(
    'visits-usual-rise',
    'baseline',
    'groupTasks',
    'visits-change',
    'Keep a short list of things to do on your phone',
    'You opened apps more often per day than in the earlier period.',
    'Put two non-urgent phone tasks on one list and do them together the next time you have a moment.',
  ),
  history(
    'visits-usual-fall',
    'baseline',
    'noteChange',
    'visits-change',
    'Check what changed about when you open apps',
    'You opened apps less often per day than in the earlier period.',
    'Think of one time you used to open an app. If you still need it then, keep a time for it that suits you.',
  ),

  night(
    'night-continuous',
    'night',
    'putAway',
    'night-wind-down screen-break',
    'Put your phone away before you plan to sleep',
    'One stretch during night hours included {value} of app use.',
    'If this was near bedtime, put your phone somewhere out of reach when you are ready to wind down.',
    {
      supportingActions: [
        'Keep it close if you need it for urgent calls or an alarm.',
      ],
      actionability: 0.96,
    },
  ),
  night(
    'night-checking',
    'checking',
    'earlierNightChecks',
    'night-checks checking-action',
    'Check what can wait before getting ready for bed',
    'You opened the same apps again for {value} short visits during night hours.',
    'If this was part of your bedtime routine, do one last check for non-urgent updates before you get ready for bed.',
    { actionability: 0.94 },
  ),
  night(
    'night-recurring',
    'night',
    'offlineWindDown',
    'night-wind-down',
    'Choose a quiet activity before bed',
    'You used apps during night hours on {value} with full tracking.',
    'If those hours are close to bedtime for you, try a calm offline activity, such as reading a few pages.',
  ),
  night(
    'night-share',
    'night',
    'protectTime',
    'night-wind-down',
    'Move one optional phone activity earlier',
    '{value} of your recorded app time fell during night hours.',
    'If night use crowds out something you want to do, move one optional app activity to a time that works better.',
  ),
  night(
    'night-after-midnight',
    'night',
    'exitNightApp',
    'night-wind-down',
    'Decide when to stop if you open your phone late',
    'You used apps for {value} between midnight and 6 a.m.',
    'If you are up near your usual sleep time, decide what you need to do before opening an app and close it when you finish.',
  ),
  night(
    'night-app',
    'night',
    'exitNightApp',
    'night-app',
    'Set a finish point for {app} at night',
    '{app} had the most recorded night use, at {value}.',
    'If you want to spend less time in {app} near bedtime, finish the item you opened and leave the next one for later.',
  ),
  night(
    'night-trend-up',
    'night',
    'protectTime',
    'night-wind-down night-trend',
    'Choose when your wind-down starts',
    'Your daily night use rose from {before} to {value} on matched days.',
    'If this clashes with your plans to sleep, choose a time to finish optional phone activities. Leave room for anything urgent.',
  ),
  night(
    'night-new-pattern',
    'night',
    'noteChange',
    'night-trend',
    'Check how new night use fits your plans',
    'Recent tracked days show night use. The earlier tracked days had none.',
    'If your schedule changed, note which night activities you need and pick one optional activity you could move earlier.',
  ),
  night(
    'night-rapid-returns',
    'reopening',
    'closeOnPurpose',
    'night-checks checking-action',
    'Decide if an app needs another visit tonight',
    'You returned to the same apps quickly {value} times during night hours.',
    'Before going back, name what has changed since your last visit. If it can wait, leave it for your next planned check.',
  ),
  night(
    'night-switch-volume',
    'switching-map',
    'doNextAction',
    'night-switches switch-flow',
    'Finish one phone task at a time at night',
    'You moved between apps {value} times during night hours.',
    'If you are trying to finish a task before winding down, pick the next thing you need to do and finish it before starting a new task.',
  ),
  night(
    'night-app-checks',
    'checking',
    'earlierNightChecks',
    'night-checks checking-action',
    'Give {app} one check before bed',
    'You went back to {app} for {value} short visits during night hours.',
    'If updates in {app} can wait, choose one time to check it before you get ready for bed.',
  ),

  stretch(
    'continuous-prolonged',
    'continuous',
    'restEyes',
    'screen-break',
    'Look away at a good stopping point',
    'Your longest stretch included {value} of app use.',
    'When you reach a natural stopping point, put the screen down and look across the room for a moment.',
    { actionability: 0.96 },
  ),
  stretch(
    'continuous-multiple',
    'continuous',
    'restAndMove',
    'screen-break',
    'Move a little between long stretches',
    'Your records show {value} long stretches of app use.',
    'Between stretches, take a short pause to stand, stretch, or change position if that is comfortable for you.',
  ),
  stretch(
    'continuous-recurring-hour',
    'continuous',
    'protectTime',
    'screen-break hour-routine',
    'Keep a short break free around {hour}',
    'Long stretches started around {hour} on several tracked days.',
    'If this is a time you can plan around, leave a short gap between the things you usually do then.',
  ),
  stretch(
    'continuous-multiple-apps',
    'continuous',
    'stopCue',
    'screen-break',
    'Pause before starting a new task in another app',
    'One stretch included {value} of use across several apps.',
    'Once you finish something, take a moment away from the screen before starting a new task in another app.',
  ),
  stretch(
    'continuous-single-visit',
    'visits',
    'stopCue',
    'screen-break',
    'Choose a place to stop in {app}',
    'Your longest visit to {app} lasted {value}.',
    'Pick a clear place to stop, like the end of a page or video, and pause there if you can.',
  ),
  stretch(
    'continuous-tiny-gaps',
    'continuous',
    'extendGap',
    'screen-break',
    'Give yourself one longer gap',
    'One long stretch included {value} gaps of {limit} or less.',
    'On your next long stretch, leave the phone down through one full break before starting again.',
  ),
  history(
    'continuous-longer-than-usual',
    'baseline',
    'restAndMove',
    'screen-break continuous-change',
    'Add a pause to one growing stretch',
    'Your longest stretches per day grew from {before} to {value} on average.',
    'Choose one stretch you can split. Finish a small part, then stand up or rest before the next part.',
  ),

  switchApps(
    'switch-quick-share',
    'switching-map',
    'finishFirst',
    'switch-flow',
    'Finish one step before switching apps',
    '{quick} of {total} app switches had a gap of {limit} or less.',
    'If you are in the middle of something, finish one small step before opening the next app.',
    { alternatives: ['switch-quick-volume'], actionability: 0.96 },
  ),
  switchApps(
    'switch-frequent-ordinary',
    'switching-map',
    'removeExtraStep',
    'switch-flow',
    'Try one fewer app change',
    'You moved between apps {value} times. Most gaps were longer than {limit}.',
    'Think of one activity that takes several apps. If one step is optional, try doing the activity without that step.',
    { actionability: 0.95 },
  ),
  switchApps(
    'switch-short-gap',
    'switching-map',
    'savePlace',
    'switch-flow',
    'Leave yourself a note before changing apps',
    'The average gap between app switches was {value}.',
    'If you must switch while a task is open, write the next step down before you leave it.',
  ),
  switchApps(
    'switch-gaps-shorter',
    'switching-map',
    'savePlace',
    'switch-flow switch-trend',
    'Mark your place before a quick change',
    'Your average gap on matched days fell from {before} to {value}.',
    'If you often resume something later, leave the item open or use a bookmark so it is easy to find.',
  ),
  switchApps(
    'switch-recurring-days',
    'switching-map',
    'removeExtraStep',
    'switch-flow',
    'Simplify one routine that uses several apps',
    'App changes appeared on {value} with full tracking.',
    'Pick a routine you repeat and put the links or notes it needs in one place so there is less to hunt for.',
  ),
  switchApps(
    'switch-hour',
    'switching-map',
    'protectTime',
    'switch-flow hour-routine',
    'Leave room for one task around {hour}',
    '{value} of your app switches happened around {hour}.',
    'If you can spare a few minutes then, use them for one task and leave unrelated apps until later.',
  ),
  switchApps(
    'switch-small-network',
    'switching-map',
    'handoff',
    'switch-flow pair-flow',
    'Open linked apps in the order you need them',
    'A few apps made up {value} of your recorded switches.',
    'When you use these apps together, open the one you need first and wait to open the others until their step.',
  ),
  switchApps(
    'switch-trend-up',
    'switching-map',
    'doNextAction',
    'switch-flow switch-trend',
    'Write one next step before you swap apps',
    'App switches rose from {before} to {value} on matched days.',
    'For an activity that keeps getting interrupted, make a short list of the next steps and follow it when you return.',
  ),

  pair(
    'pair-most-frequent',
    'switching-map',
    'handoff',
    'pair-flow',
    'Prepare what you need before switching',
    '{pair} were your most frequent pair, with {value} switches.',
    'If you use these apps together, get the item you need ready in the first app before opening the second.',
  ),
  pair(
    'pair-dominant',
    'switching-map',
    'removeExtraStep',
    'pair-flow switch-flow',
    'Try doing more in one pass between two apps',
    '{pair} made up {value} of your switches.',
    'If you switch to collect several things, gather them together before changing apps.',
  ),
  pair(
    'pair-direction',
    'switching-map',
    'handoff',
    'pair-flow',
    'Get ready before going from {app} to {second}',
    'Most switches between these two apps went from {app} to {second}.',
    'For the next planned switch, decide what you need from {second} before you leave {app}.',
  ),
  pair(
    'pair-bidirectional',
    'switching-map',
    'removeExtraStep',
    'pair-flow',
    'Keep the details you need in one place',
    'You moved back and forth between {pair}.',
    'If you are moving back to look something up, keep a short note or a link handy for the next step.',
  ),
  pair(
    'pair-hourly',
    'switching-map',
    'protectTime',
    'pair-flow hour-routine',
    'Set a time for the task that uses both apps',
    'You often switched between {pair} around {hour}.',
    'If the switches belong to a task you repeat, set aside one convenient time to do the full task together.',
  ),
  pair(
    'pair-increase',
    'switching-map',
    'savePlace',
    'pair-flow',
    'Use a bookmark when you go back to an app',
    'Switches between {pair} rose from {before} to {value} on matched dates.',
    'If the same item takes you back each time, save a bookmark or put a link where you can reach it easily.',
  ),
  pair(
    'pair-leader-change',
    'switching-map',
    'noteChange',
    'pair-flow',
    'Check if a new app routine needs fewer steps',
    '{pair} led recently. {earlierPair} led in the earlier period.',
    'If a new routine explains the switch, try it once from start to finish and see if one step can be dropped.',
  ),
  pair(
    'app-outgoing-hub',
    'switching-map',
    'doNextAction',
    'app-handoff',
    'Choose what comes next before leaving {app}',
    'You moved from {app} to several other apps.',
    'When you finish in {app}, pick the one next app you need and leave other apps for later.',
  ),
  pair(
    'app-incoming-hub',
    'switching-map',
    'groupTasks',
    'app-handoff',
    'Gather things before opening {app}',
    'You often arrived at {app} from several different apps.',
    'If you use {app} after getting information elsewhere, gather what you need first and open it once.',
  ),

  check(
    'returns-rapid-share',
    'reopening',
    'closeOnPurpose',
    'checking-action',
    'Name what you need before reopening an app',
    '{value} of your tracked returns to the same app happened within five minutes.',
    'Before opening an app again, ask what you need from it. If you already did that, leave it closed for now.',
  ),
  check(
    'returns-recurring-app',
    'reopening',
    'changeCue',
    'checking-action',
    'Move {app} away from an easy tap',
    'You quickly returned to {app} on several tracked days.',
    'If you open {app} without meaning to, try keeping its shortcut off your first home screen.',
  ),
  check(
    'checks-repeated',
    'checking',
    'sortChecks',
    'checking-action',
    'Give quick checks a time of their own',
    'You made {value} quick returns for a short visit.',
    'Pick one time to catch up on updates that can wait. During other tasks, leave those updates for that time.',
  ),
  check(
    'checks-hour',
    'checking',
    'protectTime',
    'checking-action hour-routine',
    'Move one optional check out of {hour}',
    'Your short return visits were most common around {hour}.',
    'If you need that time for something else, move one optional check to a break that fits your day.',
  ),
  check(
    'checks-persistent',
    'checking',
    'notifications',
    'checking-action',
    'Keep alerts you need and quiet an optional one',
    'Quick return visits showed up on {value} with full tracking.',
    'If alerts prompt checks you would rather skip, quiet one low-priority alert and keep urgent alerts on.',
  ),
  check(
    'checks-increasing',
    'checking',
    'sortChecks',
    'checking-action check-trend',
    'Set a check-in for updates that can wait',
    'Short return visits rose from {before} to {value} on matched days.',
    'Write down one thing you often check and give it a regular time that suits you.',
  ),
  check(
    'app-checks-concentrated',
    'checking',
    'notifications',
    'checking-action',
    'Choose which {app} alerts you want',
    'You went back to {app} for {value} short visits.',
    'If alerts from {app} draw you back, turn off one optional kind of alert. Keep the ones you rely on.',
  ),

  brief(
    'brief-share',
    'fragmentation',
    'groupTasks',
    'brief-action',
    'Do related phone tasks in one visit',
    '{value} of your recorded visits were five minutes or less.',
    'If you have several small tasks that can wait, do them together the next time you pick up the phone.',
  ),
  brief(
    'brief-app',
    'fragmentation',
    'planUse',
    'brief-action',
    'Make a short list for your next visit to {app}',
    'You made {value} short visits to {app}.',
    'If you leave and come back for something else, keep a short list and do both things on the next visit.',
  ),
  brief(
    'brief-recurring-hour',
    'fragmentation',
    'protectTime',
    'brief-action hour-routine',
    'Leave small phone tasks for one break',
    'Short visits around {hour} showed up on several tracked days.',
    'If those visits cut across something you want to finish, keep one break free to do the phone tasks together.',
  ),
  brief(
    'brief-share-up',
    'fragmentation',
    'finishFirst',
    'brief-action brief-trend',
    'Finish the small task you opened the phone for',
    'The share of short visits rose from {before} to {value}.',
    'Try doing the one thing you picked up the phone for before moving on to another small task.',
  ),

  time(
    'hour-peak',
    'hourly',
    'planOffline',
    'hour-routine',
    'Set aside part of a busy phone hour',
    'You recorded {value} of app use around {hour}, the most of any hour.',
    'If you would like more time offline, put one short offline activity into that part of your day.',
  ),
  time(
    'hour-recurring-peak',
    'hourly',
    'protectTime',
    'hour-routine',
    'Try a phone-free moment around {hour}',
    'Around {hour} was your busiest phone hour on {value}.',
    'If you can be away from your phone then, keep a small part of that time for something you want to do without it.',
  ),
  time(
    'hour-morning-concentration',
    'hourly',
    'planUse',
    'hour-routine',
    'Decide what you want to do before opening apps in the morning',
    '{value} of your recorded app time fell between 6 a.m. and noon.',
    'Pick the first useful phone task for your morning and do it before optional apps.',
  ),
  time(
    'hour-evening-concentration',
    'hourly',
    'planOffline',
    'hour-routine',
    'Save a little evening time for something offline',
    '{value} of your app time fell between 6 p.m. and 10 p.m.',
    'If you want more time for an evening activity, give it a place in your plans before choosing what to do on your phone.',
  ),
  time(
    'hour-leading-app',
    'hourly',
    'stopCue',
    'hour-routine app-time',
    'Pick when to finish with {app} around {hour}',
    '{app} made up {value} of your app time in that hour.',
    'If you want to free up time then, choose a clear stopping point for {app} and move any optional use to later.',
  ),
  time(
    'hour-peak-growth',
    'hourly',
    'protectTime',
    'hour-routine',
    'Make room for one thing in a busier hour',
    'Around {hour}, app use per day grew from {before} to {value} on matched days.',
    'If that time now feels crowded, move one optional phone activity so you have room for something you need to do.',
  ),
  history(
    'hour-peak-shift',
    'hourly',
    'protectTime',
    'hour-routine',
    'Plan phone time around your new hours',
    'Your busiest phone hour moved from {earlierHour} to {hour}.',
    'If your schedule changed, pick a time for optional phone use that leaves your other plans room.',
  ),

  keep(
    'usage-usual-fall',
    'baseline',
    'maintain',
    'usage-change',
    'Keep a change you liked',
    'You used apps less per day than in the earlier tracked period.',
    'If you like the change, pick one part of your routine that helped and try keeping it.',
    {
      alternatives: ['usage-matched-fall'],
      feedbackAliases: ['usage-matched-fall'],
    },
  ),
  keep(
    'night-trend-down',
    'night',
    'maintain',
    'night-wind-down night-trend',
    'Keep a wind-down habit if it suits you',
    'Your daily app time during night hours fell from {before} to {value}.',
    'If you prefer the newer pattern, keep one thing you did instead of optional phone use during those hours.',
  ),
  keep(
    'continuous-fewer-extended',
    'continuous',
    'noteChange',
    'screen-break continuous-change',
    'Keep the pauses that work for you',
    'You had fewer long stretches per day on matched days.',
    'If the newer pattern feels better, note one time you took a pause and try keeping that cue.',
  ),
  keep(
    'switch-trend-down',
    'switching-map',
    'maintain',
    'switch-flow switch-trend',
    'Keep an app routine with fewer steps',
    'You made fewer app switches per tracked day than before.',
    'If fewer changes helped, keep the app order or setup that made the activity easier.',
  ),
  keep(
    'switch-quick-fall',
    'switching-map',
    'noteChange',
    'switch-flow switch-trend',
    'Keep a pause that helped you finish a step',
    'Switches with short gaps became less common on matched days.',
    'If this felt better, notice one time you stopped or finished a step before switching and use it again.',
  ),
  keep(
    'checks-decreasing',
    'checking',
    'maintain',
    'checking-action check-trend',
    'Keep a check-in time you like',
    'You made fewer short return visits per day than before.',
    'If the newer pattern suits you, keep a check-in time that gives you the updates you need.',
  ),
  keep(
    'returns-decreasing',
    'reopening',
    'noteChange',
    'checking-action',
    'Notice when you feel done with an app',
    'Quick returns to the same app fell on matched days.',
    'If you like the change, notice what tells you an app visit is done and use that cue next time.',
  ),
  keep(
    'brief-share-down',
    'fragmentation',
    'maintain',
    'brief-action brief-trend',
    'Keep related tasks together if it helped',
    'A smaller share of your recorded visits was short on matched days.',
    'If grouping tasks made your day easier, keep the groups that worked for you.',
  ),

  together(
    'combined-brief-checks',
    'checking',
    'sortChecks',
    'brief-action checking-action',
    'Give small updates one check-in',
    'Short visits were common, and you also made repeated return visits.',
    'Save two or three updates that can wait for one check-in, then close the app.',
  ),
  together(
    'combined-continuous-switches',
    'continuous',
    'savePlace',
    'screen-break switch-flow',
    'Save your place, then take a short break',
    'You made {value} app switches in one long stretch.',
    'Write down the next step or save your place, then put the phone down for a short pause if you can.',
  ),
  together(
    'combined-night-returns',
    'night',
    'earlierNightChecks',
    'night-checks checking-action',
    'Keep a last check-in on nights you want to wind down',
    'Night use and quick returns showed up across several tracked days.',
    'If this overlaps with bedtime, choose one check-in time for updates you can safely leave until later.',
  ),
  together(
    'combined-dominant-pair-rising-switches',
    'switching-map',
    'handoff',
    'pair-flow switch-flow',
    'Make a short plan for the two apps you switch between most',
    '{pair} made up much of your switching, and app changes grew on matched days.',
    'If both apps are part of one task, gather what you need in the first and do the next step in the second before going back.',
  ),
  together(
    'combined-usage-rise-peak-shift',
    'hourly',
    'planOffline',
    'usage-change hour-routine',
    'Keep part of the new busy hour for something else',
    'Daily app use rose and the busiest phone hour moved.',
    'If the new busy hour gets in your way, move one optional activity and use that time for something you want to do.',
  ),
  together(
    'combined-brief-quick-switches',
    'switching-map',
    'finishFirst',
    'brief-action switch-flow',
    'Finish one small phone task before starting another',
    'Many visits were short, and many app changes had short gaps.',
    'Pick one small task. Finish it before opening another app for something different.',
  ),
  together(
    'combined-brief-returns',
    'reopening',
    'changeCue',
    'brief-action checking-action',
    'Keep a reminder outside the app',
    'Short visits were common, and many returns to an app happened quickly.',
    'If you keep going back for the same thing, write a reminder where you can see it without reopening the app.',
  ),
  together(
    'combined-night-quick-switches',
    'switching-map',
    'doNextAction',
    'night-switches switch-flow',
    'Finish one task before another quick night-time switch',
    'You made {value} switches with gaps of {limit} or less during night hours.',
    'If you are winding down, finish one thing you need to do and leave other tabs or apps for later.',
    { actionability: 0.95 },
  ),
  together(
    'combined-quick-long-block',
    'continuous',
    'extendGap',
    'screen-break switch-flow',
    'Put a clear pause between quick changes',
    'One long stretch included {value} switches with gaps of {limit} or less.',
    'After finishing the next step, put the phone down before moving to another app.',
  ),
  together(
    'combined-checks-at-peak',
    'checking',
    'protectTime',
    'checking-action hour-routine',
    'Give optional checks a time outside your busiest hour',
    'You made {value} short return visits around {hour}, your busiest phone hour.',
    'If you want that hour for something else, put one check-in just before or after it.',
  ),
  together(
    'combined-app-use-checks',
    'checking',
    'closeOnPurpose',
    'checking-action app-time',
    'Open {app} for one clear reason',
    'App time in {app} grew in the matched window and short return visits to the app were common in that same window.',
    'When you open {app}, decide what you need and close it when you finish. Leave anything else for the next planned check.',
    {
      sameApp: ['matchedAppTime', 'matchedChecksInApp'],
      periods: ['today'],
      actionability: 0.95,
    },
  ),
  together(
    'combined-peak-long-block',
    'continuous',
    'stopCue',
    'screen-break hour-routine',
    'Choose a break during your usual busy hour',
    'Long stretches often started around {hour}, which was also a regular busy hour.',
    'Pick a normal stopping point around that hour and take a short pause there if it fits your plans.',
    { sameHour: ['recurringPeak', 'extendedHour'], periods: ['week', 'month'] },
  ),
];

export const generalGuidance = [
  {
    title: 'Give your eyes a break',
    action:
      'Look away from the screen now and then. Try this at a natural stopping point.',
    template: 'restEyes',
  },
  {
    title: 'Choose which alerts you need',
    action:
      'Consider quieting one non-urgent alert and keep the alerts you rely on.',
    template: 'notifications',
  },
  {
    title: 'Open an app for a reason',
    action:
      'Decide what you want to do before opening an app and close it when you finish.',
    template: 'closeOnPurpose',
  },
  {
    title: 'Choose a quiet bedtime activity',
    action:
      'If you want time away from your phone before bed, try reading or another calm offline activity.',
    template: 'offlineWindDown',
  },
  {
    title: 'Make time for something offline',
    action:
      'Pick one thing you enjoy and choose a time to do it without using your phone.',
    template: 'planOffline',
  },
  {
    title: 'Notice what works for you',
    action:
      'Try one small change you choose. Write down whether it helped with what you wanted to do.',
    template: 'noteChange',
  },
] as const satisfies readonly {
  title: string;
  action: string;
  template: ActionTemplateId;
}[];
