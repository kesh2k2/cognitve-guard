
import {
  BEHAVIOUR_CONFIG,
  BEHAVIOUR_TIME,
} from './behaviourConfig';

import type {
  BehaviourIntelligenceResult,
  BehaviourInsight,
  BehaviourInsightEvidence,
  BehaviourComparison,
} from './behaviourTypes';

/**
 * CognitiveGuard Digital Behaviour
 * Intelligence Engine.
 *
 * Explainable Rule-Based
 * Behavioural Insights.
 *
 * Insights describe recorded digital
 * behaviour, not clinical conditions.
 */

export type BehaviourInsightInput = Pick<
  BehaviourIntelligenceResult,
  | 'query'
  | 'summary'
  | 'dataQuality'
  | 'fragmentation'
  | 'rapidReopening'
  | 'appSwitching'
  | 'continuousUsage'
  | 'personalBaseline'
  | 'comparisons'
>;

type RankedInsight = {
  insight: BehaviourInsight;
  priority: number;
};

/**
 * Presentation priorities.
 *
 * These values are not health
 * or cognitive risk scores.
 */
const INSIGHT_PRIORITY = {
  dataQuality: 100,
  prolongedUsage: 90,
  repeatedChecking: 80,
  fragmentation: 70,
  rapidReopening: 65,
  extendedUsage: 60,
  appSwitching: 55,
  baselineIncrease: 50,
  baselineDecrease: 40,
  insufficientBaseline: 20,
  general: 10,
} as const;

/**
 * Round a display value.
 */
// const roundMetric = (
//   value: number,
// ): number => {
//   return Math.round(value * 10) / 10;
// };

/**
 * Format an active usage duration.
 */
const formatDuration = (
  durationMs: number,
): string => {
  const totalMinutes = Math.floor(
    durationMs /
      BEHAVIOUR_TIME.minuteMs,
  );

  if (totalMinutes === 0) {
    return durationMs > 0
      ? 'less than one minute'
      : '0 minutes';
  }

  const hours = Math.floor(
    totalMinutes / 60,
  );

  const minutes =
    totalMinutes % 60;

  if (hours === 0) {
    return `${minutes} min`;
  }

  if (minutes === 0) {
    return `${hours}h`;
  }

  return `${hours}h ${minutes}m`;
};

/**
 * Construct measurable evidence.
 */
const createEvidence = (
  metric: string,
  value: number,
  unit: string,
  threshold?: number,
): BehaviourInsightEvidence => {
  return {
    metric,
    value,
    unit,

    ...(threshold !== undefined
      ? {threshold}
      : {}),
  };
};

/**
 * Sort insights deterministically,
 * remove duplicate identifiers and
 * enforce the configured limit.
 */
const finalizeInsights = (
  candidates: readonly RankedInsight[],
): BehaviourInsight[] => {
  const sorted = [...candidates].sort(
    (a, b) =>
      b.priority - a.priority ||
      a.insight.id.localeCompare(
        b.insight.id,
      ),
  );

  const identifiers =
    new Set<string>();

  const results: BehaviourInsight[] =
    [];

  for (const candidate of sorted) {
    if (
      identifiers.has(
        candidate.insight.id,
      )
    ) {
      continue;
    }

    if (
      results.length >=
      BEHAVIOUR_CONFIG.insights
        .maximumInsights
    ) {
      break;
    }

    identifiers.add(
      candidate.insight.id,
    );

    results.push(
      candidate.insight,
    );
  }

  return results;
};

/**
 * Create a personalized daily
 * usage comparison insight.
 */
