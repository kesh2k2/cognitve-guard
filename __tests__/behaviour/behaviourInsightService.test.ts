
import {
  generateBehaviourInsights,
} from '../../src/services/behaviour/behaviourInsightService';

import type {
  BehaviourInsightInput,
} from '../../src/services/behaviour/behaviourInsightService';

import {
  BEHAVIOUR_CONFIG,
  BEHAVIOUR_TIME,
} from '../../src/services/behaviour/behaviourConfig';

import type {
  BehaviourInsight,
  BehaviourComparison,
  PersonalBehaviourBaseline,
} from '../../src/services/behaviour/behaviourTypes';

/**
 * CognitiveGuard
 *
 * Behavioural Insights Engine
 * Automated Tests.
 *
 * Validates rule activation,
 * threshold boundaries, evidence,
 * prioritization, data quality,
 * personalized comparisons and
 * deterministic output.
 *
 * All input metrics are synthetic.
 */

const MINUTE_MS =
  BEHAVIOUR_TIME.minuteMs;

const HOUR_MS =
  BEHAVIOUR_TIME.hourMs;

const CONFIG =
  BEHAVIOUR_CONFIG;

const FACEBOOK =
  'com.facebook.katana';

/**
 * Create a valid historical
 * personal baseline.
 */
const createBaseline =
  (): PersonalBehaviourBaseline => ({
    startDate: '2026-12-03',

    endDate: '2026-12-09',

    recordedDays: 7,

    periodDays: 7,

    averageDailyUsageMs:
      150 * MINUTE_MS,

    averageDailySessions: 20,

    averageFragmentationIndex: 35,

    averageDailyRapidReturns: 4,

    averageDailyAppSwitches: 8,

    averageLongestContinuousUsageMs:
      20 * MINUTE_MS,

    hasSufficientData: true,
  });

/**
 * Create a valid default input.
 *
 * No behavioural awareness rule
 * should activate by default.
 */
const createInput =
  (): BehaviourInsightInput => ({
    query: {
      scope: 'overall',

      startDate: '2026-12-10',

      endDate: '2026-12-10',
    },

    summary: {
      totalDurationMs:
        150 * MINUTE_MS,

      sessionCount: 20,

      uniqueApplicationCount: 3,

      averageSessionDurationMs:
        7.5 * MINUTE_MS,

      longestSessionDurationMs:
        20 * MINUTE_MS,

      recordedDays: 1,

      periodDays: 1,

      averageSessionsPerRecordedDay: 20,

      hasRecordedSessions: true,
    },

    dataQuality: {
      rawSessionCount: 20,

      validSessionCount: 20,

      duplicateSessionCount: 0,

      invalidSessionCount: 0,

      overlappingSessionCount: 0,

      clippedSessionCount: 0,

      recordedDays: 1,

      periodDays: 1,

      hasRecordedSessions: true,

      hasOverlappingSessions: false,
    },

    fragmentation: {
      eligibleSessionCount: 20,

      briefSessionCount: 7,

      regularSessionCount: 10,

      extendedSessionCount: 3,

      longSessionCount: 0,

      briefSessionPercentage: 35,

      fragmentationIndex: 35,

      sessionsPerUsageHour: 8,

      averageSessionDurationMs:
        7.5 * MINUTE_MS,

      medianSessionDurationMs:
        7 * MINUTE_MS,

      hasSufficientData: true,
    },

    rapidReopening: {
      eligibleReturnCount: 10,

      rapidReturnCount: 2,

      repeatedCheckCount: 1,

      rapidReturnPercentage: 20,

      averageReturnGapMs:
        10 * MINUTE_MS,

      shortestReturnGapMs:
        MINUTE_MS,

      events: [],

      hasSufficientData: true,
    },

    appSwitching: {
      eligibleTransitionCount: 12,

      totalSwitchCount: 8,

      rapidSwitchCount: 3,

      uniqueApplicationCount: 3,

      switchesPerUsageHour: 3.2,

      averageSwitchGapMs: 45000,

      mostFrequentSwitchPair: null,

      switchPairs: [],

      events: [],

      hasSufficientData: true,
    },

    continuousUsage: {
      totalBlockCount: 12,

      extendedBlockCount: 0,

      longestBlockDurationMs:
        20 * MINUTE_MS,

      longestActiveUsageDurationMs:
        20 * MINUTE_MS,

      totalExtendedUsageDurationMs: 0,

      averageBlockDurationMs:
        13 * MINUTE_MS,

      blocks: [],

      hasSufficientData: true,
    },

    personalBaseline:
      createBaseline(),

    comparisons: [
      {
        metric:
          'averageDailyUsageMs',

        currentValue:
          150 * MINUTE_MS,

        baselineValue:
          150 * MINUTE_MS,

        absoluteChange: 0,

        percentageChange: 0,

        direction: 'stable',
      },
    ],
  });

