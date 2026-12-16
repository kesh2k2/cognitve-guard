import React from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  DeviceEventEmitter,
  Modal,
  NativeModules,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as RN from 'react-native';
import { act, create } from 'react-test-renderer';
import type { ReactTestRenderer } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Circle, Line, Path, Stop } from 'react-native-svg';
import { MotionProvider } from '../../src/components/motion';
import RiskScreen from '../../src/screens/risk/RiskScreen';
import {
  PreferencesProvider,
  usePreferences,
} from '../../src/services/preferences/PreferencesProvider';
import { PermissionProvider } from '../../src/services/permissions/PermissionProvider';
import {
  ThemeAreaProvider,
  ThemeProvider,
} from '../../src/theme/ThemeProvider';
import { mix, paletteOptions, resolveTheme } from '../../src/theme/appearance';
import type {
  AppearanceMode,
  AppearancePreferences,
  PaletteId,
} from '../../src/theme/appearance';
import { assessRiskEvidence } from '../../src/services/risk/riskScoringService';
import { assessCoverageAwareRisk } from '../../src/services/risk/riskCoverageAssessment';
import { defaultRiskConfig } from '../../src/services/risk/riskConfig';
import { classifyRisk } from '../../src/services/risk/riskNormalisation';
import { createRiskCheckpoint } from '../../src/services/risk/riskCheckpoint';
import { analyseRiskHistory } from '../../src/services/risk/riskTrendService';
import { explainRiskInsight } from '../../src/services/risk/riskInsightExplanation';
import {
  evaluateRiskActionEvidence,
  selectRiskActions,
} from '../../src/services/risk/riskActionService';
import type { RiskPeriod } from '../../src/services/risk/riskTypes';
import {
  chartSegments,
  contributionShare,
  targetDuration,
} from '../../src/screens/risk/riskPresentation';
import {
  day,
  eligibleRawFixture,
  evidenceFor,
  formulaEvidence,
  midnight,
  minute,
  now,
  rawFixture,
  visit,
  withDailyObservationGaps,
} from '../../test-support/riskFixtures';

const mockRefresh = jest.fn();
const mockInvalidate = jest.fn();
const mockNavigate = jest.fn();
const mockPush = jest.fn();
const mockPop = jest.fn();
let mockFocused = true;
let mockPeriod: RiskPeriod;
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockFocused,
  useNavigation: () => ({
    navigate: mockNavigate,
    push: mockPush,
    popTo: mockPop,
  }),
}));
jest.mock('../../src/services/risk/riskInsightService', () => ({
  createRiskInsightService: () => ({
    refresh: () => mockRefresh(mockPeriod),
    invalidate: mockInvalidate,
    setRequest: ({ period }: { period: RiskPeriod }) => {
      mockPeriod = period;
    },
  }),
  readRetrospectiveRiskScenario: jest.fn(),
}));

