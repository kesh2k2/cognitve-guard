import React, { useEffect, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import LineIcon from '../../components/icons/LineIcon';
import { useReducedMotion } from '../../components/motion';
import { useDurationFormat } from '../../services/preferences/PreferencesProvider';

import type { RiskPeriod } from '../../services/risk/riskTypes';
import { mix } from '../../theme/appearance';
import {
  bandNames,
  bandTones,
  behaviourNames,
  behaviourReading,
  dateLabel,
  number,
  periodNames,
  periods,
  scoreInk,
  targetProgress,
} from './riskPresentation';
import { shiftLocalDate } from '../../services/usage/usageComparisonService';
import { formatLocalDate } from '../../services/usage/usageHistoryService';
import {
  Copy,
  IconButton,
  Panel,
  RiskButton,
  SectionTitle,
  useRiskProgress,
  useRiskStyles,
} from './RiskUi';
import type { RiskView } from './useRiskDashboard';

export function RiskHeader({
  onInfo,
  onAppearance,
  snapshotAtMs,
}: {
  onInfo: () => void;
  onAppearance: () => void;
  snapshotAtMs?: number;
}) {
  const { ui, styles } = useRiskStyles();
  return (
    <View
      testID="risk-header"
      style={[s.hero, { backgroundColor: ui.selected, borderColor: ui.border }]}
    >
      <View
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 420 190"
          preserveAspectRatio="xMidYMid slice"
        >
          <Defs>
            <LinearGradient id="hill" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={ui.accent} stopOpacity={0.08} />
              <Stop offset="1" stopColor={ui.primary} stopOpacity={0.28} />
            </LinearGradient>
          </Defs>
          <Path d="M188 190C255 91 307 154 420 51V190Z" fill="url(#hill)" />
          <Path
            d="M248 190C303 119 350 157 420 83V190Z"
            fill={ui.primary}
            opacity={0.12}
          />
          <Path
            d="M228 190C295 109 341 152 420 66"
            fill="none"
            stroke={ui.primary}
            opacity={0.21}
          />
        </Svg>
      </View>
      <View style={styles.headingRow}>
        <View style={s.brand}>
          <LineIcon name="shield" size={26} color={ui.primary} />
          <Text style={[styles.text, s.brandText]}>CognitiveGuard</Text>
        </View>
        <View style={s.headerActions}>
          <IconButton
            label="Appearance settings"
            icon="settings"
            onPress={onAppearance}
          />
          <IconButton label="Risk methodology" icon="alert" onPress={onInfo} />
        </View>
      </View>
      <Text accessibilityRole="header" style={[s.title, { color: ui.text }]}>
        Risk Intelligence
      </Text>
      {snapshotAtMs !== undefined && (
        <Text style={styles.label}>
          Updated{' '}
          {new Date(snapshotAtMs).toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })}
        </Text>
      )}
    </View>
  );
}

