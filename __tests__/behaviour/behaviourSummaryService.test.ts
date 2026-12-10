import {prepareBehaviourDataset} from '../../src/services/behaviour/behaviourDataService';
import {calculateBehaviourIntelligence} from '../../src/services/behaviour/behaviourIntelligenceService';
import {createBehaviourSummary} from '../../src/services/behaviour/behaviourSummaryService';
import type {
  BehaviourIntelligenceResult,
  BehaviourQuery,
  PersonalBehaviourBaseline,
} from '../../src/services/behaviour/behaviourTypes';
import type {AppUsageSession} from '../../src/services/usage/usageSessionService';

jest.mock('../../src/services/usage/usageSessionService', () => ({}));

const minute = 60_000;
const app = 'com.example.reader';
const otherApp = 'com.example.notes';
const date = '2026-12-08';
const today = '2026-12-10';
const reference = new Date(2026, 11, 10, 14).getTime();
const overall: BehaviourQuery = {scope: 'overall', startDate: date, endDate: today};
const application: BehaviourQuery = {
  scope: 'application', packageName: app, startDate: date, endDate: today,
};

function visit(offset: number, duration: number, packageName = app, day = 8): AppUsageSession {
  const startTimestamp = new Date(2026, 11, day, 8).getTime() + offset * minute;
  return {
    packageName,
    usageDate: `2026-12-${String(day).padStart(2, '0')}`,
    startTimestamp,
    endTimestamp: startTimestamp + duration * minute,
    durationMs: duration * minute,
  };
}

function history(average: number): PersonalBehaviourBaseline {
  return {
    startDate: '2026-12-01', endDate: '2026-12-07',
    recordedDays: 4, periodDays: 7, averageDailyUsageMs: average * minute,
    averageDailySessions: null, averageFragmentationIndex: null, averageDailyRapidReturns: null,
    averageDailyAppSwitches: null, averageLongestContinuousUsageMs: null, hasSufficientData: true,
  };
}

function analyse(
  records: AppUsageSession[],
  query: BehaviourQuery = overall,
  baseline: PersonalBehaviourBaseline | null = null,
) {
  return calculateBehaviourIntelligence(prepareBehaviourDataset(records, query), baseline, reference);
}

const shortVisits = (gap: number) =>
  Array.from({length: 12}, (_, index) => visit(index * (1 + gap), 1));
const metric = (result: ReturnType<typeof createBehaviourSummary>, id: string) =>
  result.metrics.find(item => item.id === id);

