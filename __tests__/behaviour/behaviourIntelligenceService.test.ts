
import {
  calculateBehaviourIntelligence,
  getBehaviourIntelligence,
} from '../../src/services/behaviour/behaviourIntelligenceService';

import {
  prepareBehaviourDataset,
  getBehaviourDataset,
  calculateBehaviourSummary,
} from '../../src/services/behaviour/behaviourDataService';

import {
  calculateFragmentation,
} from '../../src/services/behaviour/fragmentationService';

import {
  calculateRapidReopening,
} from '../../src/services/behaviour/rapidReopeningService';

import {
  calculateAppSwitching,
} from '../../src/services/behaviour/appSwitchingService';

import {
  calculateContinuousUsage,
} from '../../src/services/behaviour/continuousUsageService';

import {
  calculateDailyBehaviourMetrics,
  getPersonalBehaviourBaseline,
  calculateBehaviourComparisons,
} from '../../src/services/behaviour/personalBaselineService';

import {
  generateBehaviourInsights,
} from '../../src/services/behaviour/behaviourInsightService';

import type {
  BehaviourQuery,
  PersonalBehaviourBaseline,
} from '../../src/services/behaviour/behaviourTypes';

import type {
  AppUsageSession,
} from '../../src/services/usage/usageSessionService';

/**
 * Mock native usage retrieval.
 */
jest.mock(
  '../../src/services/usage/usageSessionService',
  () => ({
    getUsageSessions: jest.fn(),
    getAppSessions: jest.fn(),
  }),
);

/**
 * Preserve real calculations while
 * mocking asynchronous retrieval.
 */
jest.mock(
  '../../src/services/behaviour/behaviourDataService',
  () => ({
    ...jest.requireActual(
      '../../src/services/behaviour/behaviourDataService',
    ),
    getBehaviourDataset: jest.fn(),
  }),
);

jest.mock(
  '../../src/services/behaviour/personalBaselineService',
  () => ({
    ...jest.requireActual(
      '../../src/services/behaviour/personalBaselineService',
    ),
    getPersonalBehaviourBaseline: jest.fn(),
  }),
);

const mockGetDataset =
  getBehaviourDataset as jest.MockedFunction<
    typeof getBehaviourDataset
  >;

const mockGetBaseline =
  getPersonalBehaviourBaseline as jest.MockedFunction<
    typeof getPersonalBehaviourBaseline
  >;

const MINUTE = 60 * 1000;

const FACEBOOK =
  'com.facebook.katana';

const YOUTUBE =
  'com.google.android.youtube';

const WHATSAPP =
  'com.whatsapp';

const DATE = '2026-12-09';

const REFERENCE_TIMESTAMP =
  new Date(
    2026,
    11,
    10,
    12,
    0,
    0,
  ).getTime();

/**
 * Create an overall analysis query.
 */
const createQuery =
  (): BehaviourQuery => ({
    scope: 'overall',
    startDate: DATE,
    endDate: DATE,
  });

/**
 * Create an application-specific query.
 */
const createAppQuery =
  (): BehaviourQuery => ({
    scope: 'application',
    packageName: FACEBOOK,
    startDate: DATE,
    endDate: DATE,
  });

/**
 * Create a synthetic usage session.
 *
 * All timestamps use local time.
 */
const createSession = (
  packageName: string,
  offsetMinutes: number,
  durationMinutes: number,
): AppUsageSession => {
  const startTimestamp =
    new Date(
      2026,
      11,
      9,
      8,
      0,
      0,
    ).getTime() +
    offsetMinutes * MINUTE;

  const durationMs =
    durationMinutes * MINUTE;

  return {
    packageName,
    usageDate: DATE,
    startTimestamp,
    endTimestamp:
      startTimestamp + durationMs,
    durationMs,
  };
};

/**
 * Twelve short sessions.
 *
 * Each session lasts two minutes.
 * Consecutive sessions have a
 * fifteen-second gap.
 *
 * Total active usage: 24 minutes.
 */
const createRecords =
  (): AppUsageSession[] => {
    const packages = [
      FACEBOOK,
      YOUTUBE,
      WHATSAPP,
    ];

    return Array.from(
      {length: 12},
      (_, index) =>
        createSession(
          packages[index % 3],
          index * 2.25,
          2,
        ),
    );
  };

