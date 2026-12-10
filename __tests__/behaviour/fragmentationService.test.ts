
import {
  classifyFragmentationSession,
  calculateFragmentation,
} from '../../src/services/behaviour/fragmentationService';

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
 * Fragmentation Intelligence Automated Tests
 *
 * All tests use synthetic session records.
 * No actual user data or native Android
 * database access is required.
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

const DATE = '2026-12-10';

const QUERY: BehaviourQuery = {
  scope: 'overall',
  startDate: DATE,
  endDate: DATE,
};

/**
 * Create synthetic session records.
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
 * Generate sequential, non-overlapping
 * sessions separated by one-minute gaps.
 *
 * Input durations are expressed in minutes.
 */
const createSessions = (
  durations: readonly number[],
  packageName: string = FACEBOOK,
): AppUsageSession[] => {
  let cursor = new Date(
    `${DATE}T08:00:00`,
  ).getTime();

  return durations.map(duration => {
    const session = createSession(
      packageName,
      cursor,
      duration * MINUTE_MS,
    );

    cursor =
      session.endTimestamp +
      MINUTE_MS;

    return session;
  });
};

/**
 * Prepare a normalized dataset and
 * calculate fragmentation metrics.
 */
const analyseSessions = (
  durations: readonly number[],
) => {
  const records =
    createSessions(durations);

  const dataset =
    prepareBehaviourDataset(
      records,
      QUERY,
    );

  return calculateFragmentation(
    dataset,
  );
};