export function RiskPeriods({
  period,
  onChange,
}: {
  period: RiskPeriod;
  onChange: (value: RiskPeriod) => void;
}) {
  const { ui, styles } = useRiskStyles();
  const [width, setWidth] = useState(0);
  const index = periods.indexOf(period);
  const progress = useRiskProgress(index * 50, 190);
  const segment = width / periods.length;
  return (
    <View
      style={[
        s.periods,
        { backgroundColor: ui.surface, borderColor: ui.border },
      ]}
    >
      <LineIcon name="calendar" color={ui.primary} size={21} />
      <View
        accessibilityRole="tablist"
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
        style={[s.tabs, { backgroundColor: ui.secondarySurface }]}
      >
        {width > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              s.selection,
              {
                width: segment,
                backgroundColor: ui.selected,
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange: [0, 100],
                      outputRange: [0, segment * 2],
                    }),
                  },
                ],
              },
            ]}
          />
        )}
        {periods.map(value => (
          <Pressable
            key={value}
            accessibilityRole="tab"
            accessibilityLabel={periodNames[value]}
            accessibilityState={{ selected: value === period }}
            onPress={() => onChange(value)}
            style={({ pressed }) => [
              s.tab,
              pressed && { backgroundColor: ui.pressed },
              width === 0 &&
                value === period && { backgroundColor: ui.selected },
            ]}
          >
            <Text
              style={[
                styles.buttonText,
                { color: value === period ? ui.primary : ui.secondary },
              ]}
            >
              {periodNames[value]}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const arc = 'M16 117 A104 104 0 0 1 224 117';
const arcLength = Math.PI * 104;
const UsageGauge = ({
  fill,
  value,
  ink,
  track,
  suffix,
  label,
}: {
  fill: number;
  value: string;
  ink: string;
  track: string;
  suffix: string;
  label: string;
}) => {
  const reduced = useReducedMotion();
  const { ui } = useRiskStyles();
  const progress = useRiskProgress(fill, 520);
  const [animated, setAnimated] = useState(reduced ? fill : 0);
  useEffect(() => {
    if (reduced) return;
    const id = progress.addListener(event => setAnimated(event.value));
    return () => progress.removeListener(id);
  }, [progress, reduced]);
  const shown = reduced ? fill : animated;
  const counter =
    shown < fill - 0.01 ? number(Math.floor(shown * 10) / 10) : value;
  const angle = Math.PI * (1 - shown / 100);
  return (
    <View accessibilityLabel={label} accessible style={s.gauge}>
      <Svg width="100%" height={136} viewBox="0 0 240 133" accessible={false}>
        <Defs>
          <LinearGradient id="scoreArc" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={mix(ink, ui.accent, 0.25)} />
            <Stop offset="1" stopColor={ink} />
          </LinearGradient>
        </Defs>
        <Path
          d={arc}
          stroke={track}
          strokeWidth={14}
          fill="none"
          strokeLinecap="round"
        />
        {shown > 0 && (
          <Path
            testID="risk-gauge-fill"
            d={arc}
            stroke="url(#scoreArc)"
            strokeWidth={14}
            strokeDasharray={[arcLength, arcLength]}
            strokeDashoffset={arcLength * (1 - shown / 100)}
            fill="none"
            strokeLinecap="round"
          />
        )}
        <Circle
          cx={120 + Math.cos(angle) * 104}
          cy={117 - Math.sin(angle) * 104}
          r={7}
          fill={ui.elevated}
          stroke={ink}
          strokeWidth={2}
        />
      </Svg>
      <View style={s.gaugeValue} pointerEvents="none" accessible={false}>
        <Text
          maxFontSizeMultiplier={1.35}
          style={[s.score, { color: ui.text }]}
        >
          {counter}
          <Text style={[s.outOf, { color: ui.secondary }]}>{suffix}</Text>
        </Text>
      </View>
    </View>
  );
};

function UnavailableGauge({ today = false }: { today?: boolean }) {
  const { ui } = useRiskStyles();
  return (
    <View
      style={s.gauge}
      accessible
      accessibilityLabel={
        today ? 'Target progress unavailable' : 'No overall score'
      }
    >
      <Svg width="100%" height={117} viewBox="0 0 240 133" accessible={false}>
        <Path
          d={arc}
          stroke={ui.divider}
          strokeWidth={14}
          fill="none"
          strokeLinecap="round"
        />
      </Svg>
      <View pointerEvents="none" style={s.gaugeValue}>
        <LineIcon
          name={today ? 'clock' : 'shield'}
          size={30}
          color={ui.secondary}
        />
      </View>
    </View>
  );
}

export function RiskScore({
  data,
  onInfo,
  onReference,
  nextAction,
}: {
  data: RiskView;
  onInfo: () => void;
  onReference: () => void;
  nextAction?: { title: string; onOpen: () => void };
}) {
  const { ui, styles } = useRiskStyles();
  const { width, fontScale } = useWindowDimensions();
  const format = useDurationFormat();
  const { assessment, explanation } = data;
  const { overall } = assessment;
  const { score, displayScore, classification: band } = overall;
  const ink = scoreInk(ui, band);
  const today = data.period === 'today';
  const main = explanation.mainDomain?.id;
  const leading = main === 'I' ? explanation.mainInteraction?.id : main;
  const observed = behaviourReading(data, 'U', format);
  const layout = [s.gaugeLayout, width > 390 && fontScale < 1.25 && s.inline];
  const target = data.target.durationMs;
  if (today) {
    const { todayScreenTimeMs, provisionalMs, partial } =
      assessment.evidence.descriptive;
    const progress = targetProgress(todayScreenTimeMs, target);
    return (
      <Panel testID="risk-score">
        <SectionTitle title="Today's Screen Time" />
        <View style={layout}>
          {progress ? (
            <UsageGauge
              fill={progress.fill}
              value={progress.label}
              ink={ui.primary}
              track={ui.divider}
              suffix="%"
              label={`${progress.label}% of daily target used`}
            />
          ) : (
            <UnavailableGauge today />
          )}
          <View style={s.scoreNotes}>
            <Copy>
              {todayScreenTimeMs === null
                ? 'Screen time unavailable'
                : `${format(todayScreenTimeMs)} recorded`}
            </Copy>
            {target !== null && <Copy>{format(target)} daily target</Copy>}
            {progress && (
              <Copy muted>
                {progress.exceededMs > 0
                  ? `${format(progress.exceededMs)} over target`
                  : progress.remainingMs > 0
                  ? `${format(progress.remainingMs)} remaining`
                  : `Daily target reached · ${format(0)} remaining`}
              </Copy>
            )}
            {provisionalMs !== null && (
              <Copy muted>
                {todayScreenTimeMs === null
                  ? `${format(provisionalMs)} ongoing`
                  : `Includes ${format(provisionalMs)} ongoing`}
              </Copy>
            )}
            {partial && <Copy muted>Some screen time may be missing.</Copy>}
          </View>
        </View>
        <RiskButton
          label={target === null ? 'Set Daily Target' : 'Edit target'}
          onPress={onReference}
        />
      </Panel>
    );
  }
  const { startDate, endDate } = assessment.effectivePeriod;
  const lastCompleted = formatLocalDate(
    shiftLocalDate(new Date(`${endDate}T12:00:00`), -1),
  );
  const eligible = assessment.evidence.effectiveDates.length;
  const recorded = assessment.coverageAware?.limited && score !== null;
  return (
    <Panel testID="risk-score">
      <SectionTitle
        title={recorded ? 'Recorded Activity Risk' : 'Overall Usage Risk'}
        onInfo={onInfo}
      />
      <Copy muted>
        {periodNames[data.period]} · {dateLabel(startDate)} to{' '}
        {dateLabel(lastCompleted, true)}
      </Copy>
      {score !== null && displayScore !== null && band !== null ? (
        <View style={layout}>
          <UsageGauge
            fill={score}
            value={number(displayScore)}
            ink={ink}
            track={ui.divider}
            suffix=" / 100"
            label={`${
              recorded ? 'Recorded activity risk index' : 'Risk score'
            } ${displayScore} out of 100, ${bandNames[band]}`}
          />
          <View style={s.scoreNotes}>
            <View
              testID="risk-classification"
              style={[
                s.band,
                { backgroundColor: ui.category(bandTones[band]).surface },
              ]}
            >
              <Text style={[styles.buttonText, { color: ink }]}>
                {bandNames[band]} score
              </Text>
            </View>
            <Copy muted>
              {leading
                ? `${behaviourNames[leading]} was the strongest measured contributor.`
                : 'Based on your recorded habits on eligible completed dates.'}
            </Copy>
          </View>
        </View>
      ) : (
        <View style={layout}>
          <UnavailableGauge />
          <View style={s.scoreNotes}>
            <Text style={styles.heading}>Assessment Not Ready</Text>
            {observed.value && <Copy>{observed.value}</Copy>}
          </View>
        </View>
      )}
      {assessment.coverageAware?.limited && (
        <Copy muted>
          {recorded
            ? 'Limited data · Based on recorded activity'
            : 'Limited data · Some activity or dates could not be assessed'}
        </Copy>
      )}
      <Copy muted>
        {assessment.coverageAware && score !== null
          ? `${eligible} completed ${
              eligible === 1 ? 'date' : 'dates'
            } assessed`
          : `${eligible} eligible completed ${
              eligible === 1 ? 'date' : 'dates'
            }`}
      </Copy>
      {nextAction && (
        <RiskButton
          label={nextAction.title}
          icon="arrow"
          onPress={nextAction.onOpen}
        />
      )}
      {!nextAction && score !== null && (
        <RiskButton label="See what shaped this score" onPress={onInfo} />
      )}
      <RiskButton
        label={target === null ? 'Set target' : 'Edit target'}
        onPress={onReference}
      />
    </Panel>
  );
}
const s = StyleSheet.create({
  hero: {
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 12,
    gap: 4,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  brandText: { fontWeight: '700', flexShrink: 1 },
  headerActions: { flexDirection: 'row', gap: 6 },
  title: { fontSize: 26, fontWeight: '700', letterSpacing: -0.6 },
  periods: {
    borderRadius: 17,
    borderWidth: 1,
    padding: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tabs: { flex: 1, flexDirection: 'row', borderRadius: 13, overflow: 'hidden' },
  selection: {
    left: 0,
    top: 0,
    bottom: 0,
    position: 'absolute',
    borderRadius: 13,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 2,
    borderRadius: 13,
  },
  gaugeLayout: { gap: 8, alignItems: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center' },
  gauge: {
    width: '53%',
    minWidth: 174,
    maxWidth: 250,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gaugeValue: { position: 'absolute', bottom: 22, alignItems: 'center' },
  score: {
    fontSize: 37,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1.4,
  },
  outOf: { fontSize: 14, fontWeight: '600', letterSpacing: 0 },
  scoreNotes: { flexShrink: 1, gap: 8 },
  band: {
    alignSelf: 'flex-start',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});