const mockUsage = jest.fn();
const mockAppearance = jest.fn();
const mockSetTarget = jest.fn();
const mockClearTarget = jest.fn();
const mockFeedback = jest.fn();
let storedMs: number | null;
let screen: ReactTestRenderer;
let changeAppearance: (value: AppearancePreferences) => Promise<void>;
let colorScheme: 'light' | 'dark';
const initialModules = {
  AppSettingsModule: NativeModules.AppSettingsModule,
  UsageStatsModule: NativeModules.UsageStatsModule,
  AccessibilityModule: NativeModules.AccessibilityModule,
  OverlayModule: NativeModules.OverlayModule,
};
function view(
  period: RiskPeriod = 'week',
  withActions = false,
  snapshot?: ReturnType<typeof rawFixture>,
  coverageAware = false,
) {
  const raw =
    snapshot ??
    rawFixture(
      period,
      withActions
        ? [-5, -4, -3, -2, -1].flatMap(offset => [
            visit(offset, 22 * 60, 52, 'one'),
            visit(offset, 23 * 60, 25, 'two'),
          ])
        : [],
    );
  const strict = assessRiskEvidence(
    period === 'week' && !snapshot
      ? formulaEvidence()
      : evidenceFor(raw, period),
    storedMs === null ? undefined : { durationMs: storedMs },
  );
  const assessment = coverageAware
    ? assessCoverageAwareRisk(
        raw,
        strict,
        storedMs === null ? undefined : { durationMs: storedMs },
      )
    : strict;
  const target = {
    durationMs: storedMs,
    revision: 1,
    identity: `daily-ms:${storedMs ?? 'absent'}:revision:1`,
  };
  const checkpoint = createRiskCheckpoint(strict, target);
  const past =
    checkpoint &&
    [-14, -21].map(offset => ({
      ...checkpoint,
      id: `checkpoint-${offset}`,
      referenceAtMs: midnight(day(offset)),
      referenceDate: day(offset),
      startDate: day(offset - 6),
      endDate: day(offset - 1),
      snapshotAtMs: midnight(day(offset)) + minute,
      score: 62,
    }));
  const history = checkpoint
    ? analyseRiskHistory(checkpoint, past ?? [])
    : null;
  const explanation = explainRiskInsight(assessment, history);
  const detected = withActions
    ? evaluateRiskActionEvidence(raw, assessment)
    : null;
  return {
    status: 'available',
    period,
    assessment,
    target,
    checkpoint,
    explanation,
    history,
    write: 'saved',
    historyPage: { next: null, reason: null, invalidRecords: 0 },
    source: {},
    actions: selectRiskActions(detected, assessment, {}),
    actionEvidence: detected && { ...detected, names: [...detected.names] },
  } as const;
}
function PreferencesProbe() {
  changeAppearance = usePreferences().saveAppearance;
  return null;
}
function tree() {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 800 },
        insets: { top: 0, right: 0, bottom: 0, left: 0 },
      }}
    >
      <PermissionProvider>
        <PreferencesProvider>
          <ThemeProvider>
            <ThemeAreaProvider area="dashboard">
              <MotionProvider>
                <PreferencesProbe />
                <RiskScreen />
              </MotionProvider>
            </ThemeAreaProvider>
          </ThemeProvider>
        </PreferencesProvider>
      </PermissionProvider>
    </SafeAreaProvider>
  );
}
const visible = (text: string) =>
  screen.root.findAllByType(Text).some(node => {
    const children = node.props.children;
    return (
      (Array.isArray(children) &&
      children.every(child => typeof child === 'string')
        ? children.join('')
        : children) === text
    );
  });
