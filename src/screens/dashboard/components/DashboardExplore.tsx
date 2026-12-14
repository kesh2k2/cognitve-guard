import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import LineIcon from '../../../components/icons/LineIcon';
import type { LineIconName } from '../../../components/icons/LineIcon';
import { metricLabels } from '../../../components/analytics/metricHelp';
import type {
  AppUsageFeature,
  BehaviourPattern,
} from '../../../navigation/types';
import { appFeatureLabels } from '../../../navigation/usageDestinations';
import { dashboardColors, dashboardTints } from '../dashboardTheme';
import { DashboardHeading, DashboardPanel } from './DashboardPanel';
import {useThemedStyles, useUiTheme} from '../../../theme/ThemeProvider';
import {useGentleLayout} from '../../../components/motion';

export type ExploreDestination =
  | { kind: 'activity' | 'history' | 'behaviour' | 'story' | 'baseline' | 'switching' }
  | { kind: 'app'; feature: AppUsageFeature }
  | { kind: 'pattern'; pattern: BehaviourPattern };

type Feature = {
  label: string;
  icon: LineIconName;
  destination: ExploreDestination;
};
const groups: {
  label: string;
  tone: keyof typeof dashboardTints;
  intro: string;
  features: Feature[];
}[] = [
  {
    label: 'Apps and activity',
    tone: 'mint',
    intro: 'See which apps you use and when.',
    features: [
      {
        label: 'Daily Activity',
        icon: 'phone',
        destination: { kind: 'activity' },
      },
      {
        label: appFeatureLabels.app,
        icon: 'chart',
        destination: { kind: 'app', feature: 'app' },
      },
      {
        label: appFeatureLabels.night,
        icon: 'moon',
        destination: { kind: 'app', feature: 'night' },
      },
      {
        label: appFeatureLabels.hourly,
        icon: 'clock',
        destination: { kind: 'app', feature: 'hourly' },
      },
      {
        label: appFeatureLabels.timeline,
        icon: 'returns',
        destination: { kind: 'app', feature: 'timeline' },
      },
      {
        label: appFeatureLabels.heatmap,
        icon: 'sessions',
        destination: { kind: 'app', feature: 'heatmap' },
      },
    ],
  },
  {
    label: 'Habits and patterns',
    tone: 'violet',
    intro: 'Explore app visits, reopens and switches.',
    features: [
      {
        label: metricLabels.reopens,
        icon: 'returns',
        destination: { kind: 'pattern', pattern: 'reopening' },
      },
      {
        label: metricLabels.checking,
        icon: 'repeat',
        destination: { kind: 'pattern', pattern: 'checking' },
      },
      {
        label: metricLabels.switching,
        icon: 'sessions',
        destination: { kind: 'switching' },
      },
      {
        label: metricLabels.short,
        icon: 'layers',
        destination: { kind: 'pattern', pattern: 'fragmentation' },
      },
      {
        label: 'Continuous Usage Patterns',
        icon: 'hourglass',
        destination: { kind: 'pattern', pattern: 'continuous' },
      },
      {
        label: 'Behaviour Intelligence',
        icon: 'brain',
        destination: { kind: 'behaviour' },
      },
    ],
  },
  {
    label: 'History and comparisons',
    tone: 'blue',
    intro: 'Review past activity and your digital story.',
    features: [
      {
        label: 'Personal Usage Comparisons',
        icon: 'chart',
        destination: { kind: 'baseline' },
      },
      {
        label: 'Usage History',
        icon: 'calendar',
        destination: { kind: 'history' },
      },
      {
        label: 'Your Personal Insights',
        icon: 'report',
        destination: { kind: 'story' },
      },
    ],
  },
];

export default function DashboardExplore({
  onOpen,
}: {
  onOpen: (destination: ExploreDestination) => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const [expanded, setExpanded] = useState<string | null>(null);
  const layout = useGentleLayout();
  return (
    <DashboardPanel>
      <DashboardHeading title="Explore Your Digital Habits" icon="bolt" />
      {groups.map(({ label, tone, intro, features }) => {
        const tint = dashboardTints[tone];
        const open = expanded === label;
        return (
          <View key={label} style={styles.group}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint={intro}
              accessibilityState={{ expanded: open }}
              onPress={() => {layout(); setExpanded(open ? null : label);}}
              style={[
                styles.groupButton,
                { backgroundColor: ui.paint(tint.end, 'surface'), borderColor: ui.paint(tint.border, 'border') },
              ]}
            >
              <View style={styles.groupCopy}>
                <Text style={styles.groupTitle}>{label}</Text>
                <Text style={styles.groupSubtitle}>{intro}</Text>
              </View>
              <View style={open && styles.expanded}>
                <LineIcon name="chevron" color={ui.paint(tint.icon, 'graphic')} size={17} />
              </View>
            </Pressable>
            {open && (
              <View style={styles.tiles}>
                {features.map(feature => (
                  <Pressable
                    key={feature.label}
                    accessibilityRole="button"
                    accessibilityLabel={feature.label}
                    accessibilityHint={
                      feature.destination.kind === 'app'
                        ? 'Choose an app to continue'
                        : undefined
                    }
                    onPress={() => onOpen(feature.destination)}
                    style={({ pressed }) => [
                      styles.tile,
                      { borderColor: ui.paint(tint.border, 'border') },
                      pressed && styles.pressed,
                    ]}
                  >
                    <LineIcon name={feature.icon} color={ui.paint(tint.icon, 'graphic')} size={18} />
                    <Text style={styles.tileText}>{feature.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </DashboardPanel>
  );
}

const stylesBase = StyleSheet.create({
  group: { gap: 6 },
  groupButton: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    minHeight: 48,
    padding: 9,
  },
  groupCopy: { flex: 1, gap: 2 },
  groupTitle: { fontWeight: '700', fontSize: 14, color: dashboardColors.ink },
  groupSubtitle: { fontSize: 11, color: dashboardColors.secondary },
  expanded: { transform: [{ rotate: '90deg' }] },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: {
    width: '48%',
    flexGrow: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    padding: 7,
    gap: 5,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tileText: {
    flex: 1,
    fontSize: 12,
    color: dashboardColors.ink,
    fontWeight: '600',
  },
  pressed: { backgroundColor: '#EDF5EF' },
});
