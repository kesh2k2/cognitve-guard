import { prepareBehaviourDataset } from '../../src/services/behaviour/behaviourDataService';
import { calculateBehaviourIntelligence } from '../../src/services/behaviour/behaviourIntelligenceService';
import type { BehaviourQuery } from '../../src/services/behaviour/behaviourTypes';
import {
  calculatePersonalBaseline,
  getBaselineQuery,
} from '../../src/services/behaviour/personalBaselineService';
import { buildSwitchingAnalytics } from '../../src/services/behaviour/switchingAnalytics';
import {
  evaluateRecommendationEvidence,
  recommendFromSnapshot,
} from '../../src/services/recommendations/recommendationEngine';
import { extractRecommendationEvidence } from '../../src/services/recommendations/recommendationEvidenceService';
import { buildRecommendationMessage } from '../../src/services/recommendations/recommendationMessageBuilder';
import { selectRecommendations } from '../../src/services/recommendations/recommendationRankingService';
import { recommendationRegistry } from '../../src/services/recommendations/recommendationRegistry';
import { recommendationKnowledgeBase } from '../../src/services/recommendations/recommendationKnowledgeBase';
import { recommendationReferences } from '../../src/services/recommendations/recommendationReferences';
import type { UsageRangeSnapshot } from '../../src/services/usage/usageRangeService';
import type { AppUsageSession } from '../../src/services/usage/usageSessionService';
import { observationCheck } from '../../src/services/usage/usageObservation';

const minute = 60_000;
const today = '2026-06-18';
const todayStart = new Date(`${today}T00:00:00`).getTime();
const now = todayStart + 16 * 60 * minute;
const overall: BehaviourQuery = {
  scope: 'overall',
  startDate: today,
  endDate: today,
};
const windowStart = new Date('2026-06-04T00:00:00').getTime();

function visit(
  date: string,
  start: number,
  duration: number,
  app = 'app.reader',
): AppUsageSession {
  const startTimestamp =
    new Date(`${date}T00:00:00`).getTime() + start * minute;
  return {
    packageName: app,
    usageDate: date,
    startTimestamp,
    endTimestamp: startTimestamp + duration * minute,
    durationMs: duration * minute,
    source: 'saved-sessions',
  };
}

function snapshot(sessions: AppUsageSession[]): UsageRangeSnapshot {
  return {
    startDate: '2026-06-04',
    endDate: today,
    localDate: today,
    localDayStartMs: todayStart,
    timeZoneId: 'fixture',
    snapshotAtMs: now,
    rangeStartMs: windowStart,
    rangeEndMs: now,
    collectionStartMs: windowStart,
    comparisonThroughMs: now,
    sessions,
    observed: [{ startMs: windowStart, endMs: now }],
    provisional: null,
    records: [
      {
        packageName: 'app.reader',
        usageDate: today,
        appName: 'Reader',
        totalTimeInForeground: 0,
      },
      {
        packageName: 'app.notes',
        usageDate: today,
        appName: 'Notes',
        totalTimeInForeground: 0,
      },
    ].map(item => ({ ...item, firstTimeStamp: now, lastTimeStamp: now })),
  };
}

function analyse(raw: UsageRangeSnapshot, query = overall) {
  const historical = prepareBehaviourDataset(
    raw.sessions,
    getBaselineQuery(query),
  );
  const covers = observationCheck(raw.observed);
  const observedDay = (date: string) => {
    const start = new Date(`${date}T00:00:00`);
    const end = new Date(start);
    end.setDate(start.getDate() + 1);
    return date < today && covers(start.getTime(), end.getTime());
  };
  return calculateBehaviourIntelligence(
    prepareBehaviourDataset(raw.sessions, query),
    calculatePersonalBaseline(historical, now, observedDay, covers),
    now,
    observedDay,
    covers,
  );
}

const connected = () =>
  snapshot(
    Array.from({ length: 17 }, (_, index) =>
      visit(
        today,
        600 + index * 4.25,
        4,
        index % 2 === 0 ? 'app.reader' : 'app.notes',
      ),
    ),
  );

test('extracts named directions and shares from the same transition population as the map', () => {
  const raw = connected();
  raw.sessions.push(
    visit(today, 672.25, 4, 'app.third'),
    visit(today, 676.5, 4, 'app.fourth'),
  );
  const map = buildSwitchingAnalytics(raw, 'today');
  const result = recommendFromSnapshot(raw, analyse(raw));
  const item = result.candidates.find(
    candidate => candidate.id === 'pair-dominant',
  )!;
  expect(item.evidence[0]).toMatchObject({
    value: map.pairs[0].share * 100,
    numerator: 16,
    denominator: 18,
    pair: expect.objectContaining({ aToB: 8, bToA: 8 }),
  });
  const message = buildRecommendationMessage(
    item,
    result.names,
    ms => `${ms / minute} min`,
  );
  expect(message.observation).toContain('Notes and Reader');
  expect(message.lines[0].details).toContain(
    'Notes → Reader 8 · Reader → Notes 8 · 16 combined',
  );
});

