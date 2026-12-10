
import {
  prepareBehaviourDataset,
  getEligibleBehaviourSessions,
  calculateBehaviourSummary,
  getBehaviourDataset,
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
} from '../../src/services/behaviour/behaviourTypes';

/**
 * Mock native session retrieval.
 *
 * Tests must not access or modify the user's
 * actual Android usage records.
 */
jest.mock(
  '../../src/services/usage/usageSessionService',
  () => ({
    getAppSessions: jest.fn(),
    getUsageSessions: jest.fn(),
  }),
);

const mockedGetAppSessions =
  jest.mocked(getAppSessions);

const mockedGetUsageSessions =
  jest.mocked(getUsageSessions);

const MINUTE_MS = 60 * 1000;

const FACEBOOK = 'com.facebook.katana';
const YOUTUBE = 'com.google.android.youtube';
const INSTAGRAM = 'com.instagram.android';

const QUERY: BehaviourQuery = {
  scope: 'overall',
  startDate: '2026-12-10',
  endDate: '2026-12-10',
};

/**
 * Generate synthetic completed session records
 * using local calendar timestamps.
 */
const createSession = (
  packageName: string,
  start: string,
  end: string,
): AppUsageSession => {
  const startTimestamp =
    new Date(start).getTime();

  const endTimestamp =
    new Date(end).getTime();

  return {
    packageName,
    usageDate: start.slice(0, 10),
    startTimestamp,
    endTimestamp,
    durationMs:
      endTimestamp - startTimestamp,
  };
};

const facebookSession = createSession(
  FACEBOOK,
  '2026-12-10T10:00:00',
  '2026-12-10T10:05:00',
);

const youtubeSession = createSession(
  YOUTUBE,
  '2026-12-10T10:10:00',
  '2026-12-10T10:25:00',
);

const midnightSession = createSession(
  FACEBOOK,
  '2026-12-09T23:40:00',
  '2026-12-10T00:30:00',
);

beforeEach(() => {
  jest.resetAllMocks();
});

