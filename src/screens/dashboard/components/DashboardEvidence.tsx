import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import LineIcon from '../../../components/icons/LineIcon';
import { personalisedInsights } from '../../../services/dashboard/personalisedInsights';
import type {
  InsightDestination,
  PersonalInsight,
} from '../../../services/dashboard/personalisedInsights';
import type { DashboardData } from '../../../services/dashboard/dashboardTypes';
import { useDurationFormat } from '../../../services/preferences/PreferencesProvider';
import { ConnectedAppIcon } from '../../switching/SwitchingVisuals';
import { dashboardColors as c, dashboardTints as t } from '../dashboardTheme';
import { DashboardHeading, DashboardPanel } from './DashboardPanel';
import { InsightLeaves } from './DashboardArt';
import { useThemedStyles, useUiTheme } from '../../../theme/ThemeProvider';
import { MotionEntrance, useGentleLayout } from '../../../components/motion';

export function DashboardSwitchingPreview({
  data,
  onOpen,
}: {
  data: DashboardData;
  onOpen: () => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const { pair, total, sufficient, tied } = data.switching;
  return (
    <DashboardPanel>
      <DashboardHeading title="App Switching Patterns" icon="repeat" />
      {pair ? (
        <>
          <View style={styles.connection}>
            <ConnectedAppIcon app={pair.a} />
            <View style={styles.line} />
            <Text style={styles.pill}>
              {pair.total} recorded {pair.total === 1 ? 'switch' : 'switches'}
            </Text>
            <View style={styles.line} />
            <ConnectedAppIcon app={pair.b} />
          </View>
          <Text style={styles.heading}>
            {pair.a.name} ↔ {pair.b.name}
          </Text>
          <Text style={styles.copy}>
            {!sufficient
              ? 'This is a small sample of today’s completed switches.'
              : tied
              ? 'This pair tied for the most recorded switches today.'
              : 'You moved between these two apps most often today.'}
          </Text>
        </>
      ) : (
        <Text style={styles.copy}>
          {total === 0
            ? 'No switches were recorded between completed visits today.'
            : 'Connections will appear when tracked switches are available.'}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        style={styles.action}
        onPress={onOpen}
      >
        <Text style={styles.link}>Explore Switching Map</Text>
        <LineIcon name="arrow" color={ui.primary} size={18} />
      </Pressable>
    </DashboardPanel>
  );
}

const tones = {
  connections: 'teal',
  habits: 'mint',
  timing: 'amber',
  comparison: 'blue',
  activity: 'rose',
} as const;
const icons = {
  connections: 'repeat',
  habits: 'brain',
  timing: 'clock',
  comparison: 'chart',
  activity: 'phone',
} as const;

function InsightCard({
  insight,
  onOpen,
}: {
  insight: PersonalInsight;
  onOpen: () => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const [expanded, setExpanded] = useState(false);
  const layout = useGentleLayout();
  const tone = ui.category(tones[insight.category]);
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: tone.surface, borderColor: tone.edge },
      ]}
    >
      <View style={styles.titleRow}>
        <LineIcon name={icons[insight.category]} color={tone.ink} size={18} />
        <Text style={styles.heading}>{insight.title}</Text>
      </View>
      <Text style={styles.copy}>{insight.observation}</Text>
      <Text style={[styles.evidence, { color: tone.ink }]}>
        {insight.measurement}
      </Text>
      <Text style={styles.copy}>{insight.period}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Explain ${insight.title}`}
        accessibilityState={{ expanded }}
        style={styles.action}
        onPress={() => {
          layout();
          setExpanded(!expanded);
        }}
      >
        <Text style={styles.link}>
          {expanded ? 'Hide explanation' : 'Why this stands out'}
        </Text>
      </Pressable>
      {expanded && (
        <>
          <Text style={styles.copy}>{insight.why}</Text>
          <Text style={styles.copy}>{insight.limitation}</Text>
          {insight.optionalAction && (
            <Text style={styles.copy}>{insight.optionalAction}</Text>
          )}
          <Pressable
            accessibilityRole="button"
            style={styles.action}
            onPress={onOpen}
          >
            <Text style={styles.link}>Open related analytics</Text>
            <LineIcon name="arrow" color={ui.primary} size={17} />
          </Pressable>
        </>
      )}
    </View>
  );
}

export function DashboardEvidence({
  data,
  onOpen,
}: {
  data: DashboardData;
  onOpen: (destination: InsightDestination) => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const format = useDurationFormat();
  const choices = useMemo(() => {
    const categories = new Set<PersonalInsight['category']>();
    return personalisedInsights(data, format)
      .filter(item => {
        if (categories.has(item.category)) return false;
        categories.add(item.category);
        return true;
      })
      .slice(0, 2);
  }, [data, format]);
  return (
    <DashboardPanel>
      <View>
        <InsightLeaves />
        <DashboardHeading title="Your Insight" icon="bulb" />
      </View>
      {choices.length ? (
        choices.map(item => (
          <MotionEntrance key={item.id} distance={3}>
            <InsightCard
              insight={item}
              onOpen={() => onOpen(item.destination)}
            />
          </MotionEntrance>
        ))
      ) : (
        <Text style={styles.copy}>
          More recorded activity is needed for an insight.
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        style={styles.action}
        onPress={() => onOpen('story')}
      >
        <Text style={styles.link}>Open Your Digital Story</Text>
        <LineIcon name="arrow" color={ui.primary} size={18} />
      </Pressable>
    </DashboardPanel>
  );
}

const stylesBase = StyleSheet.create({
  connection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  line: { height: 3, flex: 1, backgroundColor: '#99D5B1', borderRadius: 3 },
  pill: {
    color: c.darkGreen,
    fontSize: 13,
    fontWeight: '700',
    backgroundColor: '#E3F2E9',
    borderRadius: 12,
    padding: 7,
  },
  heading: { flexShrink: 1, color: c.ink, fontWeight: '700', fontSize: 15 },
  copy: { color: c.secondary, fontSize: 12, lineHeight: 18 },
  evidence: { fontSize: 13, fontWeight: '700' },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  link: { color: c.darkGreen, fontWeight: '700', fontSize: 13 },
  card: { borderWidth: 1, borderRadius: 13, padding: 9, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
