
import {
  calculateAppSwitching,
} from '../../src/services/behaviour/appSwitchingService';

import {
  prepareBehaviourDataset,
} from '../../src/services/behaviour/behaviourDataService';

import type {
  BehaviourQuery,
  AppSwitchingMetrics,
} from '../../src/services/behaviour/behaviourTypes';

import type {
  AppUsageSession,
} from '../../src/services/usage/usageSessionService';

/**
 * CognitiveGuard
 *
 * Application Switching Intelligence
 * Automated Tests.
 *
 * Synthetic records are used.
 * No native database access or
 * actual user data is required.
 */

jest.mock(
  '../../src/services/usage/usageSessionService',
  () => ({
    getAppSessions: jest.fn(),
    getUsageSessions: jest.fn(),
  }),
);

const SECOND_MS = 1000;

const MINUTE_MS = 60 * SECOND_MS;

const FACEBOOK = 'com.facebook.katana';

const WHATSAPP = 'com.whatsapp';

const YOUTUBE = 'com.google.android.youtube';

const DATE = '2026-12-10';

const QUERY: BehaviourQuery = {
  scope: 'overall',
  startDate: DATE,
  endDate: DATE,
};

/**
 * Create a synthetic session.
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
 * Create a session at a readable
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
 * Generate sequential sessions.
 *
 * gapBeforeMs represents the gap
 * after the previous session.
 */
type SessionInput = {
  packageName: string;
  durationMinutes: number;
  gapBeforeMs?: number;
};

const createSequence = (
  inputs: readonly SessionInput[],
): AppUsageSession[] => {
  let cursor = new Date(
    `${DATE}T08:00:00`,
  ).getTime();

  return inputs.map(input => {
    cursor += input.gapBeforeMs ?? 0;

    const session = createSession(
      input.packageName,
      cursor,
      input.durationMinutes *
        MINUTE_MS,
    );

    cursor = session.endTimestamp;

    return session;
  });
};

/**
 * Generate alternating application
 * sessions with a fixed gap.
 */
const createAlternatingSessions = (
  count: number,
  durationMinutes: number = 10,
  gapMs: number = 10 * SECOND_MS,
): AppUsageSession[] => {
  return createSequence(
    Array.from(
      {length: count},
      (_, index) => ({
        packageName:
          index % 2 === 0
            ? FACEBOOK
            : WHATSAPP,

        durationMinutes,

        gapBeforeMs:
          index === 0 ? 0 : gapMs,
      }),
    ),
  );
};

/**
 * Normalize and analyse overall data.
 */
const analyse = (
  records: AppUsageSession[],
  query: BehaviourQuery = QUERY,
): AppSwitchingMetrics => {
  const dataset =
    prepareBehaviourDataset(
      records,
      query,
    );

  const result =
    calculateAppSwitching(dataset);

  if (result === null) {
    throw new Error(
      'Expected overall switching metrics.',
    );
  }

  return result;
};

/**
 * Create a two-session transition
 * between different applications.
 */
const analyseGap = (
  gapMs: number,
): AppSwitchingMetrics => {
  return analyse(
    createAlternatingSessions(
      2,
      5,
      gapMs,
    ),
  );
};