const section = (testID: string) =>
  screen.root.findAllByType(View).find(node => node.props.testID === testID);
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, blue] = [1, 3, 5].map(index => {
      const value = parseInt(hex.slice(index, index + 2), 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}
const press = async (label: string) => {
  const button = screen.root
    .findAll(node => typeof node.props.onPress === 'function')
    .find(
      node =>
        node.props.testID === label ||
        node.props.accessibilityLabel === label ||
        node.findAllByType(Text).some(child => child.props.children === label),
    );
  if (!button) throw new Error(`Missing control ${label}`);
  await act(async () => {
    button.props.onPress();
  });
};
beforeEach(() => {
  jest
    .useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
    .setSystemTime(now);
  jest.replaceProperty(Platform, 'OS', 'android');
  AppState.currentState = 'active';
  storedMs = 240 * minute;
  mockFocused = true;
  colorScheme = 'light';
  jest.spyOn(RN, 'useColorScheme').mockImplementation(() => colorScheme);
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(true);
  mockUsage.mockReset().mockResolvedValue(true);
  mockAppearance.mockReset().mockResolvedValue(true);
  mockRefresh
    .mockReset()
    .mockImplementation(async (period: RiskPeriod) => view(period));
  mockSetTarget.mockReset().mockImplementation(async (durationMs: number) => {
    storedMs = durationMs;
    return { durationMs, revision: 2 };
  });
  mockClearTarget.mockReset().mockImplementation(async () => {
    storedMs = null;
    return { durationMs: null, revision: 3 };
  });
  mockFeedback
    .mockReset()
    .mockImplementation(async (id: string, choice: string) => ({
      [id]: choice,
    }));
  Object.assign(NativeModules, {
    AppSettingsModule: {
      getLocalPreferences: async () => ({
        appearanceMode: 'light',
        dashboardTheme: 'emerald',
        usageTheme: 'pastel',
      }),
      saveAppearance: mockAppearance,
      hasNotificationPermission: async () => false,
      getRiskDailyTarget: async () => ({ durationMs: storedMs, revision: 1 }),
      setRiskDailyTarget: mockSetTarget,
      clearRiskDailyTarget: mockClearTarget,
      saveRecommendationFeedback: mockFeedback,
      resetRecommendationFeedback: async () => ({}),
    },
    UsageStatsModule: { hasUsageAccess: mockUsage },
    AccessibilityModule: { hasAccessibilityPermission: async () => false },
    OverlayModule: { hasOverlayPermission: async () => false },
  });
});
afterEach(async () => {
  await act(() => screen?.unmount());
  Object.assign(NativeModules, initialModules);
  jest.restoreAllMocks();
  jest.useRealTimers();
  jest.clearAllMocks();
});

test('live appearance updates every Dashboard palette in Light, Dark and both System schemes without a risk refresh', async () => {
  await act(async () => {
    screen = create(tree());
  });
  await press('risk-indicator-N');
  await press('Close');
  await press('Advanced Risk Analysis');
  await press('risk-indicator-N');
  for (const palette of Object.keys(paletteOptions) as PaletteId[]) {
    for (const [mode, system] of [
      ['light', 'dark'],
      ['dark', 'light'],
      ['system', 'light'],
      ['system', 'dark'],
    ] as const) {
      colorScheme = system;
      await act(async () => {
        await changeAppearance({
          appearanceMode: mode as AppearanceMode,
          dashboardTheme: palette,
          usageTheme: 'pastel',
        });
        screen.update(tree());
      });
      const dark = mode === 'dark' || (mode === 'system' && system === 'dark');
      const ui = resolveTheme(palette, dark, 'dashboard');
      expect(contrast(ui.text, ui.surface)).toBeGreaterThan(4.5);
      expect(contrast(ui.secondary, ui.modalBackground)).toBeGreaterThan(4.5);
      expect(contrast(ui.primary, ui.selected)).toBeGreaterThan(4.5);
      expect(
        StyleSheet.flatten(section('risk-screen')?.props.style).backgroundColor,
      ).toBe(mix(ui.background, ui.selected, dark ? 0.36 : 0.27));
      expect(
        StyleSheet.flatten(section('risk-header')?.props.style).backgroundColor,
      ).toBe(ui.selected);
      expect(
        StyleSheet.flatten(section('risk-sheet')?.props.style).backgroundColor,
      ).toBe(ui.modalBackground);
      expect(
        screen.root
          .findAllByType(Stop)
          .some(node => node.props.stopColor === ui.chartSeries),
      ).toBe(true);
      expect(
        screen.root
          .findAllByType(Line)
          .some(node => node.props.stroke === ui.chartGrid),
      ).toBe(true);
      expect(
        screen.root
          .findAllByType(Circle)
          .some(node => node.props.fill === ui.elevated),
      ).toBe(true);
      expect(
        screen.root
          .findAll(node => typeof node.props.onPress === 'function')
          .some(node => node.props.testID === 'risk-indicator-N'),
      ).toBe(true);
    }
  }
  expect(mockAppearance).toHaveBeenCalledTimes(28);
  expect(mockRefresh).toHaveBeenCalledTimes(1);
});

test('switches from the default Week and ignores stale out-of-order period responses', async () => {
  let finish!: (result: ReturnType<typeof view>) => void;
  mockRefresh.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  await act(async () => {
    screen = create(tree());
  });
  expect(mockRefresh).toHaveBeenCalledWith('week');
  await press('Today');
  expect(visible("Today's Screen Time")).toBe(true);
  await act(async () => {
    finish(view('week'));
  });
  expect(visible("Today's Screen Time")).toBe(true);
  storedMs = 60 * minute;
  mockRefresh.mockResolvedValueOnce(
    view('month', false, eligibleRawFixture('month')),
  );
  await press('Month');
  expect(mockRefresh).toHaveBeenLastCalledWith('month');
  expect(visible("Today's Screen Time")).toBe(false);
  expect(visible('High score')).toBe(true);
  expect(visible('29 eligible completed dates')).toBe(true);
  await press('Week');
  expect(mockRefresh).toHaveBeenLastCalledWith('week');
  expect(visible('6 eligible completed dates')).toBe(true);
});

const gaugeFill = () =>
  screen.root
    .findAllByType(Path)
    .find(node => node.props.testID === 'risk-gauge-fill');

test('reopens Risk with a fresh assessment for the selected period', async () => {
  await act(async () => {
    screen = create(tree());
  });
  await press('Today');
  await press('Edit target');
  expect(section('risk-sheet')).toBeDefined();

  mockFocused = false;
  await act(async () => screen.update(tree()));
  expect(section('risk-score')).toBeUndefined();
  expect(mockRefresh).toHaveBeenCalledTimes(2);

  mockRefresh.mockResolvedValueOnce(
    view('today', false, rawFixture('today', [visit(0, 60, 141)])),
  );
  mockFocused = true;
  await act(async () => screen.update(tree()));
  expect(mockRefresh).toHaveBeenCalledTimes(3);
  expect(mockRefresh).toHaveBeenLastCalledWith('today');
  expect(visible('2h 21m recorded')).toBe(true);
  expect(section('risk-sheet')).toBeUndefined();
});

test('pull to refresh rereads the selected period and replaces unavailable assessments', async () => {
  storedMs = 60 * minute;
  mockRefresh.mockImplementation(async period =>
    view(period, false, {
      ...rawFixture(period),
      observed: [],
    }),
  );
  await act(async () => {
    screen = create(tree());
  });
  const refreshSelected = async (period: RiskPeriod) => {
    await act(async () => {
      screen.root.findByType(RefreshControl).props.onRefresh();
    });
    expect(mockRefresh).toHaveBeenLastCalledWith(period);
  };

  for (const [label, period] of [
    ['Week', 'week'],
    ['Month', 'month'],
  ] as const) {
    await press(label);
    expect(visible('Assessment Not Ready')).toBe(true);
    mockRefresh.mockResolvedValueOnce(
      view(period, false, eligibleRawFixture(period)),
    );
    await refreshSelected(period);
    expect(
      screen.root.findAllByProps({
        accessibilityLabel: 'Risk score 84.4 out of 100, High',
      }),
    ).not.toHaveLength(0);
  }

  await press('Today');
  expect(visible('Screen time unavailable')).toBe(true);
  mockRefresh.mockResolvedValueOnce(
    view('today', false, rawFixture('today', [visit(0, 60, 30)])),
  );
  await refreshSelected('today');
  expect(
    screen.root.findAllByProps({
      accessibilityLabel: '50% of daily target used',
    }),
  ).not.toHaveLength(0);
});

test.each([
  [0, 'Lower'],
  [20, 'Lower'],
  [25, 'Moderate'],
  [45, 'Moderate'],
  [50, 'Elevated'],
  [62.5, 'Elevated'],
  [75, 'High'],
  [85, 'High'],
  [100, 'High'],
])('renders score %s and animates to its exact %s arc', async (score, band) => {
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  const timing = jest.spyOn(Animated, 'timing');
  const result = view();
  mockRefresh.mockResolvedValueOnce({
    ...result,
    assessment: {
      ...result.assessment,
      overall: {
        ...result.assessment.overall,
        score,
        displayScore: score,
        classification: classifyRisk(score, defaultRiskConfig),
      },
    },
  });
  await act(async () => {
    screen = create(tree());
  });
  await act(async () => {
    jest.advanceTimersByTime(900);
  });
  expect(
    screen.root.findAllByProps({
      accessibilityLabel: `Risk score ${score} out of 100, ${band}`,
    }),
  ).not.toHaveLength(0);
  expect(visible(`${band} score`)).toBe(true);
  expect(timing).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ toValue: score, duration: 520 }),
  );
  if (score === 0) expect(gaugeFill()).toBeUndefined();
  else
    expect(gaugeFill()?.props.strokeDashoffset).toBeCloseTo(
      Math.PI * 104 * (1 - score / 100),
    );
});

