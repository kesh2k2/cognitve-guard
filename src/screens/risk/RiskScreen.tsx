import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotionEntrance, useGentleLayout } from '../../components/motion';
import { openRecommendationEvidence } from '../../navigation/recommendationDestinations';
import { buildRecommendationMessage } from '../../services/recommendations/recommendationMessageBuilder';
import { useDurationFormat } from '../../services/preferences/PreferencesProvider';
import type { RootStackParamList } from '../../navigation/types';
import { usePermissions } from '../../services/permissions/PermissionProvider';
import { riskReasonExplanations } from '../../services/risk/riskExplanationService';
import type { RiskIndicator, RiskPeriod } from '../../services/risk/riskTypes';
import { useUiTheme } from '../../theme/ThemeProvider';
import { mix } from '../../theme/appearance';
import UsageAccessGate from '../usage/UsageAccessGate';
import {
  RiskActions,
  RiskActionDetails,
  RiskInsights,
  riskActionNames,
  useDashboardActions,
} from './RiskActions';
import type { RiskAction } from './RiskActions';
import {
  RiskIndicatorDetails,
  RiskMethodology,
  RiskQuality,
  RiskTargetEditor,
} from './RiskDetails';
import { RiskHistory, RiskScenario } from './RiskHistory';
import { RiskContributions, RiskIndicatorGrid } from './RiskIndicators';
import { RiskHeader, RiskPeriods, RiskScore } from './RiskOverview';
import {
  Copy,
  Panel,
  RiskButton,
  RiskSheet,
  SectionTitle,
  useRiskStyles,
} from './RiskUi';
import { useRiskDashboard } from './useRiskDashboard';
import { assessmentReadiness } from './riskPresentation';

type Dialog =
  | { kind: 'score' }
  | { kind: 'indicator'; id: RiskIndicator }
  | { kind: 'target'; initial: number | null }
  | { kind: 'action'; action: RiskAction }
  | { kind: 'scenario'; date?: string };