/**
 * Find an insight by its
 * deterministic identifier.
 */
const findInsight = (
  insights: readonly BehaviourInsight[],
  id: string,
): BehaviourInsight | undefined => {
  return insights.find(
    insight => insight.id === id,
  );
};

/**
 * Return generated insight IDs.
 */
const getInsightIds = (
  input: BehaviourInsightInput,
): string[] => {
  return generateBehaviourInsights(
    input,
  ).map(
    insight => insight.id,
  );
};

/**
 * Set a synthetic fragmentation
 * measurement.
 */
const setFragmentation = (
  input: BehaviourInsightInput,
  value: number | null,
  sufficient: boolean = true,
): void => {
  input.fragmentation = {
    ...input.fragmentation,

    fragmentationIndex: value,

    briefSessionPercentage:
      value ?? 0,

    hasSufficientData: sufficient,
  };
};

/**
 * Set synthetic reopening metrics.
 */
const setReopening = (
  input: BehaviourInsightInput,
  percentage: number | null,
  repeatedChecks: number,
  sufficient: boolean = true,
): void => {
  input.rapidReopening = {
    ...input.rapidReopening,

    rapidReturnPercentage:
      percentage,

    repeatedCheckCount:
      repeatedChecks,

    hasSufficientData:
      sufficient,
  };
};

/**
 * Set synthetic switching metrics.
 */
const setSwitching = (
  input: BehaviourInsightInput,
  count: number,
  sufficient: boolean = true,
): void => {
  if (input.appSwitching === null) {
    throw new Error(
      'Switching fixture unavailable.',
    );
  }

  input.appSwitching = {
    ...input.appSwitching,

    totalSwitchCount: count,

    hasSufficientData:
      sufficient,
  };
};

/**
 * Set synthetic continuous
 * usage measurements.
 */
const setContinuousUsage = (
  input: BehaviourInsightInput,
  activeDurationMs: number,
  elapsedDurationMs: number =
    activeDurationMs,
  sufficient: boolean = true,
): void => {
  const extended =
    activeDurationMs >=
    CONFIG.continuousUsage
      .extendedUsageThresholdMs;

  input.continuousUsage = {
    ...input.continuousUsage,

    longestActiveUsageDurationMs:
      activeDurationMs,

    longestBlockDurationMs:
      elapsedDurationMs,

    extendedBlockCount:
      extended ? 1 : 0,

    totalExtendedUsageDurationMs:
      extended
        ? activeDurationMs
        : 0,

    hasSufficientData:
      sufficient,
  };
};

/**
 * Set a synthetic personal
 * usage comparison.
 *
 * The baseline service is
 * responsible for calculating
 * the comparison direction.
 */
const setUsageComparison = (
  input: BehaviourInsightInput,
  currentMinutes: number | null,
  baselineMinutes: number | null,
  percentageChange: number | null,
  direction:
    BehaviourComparison['direction'],
): void => {
  const currentValue =
    currentMinutes === null
      ? null
      : currentMinutes * MINUTE_MS;

  const baselineValue =
    baselineMinutes === null
      ? null
      : baselineMinutes * MINUTE_MS;

  input.comparisons = [
    {
      metric:
        'averageDailyUsageMs',

      currentValue,

      baselineValue,

      absoluteChange:
        currentValue !== null &&
        baselineValue !== null
          ? currentValue -
            baselineValue
          : null,

      percentageChange,

      direction,
    },
  ];
};

