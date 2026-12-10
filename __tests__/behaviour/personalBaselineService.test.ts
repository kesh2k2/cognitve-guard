
import {
  getBaselineQuery,
  calculateDailyBehaviourMetrics,
  calculatePersonalBaseline,
  getPersonalBehaviourBaseline,
  compareBehaviourMetric,
  calculateBehaviourComparisons,
} from '../../src/services/behaviour/personalBaselineService';

import {
  prepareBehaviourDataset,
} from '../../src/services/behaviour/behaviourDataService';

import {
  getAppSessions,
  getUsageSessions,
} from '../../src/services/usage/usageSessionService';

import type {
  AppUsageSession,
} from '../../src/services/usage/usageSessionService';

import type {
  BehaviourQuery,
  BehaviourDataset,
} from '../../src/services/behaviour/behaviourTypes';

/**
 * CognitiveGuard
 *
 * Personal Behaviour Baseline
 * Intelligence Automated Tests.
 *
 * Validates historical period
 * selection, daily aggregation,
 * arithmetic means, missing data,
 * percentage changes and
 * personalized comparisons.
 *
 * All records are synthetic.
 */

jest.mock(
  '../../src/services/usage/usageSessionService',
  () => ({
    getAppSessions: jest.fn(),
    getUsageSessions: jest.fn(),
  }),
);

const MINUTE_MS = 60 * 1000;

const HOUR_MS = 60 * MINUTE_MS;

const FACEBOOK = 'com.facebook.katana';

const YOUTUBE = 'com.google.android.youtube';

const WHATSAPP = 'com.whatsapp';

const REFERENCE_TIMESTAMP = new Date(
  '2026-12-10T12:00:00',
).getTime();

const HISTORY_QUERY: BehaviourQuery = {
  scope: 'overall',
  startDate: '2026-12-03',
  endDate: '2026-12-09',
};

const TODAY_QUERY: BehaviourQuery = {
  scope: 'overall',
  startDate: '2026-12-10',
  endDate: '2026-12-10',
};

/**
 * Create a valid synthetic
 * application session.
 */
const createSession = (
  packageName: string,
  startTimestamp: number,
  durationMs: number,
): AppUsageSession => {
  const date = new Date(startTimestamp);

  const year = String(
    date.getFullYear(),
  ).padStart(4, '0');

  const month = String(
    date.getMonth() + 1,
  ).padStart(2, '0');

  const day = String(
    date.getDate(),
  ).padStart(2, '0');

  return {
    packageName,

    usageDate: `${year}-${month}-${day}`,

    startTimestamp,

    endTimestamp:
      startTimestamp + durationMs,

    durationMs,
  };
};

/**
 * Create a session using
 * readable local date and time.
 */
const sessionAt = (
  packageName: string,
  dateTime: string,
  durationMinutes: number,
): AppUsageSession => {
  return createSession(
    packageName,

    new Date(dateTime).getTime(),

    durationMinutes * MINUTE_MS,
  );
};

/**
 * Generate sequential sessions
 * separated by one-minute gaps.
 */
const createDailySessions = (
  date: string,
  durationsMinutes: readonly number[],
  packageName: string = FACEBOOK,
): AppUsageSession[] => {
  let cursor = new Date(
    `${date}T08:00:00`,
  ).getTime();

  return durationsMinutes.map(
    durationMinutes => {
      const session = createSession(
        packageName,

        cursor,

        durationMinutes * MINUTE_MS,
      );

      cursor =
        session.endTimestamp +
        MINUTE_MS;

      return session;
    },
  );
};

/**
 * Historical dataset containing
 * six recorded days and one
 * missing calendar day.
 *
 * Total = 900 minutes.
 * Mean = 150 minutes.
 */
const createHistoricalRecords =
  (): AppUsageSession[] => {
    const values = [
      {
        date: '2026-12-03',
        duration: 120,
      },
      {
        date: '2026-12-04',
        duration: 180,
      },
      {
        date: '2026-12-05',
        duration: 150,
      },
      {
        date: '2026-12-07',
        duration: 210,
      },
      {
        date: '2026-12-08',
        duration: 90,
      },
      {
        date: '2026-12-09',
        duration: 150,
      },
    ];

    return values.map(
      item =>
        sessionAt(
          FACEBOOK,

          `${item.date}T08:00:00`,

          item.duration,
        ),
    );
  };