describe(
  'Application Switching Intelligence Service',
  () => {
    /**
     * Basic detection and scope.
     */

    test('01 - Handles an empty dataset', () => {
      const result = analyse([]);

      expect(result).toEqual({
        eligibleTransitionCount: 0,

        totalSwitchCount: 0,

        rapidSwitchCount: 0,

        uniqueApplicationCount: 0,

        switchesPerUsageHour: null,

        averageSwitchGapMs: null,

        mostFrequentSwitchPair: null,

        switchPairs: [],

        events: [],

        hasSufficientData: false,
      });
    });

    test('02 - Returns null for application-specific analysis', () => {
      const records =
        createAlternatingSessions(6);

      const dataset =
        prepareBehaviourDataset(
          records,
          {
            scope: 'application',

            packageName: FACEBOOK,

            startDate: DATE,

            endDate: DATE,
          },
        );

      expect(
        calculateAppSwitching(dataset),
      ).toBeNull();
    });

    test('03 - Does not count the first session as a switch', () => {
      const result = analyse(
        createAlternatingSessions(1),
      );

      expect(
        result.eligibleTransitionCount,
      ).toBe(0);

      expect(
        result.totalSwitchCount,
      ).toBe(0);

      expect(
        result.uniqueApplicationCount,
      ).toBe(1);

      expect(
        result.events,
      ).toHaveLength(0);
    });

    test('04 - Detects a transition between different applications', () => {
      const records =
        createAlternatingSessions(2);

      const dataset =
        prepareBehaviourDataset(
          records,
          QUERY,
        );

      const result =
        calculateAppSwitching(dataset);

      expect(
        result?.totalSwitchCount,
      ).toBe(1);

      expect(
        result?.eligibleTransitionCount,
      ).toBe(1);

      expect(
        result?.events[0],
      ).toEqual({
        fromPackageName: FACEBOOK,

        toPackageName: WHATSAPP,

        fromSessionId:
          dataset.sessions[0].id,

        toSessionId:
          dataset.sessions[1].id,

        timestamp:
          records[1].startTimestamp,

        gapMs: 10 * SECOND_MS,

        isRapidSwitch: true,
      });
    });

    test('05 - Counts same-app transitions without counting them as switches', () => {
      const records = createSequence([
        {
          packageName: FACEBOOK,
          durationMinutes: 5,
        },

        {
          packageName: FACEBOOK,
          durationMinutes: 5,
          gapBeforeMs: 10 * SECOND_MS,
        },
      ]);

      const result = analyse(records);

      expect(
        result.eligibleTransitionCount,
      ).toBe(1);

      expect(
        result.totalSwitchCount,
      ).toBe(0);

      expect(
        result.rapidSwitchCount,
      ).toBe(0);

      expect(
        result.averageSwitchGapMs,
      ).toBeNull();
    });

    /**
     * Transition threshold boundaries.
     */

    test('06 - Accepts a zero-gap direct application switch', () => {
      const result = analyseGap(0);

      expect(
        result.eligibleTransitionCount,
      ).toBe(1);

      expect(
        result.totalSwitchCount,
      ).toBe(1);

      expect(
        result.rapidSwitchCount,
      ).toBe(1);

      expect(
        result.averageSwitchGapMs,
      ).toBe(0);
    });

    test('07 - Classifies gaps below thirty seconds as rapid', () => {
      const result = analyseGap(
        30 * SECOND_MS - 1,
      );

      expect(
        result.rapidSwitchCount,
      ).toBe(1);
    });

    test('08 - Includes exactly thirty seconds as a rapid switch', () => {
      const result = analyseGap(
        30 * SECOND_MS,
      );

      expect(
        result.totalSwitchCount,
      ).toBe(1);

      expect(
        result.rapidSwitchCount,
      ).toBe(1);
    });

    test('09 - Classifies gaps above thirty seconds as normal switches', () => {
      const result = analyseGap(
        30 * SECOND_MS + 1,
      );

      expect(
        result.totalSwitchCount,
      ).toBe(1);

      expect(
        result.rapidSwitchCount,
      ).toBe(0);
    });

    test('10 - Includes exactly two minutes as an eligible transition', () => {
      const result = analyseGap(
        2 * MINUTE_MS,
      );

      expect(
        result.eligibleTransitionCount,
      ).toBe(1);

      expect(
        result.totalSwitchCount,
      ).toBe(1);

      expect(
        result.rapidSwitchCount,
      ).toBe(0);
    });

    test('11 - Excludes transitions above two minutes', () => {
      const result = analyseGap(
        2 * MINUTE_MS + 1,
      );

      expect(
        result.eligibleTransitionCount,
      ).toBe(0);

      expect(
        result.totalSwitchCount,
      ).toBe(0);

      expect(
        result.events,
      ).toHaveLength(0);
    });

    /**
     * Mathematical calculations.
     */

    test('12 - Calculates all metrics for a mixed application sequence', () => {
      const records = createSequence([
        {
          packageName: FACEBOOK,
          durationMinutes: 10,
        },

        {
          packageName: WHATSAPP,
          durationMinutes: 5,
          gapBeforeMs: 10 * SECOND_MS,
        },

        {
          packageName: FACEBOOK,
          durationMinutes: 15,
          gapBeforeMs: 20 * SECOND_MS,
        },

        {
          packageName: YOUTUBE,
          durationMinutes: 10,
          gapBeforeMs: 60 * SECOND_MS,
        },

        {
          packageName: FACEBOOK,
          durationMinutes: 10,
          gapBeforeMs: 15 * SECOND_MS,
        },

        {
          packageName: WHATSAPP,
          durationMinutes: 5,
          gapBeforeMs: 30 * SECOND_MS,
        },

        {
          packageName: WHATSAPP,
          durationMinutes: 5,
          gapBeforeMs: 10 * SECOND_MS,
        },
      ]);

      const result = analyse(records);

      expect(
        result.eligibleTransitionCount,
      ).toBe(6);

      expect(
        result.totalSwitchCount,
      ).toBe(5);

      expect(
        result.rapidSwitchCount,
      ).toBe(4);

      expect(
        result.uniqueApplicationCount,
      ).toBe(3);

      expect(
        result.switchesPerUsageHour,
      ).toBe(5);

      expect(
        result.averageSwitchGapMs,
      ).toBe(27 * SECOND_MS);

      expect(
        result.hasSufficientData,
      ).toBe(true);
    });

    test('13 - Calculates switches per active usage hour', () => {
      const result = analyse(
        createAlternatingSessions(
          12,
          10,
        ),
      );

      // 12 sessions = 120 minutes.
      // 11 switches / 2 hours = 5.5.

      expect(
        result.totalSwitchCount,
      ).toBe(11);

      expect(
        result.switchesPerUsageHour,
      ).toBe(5.5);
    });

    test('14 - Rounds switching frequency to one decimal place', () => {
      const result = analyse(
        createAlternatingSessions(
          7,
          10,
        ),
      );

      // 6 switches / (70 / 60).
      // 5.142857... rounds to 5.1.

      expect(
        result.switchesPerUsageHour,
      ).toBe(5.1);
    });

    test('15 - Distinguishes switching patterns with equal active usage', () => {
      const lowSwitching = analyse(
        createAlternatingSessions(
          6,
          10,
        ),
      );

      const highSwitching = analyse(
        createAlternatingSessions(
          20,
          3,
        ),
      );

      // Both datasets contain
      // exactly 60 usage minutes.

      expect(
        lowSwitching.switchesPerUsageHour,
      ).toBe(5);

      expect(
        highSwitching.switchesPerUsageHour,
      ).toBe(19);

      expect(
        highSwitching.totalSwitchCount,
      ).toBeGreaterThan(
        lowSwitching.totalSwitchCount,
      );
    });

    /**
     * Directional pair analysis.
     */

    test('16 - Counts directional application pairs independently', () => {
      const result = analyse(
        createAlternatingSessions(6),
      );

      expect(
        result.switchPairs,
      ).toEqual([
        {
          fromPackageName: FACEBOOK,

          toPackageName: WHATSAPP,

          switchCount: 3,
        },

        {
          fromPackageName: WHATSAPP,

          toPackageName: FACEBOOK,

          switchCount: 2,
        },
      ]);
    });

    test('17 - Identifies the most frequent switching pair', () => {
      const result = analyse(
        createAlternatingSessions(6),
      );

      expect(
        result.mostFrequentSwitchPair,
      ).toEqual({
        fromPackageName: FACEBOOK,

        toPackageName: WHATSAPP,

        switchCount: 3,
      });
    });

    test('18 - Resolves equal pair frequencies deterministically', () => {
      const result = analyse(
        createAlternatingSessions(5),
      );

      expect(
        result.switchPairs,
      ).toHaveLength(2);

      expect(
        result.switchPairs[0].switchCount,
      ).toBe(2);

      expect(
        result.switchPairs[1].switchCount,
      ).toBe(2);

      expect(
        result.mostFrequentSwitchPair,
      ).toEqual({
        fromPackageName: FACEBOOK,

        toPackageName: WHATSAPP,

        switchCount: 2,
      });
    });

    /**
     * Minimum sample validation.
     */

    test('19 - Withholds switching frequency below five eligible transitions', () => {
      const result = analyse(
        createAlternatingSessions(5),
      );

      expect(
        result.eligibleTransitionCount,
      ).toBe(4);

      expect(
        result.hasSufficientData,
      ).toBe(false);

      expect(
        result.switchesPerUsageHour,
      ).toBeNull();

      expect(
        result.totalSwitchCount,
      ).toBe(4);

      expect(
        result.averageSwitchGapMs,
      ).toBe(10 * SECOND_MS);
    });

    test('20 - Accepts exactly five eligible transitions and distinguishes zero from null', () => {
      const alternatingResult = analyse(
        createAlternatingSessions(6),
      );

      expect(
        alternatingResult.eligibleTransitionCount,
      ).toBe(5);

      expect(
        alternatingResult.hasSufficientData,
      ).toBe(true);

      expect(
        alternatingResult.switchesPerUsageHour,
      ).toBe(5);

      const sameAppResult = analyse(
        createSequence(
          Array.from(
            {length: 6},
            () => ({
              packageName: FACEBOOK,

              durationMinutes: 10,

              gapBeforeMs:
                10 * SECOND_MS,
            }),
          ),
        ),
      );

      expect(
        sameAppResult.eligibleTransitionCount,
      ).toBe(5);

      expect(
        sameAppResult.hasSufficientData,
      ).toBe(true);

      expect(
        sameAppResult.totalSwitchCount,
      ).toBe(0);

      expect(
        sameAppResult.switchesPerUsageHour,
      ).toBe(0);

      expect(
        sameAppResult.mostFrequentSwitchPair,
      ).toBeNull();
    });

    /**
     * Overlapping records.
     */

    test('21 - Rejects negative gaps and withholds unreliable aggregate metrics', () => {
      const negativeGapResult =
        analyseGap(-SECOND_MS);

      expect(
        negativeGapResult.eligibleTransitionCount,
      ).toBe(0);

      expect(
        negativeGapResult.totalSwitchCount,
      ).toBe(0);

      expect(
        negativeGapResult.hasSufficientData,
      ).toBe(false);

      const records =
        createAlternatingSessions(8);

      const overlappingSession =
        createSession(
          YOUTUBE,

          records[0].startTimestamp +
            MINUTE_MS,

          MINUTE_MS,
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
        calculateAppSwitching(dataset);

      expect(
        dataset.quality
          .hasOverlappingSessions,
      ).toBe(true);

      expect(
        result!.eligibleTransitionCount,
      ).toBeGreaterThanOrEqual(5);

      expect(
        result!.hasSufficientData,
      ).toBe(false);

      expect(
        result!.switchesPerUsageHour,
      ).toBeNull();

      expect(
        result!.averageSwitchGapMs,
      ).toBeNull();
    });

    /**
     * Date boundary handling.
     */

    test('22 - Excludes transitions from a start-clipped session', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          '2026-12-09T23:58:00',
          4,
        ),

        sessionAt(
          WHATSAPP,
          `${DATE}T00:03:00`,
          2,
        ),

        sessionAt(
          YOUTUBE,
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
        calculateAppSwitching(dataset);

      expect(
        dataset.quality.clippedSessionCount,
      ).toBe(1);

      expect(
        result!.eligibleTransitionCount,
      ).toBe(1);

      expect(
        result!.totalSwitchCount,
      ).toBe(1);

      expect(
        result!.uniqueApplicationCount,
      ).toBe(2);

      expect(
        result!.events[0].fromPackageName,
      ).toBe(WHATSAPP);

      expect(
        result!.events[0].toPackageName,
      ).toBe(YOUTUBE);
    });

    test('23 - Excludes transitions to an end-clipped session', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          `${DATE}T23:54:00`,
          2,
        ),

        sessionAt(
          WHATSAPP,
          `${DATE}T23:58:00`,
          4,
        ),
      ];

      const result = analyse(records);

      expect(
        result.eligibleTransitionCount,
      ).toBe(0);

      expect(
        result.totalSwitchCount,
      ).toBe(0);

      expect(
        result.uniqueApplicationCount,
      ).toBe(1);
    });

    test('24 - Detects application switches across midnight within the selected range', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          '2026-12-09T23:55:00',
          4,
        ),

        sessionAt(
          WHATSAPP,
          '2026-12-10T00:00:00',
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
        result.eligibleTransitionCount,
      ).toBe(1);

      expect(
        result.totalSwitchCount,
      ).toBe(1);

      expect(
        result.rapidSwitchCount,
      ).toBe(0);

      expect(
        result.events[0].gapMs,
      ).toBe(MINUTE_MS);
    });

    /**
     * Immutability and determinism.
     */

    test('25 - Produces deterministic results without mutating the dataset', () => {
      const records =
        createAlternatingSessions(10);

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
        calculateAppSwitching(dataset);

      const secondResult =
        calculateAppSwitching(dataset);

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
        calculateAppSwitching(
          reversedDataset,
        ),
      ).toEqual(firstResult);

      expect(
        reversedDataset,
      ).toEqual(reversedOriginal);
    });
  },
);