/**
 * Prepare a normalized dataset.
 */
const createDataset = (
  query: BehaviourQuery =
    createQuery(),
  records: AppUsageSession[] =
    createRecords(),
) => {
  return prepareBehaviourDataset(
    records,
    query,
  );
};

/**
 * Create a historical baseline
 * preceding the selected period.
 */
const createBaseline =
  (): PersonalBehaviourBaseline => ({
    startDate: '2026-12-02',
    endDate: '2026-12-08',
    recordedDays: 7,
    periodDays: 7,
    averageDailyUsageMs:
      20 * MINUTE,
    averageDailySessions: 10,
    averageFragmentationIndex: 50,
    averageDailyRapidReturns: 4,
    averageDailyAppSwitches: 6,
    averageLongestContinuousUsageMs:
      15 * MINUTE,
    hasSufficientData: true,
  });

/**
 * Execute the real calculation
 * pipeline with deterministic time.
 */
const analyse = (
  dataset = createDataset(),
  baseline:
    PersonalBehaviourBaseline | null =
      createBaseline(),
) => {
  return calculateBehaviourIntelligence(
    dataset,
    baseline,
    REFERENCE_TIMESTAMP,
  );
};

describe(
  'Central Behaviour Intelligence Service',
  () => {
    beforeEach(() => {
      jest.clearAllMocks();
      mockGetDataset.mockReset();
      mockGetBaseline.mockReset();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    /**
     * Unified result structure.
     */

    test('01 - Returns every required intelligence result field', () => {
      const result = analyse();

      expect(
        Object.keys(result).sort(),
      ).toEqual(
        [
          'query',
          'generatedAt',
          'summary',
          'dataQuality',
          'fragmentation',
          'rapidReopening',
          'appSwitching',
          'continuousUsage',
          'dailyMetrics',
          'personalBaseline',
          'comparisons',
          'insights',
        ].sort(),
      );
    });

    test('02 - Preserves the requested analysis scope and date range', () => {
      const dataset =
        createDataset();

      const result =
        analyse(dataset);

      expect(result.query).toEqual(
        dataset.query,
      );

      expect(result.query).not.toBe(
        dataset.query,
      );
    });

    test('03 - Uses the supplied reference timestamp and rejects invalid timestamps', () => {
      const dataset =
        createDataset();

      expect(
        analyse(dataset).generatedAt,
      ).toBe(REFERENCE_TIMESTAMP);

      for (
        const timestamp of [
          -1,
          Number.NaN,
          Number.POSITIVE_INFINITY,
          Number.NEGATIVE_INFINITY,
          1e20,
        ]
      ) {
        expect(() =>
          calculateBehaviourIntelligence(
            dataset,
            createBaseline(),
            timestamp,
          ),
        ).toThrow();
      }
    });

    /**
     * Usage summary integration.
     */

    test('04 - Returns the exact usage duration and session count', () => {
      const result = analyse();

      expect(
        result.summary.totalDurationMs,
      ).toBe(24 * MINUTE);

      expect(
        result.summary.sessionCount,
      ).toBe(12);

      expect(
        result.summary.uniqueApplicationCount,
      ).toBe(3);
    });

    test('05 - Preserves calculated average and longest session duration', () => {
      const result = analyse();

      expect(
        result.summary.averageSessionDurationMs,
      ).toBe(2 * MINUTE);

      expect(
        result.summary.longestSessionDurationMs,
      ).toBe(2 * MINUTE);

      expect(
        result.summary.recordedDays,
      ).toBe(1);
    });

    test('06 - Produces the same summary as the standalone summary algorithm', () => {
      const dataset =
        createDataset();

      expect(
        analyse(dataset).summary,
      ).toEqual(
        calculateBehaviourSummary(
          dataset,
        ),
      );
    });

    /**
     * Behavioural algorithms.
     */

    test('07 - Integrates the real fragmentation algorithm', () => {
      const dataset =
        createDataset();

      const result =
        analyse(dataset);

      expect(
        result.fragmentation,
      ).toEqual(
        calculateFragmentation(
          dataset,
        ),
      );

      expect(
        result.fragmentation
          .fragmentationIndex,
      ).toBe(100);

      expect(
        result.fragmentation
          .briefSessionCount,
      ).toBe(12);

      expect(
        result.fragmentation
          .hasSufficientData,
      ).toBe(true);
    });

    test('08 - Integrates rapid reopening and repeated checking calculations', () => {
      const dataset =
        createDataset();

      const result =
        analyse(dataset);

      expect(
        result.rapidReopening,
      ).toEqual(
        calculateRapidReopening(
          dataset,
        ),
      );

      expect(
        result.rapidReopening
          .eligibleReturnCount,
      ).toBe(9);

      expect(
        result.rapidReopening
          .rapidReturnCount,
      ).toBe(9);

      expect(
        result.rapidReopening
          .rapidReturnPercentage,
      ).toBe(100);

      expect(
        result.rapidReopening
          .repeatedCheckCount,
      ).toBe(0);
    });

    test('09 - Integrates application switching and rapid transition metrics', () => {
      const dataset =
        createDataset();

      const result =
        analyse(dataset);

      expect(
        result.appSwitching,
      ).toEqual(
        calculateAppSwitching(
          dataset,
        ),
      );

      expect(
        result.appSwitching
          ?.totalSwitchCount,
      ).toBe(11);

      expect(
        result.appSwitching
          ?.rapidSwitchCount,
      ).toBe(11);

      expect(
        result.appSwitching
          ?.switchesPerUsageHour,
      ).toBe(27.5);
    });

    test('10 - Integrates continuous usage without counting short gaps as active time', () => {
      const dataset =
        createDataset();

      const result =
        analyse(dataset);

      expect(
        result.continuousUsage,
      ).toEqual(
        calculateContinuousUsage(
          dataset,
        ),
      );

      expect(
        result.continuousUsage
          .totalBlockCount,
      ).toBe(1);

      expect(
        result.continuousUsage
          .longestActiveUsageDurationMs,
      ).toBe(24 * MINUTE);

      expect(
        result.continuousUsage
          .longestBlockDurationMs,
      ).toBe(
        24 * MINUTE +
          11 * 15000,
      );

      expect(
        result.continuousUsage
          .extendedBlockCount,
      ).toBe(0);
    });

    test('11 - Generates insights from the real combined algorithm results', () => {
      const result = analyse();

      expect(
        result.insights,
      ).toEqual(
        generateBehaviourInsights(
          result,
        ),
      );

      const ids =
        result.insights.map(
          insight => insight.id,
        );

      expect(ids).toContain(
        'frequent-short-sessions',
      );

      expect(ids).toContain(
        'frequent-rapid-reopening',
      );

      expect(ids).toContain(
        'application-switching-pattern',
      );

      expect(ids).not.toContain(
        'repeated-checking-pattern',
      );
    });

    /**
     * Scope management.
     */

    test('12 - Analyses only the selected application in application scope', () => {
      const dataset =
        createDataset(
          createAppQuery(),
        );

      const result =
        analyse(dataset, null);

      expect(
        result.query.scope,
      ).toBe('application');

      expect(
        result.summary.sessionCount,
      ).toBe(4);

      expect(
        result.summary.totalDurationMs,
      ).toBe(8 * MINUTE);

      expect(
        result.summary.uniqueApplicationCount,
      ).toBe(1);
    });

    test('13 - Returns null switching metrics and suppresses switching insights in application scope', () => {
      const result =
        analyse(
          createDataset(
            createAppQuery(),
          ),
          null,
        );

      expect(
        result.appSwitching,
      ).toBeNull();

      expect(
        result.insights.some(
          insight =>
            insight.category ===
            'app-switching',
        ),
      ).toBe(false);
    });

    test('14 - Calculates application-specific continuous blocks without merging unrelated application activity', () => {
      const overall =
        analyse();

      const application =
        analyse(
          createDataset(
            createAppQuery(),
          ),
          null,
        );

      expect(
        overall.continuousUsage
          .totalBlockCount,
      ).toBe(1);

      expect(
        application.continuousUsage
          .totalBlockCount,
      ).toBe(4);

      expect(
        application.continuousUsage
          .longestActiveUsageDurationMs,
      ).toBe(2 * MINUTE);
    });

    /**
     * Personal baseline integration.
     */

    test('15 - Preserves historical baseline and calculates all six comparisons', () => {
      const dataset =
        createDataset();

      const baseline =
        createBaseline();

      const result =
        analyse(
          dataset,
          baseline,
        );

      expect(
        result.personalBaseline,
      ).toEqual(baseline);

      expect(
        result.personalBaseline,
      ).not.toBe(baseline);

      expect(
        result.comparisons,
      ).toHaveLength(6);

      expect(
        result.comparisons,
      ).toEqual(
        calculateBehaviourComparisons(
          dataset,
          baseline,
          REFERENCE_TIMESTAMP,
        ),
      );

      expect(
        result.comparisons.find(
          comparison =>
            comparison.metric ===
            'averageDailyUsageMs',
        ),
      ).toMatchObject({
        currentValue: 24 * MINUTE,
        baselineValue: 20 * MINUTE,
        absoluteChange: 4 * MINUTE,
        percentageChange: 20,
        direction: 'increased',
      });
    });

    test('16 - Handles an unavailable baseline without generating false comparison values', () => {
      const result =
        analyse(
          createDataset(),
          null,
        );

      expect(
        result.personalBaseline,
      ).toBeNull();

      expect(
        result.comparisons,
      ).toEqual([]);

      expect(
        result.insights.some(
          insight =>
            insight.id ===
            'baseline-usage-increased',
        ),
      ).toBe(false);
    });

    test('17 - Rejects a historical baseline overlapping the selected period', () => {
      const baseline = {
        ...createBaseline(),
        endDate: DATE,
      };

      expect(() =>
        analyse(
          createDataset(),
          baseline,
        ),
      ).toThrow(
        'Personal baseline must precede the selected analysis period.',
      );
    });

    /**
     * Data quality protection.
     */

    test('18 - Handles empty datasets without interpreting missing records as measured usage', () => {
      const dataset =
        createDataset(
          createQuery(),
          [],
        );

      const result =
        analyse(dataset);

      expect(
        result.summary.hasRecordedSessions,
      ).toBe(false);

      expect(
        result.summary.totalDurationMs,
      ).toBe(0);

      expect(
        result.fragmentation
          .fragmentationIndex,
      ).toBeNull();

      expect(
        result.rapidReopening
          .rapidReturnPercentage,
      ).toBeNull();

      expect(
        result.insights.map(
          insight => insight.id,
        ),
      ).toEqual([
        'no-recorded-behaviour',
      ]);
    });

    test('19 - Preserves data quality information and suppresses recommendations for overlapping records', () => {
      const records = [
        createSession(
          FACEBOOK,
          0,
          10,
        ),
        createSession(
          YOUTUBE,
          5,
          10,
        ),
      ];

      const dataset =
        createDataset(
          createQuery(),
          records,
        );

      const result =
        analyse(dataset);

      expect(
        result.dataQuality,
      ).toEqual(
        dataset.quality,
      );

      expect(
        result.dataQuality
          .hasOverlappingSessions,
      ).toBe(true);

      expect(
        result.fragmentation
          .fragmentationIndex,
      ).toBeNull();

      expect(
        result.continuousUsage
          .hasSufficientData,
      ).toBe(false);

      expect(
        result.insights.map(
          insight => insight.id,
        ),
      ).toEqual([
        'overlapping-session-data',
      ]);
    });

    test('20 - Integrates daily measurements and preserves missing calendar days', () => {
      const query: BehaviourQuery = {
        scope: 'overall',
        startDate: '2026-12-07',
        endDate: DATE,
      };

      const dataset =
        createDataset(query);

      const result =
        analyse(dataset, null);

      expect(
        result.dailyMetrics,
      ).toEqual(
        calculateDailyBehaviourMetrics(
          dataset,
        ),
      );

      expect(
        result.dailyMetrics,
      ).toHaveLength(3);

      expect(
        result.dailyMetrics.map(
          day => day.hasRecordedSessions,
        ),
      ).toEqual([
        false,
        false,
        true,
      ]);

      expect(
        result.dailyMetrics[2]
          .totalDurationMs,
      ).toBe(24 * MINUTE);
    });

    /**
     * Asynchronous retrieval.
     */

    test('21 - Retrieves current data and historical baseline once in the correct order', async () => {
      const query =
        createQuery();

      const dataset =
        createDataset(query);

      const baseline =
        createBaseline();

      const calls: string[] = [];

      jest.spyOn(
        Date,
        'now',
      ).mockReturnValue(
        REFERENCE_TIMESTAMP,
      );

      mockGetDataset.mockImplementation(
        async () => {
          calls.push('current');
          return dataset;
        },
      );

      mockGetBaseline.mockImplementation(
        async () => {
          calls.push('baseline');
          return baseline;
        },
      );

      const result =
        await getBehaviourIntelligence(
          query,
        );

      expect(
        mockGetDataset,
      ).toHaveBeenCalledTimes(1);

      expect(
        mockGetBaseline,
      ).toHaveBeenCalledTimes(1);

      expect(
        mockGetDataset,
      ).toHaveBeenCalledWith(
        query,
      );

      expect(
        mockGetBaseline,
      ).toHaveBeenCalledWith(
        query,
        REFERENCE_TIMESTAMP,
      );

      expect(calls).toEqual([
        'current',
        'baseline',
      ]);

      expect(result).toEqual(
        analyse(
          dataset,
          baseline,
        ),
      );
    });

    test('22 - Preserves application-specific scope during asynchronous retrieval', async () => {
      const query =
        createAppQuery();

      mockGetDataset.mockResolvedValue(
        createDataset(query),
      );

      mockGetBaseline.mockResolvedValue(
        createBaseline(),
      );

      jest.spyOn(
        Date,
        'now',
      ).mockReturnValue(
        REFERENCE_TIMESTAMP,
      );

      const result =
        await getBehaviourIntelligence(
          query,
        );

      expect(
        mockGetDataset,
      ).toHaveBeenCalledWith(
        query,
      );

      expect(
        mockGetBaseline,
      ).toHaveBeenCalledWith(
        query,
        REFERENCE_TIMESTAMP,
      );

      expect(
        result.query,
      ).toEqual(query);

      expect(
        result.appSwitching,
      ).toBeNull();

      expect(
        result.summary
          .uniqueApplicationCount,
      ).toBe(1);
    });

    test('23 - Propagates current and historical retrieval errors instead of returning misleading empty results', async () => {
      const query =
        createQuery();

      const currentError =
        new Error(
          'Current data retrieval failed.',
        );

      mockGetDataset.mockRejectedValueOnce(
        currentError,
      );

      await expect(
        getBehaviourIntelligence(
          query,
        ),
      ).rejects.toBe(
        currentError,
      );

      expect(
        mockGetBaseline,
      ).not.toHaveBeenCalled();

      mockGetDataset.mockResolvedValue(
        createDataset(query),
      );

      const baselineError =
        new Error(
          'Historical data retrieval failed.',
        );

      mockGetBaseline.mockRejectedValueOnce(
        baselineError,
      );

      await expect(
        getBehaviourIntelligence(
          query,
        ),
      ).rejects.toBe(
        baselineError,
      );
    });

    /**
     * Determinism and immutability.
     */

    test('24 - Produces identical results for identical inputs and reference timestamps', () => {
      const dataset =
        createDataset();

      const baseline =
        createBaseline();

      const first =
        analyse(
          dataset,
          baseline,
        );

      const second =
        analyse(
          dataset,
          baseline,
        );

      expect(first).toEqual(
        second,
      );

      expect(first).not.toBe(
        second,
      );
    });

    test('25 - Does not mutate the dataset, historical baseline or original records', () => {
      const records =
        createRecords();

      const originalRecords =
        JSON.parse(
          JSON.stringify(records),
        );

      const dataset =
        createDataset(
          createQuery(),
          records,
        );

      const baseline =
        createBaseline();

      const originalDataset =
        JSON.parse(
          JSON.stringify(dataset),
        );

      const originalBaseline =
        JSON.parse(
          JSON.stringify(baseline),
        );

      const result =
        analyse(
          dataset,
          baseline,
        );

      expect(dataset).toEqual(
        originalDataset,
      );

      expect(baseline).toEqual(
        originalBaseline,
      );

      expect(records).toEqual(
        originalRecords,
      );

      expect(
        result.dataQuality,
      ).not.toBe(
        dataset.quality,
      );
    });
  },
);