describe('createBehaviourSummary', () => {
  it('maps real daily union time, preserving a missing day and a partial current day', () => {
    const result = analyse([visit(0, 12), visit(0, 7, otherApp, 10)]);
    const summary = createBehaviourSummary(result);
    expect(summary.totalActiveMs).toBe(19 * minute);
    expect(summary.chart).toEqual([
      {date, durationMs: 12 * minute},
      {date: '2026-12-09', durationMs: null},
      {date: today, durationMs: 7 * minute},
    ]);
    expect(metric(summary, 'switches')).toBeDefined();
  });

  it('preserves app-specific usage and hides switching even if a value is supplied', () => {
    const switches = Array.from({length: 12}, (_, index) =>
      visit(index * 2, 1, index % 2 ? otherApp : app));
    const result = analyse(switches, application);
    const overallResult = analyse(switches);
    const summary = createBehaviourSummary({
      ...result, appSwitching: overallResult.appSwitching, insights: overallResult.insights,
    });
    expect(summary.totalActiveMs).toBe(6 * minute);
    expect(metric(summary, 'switches')).toBeUndefined();
    expect(summary.suggestions.some(item => item.icon === 'switches')).toBe(false);
    expect(metric(createBehaviourSummary(overallResult), 'switches')?.value).toBe(11);
  });

  it('uses the short-visit insight and describes the completed-visit denominator', () => {
    const summary = createBehaviourSummary(analyse(shortVisits(10)));
    expect(summary.headline).toBe('Little and often');
    expect(summary.suggestions[0].id).toBe('frequent-short-sessions');
    expect(metric(summary, 'short')).toMatchObject({
      value: 100, detail: expect.stringContaining('12 of 12 completed visits'),
    });
    expect(metric(summary, 'returns')?.value).toBe(0);
  });

  it('uses eligible returns as the rapid-return denominator', () => {
    const summary = createBehaviourSummary(analyse(shortVisits(3).slice(0, 7), application));
    expect(summary.suggestions[0].id).toBe('frequent-rapid-reopening');
    expect(metric(summary, 'returns')).toMatchObject({
      value: 100, detail: expect.stringContaining('6 of 6 recorded returns'),
    });
    expect(metric(summary, 'checks')?.value).toBe(0);
    expect(metric(summary, 'short')?.value).toBeNull();
  });

  it('prioritises repeated checking over short visits that prompt similar actions', () => {
    const result = analyse(shortVisits(1), application);
    expect(result.insights.map(item => item.id)).toContain('frequent-short-sessions');
    const summary = createBehaviourSummary(result);
    expect(summary.suggestions.map(item => item.id)).toEqual(['repeated-checking-pattern']);
    expect(metric(summary, 'checks')?.value).toBe(11);
  });

  it('prioritises a screen break for long active periods and excludes internal gaps', () => {
    const result = analyse([...shortVisits(1), visit(35, 34), visit(69.25, 31)]);
    const summary = createBehaviourSummary(result);
    expect(summary.suggestions.slice(0, 2).map(item => item.id)).toEqual([
      'prolonged-active-usage', 'repeated-checking-pattern',
    ]);
    expect(metric(summary, 'long')?.value).toBe(65 * minute);
    expect(summary.suggestions[0].smallStep).toMatch(/stopping point/);
  });

  it('caps recommendations and ignores duplicate suggestions', () => {
    const switches = Array.from({length: 14}, (_, index) =>
      visit(140 + index * 2, 1, index % 2 ? otherApp : app));
    const result = analyse([visit(0, 75), ...switches], overall, history(40));
    expect(result.insights.filter(item => item.recommendation).length).toBeGreaterThan(3);
    const summary = createBehaviourSummary({...result, insights: [...result.insights, ...result.insights]});
    expect(summary.suggestions.map(item => item.id)).toEqual([
      'prolonged-active-usage', 'frequent-short-sessions', 'application-switching-pattern',
    ]);
  });

  it.each([
    [25, 'increased', '25% higher'],
    [15, 'decreased', '25% lower'],
    [22, 'stable', 'close to your earlier average'],
  ])('compares %i minutes against earlier use and excludes today', (current, direction, copy) => {
    const summary = createBehaviourSummary(
      analyse([visit(0, current), visit(0, 90, app, 10)], overall, history(20)),
    );
    expect(summary.comparison).toMatchObject({direction, current: current * minute, previous: 20 * minute});
    expect(summary.comparison?.text).toContain(copy);
  });

  it('uses absolute change for a zero historical baseline', () => {
    const summary = createBehaviourSummary(analyse([visit(0, 10)], overall, history(0)));
    expect(summary.comparison).toMatchObject({direction: 'increased', previous: 0});
    expect(summary.comparison?.text).toContain('10 min higher');
    expect(summary.comparison?.text).not.toContain('%');
  });

  it('withholds comparisons with sparse history or only partial current days', () => {
    const record = [visit(0, 12)];
    expect(createBehaviourSummary(analyse(record)).comparison).toBeNull();
    const sparse = {...history(20), recordedDays: 1, hasSufficientData: false};
    expect(createBehaviourSummary(analyse(record, overall, sparse)).comparison).toBeNull();
    expect(createBehaviourSummary(
      analyse([visit(0, 12, app, 10)], overall, history(20)),
    ).comparison).toBeNull();
  });

  it('treats no sessions as unknown usage and withholds general engine suggestions', () => {
    const summary = createBehaviourSummary(analyse([]));
    expect(summary).toMatchObject({status: 'empty', totalActiveMs: null, suggestions: []});
    expect(summary.chart.every(day => day.durationMs === null)).toBe(true);
  });

  it('shows limited activity without inventing a recommendation', () => {
    const summary = createBehaviourSummary(analyse([visit(0, 3)]));
    expect(summary).toMatchObject({status: 'insufficient', totalActiveMs: 3 * minute, suggestions: []});
    expect(metric(summary, 'short')?.value).toBeNull();
  });

  it('counts overlapping time once and withholds patterns, comparisons and suggestions', () => {
    const result = analyse([visit(0, 20), visit(10, 25, otherApp)], overall, history(20));
    const summary = createBehaviourSummary(result);
    expect(result.summary.totalDurationMs).toBe(45 * minute);
    expect(summary).toMatchObject({
      status: 'limited', totalActiveMs: 35 * minute, comparison: null, suggestions: [],
    });
    expect(summary.chart[0].durationMs).toBe(35 * minute);
    expect(summary.metrics.every(item => item.value === null)).toBe(true);
    expect(summary.evidence.join(' ')).toContain('overlapping records');
  });

  it('withholds invalid measurements and preserves genuine zero', () => {
    const result = analyse(shortVisits(1));
    const invalid: BehaviourIntelligenceResult = {
      ...result,
      dailyMetrics: [
        {...result.dailyMetrics[0], totalDurationMs: Number.NaN},
        {...result.dailyMetrics[1], totalDurationMs: 0, hasRecordedSessions: true},
        result.dailyMetrics[2],
      ],
      fragmentation: {...result.fragmentation, fragmentationIndex: 110},
      rapidReopening: {...result.rapidReopening, rapidReturnPercentage: -1, repeatedCheckCount: Infinity},
      continuousUsage: {...result.continuousUsage, longestActiveUsageDurationMs: NaN},
    };
    const summary = createBehaviourSummary(invalid);
    expect(summary.chart.map(day => day.durationMs)).toEqual([null, 0, null]);
    expect(summary.totalActiveMs).toBeNull();
    expect(summary.suggestions).toEqual([]);
    for (const id of ['short', 'returns', 'checks', 'long']) {
      expect(metric(summary, id)?.value).toBeNull();
    }
  });

  it('includes clipped active time but leaves boundary-cut visits out of visit measures', () => {
    const crossing = visit(15 * 60 + 58, 4, app, 7);
    const summary = createBehaviourSummary(analyse([crossing, ...shortVisits(10)]));
    expect(summary.totalActiveMs).toBe(14 * minute);
    expect(metric(summary, 'short')?.detail).toContain('12 of 12');
    expect(summary.evidence.join(' ')).toContain('1 visit crossed');
  });
});
