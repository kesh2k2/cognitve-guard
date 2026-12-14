import React from 'react';
import { NativeModules, StyleSheet, Text, View } from 'react-native';
import { act, create } from 'react-test-renderer';
import type { ReactTestRenderer } from 'react-test-renderer';
import { RecommendationCard } from '../../src/screens/usage/behaviour/RecommendationCards';
import { PreferencesProvider } from '../../src/services/preferences/PreferencesProvider';
import type { Recommendation } from '../../src/services/recommendations/recommendationTypes';
import { resolveTheme } from '../../src/theme/appearance';
import {
  effectiveDark,
  ThemeAreaProvider,
  ThemeProvider,
} from '../../src/theme/ThemeProvider';

const startMs = new Date(2026, 5, 18).getTime();
const period = {
  startDate: '2026-06-18',
  endDate: '2026-06-18',
  startMs,
  endMs: startMs + 12 * 60 * 60_000,
};
const recommendation: Recommendation = {
  id: 'fixture',
  category: 'continuous',
  title: 'Take a pause in {app}',
  groups: ['screen-break'],
  observation: 'A long visit appeared in your records.',
  why: 'A stopping point can make it easier to pause.',
  action: 'If convenient, try taking a short break.',
  limitation: 'Recorded use cannot establish continuous attention.',
  destination: 'visits',
  referenceIds: ['autonomy'],
  priority: 0.5,
  period,
  evidence: [
    {
      period,
      metric: 'longAppVisit',
      label: 'Longest full app visit',
      value: 60 * 60_000,
      unit: 'ms',
      apps: ['app.reader'],
      coverage: 1,
      eligibleRecords: 1,
      reliableDays: 0,
      generatedAt: period.endMs,
      source: 'Completed sessions',
      limitations: ['The records describe device use.'],
    },
  ],
};

test.each(['light', 'dark'] as const)(
  'the card uses the active Usage palette in %s mode and exposes its evidence',
  async mode => {
    const original = NativeModules.AppSettingsModule;
    NativeModules.AppSettingsModule = {
      getLocalPreferences: async () => ({
        appearanceMode: mode,
        usageTheme: 'ocean',
      }),
    };
    let tree: ReactTestRenderer | undefined;
    const open = jest.fn();
    try {
      await act(async () => {
        tree = create(
          <PreferencesProvider>
            <ThemeProvider>
              <ThemeAreaProvider area="usage">
                <RecommendationCard
                  item={recommendation}
                  names={new Map([['app.reader', 'Reader']])}
                  onOpen={open}
                />
              </ThemeAreaProvider>
            </ThemeProvider>
          </PreferencesProvider>,
        );
      });
      const root = tree!.root;
      const expected = resolveTheme('ocean', mode === 'dark', 'usage');
      expect(
        root
          .findAllByType(View)
          .some(
            node =>
              StyleSheet.flatten(node.props.style)?.backgroundColor ===
              expected.surface,
          ),
      ).toBe(true);
      expect(
        root
          .findAllByType(Text)
          .some(node => node.props.children === 'Take a pause in Reader'),
      ).toBe(true);
      const button = (label: string) =>
        root
          .findAll(
            node =>
              typeof node.props.onPress === 'function' &&
              node
                .findAllByType(Text)
                .some(text => text.props.children === label),
          )
          .at(-1)!;
      await act(async () => {
        button('Based on your records').props.onPress();
      });
      expect(
        root
          .findAllByType(Text)
          .some(
            node => node.props.children === 'The records describe device use.',
          ),
      ).toBe(true);
      await act(async () => {
        button('Open supporting analytics').props.onPress();
      });
      expect(open).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => tree?.unmount());
      NativeModules.AppSettingsModule = original;
    }
  },
);

test('System appearance resolves the active system colour scheme', () => {
  expect(effectiveDark('system', 'dark')).toBe(true);
  expect(effectiveDark('system', 'light')).toBe(false);
  expect(effectiveDark('light', 'dark')).toBe(false);
});