describe('Behaviour Data Service', () => {
  test('01 - Processes normal session records', () => {
    const dataset = prepareBehaviourDataset(
      [facebookSession, youtubeSession],
      QUERY,
    );

    expect(dataset.sessions).toHaveLength(2);

    expect(
      dataset.quality.rawSessionCount,
    ).toBe(2);

    expect(
      dataset.quality.validSessionCount,
    ).toBe(2);

    expect(
      dataset.quality.hasRecordedSessions,
    ).toBe(true);
  });

  test('02 - Removes exact duplicate records', () => {
    const dataset = prepareBehaviourDataset(
      [
        facebookSession,
        {...facebookSession},
        youtubeSession,
      ],
      QUERY,
    );

    expect(dataset.sessions).toHaveLength(2);

    expect(
      dataset.quality.duplicateSessionCount,
    ).toBe(1);

    expect(
      dataset.quality.rawSessionCount,
    ).toBe(3);
  });

  test('03 - Filters invalid session records', () => {
    const invalidRecords: AppUsageSession[] = [
      {
        ...facebookSession,
        durationMs: -1000,
      },
      {
        ...facebookSession,
        durationMs: 1000,
      },
      {
        ...facebookSession,
        packageName: '',
      },
      {
        ...facebookSession,
        usageDate: '2026-02-30',
      },
      {
        ...facebookSession,
        startTimestamp: Number.NaN,
      },
      {
        ...facebookSession,
        endTimestamp:
          facebookSession.startTimestamp,
        durationMs: 0,
      },
    ];

    const dataset = prepareBehaviourDataset(
      [
        facebookSession,
        ...invalidRecords,
      ],
      QUERY,
    );

    expect(dataset.sessions).toHaveLength(1);

    expect(
      dataset.quality.invalidSessionCount,
    ).toBe(6);
  });

  test('04 - Sorts sessions chronologically', () => {
    const dataset = prepareBehaviourDataset(
      [youtubeSession, facebookSession],
      QUERY,
    );

    expect(
      dataset.sessions.map(
        session => session.packageName,
      ),
    ).toEqual([
      FACEBOOK,
      YOUTUBE,
    ]);
  });

  test('05 - Filters application-specific records', () => {
    const query: BehaviourQuery = {
      scope: 'application',
      packageName: FACEBOOK,
      startDate: '2026-12-10',
      endDate: '2026-12-10',
    };

    const dataset = prepareBehaviourDataset(
      [facebookSession, youtubeSession],
      query,
    );

    expect(dataset.sessions).toHaveLength(1);

    expect(
      dataset.sessions[0].packageName,
    ).toBe(FACEBOOK);
  });

  test('06 - Excludes records outside the selected period', () => {
    const previousSession = createSession(
      INSTAGRAM,
      '2026-12-09T12:00:00',
      '2026-12-09T12:10:00',
    );

    const futureSession = createSession(
      INSTAGRAM,
      '2026-12-11T00:00:00',
      '2026-12-11T00:10:00',
    );

    const dataset = prepareBehaviourDataset(
      [
        previousSession,
        facebookSession,
        futureSession,
      ],
      QUERY,
    );

    expect(dataset.sessions).toHaveLength(1);

    expect(
      dataset.sessions[0].packageName,
    ).toBe(FACEBOOK);
  });

  test('07 - Clips sessions crossing the start boundary', () => {
    const dataset = prepareBehaviourDataset(
      [midnightSession],
      QUERY,
    );

    const session = dataset.sessions[0];

    expect(session.durationMs).toBe(
      30 * MINUTE_MS,
    );

    expect(session.isStartClipped).toBe(true);

    expect(session.isEndClipped).toBe(false);

    expect(
      dataset.quality.clippedSessionCount,
    ).toBe(1);
  });

  test('08 - Clips sessions crossing the end boundary', () => {
    const record = createSession(
      YOUTUBE,
      '2026-12-10T23:50:00',
      '2026-12-11T00:20:00',
    );

    const dataset = prepareBehaviourDataset(
      [record],
      QUERY,
    );

    const session = dataset.sessions[0];

    expect(session.durationMs).toBe(
      10 * MINUTE_MS,
    );

    expect(session.isStartClipped).toBe(false);

    expect(session.isEndClipped).toBe(true);
  });

  test('09 - Preserves original session timestamps', () => {
    const dataset = prepareBehaviourDataset(
      [midnightSession],
      QUERY,
    );

    const session = dataset.sessions[0];

    expect(
      session.originalStartTimestamp,
    ).toBe(
      midnightSession.startTimestamp,
    );

    expect(
      session.originalEndTimestamp,
    ).toBe(
      midnightSession.endTimestamp,
    );

    expect(
      session.startTimestamp,
    ).toBe(
      new Date(
        '2026-12-10T00:00:00',
      ).getTime(),
    );
  });

  test('10 - Detects overlapping records', () => {
    const overlappingSession = createSession(
      YOUTUBE,
      '2026-12-10T10:03:00',
      '2026-12-10T10:15:00',
    );

    const dataset = prepareBehaviourDataset(
      [
        facebookSession,
        overlappingSession,
      ],
      QUERY,
    );

    expect(
      dataset.quality.hasOverlappingSessions,
    ).toBe(true);

    expect(
      dataset.quality.overlappingSessionCount,
    ).toBe(1);

    // Overlapping records must be retained.
    expect(dataset.sessions).toHaveLength(2);
  });

  test('11 - Does not classify adjacent sessions as overlapping', () => {
    const adjacentSession = createSession(
      YOUTUBE,
      '2026-12-10T10:05:00',
      '2026-12-10T10:15:00',
    );

    const dataset = prepareBehaviourDataset(
      [
        facebookSession,
        adjacentSession,
      ],
      QUERY,
    );

    expect(
      dataset.quality.overlappingSessionCount,
    ).toBe(0);

    expect(
      dataset.quality.hasOverlappingSessions,
    ).toBe(false);
  });

  test('12 - Excludes clipped visits from eligible sessions', () => {
    const dataset = prepareBehaviourDataset(
      [
        midnightSession,
        facebookSession,
        youtubeSession,
      ],
      QUERY,
    );

    const eligible =
      getEligibleBehaviourSessions(dataset);

    expect(dataset.sessions).toHaveLength(3);

    expect(eligible).toHaveLength(2);

    expect(
      eligible.every(
        session =>
          !session.isStartClipped &&
          !session.isEndClipped,
      ),
    ).toBe(true);
  });

  test('13 - Counts recorded calendar days correctly', () => {
    const dataset = prepareBehaviourDataset(
      [
        midnightSession,
        facebookSession,
      ],
      {
        scope: 'overall',
        startDate: '2026-12-09',
        endDate: '2026-12-11',
      },
    );

    expect(
      dataset.quality.recordedDays,
    ).toBe(2);

    expect(
      dataset.quality.periodDays,
    ).toBe(3);
  });

  test('14 - Calculates basic usage summary', () => {
    const dataset = prepareBehaviourDataset(
      [facebookSession, youtubeSession],
      QUERY,
    );

    const summary =
      calculateBehaviourSummary(dataset);

    expect(summary.sessionCount).toBe(2);

    expect(
      summary.totalDurationMs,
    ).toBe(20 * MINUTE_MS);

    expect(
      summary.averageSessionDurationMs,
    ).toBe(10 * MINUTE_MS);

    expect(
      summary.longestSessionDurationMs,
    ).toBe(15 * MINUTE_MS);

    expect(
      summary.uniqueApplicationCount,
    ).toBe(2);

    expect(
      summary.averageSessionsPerRecordedDay,
    ).toBe(2);
  });

  test('15 - Handles empty datasets safely', () => {
    const dataset = prepareBehaviourDataset(
      [],
      QUERY,
    );

    const summary =
      calculateBehaviourSummary(dataset);

    expect(dataset.sessions).toHaveLength(0);

    expect(
      dataset.quality.hasRecordedSessions,
    ).toBe(false);

    expect(
      dataset.quality.recordedDays,
    ).toBe(0);

    expect(summary.totalDurationMs).toBe(0);

    expect(
      summary.averageSessionDurationMs,
    ).toBe(0);

    expect(
      summary.hasRecordedSessions,
    ).toBe(false);
  });

  test('16 - Rejects invalid calendar dates', () => {
    expect(() =>
      prepareBehaviourDataset([], {
        scope: 'overall',
        startDate: '2026-02-30',
        endDate: '2026-03-01',
      }),
    ).toThrow();
  });

  test('17 - Rejects reversed date ranges', () => {
    expect(() =>
      prepareBehaviourDataset([], {
        scope: 'overall',
        startDate: '2026-12-11',
        endDate: '2026-12-10',
      }),
    ).toThrow();
  });

  test('18 - Accepts the maximum 31-day period', () => {
    const dataset = prepareBehaviourDataset(
      [],
      {
        scope: 'overall',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      },
    );

    expect(
      dataset.quality.periodDays,
    ).toBe(31);
  });

  test('19 - Rejects periods longer than 31 days', () => {
    expect(() =>
      prepareBehaviourDataset([], {
        scope: 'overall',
        startDate: '2026-12-01',
        endDate: '2027-01-01',
      }),
    ).toThrow();
  });

  test('20 - Rejects empty application package names', () => {
    expect(() =>
      prepareBehaviourDataset([], {
        scope: 'application',
        packageName: '',
        startDate: '2026-12-10',
        endDate: '2026-12-10',
      }),
    ).toThrow();
  });

  test('21 - Retrieves overall sessions with lookback', async () => {
    mockedGetUsageSessions.mockResolvedValue(
      [
        midnightSession,
        facebookSession,
      ],
    );

    const dataset =
      await getBehaviourDataset(QUERY);

    expect(
      mockedGetUsageSessions,
    ).toHaveBeenCalledWith(
      '2026-12-09',
      '2026-12-10',
    );

    expect(dataset.sessions).toHaveLength(2);

    expect(
      mockedGetAppSessions,
    ).not.toHaveBeenCalled();
  });

  test('22 - Retrieves application-specific sessions', async () => {
    mockedGetAppSessions.mockResolvedValue(
      [facebookSession],
    );

    const dataset =
      await getBehaviourDataset({
        scope: 'application',
        packageName: FACEBOOK,
        startDate: '2026-12-10',
        endDate: '2026-12-10',
      });

    expect(
      mockedGetAppSessions,
    ).toHaveBeenCalledWith(
      FACEBOOK,
      '2026-12-09',
      '2026-12-10',
    );

    expect(dataset.sessions).toHaveLength(1);

    expect(
      mockedGetUsageSessions,
    ).not.toHaveBeenCalled();
  });

  test('23 - Propagates native retrieval errors', async () => {
    mockedGetUsageSessions.mockRejectedValue(
      new Error('Usage access unavailable'),
    );

    await expect(
      getBehaviourDataset(QUERY),
    ).rejects.toThrow(
      'Usage access unavailable',
    );
  });

  test('24 - Does not mutate original records', () => {
    const records = [
      {...youtubeSession},
      {...facebookSession},
    ];

    const original = records.map(
      record => ({...record}),
    );

    prepareBehaviourDataset(
      records,
      QUERY,
    );

    expect(records).toEqual(original);
  });

  test('25 - Preserves session identity across date ranges', () => {
    const firstDataset =
      prepareBehaviourDataset(
        [midnightSession],
        QUERY,
      );

    const secondDataset =
      prepareBehaviourDataset(
        [midnightSession],
        {
          scope: 'overall',
          startDate: '2026-12-09',
          endDate: '2026-12-10',
        },
      );

    expect(
      firstDataset.sessions[0].id,
    ).toBe(
      secondDataset.sessions[0].id,
    );
  });
});
