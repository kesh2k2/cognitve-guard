
import {
  calculateContinuousUsage,
} from '../../src/services/behaviour/continuousUsageService';

import {
  prepareBehaviourDataset,
} from '../../src/services/behaviour/behaviourDataService';

import type {
  BehaviourQuery,
  ContinuousUsageMetrics,
} from '../../src/services/behaviour/behaviourTypes';

import type {
  AppUsageSession,
} from '../../src/services/usage/usageSessionService';

/**
 * CognitiveGuard
 *
 * Continuous Usage Intelligence
 * Automated Tests.
 *
 * Validates continuous block
 * construction, interval union,
 * duration calculations and
 * data-quality handling.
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

const SECOND_MS = 1000;

const MINUTE_MS = 60 * SECOND_MS;

const HOUR_MS = 60 * MINUTE_MS;

const FACEBOOK = 'com.facebook.katana';

const WHATSAPP = 'com.whatsapp';

const YOUTUBE = 'com.google.android.youtube';

const INSTAGRAM = 'com.instagram.android';

const DATE = '2026-12-10';

const QUERY: BehaviourQuery = {
  scope: 'overall',
  startDate: DATE,
  endDate: DATE,
};

/**
 * Create a valid synthetic
 * application usage session.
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

type SessionInput = {
  packageName: string;
  durationMs: number;
  gapBeforeMs?: number;
};

/**
 * Generate sequential sessions.
 */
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

      input.durationMs,
    );

    cursor = session.endTimestamp;

    return session;
  });
};

/**
 * Normalize and analyse
 * synthetic session records.
 */
const analyse = (
  records: AppUsageSession[],
  query: BehaviourQuery = QUERY,
): ContinuousUsageMetrics => {
  const dataset =
    prepareBehaviourDataset(
      records,
      query,
    );

  return calculateContinuousUsage(
    dataset,
  );
};

/**
 * Generate two ten-minute
 * sessions separated by a gap.
 */
const analyseGap = (
  gapMs: number,
): ContinuousUsageMetrics => {
  return analyse(
    createSequence([
      {
        packageName: FACEBOOK,

        durationMs:
          10 * MINUTE_MS,
      },

      {
        packageName: WHATSAPP,

        durationMs:
          10 * MINUTE_MS,

        gapBeforeMs: gapMs,
      },
    ]),
  );
};

