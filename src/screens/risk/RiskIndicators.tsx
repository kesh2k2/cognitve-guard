import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import LineIcon from '../../components/icons/LineIcon';
import { useDurationFormat } from '../../services/preferences/PreferencesProvider';
import { indicatorIds } from '../../services/risk/riskConfig';
import type { RiskDomain, RiskIndicator } from '../../services/risk/riskTypes';
import {
  bandNames,
  behaviourNames,
  behaviourReading,
  contributionShare,
  domainTones,
  indicators,
  number,
  percent,
  scoreInk,
} from './riskPresentation';
import { Copy, Panel, RiskBar, SectionTitle, useRiskStyles } from './RiskUi';
import type { RiskView } from './useRiskDashboard';

export function RiskIndicatorGrid({
  data,
  onOpen,
  contextOnly = false,
}: {
  data: RiskView;
  onOpen: (id: RiskIndicator) => void;
  contextOnly?: boolean;
}) {
  const { ui, styles } = useRiskStyles();
  const { width, fontScale } = useWindowDimensions();
  const format = useDurationFormat();
  const columns =
    fontScale > 1.35 || width < 340
      ? 1
      : width >= 550 && fontScale <= 1.15
      ? 3
      : 2;
  const tile = (id: RiskIndicator) => {
    const item = data.assessment.indicators[id];
    const presentation = indicators[id];
    const tone = ui.category(presentation.tone);
    const observed = behaviourReading(data, id, format);
    const label = behaviourNames[id];
    const score = item.displayScore;
    return (
      <Pressable
        key={id}
        testID={`risk-indicator-${id}`}
        accessibilityRole="button"
        accessibilityLabel={
          observed.value ? `${label}. ${observed.value}` : label
        }
        accessibilityHint="Opens measurement details"
        onPress={() => onOpen(id)}
        style={({ pressed }) => [
          s.tile,
          {
            width:
              id === 'B' || columns === 1
                ? '100%'
                : columns === 3
                ? '32%'
                : '49%',
            backgroundColor: pressed ? ui.pressed : tone.surface,
            borderColor: tone.edge,
          },
        ]}
      >
        <View style={s.tileHeading}>
          <View style={[s.tileIcon, { backgroundColor: ui.surface }]}>
            <LineIcon name={presentation.icon} size={19} color={tone.ink} />
          </View>
          <Text style={[styles.text, s.cardTitle]}>{label}</Text>
        </View>
        <Text style={[styles.text, s.measurement]}>
          {observed.value ??
            (id === 'B'
              ? 'No matched comparison yet'
              : 'No reliable measurement yet')}
        </Text>
        {score !== null && item.classification && (
          <Text style={styles.label}>
            {bandNames[item.classification]} · {number(score)} / 100
          </Text>
        )}
        {score !== null && (
          <RiskBar
            value={score}
            color={scoreInk(ui, item.classification)}
            label={`${label} score`}
          />
        )}
        <Text style={[styles.label, s.details, { color: tone.ink }]}>
          Details
        </Text>
      </Pressable>
    );
  };
  return (
    <Panel>
      <SectionTitle
        title={contextOnly ? 'Historical context' : 'Your phone habits'}
      />
      {contextOnly ? (
        tile('B')
      ) : (
        <View style={s.grid}>
          {indicatorIds.filter(id => id !== 'B').map(tile)}
        </View>
      )}
    </Panel>
  );
}