describe(
  'Behavioural Insights Engine',
  () => {
    /**
     * Data quality and
     * missing data protection.
     */

    test('01 - Returns only a missing-data insight when no sessions are recorded', () => {
      const input = createInput();

      input.dataQuality = {
        ...input.dataQuality,

        rawSessionCount: 0,

        validSessionCount: 0,

        recordedDays: 0,

        hasRecordedSessions: false,
      };

      input.summary = {
        ...input.summary,

        totalDurationMs: 0,

        sessionCount: 0,

        recordedDays: 0,

        hasRecordedSessions: false,
      };

      // Deliberately supply a high
      // metric to verify the early
      // missing-data protection.

      setFragmentation(
        input,
        90,
      );

      const result =
        generateBehaviourInsights(
          input,
        );

      expect(result).toHaveLength(1);

      expect(result[0]).toMatchObject({
        id: 'no-recorded-behaviour',

        category: 'general',

        level: 'information',

        title: 'No recorded activity',

        evidence: [
          {
            metric: 'recordedDays',

            value: 0,

            unit: 'days',
          },
        ],
      });
    });

    test('02 - Suppresses behavioural recommendations when overlapping sessions exist', () => {
      const input = createInput();

      input.dataQuality = {
        ...input.dataQuality,

        overlappingSessionCount: 3,

        hasOverlappingSessions: true,
      };

      setFragmentation(
        input,
        90,
      );

      setReopening(
        input,
        80,
        10,
      );

      setSwitching(
        input,
        25,
      );

      setContinuousUsage(
        input,
        90 * MINUTE_MS,
      );

      setUsageComparison(
        input,
        210,
        150,
        40,
        'increased',
      );

      const result =
        generateBehaviourInsights(
          input,
        );

      expect(result).toHaveLength(1);

      expect(result[0]).toMatchObject({
        id: 'overlapping-session-data',

        category: 'data-quality',

        level: 'information',

        evidence: [
          {
            metric:
              'overlappingSessionCount',

            value: 3,

            unit: 'sessions',
          },
        ],
      });

      expect(
        result[0].recommendation,
      ).toBeUndefined();
    });

    test('03 - Does not treat duplicate, invalid or clipped record counts as overlapping sessions', () => {
      const input = createInput();

      input.dataQuality = {
        ...input.dataQuality,

        rawSessionCount: 25,

        duplicateSessionCount: 2,

        invalidSessionCount: 3,

        clippedSessionCount: 1,

        hasOverlappingSessions: false,
      };

      setFragmentation(
        input,
        65,
      );

      const ids =
        getInsightIds(input);

      expect(ids).toContain(
        'frequent-short-sessions',
      );

      expect(ids).not.toContain(
        'overlapping-session-data',
      );
    });

    /**
     * Fragmentation intelligence.
     */

    test('04 - Does not activate fragmentation below the configured threshold', () => {
      const input = createInput();

      setFragmentation(
        input,
        CONFIG.fragmentation
          .highBriefSessionPercentage -
          0.1,
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'frequent-short-sessions',
      );
    });

    test('05 - Activates fragmentation at the exact threshold', () => {
      const input = createInput();

      setFragmentation(
        input,
        CONFIG.fragmentation
          .highBriefSessionPercentage,
      );

      expect(
        getInsightIds(input),
      ).toContain(
        'frequent-short-sessions',
      );
    });

    test('06 - Generates fragmentation evidence and an actionable recommendation', () => {
      const input = createInput();

      setFragmentation(
        input,
        75,
      );

      input.fragmentation = {
        ...input.fragmentation,

        briefSessionCount: 15,

        eligibleSessionCount: 20,
      };

      const result =
        findInsight(
          generateBehaviourInsights(
            input,
          ),

          'frequent-short-sessions',
        );

      expect(result).toMatchObject({
        category: 'fragmentation',

        level: 'awareness',

        title: 'Frequent short sessions',
      });

      expect(
        result?.description,
      ).toContain('75%');

      expect(
        result?.recommendation,
      ).toBeTruthy();

      expect(
        result?.evidence,
      ).toEqual([
        {
          metric: 'fragmentationIndex',

          value: 75,

          unit: '%',

          threshold:
            CONFIG.fragmentation
              .highBriefSessionPercentage,
        },

        {
          metric: 'briefSessionCount',

          value: 15,

          unit: 'sessions',
        },

        {
          metric: 'eligibleSessionCount',

          value: 20,

          unit: 'sessions',
        },
      ]);
    });

    test('07 - Rejects insufficient, missing and non-finite fragmentation measurements', () => {
      const input = createInput();

      setFragmentation(
        input,
        90,
        false,
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'frequent-short-sessions',
      );

      for (
        const value of [
          null,

          Number.NaN,

          Number.POSITIVE_INFINITY,

          Number.NEGATIVE_INFINITY,
        ]
      ) {
        setFragmentation(
          input,
          value,
          true,
        );

        expect(
          getInsightIds(input),
        ).not.toContain(
          'frequent-short-sessions',
        );
      }
    });

    /**
     * Rapid reopening and
     * repeated checking.
     */

    test('08 - Activates rapid reopening only at or above its threshold', () => {
      const input = createInput();

      const threshold =
        CONFIG.reopening
          .highRapidReturnPercentage;

      setReopening(
        input,
        threshold - 0.1,
        1,
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'frequent-rapid-reopening',
      );

      setReopening(
        input,
        threshold,
        1,
      );

      const result =
        findInsight(
          generateBehaviourInsights(
            input,
          ),

          'frequent-rapid-reopening',
        );

      expect(result).toBeDefined();

      expect(
        result?.category,
      ).toBe('rapid-reopening');

      expect(
        result?.evidence,
      ).toContainEqual({
        metric: 'rapidReturnPercentage',

        value: threshold,

        unit: '%',

        threshold,
      });
    });

    test('09 - Activates repeated checking at the exact event threshold', () => {
      const input = createInput();

      const threshold =
        CONFIG.reopening
          .repeatedCheckInsightCount;

      setReopening(
        input,
        20,
        threshold - 1,
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'repeated-checking-pattern',
      );

      setReopening(
        input,
        50,
        threshold,
      );

      const result =
        findInsight(
          generateBehaviourInsights(
            input,
          ),

          'repeated-checking-pattern',
        );

      expect(result).toMatchObject({
        category: 'repeated-checking',

        level: 'awareness',

        title: 'Repeated checking pattern',
      });

      expect(
        result?.evidence,
      ).toEqual([
        {
          metric: 'repeatedCheckCount',

          value: threshold,

          unit: 'events',

          threshold,
        },

        {
          metric: 'repeatedCheckGapMs',

          value:
            CONFIG.reopening
              .repeatedCheckGapMs,

          unit: 'ms',
        },

        {
          metric: 'repeatedCheckSessionMs',

          value:
            CONFIG.reopening
              .repeatedCheckSessionMs,

          unit: 'ms',
        },
      ]);
    });

    test('10 - Prioritizes repeated checking and suppresses redundant rapid reopening insights', () => {
      const input = createInput();

      setReopening(
        input,
        80,
        8,
      );

      const ids =
        getInsightIds(input);

      expect(ids).toContain(
        'repeated-checking-pattern',
      );

      expect(ids).not.toContain(
        'frequent-rapid-reopening',
      );
    });

    test('11 - Suppresses reopening insights when data is insufficient or percentages are unavailable', () => {
      const input = createInput();

      setReopening(
        input,
        90,
        10,
        false,
      );

      let ids =
        getInsightIds(input);

      expect(ids).not.toContain(
        'repeated-checking-pattern',
      );

      expect(ids).not.toContain(
        'frequent-rapid-reopening',
      );

      for (
        const value of [
          null,

          Number.NaN,

          Number.POSITIVE_INFINITY,
        ]
      ) {
        setReopening(
          input,
          value,
          0,
          true,
        );

        ids =
          getInsightIds(input);

        expect(ids).not.toContain(
          'frequent-rapid-reopening',
        );
      }
    });

    /**
     * Application switching.
     */

    test('12 - Activates overall switching at the configured count threshold', () => {
      const input = createInput();

      const threshold =
        CONFIG.appSwitching
          .minimumSwitchesForInsight;

      setSwitching(
        input,
        threshold - 1,
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'application-switching-pattern',
      );

      setSwitching(
        input,
        threshold,
      );

      const result =
        findInsight(
          generateBehaviourInsights(
            input,
          ),

          'application-switching-pattern',
        );

      expect(result).toMatchObject({
        category: 'app-switching',

        level: 'information',

        title: 'Application switching pattern',
      });

      expect(
        result?.evidence,
      ).toContainEqual({
        metric: 'totalSwitchCount',

        value: threshold,

        unit: 'switches',

        threshold,
      });

      expect(
        result?.evidence,
      ).toContainEqual({
        metric: 'switchesPerUsageHour',

        value: 3.2,

        unit: 'switches/hour',
      });
    });

    test('13 - Never generates application switching insights for application-specific scope', () => {
      const input = createInput();

      input.query = {
        scope: 'application',

        packageName: FACEBOOK,

        startDate: '2026-12-10',

        endDate: '2026-12-10',
      };

      // Deliberately retain overall
      // switching metrics to verify
      // the scope protection.

      setSwitching(
        input,
        50,
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'application-switching-pattern',
      );
    });

    test('14 - Handles insufficient switching data, null metrics and unavailable switching rates', () => {
      const input = createInput();

      setSwitching(
        input,
        30,
        false,
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'application-switching-pattern',
      );

      input.appSwitching = null;

      expect(
        getInsightIds(input),
      ).not.toContain(
        'application-switching-pattern',
      );

      const validInput =
        createInput();

      setSwitching(
        validInput,
        30,
        true,
      );

      if (
        validInput.appSwitching === null
      ) {
        throw new Error(
          'Invalid switching fixture.',
        );
      }

      validInput.appSwitching = {
        ...validInput.appSwitching,

        switchesPerUsageHour: null,
      };

      const result =
        findInsight(
          generateBehaviourInsights(
            validInput,
          ),

          'application-switching-pattern',
        );

      expect(result).toBeDefined();

      expect(
        result?.evidence.some(
          evidence =>
            evidence.metric ===
            'switchesPerUsageHour',
        ),
      ).toBe(false);
    });

    /**
     * Continuous usage.
     */

    test('15 - Uses active duration rather than elapsed duration for extended usage activation', () => {
      const input = createInput();

      setContinuousUsage(
        input,

        CONFIG.continuousUsage
          .extendedUsageThresholdMs -
          1000,

        35 * MINUTE_MS,
      );

      const ids =
        getInsightIds(input);

      expect(ids).not.toContain(
        'extended-active-usage',
      );

      expect(ids).not.toContain(
        'prolonged-active-usage',
      );
    });

    test('16 - Activates extended usage at thirty minutes with accurate evidence', () => {
      const input = createInput();

      const threshold =
        CONFIG.continuousUsage
          .extendedUsageThresholdMs;

      setContinuousUsage(
        input,

        threshold,

        threshold + 20000,
      );

      const result =
        findInsight(
          generateBehaviourInsights(
            input,
          ),

          'extended-active-usage',
        );

      expect(result).toMatchObject({
        category: 'continuous-usage',

        level: 'suggestion',

        title: 'Extended active usage',
      });

      expect(
        result?.description,
      ).toContain('30 min');

      expect(
        result?.evidence,
      ).toContainEqual({
        metric:
          'longestActiveUsageDurationMs',

        value: threshold,

        unit: 'ms',

        threshold,
      });

      expect(
        getInsightIds(input),
      ).not.toContain(
        'prolonged-active-usage',
      );
    });

    test('17 - Activates prolonged usage at sixty minutes and suppresses extended usage', () => {
      const input = createInput();

      const threshold =
        CONFIG.continuousUsage
          .prolongedUsageThresholdMs;

      setContinuousUsage(
        input,

        threshold - 1000,
      );

      expect(
        getInsightIds(input),
      ).toContain(
        'extended-active-usage',
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'prolonged-active-usage',
      );

      setContinuousUsage(
        input,

        threshold,
      );

      const result =
        generateBehaviourInsights(
          input,
        );

      const prolonged =
        findInsight(
          result,

          'prolonged-active-usage',
        );

      expect(prolonged).toBeDefined();

      expect(
        prolonged?.description,
      ).toContain('1h');

      expect(
        prolonged?.evidence,
      ).toContainEqual({
        metric:
          'longestActiveUsageDurationMs',

        value: threshold,

        unit: 'ms',

        threshold,
      });

      expect(
        findInsight(
          result,

          'extended-active-usage',
        ),
      ).toBeUndefined();
    });

    test('18 - Validates continuous usage sufficiency, finite duration and application-specific wording', () => {
      const input = createInput();

      setContinuousUsage(
        input,

        2 * HOUR_MS,

        2 * HOUR_MS,

        false,
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'prolonged-active-usage',
      );

      setContinuousUsage(
        input,

        Number.POSITIVE_INFINITY,
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'prolonged-active-usage',
      );

      input.query = {
        scope: 'application',

        packageName: FACEBOOK,

        startDate: '2026-12-10',

        endDate: '2026-12-10',
      };

      setContinuousUsage(
        input,

        75 * MINUTE_MS,
      );

      const result =
        findInsight(
          generateBehaviourInsights(
            input,
          ),

          'prolonged-active-usage',
        );

      expect(
        result?.description,
      ).toContain(
        'usage of this application',
      );

      expect(
        result?.description,
      ).toContain('1h 15m');
    });

    /**
     * Personal baseline insights.
     */

    test('19 - Generates a personalized usage increase insight with numerical evidence', () => {
      const input = createInput();

      setUsageComparison(
        input,

        210,

        150,

        40,

        'increased',
      );

      const result =
        findInsight(
          generateBehaviourInsights(
            input,
          ),

          'baseline-usage-increased',
        );

      expect(result).toMatchObject({
        category: 'personal-baseline',

        level: 'awareness',

        title: 'Higher usage than usual',
      });

      expect(
        result?.description,
      ).toContain('40% higher');

      expect(
        result?.description,
      ).toContain('3h 30m');

      expect(
        result?.description,
      ).toContain('2h 30m');

      expect(
        result?.evidence,
      ).toEqual([
        {
          metric:
            'currentAverageDailyUsageMs',

          value:
            210 * MINUTE_MS,

          unit: 'ms',
        },

        {
          metric:
            'baselineAverageDailyUsageMs',

          value:
            150 * MINUTE_MS,

          unit: 'ms',
        },

        {
          metric:
            'relativeDailyUsageChange',

          value: 40,

          unit: '%',
        },
      ]);
    });

    test('20 - Generates a neutral personalized usage decrease insight', () => {
      const input = createInput();

      setUsageComparison(
        input,

        90,

        150,

        -40,

        'decreased',
      );

      const result =
        findInsight(
          generateBehaviourInsights(
            input,
          ),

          'baseline-usage-decreased',
        );

      expect(result).toMatchObject({
        category: 'personal-baseline',

        level: 'information',

        title: 'Lower usage than usual',
      });

      expect(
        result?.description,
      ).toContain('40% lower');

      expect(
        result?.evidence,
      ).toContainEqual({
        metric:
          'relativeDailyUsageChange',

        value: -40,

        unit: '%',
      });

      expect(
        result?.recommendation,
      ).toContain(
        'personal digital wellbeing goals',
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'baseline-usage-increased',
      );
    });

    test('21 - Handles unavailable, insufficient and overlapping historical baselines', () => {
      const input = createInput();

      setUsageComparison(
        input,

        210,

        150,

        40,

        'increased',
      );

      const invalidBaselines: Array<
        PersonalBehaviourBaseline | null
      > = [
        null,

        {
          ...createBaseline(),

          recordedDays: 2,

          hasSufficientData: false,
        },

        {
          ...createBaseline(),

          endDate: '2026-12-10',
        },
      ];

      for (
        const baseline of
        invalidBaselines
      ) {
        input.personalBaseline =
          baseline;

        const ids =
          getInsightIds(input);

        expect(ids).toContain(
          'insufficient-personal-baseline',
        );

        expect(ids).not.toContain(
          'baseline-usage-increased',
        );

        expect(ids).not.toContain(
          'baseline-usage-decreased',
        );
      }
    });

    test('22 - Handles stable, insufficient, invalid and zero-baseline comparisons', () => {
      const input = createInput();

      setUsageComparison(
        input,

        150,

        150,

        0,

        'stable',
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'baseline-usage-increased',
      );

      setUsageComparison(
        input,

        null,

        150,

        null,

        'insufficient-data',
      );

      expect(
        getInsightIds(input),
      ).not.toContain(
        'baseline-usage-decreased',
      );

      for (
        const invalidValue of [
          null,

          -1,

          Number.NaN,

          Number.POSITIVE_INFINITY,
        ]
      ) {
        setUsageComparison(
          input,

          invalidValue,

          150,

          40,

          'increased',
        );

        expect(
          getInsightIds(input),
        ).not.toContain(
          'baseline-usage-increased',
        );

        setUsageComparison(
          input,

          210,

          invalidValue,

          40,

          'increased',
        );

        expect(
          getInsightIds(input),
        ).not.toContain(
          'baseline-usage-increased',
        );
      }

      // A zero baseline has no
      // defined relative percentage.

      input.personalBaseline = {
        ...createBaseline(),

        averageDailyUsageMs: 0,
      };

      setUsageComparison(
        input,

        30,

        0,

        null,

        'increased',
      );

      const result =
        findInsight(
          generateBehaviourInsights(
            input,
          ),

          'baseline-usage-increased',
        );

      expect(result).toBeDefined();

      expect(
        result?.description,
      ).not.toContain('Infinity');

      expect(
        result?.description,
      ).not.toContain('NaN');

      expect(
        result?.evidence,
      ).toHaveLength(2);

      expect(
        result?.evidence.some(
          evidence =>
            evidence.metric ===
            'relativeDailyUsageChange',
        ),
      ).toBe(false);
    });

    /**
     * Priority ordering,
     * redundancy and fallback.
     */

    test('23 - Sorts simultaneous insights by priority without redundant identifiers', () => {
      const input = createInput();

      setFragmentation(
        input,
        75,
      );

      setReopening(
        input,
        80,
        8,
      );

      setSwitching(
        input,
        25,
      );

      setContinuousUsage(
        input,
        75 * MINUTE_MS,
      );

      setUsageComparison(
        input,

        210,

        150,

        40,

        'increased',
      );

      const result =
        generateBehaviourInsights(
          input,
        );

      const ids =
        result.map(
          insight => insight.id,
        );

      expect(ids).toEqual([
        'prolonged-active-usage',

        'repeated-checking-pattern',

        'frequent-short-sessions',

        'application-switching-pattern',

        'baseline-usage-increased',
      ]);

      expect(
        new Set(ids).size,
      ).toBe(ids.length);

      expect(
        result.length,
      ).toBeLessThanOrEqual(
        CONFIG.insights.maximumInsights,
      );

      expect(ids).not.toContain(
        'frequent-rapid-reopening',
      );

      expect(ids).not.toContain(
        'extended-active-usage',
      );

      expect(ids).not.toContain(
        'general-behaviour-information',
      );
    });

    test('24 - Returns a neutral general insight when no awareness rule activates', () => {
      const input = createInput();

      const result =
        generateBehaviourInsights(
          input,
        );

      expect(result).toHaveLength(1);

      expect(result[0]).toMatchObject({
        id: 'general-behaviour-information',

        category: 'general',

        level: 'information',

        title: 'Your recorded activity',

        evidence: [
          {
            metric: 'sessionCount',

            value: 20,

            unit: 'sessions',
          },

          {
            metric: 'recordedDays',

            value: 1,

            unit: 'days',
          },
        ],
      });

      expect(
        result[0].description,
      ).toContain(
        'No configured behavioural',
      );

      expect(
        result[0].recommendation,
      ).toBeUndefined();
    });

    /**
     * Determinism and immutability.
     */

    test('25 - Produces deterministic insights without mutating the input metrics', () => {
      const input = createInput();

      setFragmentation(
        input,
        75,
      );

      setReopening(
        input,
        80,
        8,
      );

      setSwitching(
        input,
        25,
      );

      setContinuousUsage(
        input,
        75 * MINUTE_MS,
      );

      setUsageComparison(
        input,

        210,

        150,

        40,

        'increased',
      );

      const original =
        JSON.parse(
          JSON.stringify(input),
        );

      const first =
        generateBehaviourInsights(
          input,
        );

      const second =
        generateBehaviourInsights(
          input,
        );

      expect(first).toEqual(second);

      expect(input).toEqual(
        original,
      );

      expect(first).not.toBe(second);

      for (const insight of first) {
        expect(
          insight.id.length,
        ).toBeGreaterThan(0);

        expect(
          insight.title.length,
        ).toBeGreaterThan(0);

        expect(
          insight.description.length,
        ).toBeGreaterThan(0);

        for (
          const evidence of
          insight.evidence
        ) {
          expect(
            Number.isFinite(
              evidence.value,
            ),
          ).toBe(true);
        }
      }
    });
  },
);