const createBaselineInsight = (
  comparison: BehaviourComparison,
): RankedInsight | null => {
  if (
    comparison.direction !==
      'increased' &&
    comparison.direction !==
      'decreased'
  ) {
    return null;
  }

  const current =
    comparison.currentValue;

  const baseline =
    comparison.baselineValue;

  if (
    current === null ||
    baseline === null ||
    !Number.isFinite(current) ||
    !Number.isFinite(baseline) ||
    current < 0 ||
    baseline < 0
  ) {
    return null;
  }

  const increased =
    comparison.direction ===
    'increased';

  const percentage =
    comparison.percentageChange;

  const changeDescription =
    percentage !== null &&
    Number.isFinite(percentage)
      ? `${Math.abs(percentage)}% ${
          increased
            ? 'higher'
            : 'lower'
        }`
      : increased
        ? 'higher'
        : 'lower';

  const evidence = [
    createEvidence(
      'currentAverageDailyUsageMs',
      current,
      'ms',
    ),

    createEvidence(
      'baselineAverageDailyUsageMs',
      baseline,
      'ms',
    ),
  ];

  if (
    percentage !== null &&
    Number.isFinite(percentage)
  ) {
    evidence.push(
      createEvidence(
        'relativeDailyUsageChange',
        percentage,
        '%',
      ),
    );
  }

  return {
    priority: increased
      ? INSIGHT_PRIORITY.baselineIncrease
      : INSIGHT_PRIORITY.baselineDecrease,

    insight: {
      id: increased
        ? 'baseline-usage-increased'
        : 'baseline-usage-decreased',

      category: 'personal-baseline',

      level: increased
        ? 'awareness'
        : 'information',

      title: increased
        ? 'Higher usage than usual'
        : 'Lower usage than usual',

      description:
        `Your average recorded usage on ` +
        `completed days was ` +
        `${changeDescription} than your ` +
        `recent personal baseline. ` +
        `Current average: ` +
        `${formatDuration(current)}. ` +
        `Historical average: ` +
        `${formatDuration(baseline)}.`,

      recommendation: increased
        ? 'Consider reviewing which activities contributed to the increase.'
        : 'Reflect on whether this change aligns with your personal digital wellbeing goals.',

      evidence,
    },
  };
};

/**
 * Generate explainable behavioural
 * insights from existing metrics.
 *
 * This function performs no database
 * queries and does not mutate input.
 */