export default function RiskScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const ui = useUiTheme('dashboard');
  const { usageAccess } = usePermissions();
  const [period, setPeriod] = useState<RiskPeriod>('week');
  const [method, setMethod] = useState(false);
  const appearance = () => navigation.navigate('AppearanceThemes');
  return (
    <View
      testID="risk-screen"
      style={[
        s.screen,
        {
          backgroundColor: mix(
            ui.background,
            ui.selected,
            ui.dark ? 0.36 : 0.27,
          ),
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {usageAccess !== true && (
        <View style={s.gatedHeader}>
          <RiskHeader
            onInfo={() => setMethod(true)}
            onAppearance={appearance}
          />
        </View>
      )}
      <UsageAccessGate>
        <RiskBody
          period={period}
          onPeriod={setPeriod}
          onMethod={() => setMethod(true)}
          onAppearance={appearance}
        />
      </UsageAccessGate>
      {method && <RiskMethodology onClose={() => setMethod(false)} />}
    </View>
  );
}

function RiskBody({
  period,
  onPeriod,
  onMethod,
  onAppearance,
}: {
  period: RiskPeriod;
  onPeriod: (period: RiskPeriod) => void;
  onMethod: () => void;
  onAppearance: () => void;
}) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const controller = useRiskDashboard(period);
  const format = useDurationFormat();
  const { data, history, reasons } = controller;
  const [enteredPeriod, setEnteredPeriod] = useState<RiskPeriod>();
  const visiblePeriod = data?.period;
  useEffect(() => {
    if (visiblePeriod) setEnteredPeriod(visiblePeriod);
  }, [visiblePeriod]);
  const animateEntrance = enteredPeriod !== period;
  const [advanced, setAdvanced] = useState(false);
  const gentleLayout = useGentleLayout();
  const { ui, styles } = useRiskStyles();
  const [selection, setSelection] = useState<{
    scope: string;
    dialog: Dialog;
  }>();
  useEffect(() => {
    if (!controller.focused) setSelection(undefined);
  }, [controller.focused]);
  const dialog =
    controller.focused && selection?.scope === controller.key
      ? selection.dialog
      : undefined;
  const open = (next: Dialog) =>
    setSelection({ scope: controller.key, dialog: next });
  const close = () => setSelection(undefined);
  const actions = useDashboardActions(data);
  const firstAction = actions?.primary[0];
  const nextAction = firstAction
    ? {
        title: buildRecommendationMessage(
          firstAction.recommendation,
          riskActionNames(firstAction),
          format,
        ).title,
        onOpen: () => open({ kind: 'action', action: firstAction }),
      }
    : undefined;
  const blocked = reasons?.includes('PERMISSION_UNAVAILABLE') ?? false;
  const openAction = (action: RiskAction) => {
    close();
    const names = riskActionNames(action);
    openRecommendationEvidence(
      navigation,
      action.recommendation,
      period,
      names,
    );
  };

  return (
    <UsageAccessGate blocked={blocked}>
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={controller.refreshing}
            onRefresh={controller.refresh}
            tintColor={ui.primary}
            colors={[ui.primary]}
          />
        }
      >
        <MotionEntrance>
          <RiskHeader
            snapshotAtMs={data?.assessment.snapshotAtMs}
            onInfo={onMethod}
            onAppearance={onAppearance}
          />
        </MotionEntrance>
        <RiskPeriods
          period={period}
          onChange={value => {
            if (value !== period) {
              controller.cancel();
              close();
              onPeriod(value);
            }
          }}
        />
        {controller.loading && (
          <Panel testID="risk-loading">
            <View style={s.loadingRow}>
              <ActivityIndicator color={ui.primary} />
              <Copy muted>
                {controller.refreshing
                  ? 'Refreshing…'
                  : 'Reading recorded usage…'}
              </Copy>
            </View>
            <View
              style={[styles.skeleton, s.skeletonTall]}
              importantForAccessibility="no"
            />
            <View
              style={[styles.skeleton, s.skeletonLine]}
              importantForAccessibility="no"
            />
          </Panel>
        )}
        {reasons && !blocked && (
          <Panel testID="risk-error">
            <SectionTitle
              title={
                period === 'today'
                  ? "Today's Screen Time"
                  : 'Could not load the assessment'
              }
            />
            {reasons.map(reason => (
              <Copy key={reason} muted>
                {riskReasonExplanations[reason]}
              </Copy>
            ))}
            <RiskButton label="Try again" onPress={controller.refresh} />
          </Panel>
        )}
        {data && (
          <>
            <MotionEntrance
              animateInitial={animateEntrance}
              revision={data.period}
              delay={15}
            >
              <RiskScore
                data={data}
                onInfo={() => open({ kind: 'score' })}
                onReference={() =>
                  open({ kind: 'target', initial: data.target.durationMs })
                }
                nextAction={nextAction}
              />
            </MotionEntrance>
            <Panel testID="risk-readiness">
              {period !== 'today' && data.assessment.overall.score === null && (
                <>
                  <SectionTitle title="Assessment Readiness" />
                  {assessmentReadiness(data).map(reason => (
                    <Copy key={reason} muted>
                      {reason}
                    </Copy>
                  ))}
                </>
              )}
              <RiskButton
                label={
                  advanced
                    ? 'Hide Advanced Risk Analysis'
                    : 'Advanced Risk Analysis'
                }
                onPress={() => {
                  gentleLayout();
                  setAdvanced(value => !value);
                }}
              />
            </Panel>
            <MotionEntrance
              animateInitial={animateEntrance}
              revision={data.period}
              delay={35}
            >
              <RiskIndicatorGrid
                data={data}
                onOpen={id => open({ kind: 'indicator', id })}
              />
            </MotionEntrance>
            {actions && (
              <RiskActions
                actions={actions}
                onSelect={action => open({ kind: 'action', action })}
              />
            )}
            {advanced && (
              <MotionEntrance
                animateInitial={animateEntrance}
                revision={data.period}
                delay={55}
              >
                <View key={period} style={s.advanced}>
                  <RiskContributions data={data} />
                  <RiskHistory
                    data={data}
                    history={history}
                    onMore={controller.loadHistory}
                    canLoadMore={!!controller.cursor}
                    loading={controller.paging}
                    pageError={controller.pageError}
                    onScenario={date => open({ kind: 'scenario', date })}
                  />
                  <RiskInsights data={data} history={history} />
                  <RiskIndicatorGrid
                    contextOnly
                    data={data}
                    onOpen={id => open({ kind: 'indicator', id })}
                  />
                  <RiskQuality
                    data={data}
                    onIndicator={id => open({ kind: 'indicator', id })}
                  />
                  <RiskButton
                    label="Risk methodology and formulas"
                    onPress={onMethod}
                  />
                </View>
              </MotionEntrance>
            )}
          </>
        )}
      </ScrollView>
      {dialog?.kind === 'score' && data && (
        <RiskSheet title="About this assessment" onClose={close}>
          <Copy>{data.explanation.summary}</Copy>
          {data.explanation.reasons.map(reason => (
            <Copy key={reason} muted>
              {reason}
            </Copy>
          ))}
          <Copy muted>{data.explanation.quality.text}</Copy>
          <Copy muted>{data.explanation.limitation}</Copy>
          <RiskButton
            label="Read the methodology"
            onPress={() => {
              close();
              onMethod();
            }}
          />
        </RiskSheet>
      )}
      {dialog?.kind === 'indicator' && data && (
        <RiskIndicatorDetails data={data} id={dialog.id} onClose={close}>
          {[...(actions?.primary ?? []), ...(actions?.additional ?? [])]
            .filter(item => item.indicator === dialog.id)
            .map(item => (
              <RiskButton
                key={item.id}
                label={
                  buildRecommendationMessage(
                    item.recommendation,
                    riskActionNames(item),
                    format,
                  ).title
                }
                onPress={() => open({ kind: 'action', action: item })}
              />
            ))}
        </RiskIndicatorDetails>
      )}
      {dialog?.kind === 'target' && (
        <RiskTargetEditor
          initial={dialog.initial}
          onSave={controller.saveTarget}
          onClose={close}
        />
      )}
      {dialog?.kind === 'action' && data && (
        <RiskActionDetails
          action={dialog.action}
          onClose={close}
          onOpen={openAction}
        />
      )}
      {dialog?.kind === 'scenario' && data && period !== 'today' && (
        <RiskScenario
          period={period}
          initialDate={dialog.date}
          onClose={close}
        />
      )}
    </UsageAccessGate>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 10,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  gatedHeader: { padding: 12 },
  loadingRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  skeletonTall: { height: 128 },
  skeletonLine: { height: 20, width: '66%' },
  advanced: { gap: 10 },
});