test.each([
  [141, 240, '58.75', '1h 39m remaining', 58.75],
  [240, 240, '100', 'Daily target reached · 0s remaining', 100],
  [300, 240, '125', '1h over target', 100],
  [0, 240, '0', '4h remaining', 0],
] as const)(
  'Today shows %s recorded minutes against %s target minutes',
  async (minutes, targetMinutes, percentage, difference, fill) => {
    storedMs = targetMinutes * minute;
    const raw = rawFixture('today', minutes ? [visit(0, 60, minutes)] : []);
    await act(async () => {
      screen = create(tree());
    });
    mockRefresh.mockResolvedValueOnce(view('today', false, raw));
    await press('Today');
    expect(
      screen.root.findAllByProps({
        accessibilityLabel: `${percentage}% of daily target used`,
      }),
    ).not.toHaveLength(0);
    expect(visible(difference)).toBe(true);
    expect(visible('4h daily target')).toBe(true);
    expect(section('risk-classification')).toBeUndefined();
    if (fill === 0) expect(gaugeFill()).toBeUndefined();
    else
      expect(gaugeFill()?.props.strokeDashoffset).toBeCloseTo(
        Math.PI * 104 * (1 - fill / 100),
      );
  },
);

test('Today counts ongoing screen time once when completed time is unknown or overlaps', async () => {
  await act(async () => {
    screen = create(tree());
  });
  const active = {
    packageName: 'a',
    startMs: now - 60 * minute,
    endMs: now,
  };
  const raw = rawFixture('today', []);
  mockRefresh.mockResolvedValueOnce(
    view('today', false, { ...raw, observed: [active], provisional: active }),
  );
  await press('Today');
  expect(visible('1h recorded')).toBe(true);
  expect(visible('Includes 1h ongoing')).toBe(true);
  expect(visible('Some screen time may be missing.')).toBe(true);
  expect(
    screen.root.findAllByProps({
      accessibilityLabel: '25% of daily target used',
    }),
  ).not.toHaveLength(0);

  mockRefresh.mockResolvedValueOnce(
    view('today', false, {
      ...raw,
      provisional: active,
      sessions: [visit(0, 11 * 60 - 30, 60)],
    }),
  );
  await act(async () => {
    DeviceEventEmitter.emit('CognitiveGuardUsageHistoryChanged');
  });
  expect(visible('1h 30m recorded')).toBe(true);
  expect(
    screen.root.findAllByProps({
      accessibilityLabel: '37.5% of daily target used',
    }),
  ).not.toHaveLength(0);
});

