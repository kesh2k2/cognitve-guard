import React, {useMemo} from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import LineIcon from '../../../components/icons/LineIcon';
import {RecommendationCard} from '../../usage/behaviour/RecommendationCards';
import {recommendationConfig} from '../../../services/recommendations/recommendationConfig';
import {selectRecommendations} from '../../../services/recommendations/recommendationRankingService';
import {usePreferences} from '../../../services/preferences/PreferencesProvider';
import type {InsightPeriod} from '../../../services/recommendations/recommendationTypes';
import type { DashboardData } from '../../../services/dashboard/dashboardTypes';
import { ConnectedAppIcon } from '../../switching/SwitchingVisuals';
import { dashboardColors as c } from '../dashboardTheme';
import { DashboardHeading, DashboardPanel } from './DashboardPanel';
import { InsightLeaves } from './DashboardArt';
import { useThemedStyles, useUiTheme } from '../../../theme/ThemeProvider';
import { MotionEntrance } from '../../../components/motion';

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

export function DashboardEvidence({
  data,
  onOpen,
}: {
  data: DashboardData;
  onOpen: (period?: InsightPeriod) => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const result = data.recommendations;
  const {preferences: {recommendationFeedback}} = usePreferences();
  const choices = useMemo(() => selectRecommendations(result.candidates, recommendationFeedback)
    .slice(0, recommendationConfig.dashboardLimit), [result, recommendationFeedback]);
  return (
    <DashboardPanel>
      <View>
        <InsightLeaves />
        <DashboardHeading title="Your Insight" icon="bulb" />
      </View>
      {choices.map(item => (
        <MotionEntrance key={item.id} distance={3}>
          <RecommendationCard item={item} names={result.names} compact />
        </MotionEntrance>
      ))}
      {result.qualityNote && <Text style={styles.copy}>{result.qualityNote}</Text>}
      {!choices.length && !result.qualityNote && (
        <Text style={styles.copy}>
          {result.candidates.length ? 'Insights were hidden by your feedback.'
            : 'More recorded activity is needed for a personal insight.'}
        </Text>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="View All Insights" style={styles.action} onPress={() => {
        const leading = choices[0]?.period;
        onOpen(leading && leading.startDate === leading.endDate ? 'today' : 'week');
      }}>
        <Text style={styles.link}>View All Insights</Text>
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
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  link: { color: c.darkGreen, fontWeight: '700', fontSize: 13 },
});