const radius = 45;
const circumference = 2 * Math.PI * radius;
export function RiskContributions({ data }: { data: RiskView }) {
  const { ui, styles } = useRiskStyles();
  const { width, fontScale } = useWindowDimensions();
  const rows = data.explanation.contributions;
  const total = data.assessment.overall.score;
  const [selected, setSelected] = useState<RiskDomain>();
  const active = rows.find(row => row.id === selected);
  let offset = 0;
  return (
    <Panel testID="risk-contributions">
      <SectionTitle title="Risk contribution" />
      {total === null ? (
        <Copy muted>
          Contribution points are available when all four domains qualify for a
          composite score.
        </Copy>
      ) : (
        <>
          <View
            style={[
              s.donutLayout,
              width > 385 && fontScale < 1.25 && s.donutInline,
            ]}
          >
            <View style={s.donut}>
              <Svg
                width={134}
                height={134}
                viewBox="0 0 116 116"
                accessible={false}
              >
                <Circle
                  cx={58}
                  cy={58}
                  r={radius}
                  stroke={ui.divider}
                  strokeWidth={12}
                  fill="none"
                />
                {rows.map(row => {
                  const share = contributionShare(row.points, total);
                  if (share === null || share <= 0) return null;
                  const length = share * circumference;
                  const start = offset;
                  offset += length;
                  return (
                    <Circle
                      key={row.id}
                      testID={`risk-domain-segment-${row.id}`}
                      cx={58}
                      cy={58}
                      r={radius}
                      stroke={ui.category(domainTones[row.id]).ink}
                      opacity={selected && selected !== row.id ? 0.48 : 1}
                      strokeWidth={selected === row.id ? 14 : 12}
                      fill="none"
                      strokeDasharray={[length, circumference]}
                      strokeDashoffset={-start}
                      transform="rotate(-90 58 58)"
                      onPress={() => setSelected(row.id)}
                    />
                  );
                })}
              </Svg>
              <View pointerEvents="none" style={s.donutText}>
                <Text style={[s.number, { color: ui.text }]}>
                  {number(data.assessment.overall.displayScore ?? total)}
                </Text>
                <Text style={styles.label}>Total score</Text>
              </View>
            </View>
            <View style={s.legend}>
              {rows.map(row => {
                const share = contributionShare(row.points, total);
                return (
                  <Pressable
                    key={row.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: selected === row.id }}
                    onPress={() => setSelected(row.id)}
                    style={({ pressed }) => [
                      s.legendRow,
                      {
                        backgroundColor:
                          pressed || selected === row.id
                            ? ui.selected
                            : ui.surface,
                      },
                    ]}
                  >
                    <View
                      style={[
                        s.dot,
                        {
                          backgroundColor: ui.category(domainTones[row.id]).ink,
                        },
                      ]}
                    />
                    <Text style={[styles.text, s.tileTitle]}>{row.label}</Text>
                    <Text style={styles.label}>
                      {number(row.points)} pts
                      {share === null ? '' : ` · ${percent(share)}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          {total === 0 && (
            <Copy muted>
              All contributions are zero. There is no percentage split.
            </Copy>
          )}
          {active ? (
            <View style={[s.detail, { backgroundColor: ui.selected }]}>
              <Text style={styles.heading}>{active.label}</Text>
              <Copy>
                {number(active.score)} / 100 domain score ·{' '}
                {percent(active.weight)} model weight · {number(active.points)}{' '}
                contribution points
              </Copy>
              <Copy muted>
                {active.id === 'I'
                  ? 'Combines app switching, repeated checking and visit fragmentation.'
                  : active.supportingIndicators[0].explanation}
              </Copy>
            </View>
          ) : (
            <Copy muted>
              Select a domain to see its score and configured weight.
            </Copy>
          )}
        </>
      )}
    </Panel>
  );
}

const s = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  tile: {
    borderWidth: 1,
    borderRadius: 16,
    minHeight: 100,
    padding: 9,
    gap: 6,
  },
  tileHeading: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  cardTitle: { flex: 1, fontWeight: '700' },
  measurement: { fontWeight: '700' },
  details: { marginTop: 'auto' },
  tileIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: { flex: 1, fontWeight: '700', lineHeight: 17 },
  number: { fontSize: 23, fontWeight: '700', fontVariant: ['tabular-nums'] },
  donutLayout: { alignItems: 'center', gap: 8 },
  donutInline: { flexDirection: 'row' },
  donut: {
    width: 134,
    height: 134,
    justifyContent: 'center',
    alignItems: 'center',
  },
  donutText: { position: 'absolute', alignItems: 'center' },
  legend: { flexGrow: 1, flexShrink: 1, alignSelf: 'stretch', gap: 2 },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 5,
    gap: 7,
  },
  dot: { height: 9, width: 9, borderRadius: 5 },
  detail: { borderRadius: 14, padding: 10, gap: 5 },
});