test('shows a recorded activity gauge and keeps uncertainty in Advanced Risk Analysis', async () => {
  storedMs = 60 * minute;
  for (const period of ['week', 'month'] as const) {
    mockRefresh.mockResolvedValueOnce(
      view(period, false, withDailyObservationGaps(period), true),
    );
  }
  await act(async () => {
    screen = create(tree());
  });
  expect(visible('Recorded Activity Risk')).toBe(true);
  expect(visible('Limited data · Based on recorded activity')).toBe(true);
  expect(visible('6 completed dates assessed')).toBe(true);
  expect(visible('High score')).toBe(true);
  expect(
    screen.root.findAllByProps({
      accessibilityLabel: 'Recorded activity risk index 84.4 out of 100, High',
    }),
  ).not.toHaveLength(0);
  expect(visible('Possible score on the assessed dates · 55–95 / 100')).toBe(
    false,
  );
  await press('Advanced Risk Analysis');
  expect(visible('Possible score on the assessed dates · 55–95 / 100')).toBe(
    true,
  );
  await press('Month');
  expect(visible('29 completed dates assessed')).toBe(true);
  expect(visible('Recorded Activity Risk')).toBe(true);
});

test('Today offers target setup and keeps missing observation distinct from zero', async () => {
  storedMs = null;
  await act(async () => {
    screen = create(tree());
  });
  const raw = rawFixture('today', [visit(0, 60, 141)]);
  mockRefresh.mockResolvedValueOnce(view('today', false, raw));
  await press('Today');
  expect(visible('2h 21m recorded')).toBe(true);
  expect(gaugeFill()).toBeUndefined();
  await press('Set Daily Target');
  expect(section('risk-sheet')).toBeDefined();
  await press('Cancel');
  storedMs = 240 * minute;
  mockRefresh.mockResolvedValueOnce(
    view('today', false, { ...raw, sessions: [], observed: [] }),
  );
  await act(async () =>
    DeviceEventEmitter.emit('CognitiveGuardUsageHistoryChanged'),
  );
  expect(visible('Screen time unavailable')).toBe(true);
  expect(gaugeFill()).toBeUndefined();
});