export const generateBehaviourInsights = (
  input: BehaviourInsightInput,
): BehaviourInsight[] => {
  const config = BEHAVIOUR_CONFIG;

  const candidates: RankedInsight[] =
    [];

  const addInsight = (
    insight: BehaviourInsight,
    priority: number,
  ): void => {
    candidates.push({
      insight,
      priority,
    });
  };

  const isOverallScope =
    input.query.scope === 'overall';

  const usageSubject = isOverallScope
    ? 'application usage'
    : 'usage of this application';

  /**
   * Missing data is not evidence
   * of zero usage or healthy habits.
   */
  if (
    !input.dataQuality
      .hasRecordedSessions
  ) {
    addInsight(
      {
        id: 'no-recorded-behaviour',

        category: 'general',

        level: 'information',

        title: 'No recorded activity',

        description:
          'There are no completed application sessions recorded for the selected period.',

        recommendation:
          'Continue using the device normally and check the analysis again when records become available.',

        evidence: [
          createEvidence(
            'recordedDays',
            input.dataQuality
              .recordedDays,
            'days',
          ),
        ],
      },

      INSIGHT_PRIORITY.general,
    );

    return finalizeInsights(
      candidates,
    );
  }

  /**
   * Overlapping records may affect
   * visit-based behaviour metrics.
   *
   * Conservatively suppress
   * behavioural recommendations.
   */
  if (
    input.dataQuality
      .hasOverlappingSessions
  ) {
    if (
      config.insights
        .includeDataQualityInsights
    ) {
      addInsight(
        {
          id: 'overlapping-session-data',

          category: 'data-quality',

          level: 'information',

          title: 'Limited data reliability',

          description:
            'Some recorded application sessions overlap. Behavioural recommendations are temporarily withheld to avoid misleading conclusions.',

          evidence: [
            createEvidence(
              'overlappingSessionCount',

              input.dataQuality
                .overlappingSessionCount,

              'sessions',
            ),
          ],
        },

        INSIGHT_PRIORITY.dataQuality,
      );
    }

    return finalizeInsights(
      candidates,
    );
  }

  /**
   * Rule 01:
   * Frequent short sessions.
   */
  const fragmentation =
    input.fragmentation;

  const fragmentationIndex =
    fragmentation.fragmentationIndex;

  const fragmentationThreshold =
    config.fragmentation
      .highBriefSessionPercentage;

  if (
    fragmentation.hasSufficientData &&
    fragmentationIndex !== null &&
    Number.isFinite(
      fragmentationIndex,
    ) &&
    fragmentationIndex >=
      fragmentationThreshold
  ) {
    const briefMinutes =
      config.session.briefSessionMs /
      BEHAVIOUR_TIME.minuteMs;

    addInsight(
      {
        id: 'frequent-short-sessions',

        category: 'fragmentation',

        level: 'awareness',

        title: 'Frequent short sessions',

        description:
          `${fragmentationIndex}% of ` +
          `eligible sessions lasted ` +
          `${briefMinutes} minutes or less. ` +
          `This describes a pattern of ` +
          `short recorded visits.`,

        recommendation:
          'Consider grouping non-urgent application checks into planned intervals.',

        evidence: [
          createEvidence(
            'fragmentationIndex',
            fragmentationIndex,
            '%',
            fragmentationThreshold,
          ),

          createEvidence(
            'briefSessionCount',
            fragmentation.briefSessionCount,
            'sessions',
          ),

          createEvidence(
            'eligibleSessionCount',
            fragmentation.eligibleSessionCount,
            'sessions',
          ),
        ],
      },

      INSIGHT_PRIORITY.fragmentation,
    );
  }

  /**
   * Rule 02:
   * Repeated checking.
   *
   * Rule 03:
   * Rapid reopening.
   *
   * Prefer the more specific
   * repeated-checking explanation.
   */
  const reopening =
    input.rapidReopening;

  const repeatedThreshold =
    config.reopening
      .repeatedCheckInsightCount;

  const rapidThreshold =
    config.reopening
      .highRapidReturnPercentage;

  if (
    reopening.hasSufficientData &&
    reopening.repeatedCheckCount >=
      repeatedThreshold
  ) {
    const gapMinutes =
      config.reopening
        .repeatedCheckGapMs /
      BEHAVIOUR_TIME.minuteMs;

    const sessionMinutes =
      config.reopening
        .repeatedCheckSessionMs /
      BEHAVIOUR_TIME.minuteMs;

    addInsight(
      {
        id: 'repeated-checking-pattern',

        category: 'repeated-checking',

        level: 'awareness',

        title: 'Repeated checking pattern',

        description:
          `${reopening.repeatedCheckCount} ` +
          `recorded returns occurred within ` +
          `${gapMinutes} minutes of leaving ` +
          `the same application and lasted ` +
          `${sessionMinutes} minutes or less.`,

        recommendation:
          'If these checks are interrupting your activities, consider reducing non-essential notifications.',

        evidence: [
          createEvidence(
            'repeatedCheckCount',

            reopening.repeatedCheckCount,

            'events',

            repeatedThreshold,
          ),

          createEvidence(
            'repeatedCheckGapMs',

            config.reopening
              .repeatedCheckGapMs,

            'ms',
          ),

          createEvidence(
            'repeatedCheckSessionMs',

            config.reopening
              .repeatedCheckSessionMs,

            'ms',
          ),
        ],
      },

      INSIGHT_PRIORITY.repeatedChecking,
    );
  } else if (
    reopening.hasSufficientData &&
    reopening.rapidReturnPercentage !==
      null &&
    Number.isFinite(
      reopening.rapidReturnPercentage,
    ) &&
    reopening.rapidReturnPercentage >=
      rapidThreshold
  ) {
    const returnMinutes =
      config.reopening
        .rapidReturnThresholdMs /
      BEHAVIOUR_TIME.minuteMs;

    addInsight(
      {
        id: 'frequent-rapid-reopening',

        category: 'rapid-reopening',

        level: 'awareness',

        title: 'Frequent rapid reopening',

        description:
          `${reopening.rapidReturnPercentage}% ` +
          `of eligible returns occurred ` +
          `within ${returnMinutes} minutes ` +
          `of leaving the same application.`,

        recommendation:
          'Consider whether immediate application returns are necessary for your current activity.',

        evidence: [
          createEvidence(
            'rapidReturnPercentage',

            reopening.rapidReturnPercentage,

            '%',

            rapidThreshold,
          ),

          createEvidence(
            'rapidReturnCount',

            reopening.rapidReturnCount,

            'events',
          ),

          createEvidence(
            'eligibleReturnCount',

            reopening.eligibleReturnCount,

            'events',
          ),
        ],
      },

      INSIGHT_PRIORITY.rapidReopening,
    );
  }

  /**
   * Rule 04:
   * Application switching.
   *
   * Only overall datasets can
   * describe application switching.
   */
  const switching =
    input.appSwitching;

  const switchThreshold =
    config.appSwitching
      .minimumSwitchesForInsight;

  if (
    isOverallScope &&
    switching !== null &&
    switching.hasSufficientData &&
    switching.totalSwitchCount >=
      switchThreshold
  ) {
    const evidence = [
      createEvidence(
        'totalSwitchCount',

        switching.totalSwitchCount,

        'switches',

        switchThreshold,
      ),

      createEvidence(
        'rapidSwitchCount',

        switching.rapidSwitchCount,

        'switches',
      ),
    ];

    if (
      switching.switchesPerUsageHour !==
        null &&
      Number.isFinite(
        switching.switchesPerUsageHour,
      )
    ) {
      evidence.push(
        createEvidence(
          'switchesPerUsageHour',

          switching.switchesPerUsageHour,

          'switches/hour',
        ),
      );
    }

    addInsight(
      {
        id: 'application-switching-pattern',

        category: 'app-switching',

        level: 'information',

        title: 'Application switching pattern',

        description:
          `${switching.totalSwitchCount} ` +
          `eligible transitions between ` +
          `different applications were ` +
          `recorded during the selected period.`,

        recommendation:
          'If switching interrupts a task, consider completing that task before moving to another application.',

        evidence,
      },

      INSIGHT_PRIORITY.appSwitching,
    );
  }

  /**
   * Rule 05:
   * Extended and prolonged usage.
   *
   * Use active duration, not
   * elapsed duration including gaps.
   */
  const continuous =
    input.continuousUsage;

  const longestActive =
    continuous
      .longestActiveUsageDurationMs;

  const extendedThreshold =
    config.continuousUsage
      .extendedUsageThresholdMs;

  const prolongedThreshold =
    config.continuousUsage
      .prolongedUsageThresholdMs;

  if (
    continuous.hasSufficientData &&
    Number.isFinite(longestActive) &&
    longestActive >=
      extendedThreshold
  ) {
    const prolonged =
      longestActive >=
      prolongedThreshold;

    const threshold = prolonged
      ? prolongedThreshold
      : extendedThreshold;

    addInsight(
      {
        id: prolonged
          ? 'prolonged-active-usage'
          : 'extended-active-usage',

        category: 'continuous-usage',

        level: 'suggestion',

        title: prolonged
          ? 'Prolonged active usage'
          : 'Extended active usage',

        description:
          `Your longest recorded block of ` +
          `${usageSubject} contained ` +
          `${formatDuration(longestActive)} ` +
          `of active usage, excluding ` +
          `short gaps between sessions.`,

        recommendation:
          'Consider taking a short screen break when it is convenient for you.',

        evidence: [
          createEvidence(
            'longestActiveUsageDurationMs',

            longestActive,

            'ms',

            threshold,
          ),

          createEvidence(
            'extendedBlockCount',

            continuous.extendedBlockCount,

            'blocks',
          ),
        ],
      },

      prolonged
        ? INSIGHT_PRIORITY.prolongedUsage
        : INSIGHT_PRIORITY.extendedUsage,
    );
  }

  /**
   * Rule 06:
   * Personalized usage comparison.
   *
   * Comparisons must originate from
   * the completed-day baseline service.
   */
  const baseline =
    input.personalBaseline;

  if (
    baseline !== null &&
    baseline.hasSufficientData &&
    baseline.endDate <
      input.query.startDate
  ) {
    const usageComparison =
      input.comparisons.find(
        comparison =>
          comparison.metric ===
          'averageDailyUsageMs',
      );

    if (usageComparison) {
      const insight =
        createBaselineInsight(
          usageComparison,
        );

      if (insight !== null) {
        candidates.push(insight);
      }
    }
  } else {
    addInsight(
      {
        id: 'insufficient-personal-baseline',

        category: 'personal-baseline',

        level: 'information',

        title: 'Personal baseline unavailable',

        description:
          'A reliable historical baseline is not currently available for personalized usage comparisons.',

        recommendation:
          'Allow more completed daily records to accumulate before comparing usage patterns.',

        evidence: baseline !== null
          ? [
              createEvidence(
                'recordedHistoricalDays',

                baseline.recordedDays,

                'days',
              ),
            ]
          : [],
      },

      INSIGHT_PRIORITY.insufficientBaseline,
    );
  }

  /**
   * General fallback.
   *
   * No activated rule does not
   * imply a healthy or safe pattern.
   */
  if (candidates.length === 0) {
    addInsight(
      {
        id: 'general-behaviour-information',

        category: 'general',

        level: 'information',

        title: 'Your recorded activity',

        description:
          `${input.summary.sessionCount} ` +
          `application session records ` +
          `are available for the selected ` +
          `period. No configured behavioural ` +
          `awareness rule was activated ` +
          `by the available metrics.`,

        evidence: [
          createEvidence(
            'sessionCount',

            input.summary.sessionCount,

            'sessions',
          ),

          createEvidence(
            'recordedDays',

            input.summary.recordedDays,

            'days',
          ),
        ],
      },

      INSIGHT_PRIORITY.general,
    );
  }

  return finalizeInsights(
    candidates,
  );
};
