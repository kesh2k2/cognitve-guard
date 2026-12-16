import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import LineIcon from '../../components/icons/LineIcon';
import { useGentleLayout } from '../../components/motion';
import {
  useDurationFormat,
  usePreferences,
} from '../../services/preferences/PreferencesProvider';
import { buildRecommendationMessage } from '../../services/recommendations/recommendationMessageBuilder';
import { selectRiskActions } from '../../services/risk/riskActionService';
import { explainRiskInsight } from '../../services/risk/riskInsightExplanation';
import type { RiskHistoryAnalysis } from '../../services/risk/riskTrendService';
import type { Immutable } from '../../services/risk/riskTypes';
import type { FeedbackChoice } from '../../services/recommendations/recommendationFeedback';
import { RecommendationCard } from '../usage/behaviour/RecommendationCards';
import { behaviourNames, indicators } from './riskPresentation';
import {
  Copy,
  Panel,
  RiskButton,
  RiskSheet,
  SectionTitle,
  useRiskStyles,
} from './RiskUi';
import type { RiskView } from './useRiskDashboard';

type Actions = RiskView['actions'];
export type RiskAction = Actions['primary'][number];

export function riskActionNames(action: RiskAction) {
  return new Map(
    action.apps.flatMap(app =>
      app.displayName ? [[app.packageName, app.displayName] as const] : [],
    ),
  );
}

export function useDashboardActions(data?: RiskView) {
  const {
    preferences: { recommendationFeedback },
  } = usePreferences();
  return useMemo(() => {
    if (!data) return undefined;
    if (!data.actionEvidence) return data.actions;
    return selectRiskActions(
      {
        ...data.actionEvidence,
        names: new Map(data.actionEvidence.names),
      },
      data.assessment,
      recommendationFeedback ?? {},
    );
  }, [data, recommendationFeedback]);
}

export function RiskInsights({
  data,
  history,
}: {
  data: RiskView;
  history: Immutable<RiskHistoryAnalysis> | null;
}) {
  const { ui, styles } = useRiskStyles();
  const [expanded, setExpanded] = useState(false);
  const layout = useGentleLayout();
  const details = useMemo(
    () =>
      history === data.history
        ? data.explanation
        : explainRiskInsight(data.assessment, history),
    [data, history],
  );
  const detail =
    details.mainDomain?.explanation ?? details.history ?? details.summary;
  const persistence = details.persistence.filter(
    item => item.percentage !== null && item.numerator > 0,
  );
  return (
    <Panel
      style={{ backgroundColor: ui.selected, borderColor: ui.border }}
      testID="risk-insight"
    >
      <View style={s.row}>
        <LineIcon name="bulb" color={ui.primary} size={26} />
        <Text accessibilityRole="header" style={styles.heading}>
          Personalised insight
        </Text>
      </View>
      <Copy>{detail}</Copy>
      {details.history && details.history !== detail && (
        <Copy muted>{details.history}</Copy>
      )}
      {(details.mainInteraction ||
        persistence.length > 0 ||
        details.targetChange) && (
        <>
          <RiskButton
            label={
              expanded ? 'Hide supporting insights' : 'See supporting insights'
            }
            onPress={() => {
              layout();
              setExpanded(value => !value);
            }}
          />
          {expanded && (
            <>
              {details.mainInteraction && (
                <Copy muted>
                  {details.mainInteraction.label} contributed the most within
                  eligible interaction patterns.
                </Copy>
              )}
              {details.targetChange && (
                <Copy muted>{details.targetChange.explanation}</Copy>
              )}
              {persistence.map(item => (
                <Copy key={item.id} muted>
                  {indicators[item.id].label} · {item.explanation}
                </Copy>
              ))}
            </>
          )}
        </>
      )}
      {expanded && <Copy muted>{details.limitation}</Copy>}
    </Panel>
  );
}