test('animates Today to the capped fill while keeping the actual above-target reading', async () => {
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  const timing = jest.spyOn(Animated, 'timing');
  await act(async () => {
    screen = create(tree());
  });
  timing.mockClear();
  mockRefresh.mockResolvedValueOnce(
    view('today', false, rawFixture('today', [visit(0, 60, 300)])),
  );
  await press('Today');
  expect(timing).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ toValue: 100, duration: 520 }),
  );
  await act(async () => {
    jest.advanceTimersByTime(900);
  });
  expect(gaugeFill()?.props.strokeDashoffset).toBe(0);
  expect(
    screen.root.findAllByProps({
      accessibilityLabel: '125% of daily target used',
    }),
  ).not.toHaveLength(0);
});

test('shows the actual readiness blockers when high aggregate coverage still has no eligible dates', async () => {
  mockRefresh.mockResolvedValueOnce(
    view('week', false, withDailyObservationGaps('week')),
  );
  await act(async () => {
    screen = create(tree());
  });
  expect(visible('Assessment Not Ready')).toBe(true);
  expect(visible('0 eligible completed dates')).toBe(true);
  expect(
    visible(
      'Requires at least 3 fully observed completed dates with eligible records.',
    ),
  ).toBe(true);
  expect(visible('Observation is incomplete on 6 completed dates.')).toBe(true);
  expect(gaugeFill()).toBeUndefined();
  await press('Advanced Risk Analysis');
  await press('View evidence details');
  expect(visible('No eligible completed dates.')).toBe(true);
});

test('updates and clears the optional target using existing persistence and fresh assessments', async () => {
  await act(async () => {
    screen = create(tree());
  });
  await press('Edit target');
  await act(async () => {
    screen.root
      .findAllByType(TextInput)
      .find(node => node.props.accessibilityLabel === 'Hours')!
      .props.onChangeText('5');
  });
  await press('Save target');
  expect(mockSetTarget).toHaveBeenCalledWith(300 * minute);
  await press('Edit target');
  await press('Clear target');
  expect(mockClearTarget).toHaveBeenCalledTimes(1);
  expect(visible('Set target')).toBe(true);
  expect(visible('Assessment Not Ready')).toBe(true);
  await press('Advanced Risk Analysis');
  expect(section('risk-contributions')).toBeDefined();
  expect(mockRefresh).toHaveBeenCalledTimes(3);
});

test('hides protected details on permission revocation and removes old history on deletion', async () => {
  await act(async () => {
    screen = create(tree());
  });
  await press('risk-indicator-N');
  expect(section('risk-sheet')).toBeDefined();
  mockUsage.mockResolvedValue(false);
  await act(async () =>
    DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'),
  );
  expect(section('risk-sheet')).toBeUndefined();
  expect(section('risk-score')).toBeUndefined();
  expect(visible('Usage Access required')).toBe(true);
  mockUsage.mockResolvedValue(true);
  await act(async () =>
    DeviceEventEmitter.emit('CognitiveGuardUsageAccessChanged'),
  );
  expect(section('risk-score')).toBeDefined();
  mockRefresh.mockResolvedValueOnce({
    status: 'unavailable',
    period: 'week',
    reasons: ['SOURCE_UNAVAILABLE'],
  });
  await act(async () =>
    DeviceEventEmitter.emit('CognitiveGuardUsageHistoryChanged'),
  );
  expect(section('risk-score')).toBeUndefined();
  expect(visible('Could not load the assessment')).toBe(true);
});

test('supports recommendation navigation and reduced motion without fetching again for appearance navigation', async () => {
  const result = view('week', true);
  mockRefresh.mockResolvedValue(result);
  const timing = jest.spyOn(Animated, 'timing');
  await act(async () => {
    screen = create(tree());
  });
  const first = result.actions.primary[0];
  expect(first).toBeDefined();
  await press(`risk-action-${first.id}`);
  expect(screen.root.findByType(Modal).props.animationType).toBe('none');
  expect(section('risk-sheet')).toBeDefined();
  await press('Based on your records');
  await press('Open supporting analytics');
  expect(mockPush.mock.calls.length + mockPop.mock.calls.length).toBe(1);
  await press('Appearance settings');
  expect(mockNavigate).toHaveBeenCalledWith('AppearanceThemes');
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(timing).not.toHaveBeenCalled();
});