test('a switching block uses the eligible transitions within the measured block', () => {
  const raw = connected();
  const result = recommendFromSnapshot(raw, analyse(raw));
  expect(
    result.candidates.find(item => item.id === 'combined-continuous-switches')
      ?.evidence[0],
  ).toMatchObject({
    value: 16,
    numerator: 68 * minute,
    eligibleRecords: 16,
  });
  expect(
    result.candidates.some(item => item.id === 'combined-brief-checks'),
  ).toBe(false);
});

test('recommends a combined pattern only when both contributing metrics qualify', () => {
  const raw = snapshot(
    Array.from({ length: 16 }, (_, index) =>
      visit(today, 400 + index * 1.25, 1),
    ),
  );
  const result = extractRecommendationEvidence(raw, analyse(raw));
  expect(
    evaluateRecommendationEvidence(result).candidates.map(item => item.id),
  ).toContain('combined-brief-checks');
  delete result.metrics.checks;
  expect(
    evaluateRecommendationEvidence(result).candidates.map(item => item.id),
  ).not.toContain('combined-brief-checks');
});

test('omits today and missing days from personal baseline and compares weekday-matched night records', () => {
  const raw = snapshot([
    ...[5, 6, 7].map(day => visit(`2026-06-0${day}`, 600, 60)),
    ...[12, 13, 14].map(day => visit(`2026-06-${day}`, 600, 30)),
    ...[5, 6, 7].map(day => visit(`2026-06-0${day}`, 30, 30)),
    ...[12, 13, 14].map(day => visit(`2026-06-${day}`, 30, 5)),
    visit(today, 600, 120),
  ]);
  const query: BehaviourQuery = { ...overall, startDate: '2026-06-12' };
  const result = recommendFromSnapshot(raw, analyse(raw, query));
  expect(
    result.candidates.find(item => item.id === 'night-trend-down')?.evidence[0],
  ).toMatchObject({
    value: 5 * minute,
    reliableDays: 3,
    period: { endDate: '2026-06-14' },
    comparison: {
      value: 30 * minute,
      reliableDays: 3,
      period: { endDate: '2026-06-07' },
    },
  });
  expect(
    result.candidates.find(item => item.id === 'usage-usual-fall'),
  ).toBeDefined();
});

test('zero earlier use never yields a percentage and matched activity excludes ongoing use', () => {
  const raw = connected();
  raw.comparisonThroughMs = todayStart + 11 * 60 * minute;
  raw.provisional = {
    packageName: 'app.live',
    startMs: raw.comparisonThroughMs,
    endMs: now,
  };
  const evidence = extractRecommendationEvidence(raw, analyse(raw));
  expect(evidence.metrics.matchedUsage?.comparison).toMatchObject({
    value: 0,
    percentage: null,
  });
  expect(
    evaluateRecommendationEvidence(evidence).candidates.map(item => item.id),
  ).not.toContain('usage-matched-rise');
  expect(evidence.metrics.matchedUsage?.apps).not.toContain('app.live');
});

test.each(['missing', 'gap', 'duplicate', 'overlap', 'clock'] as const)(
  'withholds unsafe evidence for %s',
  kind => {
    const raw = connected();
    if (kind === 'missing') raw.observed = [];
    if (kind === 'gap')
      raw.observed = [{ startMs: todayStart + 11 * 60 * minute, endMs: now }];
    if (kind === 'duplicate') raw.sessions.push({ ...raw.sessions[0] });
    if (kind === 'overlap')
      raw.sessions.push(visit(today, 601, 2, 'app.third'));
    if (kind === 'clock') raw.localDayStartMs = todayStart + minute;
    expect(recommendFromSnapshot(raw, analyse(raw)).items).toEqual([]);
  },
);

