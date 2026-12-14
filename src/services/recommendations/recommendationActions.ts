export const actionTemplates = {
  replace: {
    group: 'replace-optional-use',
    why: 'Picking one thing to change can make this easier to try.',
    refs: ['action-planning', 'digital-breaks'],
    support: 'indirect research',
  },
  planUse: {
    group: 'plan-use',
    why: 'Deciding what you want to do can make it easier to stop when you are done.',
    refs: ['action-planning'],
    support: 'indirect research',
  },
  protectTime: {
    group: 'protect-a-time',
    why: 'Choosing a time in advance can make space for something you would rather do.',
    refs: ['action-planning', 'autonomy'],
    support: 'indirect research',
  },
  noteChange: {
    group: 'track-a-change',
    why: 'A short note can help you spot which changes you would like to keep.',
    refs: ['monitoring', 'personal-informatics'],
    support: 'indirect research',
  },
  maintain: {
    group: 'maintain-a-routine',
    why: 'A routine you choose for yourself can be easier to keep.',
    refs: ['autonomy', 'habits'],
    support: 'indirect research',
  },
  restEyes: {
    group: 'look-away',
    why: 'Looking away now and then can give your eyes a rest.',
    refs: ['eye-breaks'],
    support: 'professional guidance',
  },
  restAndMove: {
    group: 'move-during-break',
    why: 'A short pause may help you feel less tired.',
    refs: ['micro-breaks'],
    support: 'indirect research',
  },
  extendGap: {
    group: 'extend-usage-gap',
    why: 'A slightly longer gap gives you a chance to decide when to start again.',
    refs: ['micro-breaks', 'action-planning'],
    support: 'indirect research',
  },
  stopCue: {
    group: 'choose-a-stop',
    why: 'Picking a stopping point ahead of time gives you a clear cue to pause.',
    refs: ['action-planning'],
    support: 'indirect research',
  },
  putAway: {
    group: 'put-phone-away-before-bed',
    why: 'Having the phone out of reach can make a quiet wind-down easier.',
    refs: ['sleep-guidance'],
    support: 'professional guidance',
    limits: [
      'Use your own schedule. The app cannot tell when you plan to sleep.',
    ],
  },
  offlineWindDown: {
    group: 'offline-wind-down',
    why: 'A quiet activity can help you wind down before you plan to sleep.',
    refs: ['sleep-guidance'],
    support: 'professional guidance',
    limits: ['This applies only if these hours are part of your wind-down.'],
  },
  earlierNightChecks: {
    group: 'move-night-checks-earlier',
    why: 'Setting aside time for updates can leave fewer things to check as you get ready for bed.',
    refs: ['action-planning', 'sleep-guidance'],
    support: 'indirect research',
  },
  exitNightApp: {
    group: 'close-night-app',
    why: 'A clear end point can leave more time for a quieter routine.',
    refs: ['action-planning', 'sleep-guidance'],
    support: 'indirect research',
  },
  handoff: {
    group: 'plan-app-handoff',
    why: 'Having the next step ready can make it easier to stay with one activity.',
    refs: ['attention-residue', 'action-planning'],
    support: 'indirect research',
  },
  finishFirst: {
    group: 'finish-before-switching',
    why: 'Finishing one step first can make it easier to keep your place.',
    refs: ['attention-residue'],
    support: 'indirect research',
  },
  savePlace: {
    group: 'save-your-place',
    why: 'A short reminder can make the unfinished step easier to find when you return.',
    refs: ['ready-to-resume'],
    support: 'indirect research',
  },
  removeExtraStep: {
    group: 'remove-an-extra-switch',
    why: 'An activity with fewer steps can be easier to complete.',
    refs: ['personal-informatics'],
    support: 'engineering inference',
  },
  sortChecks: {
    group: 'group-checks',
    why: 'A planned check gives non-urgent items a place to wait.',
    refs: ['phone-checking', 'action-planning'],
    support: 'indirect research',
  },
  closeOnPurpose: {
    group: 'name-reason-for-opening',
    why: 'Naming your reason can help you tell when you have finished.',
    refs: ['action-planning', 'phone-checking'],
    support: 'indirect research',
  },
  changeCue: {
    group: 'change-the-opening-cue',
    why: 'A small change in what you see can give you a moment to choose whether to open an app.',
    refs: ['habits', 'phone-checking'],
    support: 'indirect research',
  },
  notifications: {
    group: 'limit-optional-alerts',
    why: 'Fewer optional alerts may mean fewer interruptions.',
    refs: ['notification-batching', 'notification-attention'],
    support: 'direct research',
    limits: [
      'Use this only for alerts you can safely miss. The app cannot tell whether alerts prompted your visits.',
    ],
  },
  groupTasks: {
    group: 'group-phone-tasks',
    why: 'Doing related things together can help you finish them in one visit.',
    refs: ['action-planning'],
    support: 'indirect research',
  },
  doNextAction: {
    group: 'set-one-next-step',
    why: 'One clear next step gives you a simple way to restart if you need to stop.',
    refs: ['action-planning', 'ready-to-resume'],
    support: 'indirect research',
  },
  planOffline: {
    group: 'make-time-offline',
    why: 'Setting a small time aside can make room for an activity you choose.',
    refs: ['action-planning', 'digital-breaks'],
    support: 'indirect research',
  },
} as const satisfies Record<
  string,
  {
    group: string;
    why: string;
    refs: readonly string[];
    support: import('./recommendationTypes').ScientificSupport;
    limits?: readonly string[];
  }
>;

export type ActionTemplateId = keyof typeof actionTemplates;