describe(
  'Continuous Usage Intelligence Service',
  () => {
    /**
     * Basic block construction.
     */

    test('01 - Handles an empty dataset', () => {
      const result = analyse([]);

      expect(result).toEqual({
        totalBlockCount: 0,

        extendedBlockCount: 0,

        longestBlockDurationMs: 0,

        longestActiveUsageDurationMs: 0,

        totalExtendedUsageDurationMs: 0,

        averageBlockDurationMs: 0,

        blocks: [],

        hasSufficientData: false,
      });
    });

    test('02 - Creates one block from a single session', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          10,
        ),
      ];

      const result = analyse(records);

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.extendedBlockCount,
      ).toBe(0);

      expect(
        result.longestBlockDurationMs,
      ).toBe(10 * MINUTE_MS);

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(10 * MINUTE_MS);

      expect(
        result.hasSufficientData,
      ).toBe(true);

      expect(result.blocks[0]).toEqual({
        id: JSON.stringify([
          records[0].startTimestamp,
          records[0].endTimestamp,
          [FACEBOOK],
        ]),

        startTimestamp:
          records[0].startTimestamp,

        endTimestamp:
          records[0].endTimestamp,

        elapsedDurationMs:
          10 * MINUTE_MS,

        activeUsageDurationMs:
          10 * MINUTE_MS,

        sessionCount: 1,

        packageNames: [FACEBOOK],

        isExtendedUsage: false,
      });
    });

    test('03 - Groups different applications into one continuous block', () => {
      const result = analyse(
        createSequence([
          {
            packageName: FACEBOOK,

            durationMs:
              10 * MINUTE_MS,
          },

          {
            packageName: WHATSAPP,

            durationMs:
              10 * MINUTE_MS,

            gapBeforeMs:
              10 * SECOND_MS,
          },

          {
            packageName: YOUTUBE,

            durationMs:
              10 * MINUTE_MS,

            gapBeforeMs:
              20 * SECOND_MS,
          },
        ]),
      );

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0].sessionCount,
      ).toBe(3);

      expect(
        result.blocks[0].packageNames,
      ).toEqual(
        [
          FACEBOOK,
          WHATSAPP,
          YOUTUBE,
        ].sort(
          (a, b) => a.localeCompare(b),
        ),
      );

      expect(
        result.blocks[0]
          .activeUsageDurationMs,
      ).toBe(30 * MINUTE_MS);

      expect(
        result.blocks[0]
          .elapsedDurationMs,
      ).toBe(
        30 * MINUTE_MS +
          30 * SECOND_MS,
      );
    });

    test('04 - Counts unique applications without duplicate package names', () => {
      const result = analyse(
        createSequence([
          {
            packageName: FACEBOOK,

            durationMs:
              10 * MINUTE_MS,
          },

          {
            packageName: WHATSAPP,

            durationMs:
              10 * MINUTE_MS,
          },

          {
            packageName: FACEBOOK,

            durationMs:
              10 * MINUTE_MS,
          },
        ]),
      );

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0].sessionCount,
      ).toBe(3);

      expect(
        result.blocks[0].packageNames,
      ).toEqual([
        FACEBOOK,
        WHATSAPP,
      ]);
    });

    /**
     * Session gap boundaries.
     */

    test('05 - Merges sessions with a zero-second gap', () => {
      const result = analyseGap(0);

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0]
          .activeUsageDurationMs,
      ).toBe(20 * MINUTE_MS);

      expect(
        result.blocks[0]
          .elapsedDurationMs,
      ).toBe(20 * MINUTE_MS);
    });

    test('06 - Merges sessions below the thirty-second gap threshold', () => {
      const gapMs =
        30 * SECOND_MS - 1;

      const result = analyseGap(
        gapMs,
      );

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0]
          .elapsedDurationMs,
      ).toBe(
        20 * MINUTE_MS + gapMs,
      );

      expect(
        result.blocks[0]
          .activeUsageDurationMs,
      ).toBe(20 * MINUTE_MS);
    });

    test('07 - Includes exactly thirty seconds in the same block', () => {
      const result = analyseGap(
        30 * SECOND_MS,
      );

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0]
          .elapsedDurationMs,
      ).toBe(
        20 * MINUTE_MS +
          30 * SECOND_MS,
      );

      expect(
        result.blocks[0]
          .activeUsageDurationMs,
      ).toBe(20 * MINUTE_MS);
    });

    test('08 - Creates a new block above the thirty-second gap threshold', () => {
      const result = analyseGap(
        30 * SECOND_MS + 1,
      );

      expect(
        result.totalBlockCount,
      ).toBe(2);

      expect(
        result.blocks[0]
          .elapsedDurationMs,
      ).toBe(10 * MINUTE_MS);

      expect(
        result.blocks[1]
          .elapsedDurationMs,
      ).toBe(10 * MINUTE_MS);

      expect(
        result.averageBlockDurationMs,
      ).toBe(10 * MINUTE_MS);
    });

    /**
     * Extended usage classification.
     */

    test('09 - Does not classify active usage below thirty minutes as extended', () => {
      const records = [
        createSession(
          FACEBOOK,

          new Date(
            `${DATE}T10:00:00`,
          ).getTime(),

          30 * MINUTE_MS - 1,
        ),
      ];

      const result = analyse(records);

      expect(
        result.extendedBlockCount,
      ).toBe(0);

      expect(
        result.blocks[0]
          .isExtendedUsage,
      ).toBe(false);

      expect(
        result.totalExtendedUsageDurationMs,
      ).toBe(0);
    });

    test('10 - Classifies exactly thirty minutes of active usage as extended', () => {
      const result = analyse([
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          30,
        ),
      ]);

      expect(
        result.extendedBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0]
          .isExtendedUsage,
      ).toBe(true);

      expect(
        result.totalExtendedUsageDurationMs,
      ).toBe(30 * MINUTE_MS);
    });

    test('11 - Classifies active usage above thirty minutes as extended', () => {
      const result = analyse([
        createSession(
          FACEBOOK,

          new Date(
            `${DATE}T10:00:00`,
          ).getTime(),

          30 * MINUTE_MS + 1,
        ),
      ]);

      expect(
        result.extendedBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0]
          .isExtendedUsage,
      ).toBe(true);
    });

    test('12 - Uses active duration rather than elapsed duration for extended classification', () => {
      const result = analyse(
        createSequence([
          {
            packageName: FACEBOOK,

            durationMs:
              15 * MINUTE_MS,
          },

          {
            packageName: YOUTUBE,

            durationMs:
              14 * MINUTE_MS +
              45 * SECOND_MS,

            gapBeforeMs:
              30 * SECOND_MS,
          },
        ]),
      );

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0]
          .activeUsageDurationMs,
      ).toBe(
        29 * MINUTE_MS +
          45 * SECOND_MS,
      );

      expect(
        result.blocks[0]
          .elapsedDurationMs,
      ).toBe(
        30 * MINUTE_MS +
          15 * SECOND_MS,
      );

      expect(
        result.extendedBlockCount,
      ).toBe(0);

      expect(
        result.blocks[0]
          .isExtendedUsage,
      ).toBe(false);
    });

    /**
     * Mathematical calculations.
     */

    test('13 - Calculates all aggregate metrics for a mixed usage dataset', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          15,
        ),

        sessionAt(
          YOUTUBE,
          `${DATE}T10:15:10`,
          20,
        ),

        sessionAt(
          INSTAGRAM,
          `${DATE}T10:35:30`,
          10,
        ),

        sessionAt(
          WHATSAPP,
          `${DATE}T11:00:00`,
          10,
        ),

        sessionAt(
          FACEBOOK,
          `${DATE}T12:00:00`,
          35,
        ),
      ];

      const result = analyse(records);

      expect(
        result.totalBlockCount,
      ).toBe(3);

      expect(
        result.extendedBlockCount,
      ).toBe(2);

      expect(
        result.longestBlockDurationMs,
      ).toBe(
        45 * MINUTE_MS +
          30 * SECOND_MS,
      );

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(45 * MINUTE_MS);

      expect(
        result.totalExtendedUsageDurationMs,
      ).toBe(80 * MINUTE_MS);

      expect(
        result.averageBlockDurationMs,
      ).toBe(
        30 * MINUTE_MS +
          10 * SECOND_MS,
      );

      expect(
        result.hasSufficientData,
      ).toBe(true);
    });

    test('14 - Distinguishes continuous usage patterns with equal active usage', () => {
      const fragmentedRecords =
        createSequence(
          Array.from(
            {length: 6},
            (_, index) => ({
              packageName: FACEBOOK,

              durationMs:
                20 * MINUTE_MS,

              gapBeforeMs:
                index === 0
                  ? 0
                  : 10 * MINUTE_MS,
            }),
          ),
        );

      const continuousRecords = [
        sessionAt(
          FACEBOOK,
          `${DATE}T08:00:00`,
          120,
        ),
      ];

      const fragmented =
        analyse(fragmentedRecords);

      const continuous =
        analyse(continuousRecords);

      const fragmentedTotal =
        fragmented.blocks.reduce(
          (total, block) =>
            total +
            block.activeUsageDurationMs,
          0,
        );

      const continuousTotal =
        continuous.blocks.reduce(
          (total, block) =>
            total +
            block.activeUsageDurationMs,
          0,
        );

      expect(
        fragmentedTotal,
      ).toBe(2 * HOUR_MS);

      expect(
        continuousTotal,
      ).toBe(2 * HOUR_MS);

      expect(
        fragmented.totalBlockCount,
      ).toBe(6);

      expect(
        continuous.totalBlockCount,
      ).toBe(1);

      expect(
        fragmented.extendedBlockCount,
      ).toBe(0);

      expect(
        continuous.extendedBlockCount,
      ).toBe(1);

      expect(
        fragmented.longestActiveUsageDurationMs,
      ).toBe(20 * MINUTE_MS);

      expect(
        continuous.longestActiveUsageDurationMs,
      ).toBe(2 * HOUR_MS);
    });

    test('15 - Calculates longest active and elapsed durations independently', () => {
      const result = analyse(
        createSequence([
          {
            packageName: FACEBOOK,

            durationMs:
              30 * MINUTE_MS,
          },

          {
            packageName: WHATSAPP,

            durationMs:
              15 * MINUTE_MS,

            gapBeforeMs:
              5 * MINUTE_MS,
          },

          {
            packageName: YOUTUBE,

            durationMs:
              14 * MINUTE_MS +
              45 * SECOND_MS,

            gapBeforeMs:
              30 * SECOND_MS,
          },
        ]),
      );

      expect(
        result.totalBlockCount,
      ).toBe(2);

      // Block 1:
      // Active = 30m.
      // Elapsed = 30m.

      // Block 2:
      // Active = 29m 45s.
      // Elapsed = 30m 15s.

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(30 * MINUTE_MS);

      expect(
        result.longestBlockDurationMs,
      ).toBe(
        30 * MINUTE_MS +
          15 * SECOND_MS,
      );

      expect(
        result.extendedBlockCount,
      ).toBe(1);

      expect(
        result.totalExtendedUsageDurationMs,
      ).toBe(30 * MINUTE_MS);
    });

    test('16 - Excludes all internal gaps from active and extended usage duration', () => {
      const result = analyse(
        createSequence(
          Array.from(
            {length: 10},
            (_, index) => ({
              packageName:
                index % 2 === 0
                  ? FACEBOOK
                  : WHATSAPP,

              durationMs:
                3 * MINUTE_MS,

              gapBeforeMs:
                index === 0
                  ? 0
                  : 30 * SECOND_MS,
            }),
          ),
        ),
      );

      // Active usage = 10 x 3m.
      // Internal gaps = 9 x 30s.
      // Elapsed duration = 34m 30s.

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(30 * MINUTE_MS);

      expect(
        result.longestBlockDurationMs,
      ).toBe(
        34 * MINUTE_MS +
          30 * SECOND_MS,
      );

      expect(
        result.totalExtendedUsageDurationMs,
      ).toBe(30 * MINUTE_MS);

      expect(
        result.extendedBlockCount,
      ).toBe(1);
    });

    /**
     * Interval union and
     * overlapping session handling.
     */

    test('17 - Prevents double-counting partially overlapping sessions', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          10,
        ),

        sessionAt(
          YOUTUBE,
          `${DATE}T10:05:00`,
          10,
        ),
      ];

      const dataset =
        prepareBehaviourDataset(
          records,
          QUERY,
        );

      const result =
        calculateContinuousUsage(
          dataset,
        );

      expect(
        dataset.quality
          .hasOverlappingSessions,
      ).toBe(true);

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(15 * MINUTE_MS);

      expect(
        result.longestBlockDurationMs,
      ).toBe(15 * MINUTE_MS);

      expect(
        result.hasSufficientData,
      ).toBe(false);
    });

    test('18 - Does not add fully nested session duration twice', () => {
      const result = analyse([
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          30,
        ),

        sessionAt(
          WHATSAPP,
          `${DATE}T10:05:00`,
          10,
        ),
      ]);

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0].sessionCount,
      ).toBe(2);

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(30 * MINUTE_MS);

      expect(
        result.longestBlockDurationMs,
      ).toBe(30 * MINUTE_MS);

      expect(
        result.totalExtendedUsageDurationMs,
      ).toBe(30 * MINUTE_MS);

      expect(
        result.hasSufficientData,
      ).toBe(false);
    });

    test('19 - Correctly merges a chain of overlapping intervals', () => {
      const result = analyse([
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          20,
        ),

        sessionAt(
          YOUTUBE,
          `${DATE}T10:10:00`,
          20,
        ),

        sessionAt(
          WHATSAPP,
          `${DATE}T10:20:00`,
          20,
        ),
      ]);

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(40 * MINUTE_MS);

      expect(
        result.longestBlockDurationMs,
      ).toBe(40 * MINUTE_MS);

      expect(
        result.totalExtendedUsageDurationMs,
      ).toBe(40 * MINUTE_MS);

      expect(
        result.hasSufficientData,
      ).toBe(false);
    });

    test('20 - Preserves the furthest block end after a nested session', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          `${DATE}T10:00:00`,
          30,
        ),

        sessionAt(
          WHATSAPP,
          `${DATE}T10:05:00`,
          5,
        ),

        sessionAt(
          YOUTUBE,
          `${DATE}T10:30:20`,
          10,
        ),
      ];

      const result = analyse(records);

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0].sessionCount,
      ).toBe(3);

      expect(
        result.blocks[0].endTimestamp,
      ).toBe(
        records[2].endTimestamp,
      );

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(40 * MINUTE_MS);

      expect(
        result.longestBlockDurationMs,
      ).toBe(
        40 * MINUTE_MS +
          20 * SECOND_MS,
      );

      expect(
        result.hasSufficientData,
      ).toBe(false);
    });

    /**
     * Date boundary handling.
     */

    test('21 - Includes only the in-range duration of a start-clipped session', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          '2026-12-09T23:50:00',
          30,
        ),
      ];

      const dataset =
        prepareBehaviourDataset(
          records,
          QUERY,
        );

      const result =
        calculateContinuousUsage(
          dataset,
        );

      expect(
        dataset.quality
          .clippedSessionCount,
      ).toBe(1);

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0]
          .startTimestamp,
      ).toBe(
        new Date(
          `${DATE}T00:00:00`,
        ).getTime(),
      );

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(20 * MINUTE_MS);

      expect(
        result.extendedBlockCount,
      ).toBe(0);

      expect(
        result.hasSufficientData,
      ).toBe(true);
    });

    test('22 - Includes only the in-range duration of an end-clipped session', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          `${DATE}T23:40:00`,
          30,
        ),
      ];

      const dataset =
        prepareBehaviourDataset(
          records,
          QUERY,
        );

      const result =
        calculateContinuousUsage(
          dataset,
        );

      expect(
        dataset.quality
          .clippedSessionCount,
      ).toBe(1);

      expect(
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.blocks[0].endTimestamp,
      ).toBe(
        new Date(
          '2026-12-11T00:00:00',
        ).getTime(),
      );

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(20 * MINUTE_MS);

      expect(
        result.extendedBlockCount,
      ).toBe(0);
    });

    test('23 - Continues a block across midnight within the selected range', () => {
      const records = [
        sessionAt(
          FACEBOOK,
          '2026-12-09T23:40:00',
          20,
        ),

        sessionAt(
          YOUTUBE,
          '2026-12-10T00:00:20',
          20,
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
        result.totalBlockCount,
      ).toBe(1);

      expect(
        result.extendedBlockCount,
      ).toBe(1);

      expect(
        result.longestActiveUsageDurationMs,
      ).toBe(40 * MINUTE_MS);

      expect(
        result.longestBlockDurationMs,
      ).toBe(
        40 * MINUTE_MS +
          20 * SECOND_MS,
      );

      expect(
        result.hasSufficientData,
      ).toBe(true);
    });

    /**
     * Application-specific scope.
     */

    test('24 - Respects application scope and excludes other application sessions', () => {
      const records =
        createSequence([
          {
            packageName: FACEBOOK,

            durationMs:
              10 * MINUTE_MS,
          },

          {
            packageName: YOUTUBE,

            durationMs:
              10 * MINUTE_MS,
          },

          {
            packageName: FACEBOOK,

            durationMs:
              10 * MINUTE_MS,
          },
        ]);

      const overallResult =
        analyse(records);

      const appResult = analyse(
        records,
        {
          scope: 'application',

          packageName: FACEBOOK,

          startDate: DATE,

          endDate: DATE,
        },
      );

      expect(
        overallResult.totalBlockCount,
      ).toBe(1);

      expect(
        overallResult
          .longestActiveUsageDurationMs,
      ).toBe(30 * MINUTE_MS);

      expect(
        appResult.totalBlockCount,
      ).toBe(2);

      expect(
        appResult.extendedBlockCount,
      ).toBe(0);

      expect(
        appResult
          .longestActiveUsageDurationMs,
      ).toBe(10 * MINUTE_MS);

      expect(
        appResult.blocks.every(
          block =>
            block.packageNames.length === 1 &&
            block.packageNames[0] === FACEBOOK,
        ),
      ).toBe(true);
    });

    /**
     * Determinism and immutability.
     */

    test('25 - Produces deterministic blocks without mutating the dataset', () => {
      const records =
        createSequence([
          {
            packageName: FACEBOOK,

            durationMs:
              15 * MINUTE_MS,
          },

          {
            packageName: WHATSAPP,

            durationMs:
              20 * MINUTE_MS,

            gapBeforeMs:
              10 * SECOND_MS,
          },

          {
            packageName: YOUTUBE,

            durationMs:
              10 * MINUTE_MS,

            gapBeforeMs:
              5 * MINUTE_MS,
          },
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
        calculateContinuousUsage(
          dataset,
        );

      const secondResult =
        calculateContinuousUsage(
          dataset,
        );

      expect(dataset).toEqual(
        original,
      );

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
        calculateContinuousUsage(
          reversedDataset,
        ),
      ).toEqual(firstResult);

      expect(
        reversedDataset,
      ).toEqual(reversedOriginal);
    });
  },
);