test('ranking is deterministic, avoids overlapping actions, and replaces dismissed advice', () => {
  const raw = connected();
  const result = recommendFromSnapshot(raw, analyse(raw));
  const ranked = selectRecommendations(result.candidates);
  expect(ranked.length).toBeGreaterThan(0);
  expect(
    selectRecommendations([...result.candidates].reverse()).map(
      item => item.id,
    ),
  ).toEqual(ranked.map(item => item.id));
  expect(new Set(ranked.map(item => item.action)).size).toBe(ranked.length);
  expect(new Set(ranked.flatMap(item => item.groups)).size).toBe(
    ranked.flatMap(item => item.groups).length,
  );
  expect(
    selectRecommendations(result.candidates, {
      [ranked[0].id]: 'dismissed',
    }).map(item => item.id),
  ).not.toContain(ranked[0].id);
  expect(
    result.candidates.find(item => item.id === ranked[0].id)?.evidence,
  ).toBe(ranked[0].evidence);
});

test('registry IDs, destinations, and linked scientific rationales are complete and bounded', () => {
  expect(new Set(recommendationKnowledgeBase.map(entry => entry.id)).size).toBe(
    recommendationKnowledgeBase.length,
  );
  expect(recommendationKnowledgeBase.length).toBeGreaterThanOrEqual(50);
  for (const entry of recommendationKnowledgeBase) {
    expect(
      entry.ruleIds.every(id => recommendationRegistry[id].length > 0),
    ).toBe(true);
    expect(
      entry.referenceIds.every(id => recommendationReferences[id]?.url),
    ).toBe(true);
    expect(entry.observation).not.toMatch(
      /diagnos|cognitive decline|addiction|sleep quality improved/i,
    );
  }
});

test('a long night stretch and short night checks get different actions', () => {
  const longNight = snapshot([visit(today, 30, 55)]);
  const checksAtNight = snapshot(
    Array.from({ length: 9 }, (_, i) => visit(today, 35 + i * 1.5, 1)),
  );
  const first = recommendFromSnapshot(longNight, analyse(longNight));
  const second = recommendFromSnapshot(checksAtNight, analyse(checksAtNight));
  expect(
    first.candidates.find(item => item.id === 'night-continuous')?.action,
  ).toContain('out of reach');
  expect(first.candidates.map(item => item.id)).not.toContain('night-checking');
  expect(
    second.candidates.find(item => item.id === 'night-checking')?.action,
  ).toContain('last check');
  expect(second.candidates.map(item => item.id)).not.toContain(
    'night-continuous',
  );
});

test.each([15, 90])(
  'switch volume is separate from a %i second gap',
  seconds => {
    const raw = snapshot(
      Array.from({ length: 22 }, (_, i) =>
        visit(
          today,
          100 + i * (2 + seconds / 60),
          2,
          i % 2 ? 'app.notes' : 'app.reader',
        ),
      ),
    );
    const result = recommendFromSnapshot(raw, analyse(raw));
    const rapid = result.candidates.find(
      item => item.id === 'switch-quick-share',
    );
    const ordinary = result.candidates.find(
      item => item.id === 'switch-frequent-ordinary',
    );
    expect(Boolean(rapid)).toBe(seconds === 15);
    expect(Boolean(ordinary)).toBe(seconds === 90);
    if (rapid) {
      const message = buildRecommendationMessage(rapid, result.names, String);
      expect(message.observation).toBe(
        '21 of 21 app switches had a gap of 30 seconds or less.',
      );
    }
  },
);

test('logged daily growth without a long stretch only supports the daily-use action', () => {
  const raw = snapshot([
    visit('2026-06-17', 60, 5),
    ...Array.from({ length: 6 }, (_, i) => visit(today, 60 + i * 120, 8)),
  ]);
  const ids = recommendFromSnapshot(raw, analyse(raw)).candidates.map(
    item => item.id,
  );
  expect(ids).toContain('usage-matched-rise');
  expect(ids).not.toContain('continuous-prolonged');
  expect(ids).not.toContain('continuous-single-visit');
});

test('app growth and checks must belong to the same app in one matched window', () => {
  const checks = Array.from({ length: 8 }, (_, i) =>
    visit(today, 60 + i * 4, 3),
  );
  const raw = snapshot([visit('2026-06-17', 60, 6), ...checks]);
  const same = recommendFromSnapshot(raw, analyse(raw));
  const match = same.candidates.find(
    item => item.id === 'combined-app-use-checks',
  );
  expect(match?.evidence.map(item => item.apps)).toEqual([
    ['app.reader'],
    ['app.reader'],
  ]);
  const unrelated = snapshot([
    visit('2026-06-17', 60, 6),
    visit('2026-06-17', 200, 23, 'app.notes'),
    ...checks.map(item => ({ ...item, packageName: 'app.notes' })),
    visit(today, 200, 21),
    visit(today, 260, 6),
    visit(today, 300, 4),
  ]);
  expect(
    recommendFromSnapshot(unrelated, analyse(unrelated)).candidates.map(
      item => item.id,
    ),
  ).not.toContain('combined-app-use-checks');
});