test('plot gaps and zero contributions stay mathematically distinct from missing data', () => {
  const data = view();
  expect(contributionShare(0, 0)).toBeNull();
  expect(contributionShare(0, null)).toBeNull();
  const rows = data.explanation.contributions;
  expect(rows.reduce((sum, item) => sum + item.points, 0)).toBeCloseTo(
    data.assessment.overall.score!,
    10,
  );
  expect(
    rows.reduce(
      (sum, item) =>
        sum + contributionShare(item.points, data.assessment.overall.score)!,
      0,
    ),
  ).toBeCloseTo(1);
  expect(
    chartSegments(data.history!.trend.records).map(group => group.length),
  ).toEqual([2, 1]);
  expect(targetDuration('24', '00')).toBe(86_400_000);
  expect(targetDuration('24', '01')).toBeNull();
  expect(targetDuration('1', '60')).toBeNull();
});

test('shows a valid zero as Lower with no donut distribution and a missing score separately', async () => {
  const result = view();
  const zero = {
    ...result,
    assessment: {
      ...result.assessment,
      overall: {
        ...result.assessment.overall,
        score: 0,
        displayScore: 0,
        classification: 'LOWER' as const,
      },
    },
    explanation: {
      ...result.explanation,
      contributions: result.explanation.contributions.map(row => ({
        ...row,
        score: 0,
        points: 0,
      })),
    },
  };
  mockRefresh.mockResolvedValueOnce(zero);
  await act(async () => {
    screen = create(tree());
  });
  expect(visible('Lower score')).toBe(true);
  await press('Advanced Risk Analysis');
  expect(
    visible('All contributions are zero. There is no percentage split.'),
  ).toBe(true);
  storedMs = null;
  await act(async () =>
    DeviceEventEmitter.emit('CognitiveGuardUsageHistoryChanged'),
  );
  expect(visible('Assessment Not Ready')).toBe(true);
  expect(visible('Lower score')).toBe(false);
  expect(visible('Late-night Phone Use')).toBe(true);
});

test('chart and comparison disclosure actions do not request more evidence', async () => {
  await act(async () => {
    screen = create(tree());
  });
  expect(section('risk-history')).toBeUndefined();
  await press('Advanced Risk Analysis');
  await press('Earlier point');
  await press('View recorded checkpoints');
  await press('View evidence details');
  expect(mockRefresh).toHaveBeenCalledTimes(1);
});

test('local midnight expires an open assessment without a scheduled risk calculation', async () => {
  await act(async () => {
    screen = create(tree());
  });
  const localNow = new Date();
  const nextDay = new Date(
    localNow.getFullYear(),
    localNow.getMonth(),
    localNow.getDate() + 1,
  );
  await act(async () => {
    jest.advanceTimersByTime(nextDay.getTime() - localNow.getTime());
  });
  expect(section('risk-score')).toBeUndefined();
  expect(visible('Could not load the assessment')).toBe(true);
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  await press('Try again');
  expect(mockRefresh).toHaveBeenCalledTimes(2);
});

test('feedback reranks eligible actions locally without reading another assessment', async () => {
  const result = view('week', true);
  mockRefresh.mockResolvedValue(result);
  await act(async () => {
    screen = create(tree());
  });
  const first = result.actions.primary[0];
  await press(`risk-action-${first.id}`);
  const dismiss = screen.root.findAll(
    node =>
      typeof node.props.onPress === 'function' &&
      node.props.accessibilityLabel?.startsWith('Dismiss · '),
  )[0];
  expect(dismiss).toBeDefined();
  await act(async () => {
    dismiss.props.onPress();
  });
  expect(mockFeedback).toHaveBeenCalledWith(first.id, 'dismissed');
  expect(
    screen.root.findAllByProps({ testID: `risk-action-${first.id}` }),
  ).toHaveLength(0);
  expect(mockRefresh).toHaveBeenCalledTimes(1);
});

test('returning from Appearance requests a fresh assessment through the existing gate', async () => {
  await act(async () => {
    screen = create(tree());
  });
  await press('Appearance settings');
  expect(mockNavigate).toHaveBeenCalledWith('AppearanceThemes');
  mockFocused = false;
  await act(async () => {
    screen.update(tree());
  });
  expect(section('risk-score')).toBeUndefined();
  mockFocused = true;
  await act(async () => {
    screen.update(tree());
  });
  expect(section('risk-score')).toBeDefined();
  expect(mockRefresh).toHaveBeenCalledTimes(2);
});
