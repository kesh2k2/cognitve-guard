
import {
  calculateRapidReopening,
} from '../../src/services/behaviour/rapidReopeningService';

import {
  prepareBehaviourDataset,
} from '../../src/services/behaviour/behaviourDataService';

import type {
  BehaviourQuery,
} from '../../src/services/behaviour/behaviourTypes';

import type {
  AppUsageSession,
} from '../../src/services/usage/usageSessionService';

/**
 * CognitiveGuard
 *
 * Rapid Reopening and Repeated Checking
 * Intelligence Automated Tests.
 *
 * All tests use synthetic session records.
 * No real user data or native database
 * access is required.
 */

jest.mock(
  '../../src/services/usage/usageSessionService',
  () => ({
    getAppSessions: jest.fn(),
    getUsageSessions: jest.fn(),
  }),
);

const MINUTE_MS = 60 * 1000;

const FACEBOOK = 'com.facebook.katana';

const YOUTUBE = 'com.google.android.youtube';

const WHATSAPP = 'com.whatsapp';

const DATE = '2026-12-10';

const QUERY: BehaviourQuery = {
  scope: 'overall',
  startDate: DATE,
  endDate: DATE,
};

/**
 * Create a synthetic application session.
 */
const createSession = (
  packageName: string,
  startTimestamp: number,
  durationMs: number,
): AppUsageSession => {
  const date = new Date(startTimestamp);

  const year = date.getFullYear();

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
 * Create a session using a readable
 * local date and time.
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
 * Generate same-app sessions with
 * explicitly defined return gaps.
 *
 * Gaps are expressed in milliseconds.
 */
const createReturnSequence = (
  gapsMs: readonly number[],
  durationMs: number = 2 * MINUTE_MS,
  packageName: string = FACEBOOK,
): AppUsageSession[] => {
  const firstSession = createSession(
    packageName,
    new Date(
      `${DATE}T08:00:00`,
    ).getTime(),
    durationMs,
  );

  const records: AppUsageSession[] = [
    firstSession,
  ];

  let previousSession = firstSession;

  for (const gapMs of gapsMs) {
    const currentSession =
      createSession(
        packageName,

        previousSession.endTimestamp +
          gapMs,

        durationMs,
      );

    records.push(currentSession);

    previousSession = currentSession;
  }

  return records;
};

/**
 * Normalize records and calculate
 * rapid reopening metrics.
 */
const analyse = (
  records: AppUsageSession[],
  query: BehaviourQuery = QUERY,
) => {
  const dataset =
    prepareBehaviourDataset(
      records,
      query,
    );

  return calculateRapidReopening(
    dataset,
  );
};

describe(
  'Rapid Reopening and Repeated Checking Service',
  () => {
    /**
     * Basic return detection.
     */

    test('01 - Handles an empty dataset', () => {
      const result = analyse([]);

      expect(result).toEqual({
        eligibleReturnCount: 0,

        rapidReturnCount: 0,

        repeatedCheckCount: 0,

        rapidReturnPercentage: null,

        averageReturnGapMs: null,

        shortestReturnGapMs: null,

        events: [],

        hasSufficientData: false,
      });
    });

    test('02 - Does not count the first session as a return', () => {
      const result = analyse(
        createReturnSequence([]),
      );

      expect(
        result.eligibleReturnCount,
      ).toBe(0);

      expect(
        result.rapidReturnCount,
      ).toBe(0);

      expect(
        result.events,
      ).toHaveLength(0);
    });

    test('03 - Detects a return to the same application', () => {
      const result = analyse(
        createReturnSequence([
          3 * MINUTE_MS,
        ]),
      );

      expect(
        result.eligibleReturnCount,
      ).toBe(1);

      expect(
        result.rapidReturnCount,
      ).toBe(1);

      expect(
        result.events[0].packageName,
      ).toBe(FACEBOOK);

      expect(
        result.events[0].gapMs,
      ).toBe(3 * MINUTE_MS);
    });

    test('04 - Detects same-app returns across intervening applications', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          5,
        ),

        sessionAt(
          WHATSAPP,
          `${DATE}T10:06:00`,
          1,
        ),

        sessionAt(
          FACEBOOK,
          `${DATE}T10:08:00`,
          2,
        ),
      ];

      const result = analyse(records);

      expect(
        result.eligibleReturnCount,
      ).toBe(1);

      expect(
        result.rapidReturnCount,
      ).toBe(1);

      expect(
        result.repeatedCheckCount,
      ).toBe(0);

      expect(
        result.events[0].gapMs,
      ).toBe(3 * MINUTE_MS);
    });

    /**
     * Rapid return threshold boundaries.
     */

    test('05 - Classifies a return below five minutes as rapid', () => {
      const result = analyse(
        createReturnSequence([
          5 * MINUTE_MS - 1,
        ]),
      );

      expect(
        result.events[0].isRapidReturn,
      ).toBe(true);
    });

    test('06 - Includes exactly five minutes as a rapid return', () => {
      const result = analyse(
        createReturnSequence([
          5 * MINUTE_MS,
        ]),
      );

      expect(
        result.rapidReturnCount,
      ).toBe(1);

      expect(
        result.events[0].isRapidReturn,
      ).toBe(true);
    });

    test('07 - Classifies a gap above five minutes as a normal return', () => {
      const result = analyse(
        createReturnSequence([
          5 * MINUTE_MS + 1,
        ]),
      );

      expect(
        result.eligibleReturnCount,
      ).toBe(1);

      expect(
        result.rapidReturnCount,
      ).toBe(0);

      expect(
        result.events[0].isRapidReturn,
      ).toBe(false);
    });

    /**
     * Repeated checking conditions.
     */

    test('08 - Detects a short visit after a one-minute return gap', () => {
      const result = analyse(
        createReturnSequence([
          MINUTE_MS,
        ]),
      );

      expect(
        result.repeatedCheckCount,
      ).toBe(1);

      expect(
        result.events[0].isRepeatedCheck,
      ).toBe(true);

      expect(
        result.events[0].isRapidReturn,
      ).toBe(true);
    });

    test('09 - Includes exact repeated checking threshold boundaries', () => {
      const result = analyse(
        createReturnSequence(
          [2 * MINUTE_MS],
          5 * MINUTE_MS,
        ),
      );

      expect(
        result.repeatedCheckCount,
      ).toBe(1);

      expect(
        result.rapidReturnCount,
      ).toBe(1);
    });

    test('10 - Excludes gaps above two minutes from repeated checking', () => {
      const result = analyse(
        createReturnSequence([
          2 * MINUTE_MS + 1,
        ]),
      );

      expect(
        result.rapidReturnCount,
      ).toBe(1);

      expect(
        result.repeatedCheckCount,
      ).toBe(0);
    });

    test('11 - Excludes long return visits from repeated checking', () => {
      const result = analyse(
        createReturnSequence(
          [MINUTE_MS],
          5 * MINUTE_MS + 1,
        ),
      );

      expect(
        result.rapidReturnCount,
      ).toBe(1);

      expect(
        result.repeatedCheckCount,
      ).toBe(0);
    });

    /**
     * Mathematical calculations.
     */

    test('12 - Calculates sixty percent rapid returns', () => {
      const result = analyse(
        createReturnSequence(
          [1, 4, 20, 2, 8].map(
            gap => gap * MINUTE_MS,
          ),
        ),
      );

      expect(
        result.eligibleReturnCount,
      ).toBe(5);

      expect(
        result.rapidReturnCount,
      ).toBe(3);

      expect(
        result.repeatedCheckCount,
      ).toBe(2);

      expect(
        result.rapidReturnPercentage,
      ).toBe(60);

      expect(
        result.hasSufficientData,
      ).toBe(true);
    });

    test('13 - Calculates one hundred percent and zero percent correctly', () => {
      const allRapid = analyse(
        createReturnSequence(
          Array(5).fill(MINUTE_MS),
        ),
      );

      const noRapid = analyse(
        createReturnSequence(
          Array(5).fill(
            10 * MINUTE_MS,
          ),
        ),
      );

      expect(
        allRapid.rapidReturnPercentage,
      ).toBe(100);

      expect(
        noRapid.rapidReturnPercentage,
      ).toBe(0);

      expect(
        noRapid.hasSufficientData,
      ).toBe(true);
    });

    test('14 - Rounds rapid return percentage to one decimal place', () => {
      const result = analyse(
        createReturnSequence(
          [1, 2, 10, 10, 10, 10].map(
            gap => gap * MINUTE_MS,
          ),
        ),
      );

      // 2 / 6 * 100 = 33.333...

      expect(
        result.rapidReturnPercentage,
      ).toBe(33.3);
    });

    test('15 - Calculates average and shortest return gaps', () => {
      const result = analyse(
        createReturnSequence(
          [1, 4, 20, 2, 8].map(
            gap => gap * MINUTE_MS,
          ),
        ),
      );

      // Total gap = 35 minutes.
      // Average = 35 / 5 = 7 minutes.
      // Shortest gap = 1 minute.

      expect(
        result.averageReturnGapMs,
      ).toBe(7 * MINUTE_MS);

      expect(
        result.shortestReturnGapMs,
      ).toBe(MINUTE_MS);
    });

    /**
     * Minimum sample validation.
     */

    test('16 - Withholds percentage below five eligible returns', () => {
      const result = analyse(
        createReturnSequence(
          Array(4).fill(MINUTE_MS),
        ),
      );

      expect(
        result.eligibleReturnCount,
      ).toBe(4);

      expect(
        result.hasSufficientData,
      ).toBe(false);

      expect(
        result.rapidReturnPercentage,
      ).toBeNull();

      expect(
        result.rapidReturnCount,
      ).toBe(4);

      expect(
        result.averageReturnGapMs,
      ).toBe(MINUTE_MS);
    });

    test('17 - Accepts exactly five eligible returns', () => {
      const result = analyse(
        createReturnSequence(
          Array(5).fill(MINUTE_MS),
        ),
      );

      expect(
        result.eligibleReturnCount,
      ).toBe(5);

      expect(
        result.hasSufficientData,
      ).toBe(true);

      expect(
        result.rapidReturnPercentage,
      ).toBe(100);
    });

    /**
     * Invalid gaps and overlapping records.
     */

    test('18 - Excludes zero-gap adjacent sessions', () => {
      const result = analyse(
        createReturnSequence([0]),
      );

      expect(
        result.eligibleReturnCount,
      ).toBe(0);

      expect(
        result.rapidReturnCount,
      ).toBe(0);

      expect(
        result.averageReturnGapMs,
      ).toBeNull();
    });

    test('19 - Excludes negative-gap overlapping sessions', () => {
      const records = createReturnSequence([
        -MINUTE_MS,
      ]);

      const dataset =
        prepareBehaviourDataset(
          records,
          QUERY,
        );

      const result =
        calculateRapidReopening(dataset);

      expect(
        dataset.quality
          .hasOverlappingSessions,
      ).toBe(true);

      expect(
        result.eligibleReturnCount,
      ).toBe(0);

      expect(
        result.rapidReturnCount,
      ).toBe(0);

      expect(
        result.rapidReturnPercentage,
      ).toBeNull();
    });

    test('20 - Withholds aggregate metrics when overlaps exist', () => {
      const records =
        createReturnSequence(
          Array(5).fill(MINUTE_MS),
        );

      const overlappingSession =
        createSession(
          YOUTUBE,

          records[0].startTimestamp +
            MINUTE_MS,

          2 * MINUTE_MS,
        );

      const result = analyse([
        ...records,
        overlappingSession,
      ]);

      expect(
        result.eligibleReturnCount,
      ).toBe(5);

      expect(
        result.rapidReturnCount,
      ).toBe(5);

      expect(
        result.hasSufficientData,
      ).toBe(false);

      expect(
        result.rapidReturnPercentage,
      ).toBeNull();

      expect(
        result.averageReturnGapMs,
      ).toBeNull();

      expect(
        result.shortestReturnGapMs,
      ).toBeNull();

      /**
       * Verify that nested overlapping
       * records do not create a false
       * positive return gap.
       */

      const nestedResult = analyse([
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          10,
        ),

        sessionAt(
          FACEBOOK,
          `${DATE}T10:02:00`,
          2,
        ),

        sessionAt(
          FACEBOOK,
          `${DATE}T10:06:00`,
          2,
        ),

        sessionAt(
          FACEBOOK,
          `${DATE}T10:11:00`,
          2,
        ),
      ]);

      expect(
        nestedResult.eligibleReturnCount,
      ).toBe(1);

      expect(
        nestedResult.events[0].gapMs,
      ).toBe(MINUTE_MS);

      expect(
        nestedResult.rapidReturnPercentage,
      ).toBeNull();
    });

    /**
     * Date boundary handling.
     */

    test('21 - Excludes returns from a start-clipped previous session', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          '2026-12-09T23:58:00',
          4,
        ),

        sessionAt(
          FACEBOOK,
          `${DATE}T00:03:00`,
          2,
        ),

        sessionAt(
          FACEBOOK,
          `${DATE}T00:06:00`,
          2,
        ),
      ];

      const dataset =
        prepareBehaviourDataset(
          records,
          QUERY,
        );

      const result =
        calculateRapidReopening(dataset);

      expect(
        dataset.quality.clippedSessionCount,
      ).toBe(1);

      expect(
        result.eligibleReturnCount,
      ).toBe(1);

      expect(
        result.rapidReturnCount,
      ).toBe(1);

      expect(
        result.events[0]
          .currentStartTimestamp,
      ).toBe(
        records[2].startTimestamp,
      );
    });

    test('22 - Excludes returns to an end-clipped session', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          `${DATE}T23:54:00`,
          2,
        ),

        sessionAt(
          FACEBOOK,
          `${DATE}T23:58:00`,
          4,
        ),
      ];

      const dataset =
        prepareBehaviourDataset(
          records,
          QUERY,
        );

      const result =
        calculateRapidReopening(dataset);

      expect(
        dataset.quality.clippedSessionCount,
      ).toBe(1);

      expect(
        result.eligibleReturnCount,
      ).toBe(0);

      expect(
        result.repeatedCheckCount,
      ).toBe(0);
    });

    test('23 - Detects returns across midnight within the selected range', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          '2026-12-09T23:55:00',
          4,
        ),

        sessionAt(
          FACEBOOK,
          '2026-12-10T00:01:00',
          2,
        ),
      ];

      const result = analyse(
        records,
        {
          scope: 'overall',

          startDate: '2026-12-09',

          endDate: '2026-12-10',
        },
      );

      expect(
        result.eligibleReturnCount,
      ).toBe(1);

      expect(
        result.rapidReturnCount,
      ).toBe(1);

      expect(
        result.repeatedCheckCount,
      ).toBe(1);

      expect(
        result.events[0].gapMs,
      ).toBe(2 * MINUTE_MS);
    });

    /**
     * Application-specific analysis.
     */

    test('24 - Analyses applications independently and respects application scope', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          2,
        ),

        sessionAt(
          YOUTUBE,
          `${DATE}T10:03:00`,
          2,
        ),

        sessionAt(
          FACEBOOK,
          `${DATE}T10:06:00`,
          2,
        ),

        sessionAt(
          YOUTUBE,
          `${DATE}T10:09:00`,
          2,
        ),
      ];

      const overallResult =
        analyse(records);

      expect(
        overallResult.eligibleReturnCount,
      ).toBe(2);

      expect(
        overallResult.rapidReturnCount,
      ).toBe(2);

      const facebookResult = analyse(
        records,
        {
          scope: 'application',

          packageName: FACEBOOK,

          startDate: DATE,

          endDate: DATE,
        },
      );

      expect(
        facebookResult.eligibleReturnCount,
      ).toBe(1);

      expect(
        facebookResult.events[0].packageName,
      ).toBe(FACEBOOK);

      expect(
        facebookResult.events[0].gapMs,
      ).toBe(4 * MINUTE_MS);
    });

    /**
     * Data immutability and ordering.
     */

    test('25 - Produces deterministic results without mutating the dataset', () => {
      const records =
        createReturnSequence(
          [1, 2, 3, 10, 20].map(
            gap => gap * MINUTE_MS,
          ),
        );

      const dataset =
        prepareBehaviourDataset(
          records,
          QUERY,
        );

      const original =
        JSON.parse(
          JSON.stringify(dataset),
        );

      const firstResult =
        calculateRapidReopening(dataset);

      const secondResult =
        calculateRapidReopening(dataset);

      expect(dataset).toEqual(original);

      expect(firstResult).toEqual(
        secondResult,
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
        calculateRapidReopening(
          reversedDataset,
        ),
      ).toEqual(firstResult);

      expect(
        reversedDataset,
      ).toEqual(reversedOriginal);
    });
  },
);