describe('Fragmentation Intelligence Service', () => {
  /**
   * Session classification tests.
   */

  test('01 - Classifies a two-minute session as brief', () => {
    expect(
      classifyFragmentationSession(
        2 * MINUTE_MS,
      ),
    ).toBe('brief');
  });

  test('02 - Includes exactly five minutes in brief sessions', () => {
    expect(
      classifyFragmentationSession(
        5 * MINUTE_MS,
      ),
    ).toBe('brief');
  });

  test('03 - Classifies sessions above five minutes as regular', () => {
    expect(
      classifyFragmentationSession(
        5 * MINUTE_MS + 1,
      ),
    ).toBe('regular');
  });

  test('04 - Classifies sessions below fifteen minutes as regular', () => {
    expect(
      classifyFragmentationSession(
        15 * MINUTE_MS - 1,
      ),
    ).toBe('regular');
  });

  test('05 - Classifies exactly fifteen minutes as extended', () => {
    expect(
      classifyFragmentationSession(
        15 * MINUTE_MS,
      ),
    ).toBe('extended');
  });

  test('06 - Classifies sessions below thirty minutes as extended', () => {
    expect(
      classifyFragmentationSession(
        30 * MINUTE_MS - 1,
      ),
    ).toBe('extended');
  });

  test('07 - Classifies thirty minutes or more as long', () => {
    expect(
      classifyFragmentationSession(
        30 * MINUTE_MS,
      ),
    ).toBe('long');

    expect(
      classifyFragmentationSession(
        60 * MINUTE_MS,
      ),
    ).toBe('long');
  });

  /**
   * Invalid duration validation.
   */

  test('08 - Rejects invalid session durations', () => {
    const invalidDurations = [
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];

    for (
      const duration of invalidDurations
    ) {
      expect(() =>
        classifyFragmentationSession(
          duration,
        ),
      ).toThrow(
        'Invalid session duration.',
      );
    }
  });

  /**
   * Fragmentation Index calculations.
   */

  test('09 - Calculates sixty percent fragmentation', () => {
    const result = analyseSessions([
      2, 2, 2, 2, 2, 2,
      10, 10, 10, 10,
    ]);

    expect(
      result.eligibleSessionCount,
    ).toBe(10);

    expect(
      result.briefSessionCount,
    ).toBe(6);

    expect(
      result.regularSessionCount,
    ).toBe(4);

    expect(
      result.fragmentationIndex,
    ).toBe(60);

    expect(
      result.briefSessionPercentage,
    ).toBe(60);
  });

  test('10 - Returns one hundred percent for all brief sessions', () => {
    const result = analyseSessions(
      Array(10).fill(2),
    );

    expect(
      result.fragmentationIndex,
    ).toBe(100);

    expect(
      result.briefSessionCount,
    ).toBe(10);
  });

  test('11 - Returns zero percent when no sessions are brief', () => {
    const result = analyseSessions(
      Array(10).fill(10),
    );

    expect(
      result.fragmentationIndex,
    ).toBe(0);

    expect(
      result.hasSufficientData,
    ).toBe(true);
  });

  test('12 - Calculates distribution and rounds fragmentation correctly', () => {
    const result = analyseSessions([
      1, 2, 3, 4,
      6, 10, 14,
      15, 20,
      30, 40, 50,
    ]);

    expect(
      result.eligibleSessionCount,
    ).toBe(12);

    expect(
      result.briefSessionCount,
    ).toBe(4);

    expect(
      result.regularSessionCount,
    ).toBe(3);

    expect(
      result.extendedSessionCount,
    ).toBe(2);

    expect(
      result.longSessionCount,
    ).toBe(3);

    expect(
      result.fragmentationIndex,
    ).toBe(33.3);
  });

  /**
   * Usage frequency calculations.
   */

  test('13 - Calculates sessions per usage hour', () => {
    const result = analyseSessions(
      Array(12).fill(10),
    );

    // 12 sessions / 2 usage hours = 6.

    expect(
      result.sessionsPerUsageHour,
    ).toBe(6);
  });

  test('14 - Rounds sessions per usage hour to one decimal place', () => {
    const result = analyseSessions([
      2, 2, 2, 2, 2, 2,
      10, 10, 10, 10,
    ]);

    // Total duration = 52 minutes.
    // 10 / (52 / 60) = 11.53846...

    expect(
      result.sessionsPerUsageHour,
    ).toBe(11.5);
  });

  /**
   * Average and median calculations.
   */

  test('15 - Calculates average session duration', () => {
    const result = analyseSessions([
      2, 2, 2, 2, 2, 2,
      10, 10, 10, 10,
    ]);

    // 52 minutes / 10 = 5.2 minutes.

    expect(
      result.averageSessionDurationMs,
    ).toBe(5.2 * MINUTE_MS);
  });

  test('16 - Calculates median for an odd number of sessions', () => {
    const result = analyseSessions([
      60, 1, 4, 2, 3,
    ]);

    // Sorted: 1, 2, 3, 4, 60.
    // Median = 3 minutes.

    expect(
      result.medianSessionDurationMs,
    ).toBe(3 * MINUTE_MS);

    expect(
      result.averageSessionDurationMs,
    ).toBe(14 * MINUTE_MS);
  });

  test('17 - Calculates median for an even number of sessions', () => {
    const result = analyseSessions([
      8, 2, 6, 4,
    ]);

    // Sorted: 2, 4, 6, 8.
    // Median = (4 + 6) / 2 = 5.

    expect(
      result.medianSessionDurationMs,
    ).toBe(5 * MINUTE_MS);
  });

  /**
   * Minimum sample validation.
   */

  test('18 - Withholds the index below ten eligible sessions', () => {
    const result = analyseSessions(
      Array(9).fill(2),
    );

    expect(
      result.eligibleSessionCount,
    ).toBe(9);

    expect(
      result.hasSufficientData,
    ).toBe(false);

    expect(
      result.fragmentationIndex,
    ).toBeNull();

    // Descriptive metrics remain available.

    expect(
      result.briefSessionPercentage,
    ).toBe(100);

    expect(
      result.sessionsPerUsageHour,
    ).toBe(30);
  });

  test('19 - Accepts exactly ten eligible sessions', () => {
    const result = analyseSessions(
      Array(10).fill(2),
    );

    expect(
      result.hasSufficientData,
    ).toBe(true);

    expect(
      result.fragmentationIndex,
    ).toBe(100);
  });

  /**
   * Boundary-clipped session handling.
   */

  test('20 - Excludes boundary-clipped sessions from fragmentation metrics', () => {
    const clippedSession = createSession(
      FACEBOOK,
      new Date(
        '2026-12-09T23:58:00',
      ).getTime(),
      4 * MINUTE_MS,
    );

    const records = [
      clippedSession,
      ...createSessions(
        Array(10).fill(10),
      ),
    ];

    const dataset =
      prepareBehaviourDataset(
        records,
        QUERY,
      );

    const result =
      calculateFragmentation(dataset);

    expect(
      dataset.sessions,
    ).toHaveLength(11);

    expect(
      dataset.quality.clippedSessionCount,
    ).toBe(1);

    expect(
      result.eligibleSessionCount,
    ).toBe(10);

    expect(
      result.briefSessionCount,
    ).toBe(0);

    expect(
      result.fragmentationIndex,
    ).toBe(0);

    expect(
      result.averageSessionDurationMs,
    ).toBe(10 * MINUTE_MS);
  });

  test('21 - Applies minimum sample validation after excluding clipped sessions', () => {
    const clippedSession = createSession(
      FACEBOOK,
      new Date(
        '2026-12-10T23:58:00',
      ).getTime(),
      4 * MINUTE_MS,
    );

    const records = [
      ...createSessions(
        Array(9).fill(2),
      ),
      clippedSession,
    ];

    const dataset =
      prepareBehaviourDataset(
        records,
        QUERY,
      );

    const result =
      calculateFragmentation(dataset);

    expect(
      dataset.sessions,
    ).toHaveLength(10);

    expect(
      result.eligibleSessionCount,
    ).toBe(9);

    expect(
      result.hasSufficientData,
    ).toBe(false);

    expect(
      result.fragmentationIndex,
    ).toBeNull();
  });

  /**
   * Overlapping session handling.
   */

  test('22 - Withholds unreliable metrics when overlapping records exist', () => {
    const records = createSessions(
      Array(10).fill(2),
    );

    const overlappingSession =
      createSession(
        YOUTUBE,
        records[0].startTimestamp +
          MINUTE_MS,
        2 * MINUTE_MS,
      );

    const dataset =
      prepareBehaviourDataset(
        [
          ...records,
          overlappingSession,
        ],
        QUERY,
      );

    const result =
      calculateFragmentation(dataset);

    expect(
      dataset.quality
        .hasOverlappingSessions,
    ).toBe(true);

    expect(
      result.eligibleSessionCount,
    ).toBe(11);

    expect(
      result.hasSufficientData,
    ).toBe(false);

    expect(
      result.fragmentationIndex,
    ).toBeNull();

    expect(
      result.sessionsPerUsageHour,
    ).toBeNull();

    expect(
      result.briefSessionCount,
    ).toBe(11);
  });

  /**
   * Empty dataset handling.
   */

  test('23 - Handles empty datasets without invalid calculations', () => {
    const result = analyseSessions([]);

    expect(result).toEqual({
      eligibleSessionCount: 0,

      briefSessionCount: 0,

      regularSessionCount: 0,

      extendedSessionCount: 0,

      longSessionCount: 0,

      briefSessionPercentage: 0,

      fragmentationIndex: null,

      sessionsPerUsageHour: null,

      averageSessionDurationMs: 0,

      medianSessionDurationMs: 0,

      hasSufficientData: false,
    });
  });

  /**
   * Application-specific analysis.
   */

  test('24 - Calculates metrics for the selected application only', () => {
    const facebookRecords =
      createSessions(
        Array(10).fill(2),
        FACEBOOK,
      );

    const youtubeRecords =
      createSessions(
        Array(10).fill(10),
        YOUTUBE,
      );

    const dataset =
      prepareBehaviourDataset(
        [
          ...facebookRecords,
          ...youtubeRecords,
        ],
        {
          scope: 'application',

          packageName: FACEBOOK,

          startDate: DATE,

          endDate: DATE,
        },
      );

    const result =
      calculateFragmentation(dataset);

    expect(
      result.eligibleSessionCount,
    ).toBe(10);

    expect(
      result.briefSessionCount,
    ).toBe(10);

    expect(
      result.fragmentationIndex,
    ).toBe(100);

    expect(
      result.hasSufficientData,
    ).toBe(true);
  });

  /**
   * Data immutability.
   */

  test('25 - Does not mutate the normalized dataset', () => {
    const records = createSessions([
      10, 2, 30, 5, 15,
      4, 8, 3, 20, 6,
    ]);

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
      calculateFragmentation(dataset);

    const secondResult =
      calculateFragmentation(dataset);

    expect(dataset).toEqual(original);

    expect(firstResult).toEqual(
      secondResult,
    );
  });
});