/**
 * Create a normalized
 * historical dataset.
 */
const createHistoricalDataset =
  (): BehaviourDataset => {
    return prepareBehaviourDataset(
      createHistoricalRecords(),

      HISTORY_QUERY,
    );
  };

/**
 * Create the standard baseline
 * used by comparison tests.
 */
const createBaseline = () => {
  return calculatePersonalBaseline(
    createHistoricalDataset(),

    REFERENCE_TIMESTAMP,
  );
};

describe(
  'Personal Behaviour Baseline Intelligence Service',
  () => {
    beforeEach(() => {
      jest.resetAllMocks();
    });

    /**
     * Historical date selection.
     */

    test('01 - Selects the previous seven calendar days for today analysis', () => {
      const result =
        getBaselineQuery(
          TODAY_QUERY,
        );

      expect(result).toEqual({
        scope: 'overall',

        startDate: '2026-12-03',

        endDate: '2026-12-09',
      });
    });

    test('02 - Selects a non-overlapping historical period for multi-day analysis', () => {
      const result =
        getBaselineQuery({
          scope: 'overall',

          startDate: '2026-12-04',

          endDate: '2026-12-10',
        });

      expect(result).toEqual({
        scope: 'overall',

        startDate: '2026-11-27',

        endDate: '2026-12-03',
      });
    });

    test('03 - Preserves application scope across a year boundary', () => {
      const result =
        getBaselineQuery({
          scope: 'application',

          packageName: FACEBOOK,

          startDate: '2027-01-03',

          endDate: '2027-01-03',
        });

      expect(result).toEqual({
        scope: 'application',

        packageName: FACEBOOK,

        startDate: '2026-12-27',

        endDate: '2027-01-02',
      });
    });

    test('04 - Rejects invalid dates and reversed date ranges', () => {
      expect(() =>
        getBaselineQuery({
          scope: 'overall',

          startDate: '2026-02-30',

          endDate: '2026-03-01',
        }),
      ).toThrow();

      expect(() =>
        getBaselineQuery({
          scope: 'overall',

          startDate: '2026-12-10',

          endDate: '2026-12-09',
        }),
      ).toThrow();

      expect(() =>
        getBaselineQuery({
          scope: 'overall',

          startDate: 'invalid-date',

          endDate: '2026-12-10',
        }),
      ).toThrow();
    });

    /**
     * Daily metric aggregation.
     */

    test('05 - Returns every calendar day and distinguishes missing records', () => {
      const result =
        calculateDailyBehaviourMetrics(
          createHistoricalDataset(),
        );

      expect(result).toHaveLength(7);

      expect(
        result.filter(
          day =>
            day.hasRecordedSessions,
        ),
      ).toHaveLength(6);

      const missingDay =
        result.find(
          day =>
            day.date ===
            '2026-12-06',
        );

      expect(missingDay).toEqual({
        date: '2026-12-06',

        totalDurationMs: 0,

        sessionCount: 0,

        fragmentationIndex: null,

        rapidReturnCount: 0,

        appSwitchCount: 0,

        longestContinuousUsageMs: 0,

        hasRecordedSessions: false,
      });
    });

    test('06 - Reuses behaviour algorithms to calculate daily metrics', () => {
      const records =
        createDailySessions(
          '2026-12-03',

          [
            2, 2, 2, 2, 2,
            2, 10, 10, 10, 10,
          ],
        );

      const dataset =
        prepareBehaviourDataset(
          records,

          {
            scope: 'overall',

            startDate: '2026-12-03',

            endDate: '2026-12-03',
          },
        );

      const result =
        calculateDailyBehaviourMetrics(
          dataset,
        );

      expect(result).toHaveLength(1);

      expect(result[0]).toEqual({
        date: '2026-12-03',

        totalDurationMs:
          52 * MINUTE_MS,

        sessionCount: 10,

        fragmentationIndex: 60,

        rapidReturnCount: 9,

        appSwitchCount: 0,

        longestContinuousUsageMs:
          10 * MINUTE_MS,

        hasRecordedSessions: true,
      });
    });

    test('07 - Calculates daily switching and continuous usage metrics', () => {
      const records = [
        sessionAt(
          FACEBOOK,

          '2026-12-03T10:00:00',

          10,
        ),

        sessionAt(
          YOUTUBE,

          '2026-12-03T10:10:10',

          10,
        ),

        sessionAt(
          WHATSAPP,

          '2026-12-03T10:20:20',

          10,
        ),
      ];

      const dataset =
        prepareBehaviourDataset(
          records,

          HISTORY_QUERY,
        );

      const result =
        calculateDailyBehaviourMetrics(
          dataset,
        );

      expect(
        result[0].totalDurationMs,
      ).toBe(30 * MINUTE_MS);

      expect(
        result[0].sessionCount,
      ).toBe(3);

      expect(
        result[0].appSwitchCount,
      ).toBe(2);

      expect(
        result[0]
          .longestContinuousUsageMs,
      ).toBe(30 * MINUTE_MS);
    });

    test('08 - Splits cross-midnight usage into the correct calendar days', () => {
      const records = [
        sessionAt(
          FACEBOOK,

          '2026-12-03T23:50:00',

          30,
        ),
      ];

      const dataset =
        prepareBehaviourDataset(
          records,

          {
            scope: 'overall',

            startDate: '2026-12-03',

            endDate: '2026-12-04',
          },
        );

      const result =
        calculateDailyBehaviourMetrics(
          dataset,
        );

      expect(result).toHaveLength(2);

      expect(
        result[0].totalDurationMs,
      ).toBe(10 * MINUTE_MS);

      expect(
        result[1].totalDurationMs,
      ).toBe(20 * MINUTE_MS);

      expect(
        result[0].sessionCount,
      ).toBe(1);

      expect(
        result[1].sessionCount,
      ).toBe(1);

      expect(
        result.reduce(
          (total, day) =>
            total +
            day.totalDurationMs,

          0,
        ),
      ).toBe(30 * MINUTE_MS);
    });

    /**
     * Historical baseline
     * calculations.
     */

    test('09 - Calculates the historical mean without treating missing days as zero', () => {
      const result =
        createBaseline();

      expect(result).toEqual({
        startDate: '2026-12-03',

        endDate: '2026-12-09',

        recordedDays: 6,

        periodDays: 7,

        averageDailyUsageMs:
          150 * MINUTE_MS,

        averageDailySessions: 1,

        averageFragmentationIndex:
          null,

        averageDailyRapidReturns: 0,

        averageDailyAppSwitches: 0,

        averageLongestContinuousUsageMs:
          150 * MINUTE_MS,

        hasSufficientData: true,
      });
    });

    test('10 - Returns insufficient data for empty or fewer than three recorded days', () => {
      const empty =
        calculatePersonalBaseline(
          prepareBehaviourDataset(
            [],

            HISTORY_QUERY,
          ),

          REFERENCE_TIMESTAMP,
        );

      expect(
        empty.hasSufficientData,
      ).toBe(false);

      expect(
        empty.recordedDays,
      ).toBe(0);

      expect(
        empty.averageDailyUsageMs,
      ).toBeNull();

      expect(
        empty.averageDailySessions,
      ).toBeNull();

      expect(
        empty.averageDailyRapidReturns,
      ).toBeNull();

      const twoDays =
        calculatePersonalBaseline(
          prepareBehaviourDataset(
            createHistoricalRecords()
              .slice(0, 2),

            HISTORY_QUERY,
          ),

          REFERENCE_TIMESTAMP,
        );

      expect(
        twoDays.recordedDays,
      ).toBe(2);

      expect(
        twoDays.hasSufficientData,
      ).toBe(false);

      expect(
        twoDays.averageDailyUsageMs,
      ).toBeNull();
    });

    test('11 - Accepts exactly three valid historical days', () => {
      const dataset =
        prepareBehaviourDataset(
          createHistoricalRecords()
            .slice(0, 3),

          HISTORY_QUERY,
        );

      const result =
        calculatePersonalBaseline(
          dataset,

          REFERENCE_TIMESTAMP,
        );

      expect(
        result.recordedDays,
      ).toBe(3);

      expect(
        result.hasSufficientData,
      ).toBe(true);

      expect(
        result.averageDailyUsageMs,
      ).toBe(150 * MINUTE_MS);

      expect(
        result.averageDailySessions,
      ).toBe(1);
    });

    test('12 - Calculates fragmentation averages using only valid daily indices', () => {
      const records = [
        ...createDailySessions(
          '2026-12-03',

          [
            2, 2, 2, 2, 2,
            2, 10, 10, 10, 10,
          ],
        ),

        ...createDailySessions(
          '2026-12-04',

          [
            2, 2, 2, 2,
            10, 10, 10,
            10, 10, 10,
          ],
        ),

        ...createDailySessions(
          '2026-12-05',

          [
            2, 2, 2, 2, 2,
            10, 10, 10, 10, 10,
          ],
        ),

        ...createDailySessions(
          '2026-12-06',

          [2, 2, 2, 2, 2],
        ),
      ];

      const result =
        calculatePersonalBaseline(
          prepareBehaviourDataset(
            records,

            HISTORY_QUERY,
          ),

          REFERENCE_TIMESTAMP,
        );

      // Valid FI values:
      // 60%, 40%, 50%.
      //
      // Fourth day has fewer
      // than ten sessions.

      expect(
        result.recordedDays,
      ).toBe(4);

      expect(
        result.averageFragmentationIndex,
      ).toBe(50);

      expect(
        result.averageDailySessions,
      ).toBe(8.75);

      expect(
        result.averageDailyRapidReturns,
      ).toBe(7.75);

      // Two valid FI days are
      // insufficient, even when
      // total recorded days >= 3.

      const insufficientFI =
        calculatePersonalBaseline(
          prepareBehaviourDataset(
            records.filter(
              record =>
                record.usageDate !==
                '2026-12-05',
            ),

            HISTORY_QUERY,
          ),

          REFERENCE_TIMESTAMP,
        );

      expect(
        insufficientFI.hasSufficientData,
      ).toBe(true);

      expect(
        insufficientFI
          .averageFragmentationIndex,
      ).toBeNull();
    });

    test('13 - Excludes overlapping days and incomplete current days from the baseline', () => {
      const records = [
        ...createHistoricalRecords(),

        sessionAt(
          YOUTUBE,

          '2026-12-04T08:30:00',

          30,
        ),

        sessionAt(
          FACEBOOK,

          '2026-12-10T08:00:00',

          300,
        ),
      ];

      const dataset =
        prepareBehaviourDataset(
          records,

          {
            scope: 'overall',

            startDate: '2026-12-03',

            endDate: '2026-12-10',
          },
        );

      const result =
        calculatePersonalBaseline(
          dataset,

          REFERENCE_TIMESTAMP,
        );

      // Exclude Dec 4:
      // overlapping records.
      //
      // Exclude Dec 10:
      // incomplete current day.
      //
      // Valid total:
      // 120+150+210+90+150 = 720m.
      //
      // Mean = 720 / 5 = 144m.

      expect(
        result.recordedDays,
      ).toBe(7);

      expect(
        result.periodDays,
      ).toBe(8);

      expect(
        result.averageDailyUsageMs,
      ).toBe(144 * MINUTE_MS);

      expect(
        result.hasSufficientData,
      ).toBe(true);
    });

    test('14 - Retrieves historical data and respects application-specific scope', async () => {
      jest.mocked(
        getUsageSessions,
      ).mockResolvedValue(
        createHistoricalRecords(),
      );

      const overall =
        await getPersonalBehaviourBaseline(
          TODAY_QUERY,

          REFERENCE_TIMESTAMP,
        );

      expect(
        getUsageSessions,
      ).toHaveBeenCalledTimes(1);

      // The data service includes
      // one additional lookback day.

      expect(
        getUsageSessions,
      ).toHaveBeenCalledWith(
        '2026-12-02',

        '2026-12-09',
      );

      expect(
        overall.averageDailyUsageMs,
      ).toBe(150 * MINUTE_MS);

      jest.mocked(
        getAppSessions,
      ).mockResolvedValue(
        createHistoricalRecords(),
      );

      const application =
        await getPersonalBehaviourBaseline(
          {
            scope: 'application',

            packageName: FACEBOOK,

            startDate: '2026-12-10',

            endDate: '2026-12-10',
          },

          REFERENCE_TIMESTAMP,
        );

      expect(
        getAppSessions,
      ).toHaveBeenCalledWith(
        FACEBOOK,

        '2026-12-02',

        '2026-12-09',
      );

      expect(
        application.averageDailyUsageMs,
      ).toBe(150 * MINUTE_MS);

      expect(
        application
          .averageDailyAppSwitches,
      ).toBeNull();

      jest.mocked(
        getUsageSessions,
      ).mockRejectedValueOnce(
        new Error(
          'Database unavailable',
        ),
      );

      await expect(
        getPersonalBehaviourBaseline(
          TODAY_QUERY,

          REFERENCE_TIMESTAMP,
        ),
      ).rejects.toThrow(
        'Database unavailable',
      );
    });

    /**
     * Mathematical comparisons.
     */

    test('15 - Calculates positive absolute and percentage changes', () => {
      const result =
        compareBehaviourMetric(
          'averageDailyUsageMs',

          210 * MINUTE_MS,

          150 * MINUTE_MS,
        );

      expect(result).toEqual({
        metric:
          'averageDailyUsageMs',

        currentValue:
          210 * MINUTE_MS,

        baselineValue:
          150 * MINUTE_MS,

        absoluteChange:
          60 * MINUTE_MS,

        percentageChange: 40,

        direction: 'increased',
      });
    });

    test('16 - Calculates negative changes and complete reductions', () => {
      const result =
        compareBehaviourMetric(
          'usage',

          90,

          150,
        );

      expect(
        result.absoluteChange,
      ).toBe(-60);

      expect(
        result.percentageChange,
      ).toBe(-40);

      expect(
        result.direction,
      ).toBe('decreased');

      const zeroCurrent =
        compareBehaviourMetric(
          'usage',

          0,

          150,
        );

      expect(
        zeroCurrent.percentageChange,
      ).toBe(-100);

      expect(
        zeroCurrent.direction,
      ).toBe('decreased');
    });

    test('17 - Classifies exact twenty-percent boundaries correctly', () => {
      expect(
        compareBehaviourMetric(
          'metric',

          120,

          100,
        ).direction,
      ).toBe('increased');

      expect(
        compareBehaviourMetric(
          'metric',

          80,

          100,
        ).direction,
      ).toBe('decreased');

      expect(
        compareBehaviourMetric(
          'metric',

          119.9,

          100,
        ).direction,
      ).toBe('stable');

      expect(
        compareBehaviourMetric(
          'metric',

          80.1,

          100,
        ).direction,
      ).toBe('stable');

      expect(
        compareBehaviourMetric(
          'metric',

          100,

          100,
        ).direction,
      ).toBe('stable');
    });

    test('18 - Rounds percentage changes without rounding the classification threshold', () => {
      const result =
        compareBehaviourMetric(
          'sessions',

          50,

          35,
        );

      expect(
        result.percentageChange,
      ).toBe(42.9);

      const nearBoundary =
        compareBehaviourMetric(
          'metric',

          119.96,

          100,
        );

      // Raw change = 19.96%.
      // Displayed change = 20.0%.
      // Classification remains stable.

      expect(
        nearBoundary.percentageChange,
      ).toBe(20);

      expect(
        nearBoundary.direction,
      ).toBe('stable');
    });

    test('19 - Handles zero baselines without dividing by zero', () => {
      const unchanged =
        compareBehaviourMetric(
          'rapidReturns',

          0,

          0,
        );

      expect(unchanged).toEqual({
        metric: 'rapidReturns',

        currentValue: 0,

        baselineValue: 0,

        absoluteChange: 0,

        percentageChange: null,

        direction: 'stable',
      });

      const increased =
        compareBehaviourMetric(
          'rapidReturns',

          5,

          0,
        );

      expect(
        increased.absoluteChange,
      ).toBe(5);

      expect(
        increased.percentageChange,
      ).toBeNull();

      expect(
        increased.direction,
      ).toBe('increased');
    });

    test('20 - Rejects missing, negative and non-finite metric values', () => {
      const invalidValues = [
        null,

        -1,

        Number.NaN,

        Number.POSITIVE_INFINITY,

        Number.NEGATIVE_INFINITY,
      ];

      for (
        const value of invalidValues
      ) {
        const invalidCurrent =
          compareBehaviourMetric(
            'metric',

            value,

            100,
          );

        expect(
          invalidCurrent.direction,
        ).toBe(
          'insufficient-data',
        );

        expect(
          invalidCurrent.currentValue,
        ).toBeNull();

        expect(
          invalidCurrent.absoluteChange,
        ).toBeNull();

        expect(
          invalidCurrent.percentageChange,
        ).toBeNull();

        const invalidBaseline =
          compareBehaviourMetric(
            'metric',

            100,

            value,
          );

        expect(
          invalidBaseline.direction,
        ).toBe(
          'insufficient-data',
        );

        expect(
          invalidBaseline.baselineValue,
        ).toBeNull();
      }
    });

    /**
     * Current-period comparisons.
     */

    test('21 - Calculates all six comparisons for a completed current day', () => {
      const currentDataset =
        prepareBehaviourDataset(
          [
            sessionAt(
              FACEBOOK,

              '2026-12-10T08:00:00',

              210,
            ),
          ],

          TODAY_QUERY,
        );

      const result =
        calculateBehaviourComparisons(
          currentDataset,

          createBaseline(),

          new Date(
            '2026-12-11T12:00:00',
          ).getTime(),
        );

      expect(result).toHaveLength(6);

      const usage =
        result.find(
          item =>
            item.metric ===
            'averageDailyUsageMs',
        );

      expect(
        usage?.currentValue,
      ).toBe(210 * MINUTE_MS);

      expect(
        usage?.baselineValue,
      ).toBe(150 * MINUTE_MS);

      expect(
        usage?.percentageChange,
      ).toBe(40);

      expect(
        usage?.direction,
      ).toBe('increased');

      const sessions =
        result.find(
          item =>
            item.metric ===
            'averageDailySessions',
        );

      expect(
        sessions?.direction,
      ).toBe('stable');

      const fragmentation =
        result.find(
          item =>
            item.metric ===
            'averageFragmentationIndex',
        );

      expect(
        fragmentation?.direction,
      ).toBe(
        'insufficient-data',
      );

      const rapidReturns =
        result.find(
          item =>
            item.metric ===
            'averageDailyRapidReturns',
        );

      expect(
        rapidReturns?.direction,
      ).toBe('stable');

      const switching =
        result.find(
          item =>
            item.metric ===
            'averageDailyAppSwitches',
        );

      expect(
        switching?.direction,
      ).toBe('stable');

      const continuous =
        result.find(
          item =>
            item.metric ===
            'averageLongestContinuousUsageMs',
        );

      expect(
        continuous?.percentageChange,
      ).toBe(40);
    });

    test('22 - Withholds full-day comparisons for today-only analysis', () => {
      const currentDataset =
        prepareBehaviourDataset(
          [
            sessionAt(
              FACEBOOK,

              '2026-12-10T08:00:00',

              120,
            ),
          ],

          TODAY_QUERY,
        );

      const result =
        calculateBehaviourComparisons(
          currentDataset,

          createBaseline(),

          REFERENCE_TIMESTAMP,
        );

      expect(result).toHaveLength(6);

      expect(
        result.every(
          item =>
            item.direction ===
            'insufficient-data',
        ),
      ).toBe(true);

      expect(
        result.every(
          item =>
            item.currentValue ===
            null,
        ),
      ).toBe(true);

      const usage =
        result.find(
          item =>
            item.metric ===
            'averageDailyUsageMs',
        );

      expect(
        usage?.baselineValue,
      ).toBe(150 * MINUTE_MS);
    });

    test('23 - Uses only reliable completed days in a multi-day current period', () => {
      const currentQuery: BehaviourQuery = {
        scope: 'overall',

        startDate: '2026-12-10',

        endDate: '2026-12-14',
      };

      const records = [
        sessionAt(
          FACEBOOK,

          '2026-12-10T08:00:00',

          180,
        ),

        // Dec 11 is missing.

        sessionAt(
          FACEBOOK,

          '2026-12-12T08:00:00',

          240,
        ),

        // Dec 13 contains
        // overlapping records.

        sessionAt(
          FACEBOOK,

          '2026-12-13T08:00:00',

          120,
        ),

        sessionAt(
          YOUTUBE,

          '2026-12-13T08:30:00',

          60,
        ),

        // Dec 14 is incomplete.

        sessionAt(
          FACEBOOK,

          '2026-12-14T08:00:00',

          60,
        ),
      ];

      const currentDataset =
        prepareBehaviourDataset(
          records,

          currentQuery,
        );

      const result =
        calculateBehaviourComparisons(
          currentDataset,

          createBaseline(),

          new Date(
            '2026-12-14T12:00:00',
          ).getTime(),
        );

      const usage =
        result.find(
          item =>
            item.metric ===
            'averageDailyUsageMs',
        );

      // Current valid mean:
      // (180 + 240) / 2 = 210m.

      expect(
        usage?.currentValue,
      ).toBe(210 * MINUTE_MS);

      expect(
        usage?.baselineValue,
      ).toBe(150 * MINUTE_MS);

      expect(
        usage?.percentageChange,
      ).toBe(40);
    });

    test('24 - Rejects overlapping or insufficient baselines and unavailable application switching', () => {
      const currentDataset =
        prepareBehaviourDataset(
          [
            sessionAt(
              FACEBOOK,

              '2026-12-10T08:00:00',

              180,
            ),
          ],

          TODAY_QUERY,
        );

      const referenceTimestamp =
        new Date(
          '2026-12-11T12:00:00',
        ).getTime();

      const baseline =
        createBaseline();

      const overlapping =
        calculateBehaviourComparisons(
          currentDataset,

          {
            ...baseline,

            endDate: '2026-12-10',
          },

          referenceTimestamp,
        );

      expect(
        overlapping.every(
          item =>
            item.direction ===
            'insufficient-data',
        ),
      ).toBe(true);

      const insufficient =
        calculateBehaviourComparisons(
          currentDataset,

          {
            ...baseline,

            hasSufficientData: false,
          },

          referenceTimestamp,
        );

      expect(
        insufficient.every(
          item =>
            item.direction ===
            'insufficient-data',
        ),
      ).toBe(true);

      const appHistory =
        prepareBehaviourDataset(
          createHistoricalRecords(),

          {
            ...HISTORY_QUERY,

            scope: 'application',

            packageName: FACEBOOK,
          },
        );

      const appBaseline =
        calculatePersonalBaseline(
          appHistory,

          REFERENCE_TIMESTAMP,
        );

      const appCurrent =
        prepareBehaviourDataset(
          [
            sessionAt(
              FACEBOOK,

              '2026-12-10T08:00:00',

              180,
            ),
          ],

          {
            scope: 'application',

            packageName: FACEBOOK,

            startDate: '2026-12-10',

            endDate: '2026-12-10',
          },
        );

      const appComparisons =
        calculateBehaviourComparisons(
          appCurrent,

          appBaseline,

          referenceTimestamp,
        );

      const switching =
        appComparisons.find(
          item =>
            item.metric ===
            'averageDailyAppSwitches',
        );

      expect(
        switching?.currentValue,
      ).toBeNull();

      expect(
        switching?.baselineValue,
      ).toBeNull();

      expect(
        switching?.direction,
      ).toBe(
        'insufficient-data',
      );
    });

    /**
     * Determinism and immutability.
     */

    test('25 - Produces deterministic results without mutating input datasets', () => {
      const dataset =
        createHistoricalDataset();

      const original =
        JSON.parse(
          JSON.stringify(dataset),
        );

      const first =
        calculatePersonalBaseline(
          dataset,

          REFERENCE_TIMESTAMP,
        );

      const second =
        calculatePersonalBaseline(
          dataset,

          REFERENCE_TIMESTAMP,
        );

      expect(first).toEqual(second);

      expect(dataset).toEqual(
        original,
      );

      const reversedDataset = {
        ...dataset,

        sessions: [
          ...dataset.sessions,
        ].reverse(),
      };

      const reversedOriginal =
        JSON.parse(
          JSON.stringify(
            reversedDataset,
          ),
        );

      expect(
        calculatePersonalBaseline(
          reversedDataset,

          REFERENCE_TIMESTAMP,
        ),
      ).toEqual(first);

      expect(
        reversedDataset,
      ).toEqual(reversedOriginal);

      expect(
        calculateDailyBehaviourMetrics(
          reversedDataset,
        ),
      ).toEqual(
        calculateDailyBehaviourMetrics(
          dataset,
        ),
      );

      expect(
        first.averageDailyUsageMs,
      ).toBe(2.5 * HOUR_MS);
    });
  },
);