export function RiskActions({
  actions,
  onSelect,
}: {
  actions: Actions;
  onSelect: (action: RiskAction) => void;
}) {
  const { ui, styles } = useRiskStyles();
  const format = useDurationFormat();
  const [expanded, setExpanded] = useState(false);
  const [general, setGeneral] = useState(false);
  const visible = expanded
    ? [...actions.primary, ...actions.additional]
    : actions.primary.slice(0, 1);
  const layout = useGentleLayout();
  return (
    <Panel testID="risk-actions">
      <SectionTitle title="Recommendations" />
      {actions.primary.length === 0 && (
        <Copy muted>
          {actions.qualityNote ??
            'No personalised recommendations are supported by this assessment yet.'}
        </Copy>
      )}
      {visible.map(item => {
        const icon = indicators[item.indicator];
        const tone = ui.category(icon.tone);
        const message = buildRecommendationMessage(
          item.recommendation,
          riskActionNames(item),
          format,
        );
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={message.title}
            testID={`risk-action-${item.id}`}
            accessibilityHint="Opens recommendation details"
            onPress={() => onSelect(item)}
            style={({ pressed }) => [
              s.action,
              {
                backgroundColor: pressed ? ui.pressed : ui.elevated,
                borderColor: ui.border,
              },
            ]}
          >
            <View style={[s.icon, { backgroundColor: tone.surface }]}>
              <LineIcon name={icon.icon} size={19} color={tone.ink} />
            </View>
            <View style={s.actionBody}>
              <Text style={[styles.text, s.bold]}>{message.title}</Text>
              <Copy muted>{message.action}</Copy>
              <Text style={styles.label}>{behaviourNames[item.indicator]}</Text>
            </View>
            <LineIcon name="chevron" size={16} color={ui.primary} />
          </Pressable>
        );
      })}
      {actions.primary.length + actions.additional.length > 1 && (
        <RiskButton
          label={
            expanded ? 'Show one recommendation' : 'See more recommendations'
          }
          onPress={() => {
            layout();
            setExpanded(value => !value);
          }}
        />
      )}
      <RiskButton
        label={general ? 'Hide general tips' : 'General wellbeing tips'}
        onPress={() => {
          layout();
          setGeneral(value => !value);
        }}
      />
      {general &&
        actions.general.map(item => (
          <View key={item.template} style={s.actionBody}>
            <Text style={[styles.text, s.bold]}>{item.title}</Text>
            <Copy muted>{item.action}</Copy>
          </View>
        ))}
    </Panel>
  );
}

export function RiskActionDetails({
  action,
  onClose,
  onOpen,
}: {
  action: RiskAction;
  onClose: () => void;
  onOpen: (action: RiskAction) => void;
}) {
  const {
    preferences: { recommendationFeedback },
    saveFeedback,
    loading,
    loadError,
  } = usePreferences();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const format = useDurationFormat();
  const names = useMemo(() => riskActionNames(action), [action]);
  async function feedback(choice: FeedbackChoice | 'clear') {
    if (!saveFeedback) return;
    setBusy(true);
    try {
      await saveFeedback(action.id, choice);
      setMessage('Feedback saved.');
      if (choice === 'dismissed') onClose();
    } catch {
      setMessage('Could not save feedback. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <RiskSheet
      title={
        buildRecommendationMessage(action.recommendation, names, format).title
      }
      onClose={onClose}
    >
      <RecommendationCard
        item={action.recommendation}
        names={names}
        onOpen={action.destination ? () => onOpen(action) : undefined}
        feedback={
          recommendationFeedback?.[action.id] ?? action.feedback ?? undefined
        }
        feedbackBusy={busy}
        onFeedback={
          saveFeedback && !loading && !loadError ? feedback : undefined
        }
      />
      <Copy muted>{action.cohortNote}</Copy>
      {!!message && (
        <Text accessibilityLiveRegion="polite">
          <Copy>{message}</Copy>
        </Text>
      )}
    </RiskSheet>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    borderRadius: 15,
    borderWidth: 1,
    padding: 9,
  },
  icon: {
    borderRadius: 11,
    width: 33,
    height: 33,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBody: { flex: 1, gap: 3 },
  bold: { fontWeight: '700' },
});
