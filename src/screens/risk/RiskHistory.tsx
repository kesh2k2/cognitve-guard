import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { useGentleLayout } from '../../components/motion';
import { readRetrospectiveRiskScenario } from '../../services/risk/riskInsightService';
import type { RiskHistoryAnalysis } from '../../services/risk/riskTrendService';
import type {
  AssessmentPeriod,
  Immutable,
} from '../../services/risk/riskTypes';
import { riskReasonExplanations } from '../../services/risk/riskExplanationService';
import {
  chartSegments,
  dateLabel,
  number,
  periodNames,
  signed,
} from './riskPresentation';
import {
  Copy,
  Panel,
  RiskButton,
  RiskSheet,
  SectionTitle,
  useRiskStyles,
} from './RiskUi';
import type { RetrospectiveResult, RiskView } from './useRiskDashboard';

const left = 31,
  right = 326,
  top = 15,
  bottom = 123;
const ticks = [0, 25, 50, 75, 100];
const visibleHistoryPage = 12;

function HistoryPlot({ history }: { history: Immutable<RiskHistoryAnalysis> }) {
  const { ui, styles } = useRiskStyles();
  const segments = useMemo(
    () => chartSegments(history.trend.records),
    [history.trend.records],
  );
  const [selected, setSelected] = useState<string>();
  const points = segments.flat();
  if (points.length === 0)
    return <Copy muted>No eligible comparable scores to plot.</Copy>;
  const first = points[0];
  const last = points[points.length - 1];
  const selectedPoint = points.find(point => point.id === selected) ?? last;
  const x = (at: number) =>
    first.referenceAtMs === last.referenceAtMs
      ? (left + right) / 2
      : left +
        ((right - left) * (at - first.referenceAtMs)) /
          (last.referenceAtMs - first.referenceAtMs);
  const y = (score: number) => bottom - ((bottom - top) * score) / 100;
  return (
    <View style={s.stack} testID="risk-history-plot">
      <Svg width="100%" height={159} viewBox="0 0 350 150" accessible={false}>
        <Defs>
          <LinearGradient id="trendArea" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={ui.chartSeries} stopOpacity={0.28} />
            <Stop offset="1" stopColor={ui.chartSeries} stopOpacity={0.025} />
          </LinearGradient>
        </Defs>
        {ticks.map(tick => (
          <React.Fragment key={tick}>
            <Line
              x1={left}
              x2={right}
              y1={y(tick)}
              y2={y(tick)}
              stroke={ui.chartGrid}
              strokeDasharray="4 4"
            />
            <SvgText
              x={24}
              y={y(tick) + 4}
              textAnchor="end"
              fill={ui.chartLabel}
              fontSize={10}
            >
              {tick}
            </SvgText>
          </React.Fragment>
        ))}
        {segments.map(segment => {
          if (segment.length < 2) return null;
          const path = segment
            .map(
              (point, index) =>
                `${index ? 'L' : 'M'}${x(point.referenceAtMs)},${y(
                  point.score,
                )}`,
            )
            .join(' ');
          return (
            <React.Fragment key={segment[0].id}>
              <Path
                d={`${path} L${x(
                  segment[segment.length - 1].referenceAtMs,
                )},${bottom} L${x(segment[0].referenceAtMs)},${bottom} Z`}
                fill="url(#trendArea)"
              />
              <Path
                d={path}
                stroke={ui.chartSeries}
                strokeWidth={2.2}
                fill="none"
              />
            </React.Fragment>
          );
        })}
        {points.map((point, index) => {
          const cx = x(point.referenceAtMs);
          const hitLeft =
            index > 0 ? (x(points[index - 1].referenceAtMs) + cx) / 2 : 3;
          const hitRight =
            index < points.length - 1
              ? (x(points[index + 1].referenceAtMs) + cx) / 2
              : 347;
          return (
            <React.Fragment key={point.id}>
              {point.id === selectedPoint.id && (
                <Line
                  x1={cx}
                  x2={cx}
                  y1={top}
                  y2={bottom}
                  stroke={ui.primary}
                  strokeDasharray="3 4"
                />
              )}
              <Circle
                cx={cx}
                cy={y(point.score)}
                r={point.id === selectedPoint.id ? 5.5 : 4}
                fill={ui.surface}
                stroke={ui.chartSeries}
                strokeWidth={2}
              />
              <Rect
                x={hitLeft}
                y={top - 8}
                width={hitRight - hitLeft}
                height={bottom - top + 18}
                fill="transparent"
                onPress={() => setSelected(point.id)}
              />
            </React.Fragment>
          );
        })}
        <SvgText x={left} y={144} fill={ui.chartLabel} fontSize={10}>
          {dateLabel(first.referenceDate)}
        </SvgText>
        {first !== last && (
          <SvgText
            x={right}
            y={144}
            textAnchor="end"
            fill={ui.chartLabel}
            fontSize={10}
          >
            {dateLabel(last.referenceDate)}
          </SvgText>
        )}
      </Svg>
      <View
        accessibilityLiveRegion="polite"
        style={[s.selection, { backgroundColor: ui.selected }]}
      >
        <Text style={styles.heading}>
          {dateLabel(selectedPoint.referenceDate, true)} ·{' '}
          {number(selectedPoint.score)} / 100
        </Text>
        <Copy muted>
          Recorded checkpoint · {periodNames[selectedPoint.period]}
        </Copy>
      </View>
      {points.length > 1 && (
        <View style={s.pointButtons}>
          <RiskButton
            label="Earlier point"
            disabled={selectedPoint === first}
            onPress={() =>
              setSelected(points[points.indexOf(selectedPoint) - 1].id)
            }
          />
          <RiskButton
            label="Later point"
            disabled={selectedPoint === last}
            onPress={() =>
              setSelected(points[points.indexOf(selectedPoint) + 1].id)
            }
          />
        </View>
      )}
    </View>
  );
}

export function RiskHistory({
  data,
  history,
  onMore,
  canLoadMore,
  loading,
  pageError,
  onScenario,
}: {
  data: RiskView;
  history: Immutable<RiskHistoryAnalysis> | null;
  onMore: () => void;
  canLoadMore: boolean;
  loading: boolean;
  pageError?: string;
  onScenario: (date?: string) => void;
}) {
  const { ui, styles } = useRiskStyles();
  const [expanded, setExpanded] = useState(false);
  const [visibleCount, setVisibleCount] = useState(visibleHistoryPage);
  const layout = useGentleLayout();
  const change = history?.change;
  const trend = history?.trend;
  return (
    <Panel testID="risk-history">
      <SectionTitle title="Risk history & trend" />
      {data.assessment.coverageAware && (
        <Copy muted>History uses the original PDBRI 1.0 assessments.</Copy>
      )}
      {data.period === 'today' ? (
        <Copy muted>
          Recorded assessments are available for Week and Month.
        </Copy>
      ) : !history ? (
        <Copy muted>
          {data.historyPage.reason
            ? riskReasonExplanations[data.historyPage.reason]
            : 'History is currently unavailable.'}
        </Copy>
      ) : (
        <>
          {change?.absoluteChange != null && (
            <View style={[s.selection, { backgroundColor: ui.selected }]}>
              <Text style={styles.buttonText}>
                {signed(change.absoluteChange)} pts vs. previous comparable
                checkpoint
              </Text>
              {change.relativeChange !== null ? (
                <Copy muted>
                  {signed(change.relativeChange)}% relative change
                </Copy>
              ) : (
                change.relativeReason && (
                  <Copy muted>
                    A previous score of zero has no percentage baseline.
                  </Copy>
                )
              )}
            </View>
          )}
          <HistoryPlot history={history} />
          {history.records.length === 0 && (
            <Copy muted>
              No earlier checkpoints recorded for this period yet.
            </Copy>
          )}
          {trend?.slope != null && (
            <Copy>
              {trend.direction === 'DECREASING'
                ? 'Decreasing'
                : trend.direction === 'INCREASING'
                ? 'Increasing'
                : 'Stable'}{' '}
              · {signed(trend.slope)} points per week across {trend.sampleCount}{' '}
              comparable checkpoints.
            </Copy>
          )}
          {trend?.slope == null && (
            <Copy muted>
              At least three comparable, non-overlapping checkpoints are needed
              for a trend.
            </Copy>
          )}
          {history.missingReferenceDates.length > 0 && (
            <Copy muted>
              {history.missingReferenceDates.length} reference dates have no
              recorded checkpoint in the history checked.
            </Copy>
          )}
          {history.records.length > 0 && (
            <RiskButton
              label={
                expanded
                  ? 'Hide recorded checkpoints'
                  : 'View recorded checkpoints'
              }
              onPress={() => {
                layout();
                setExpanded(value => !value);
              }}
            />
          )}
          {expanded &&
            history.comparisons
              .slice(0, visibleCount)
              .map(({ record, compatibility }) => (
                <View
                  key={record.id}
                  style={[s.record, { borderColor: ui.divider }]}
                >
                  <Text style={styles.text}>
                    {dateLabel(record.referenceDate, true)} ·{' '}
                    {record.score === null
                      ? 'Score unavailable'
                      : `${number(record.score)} / 100`}
                  </Text>
                  <Copy muted>
                    {compatibility.compatible
                      ? 'Comparable recorded checkpoint'
                      : `Descriptive only · ${compatibility.reasons
                          .map(reason =>
                            reason.toLowerCase().replace(/_/g, ' '),
                          )
                          .join(', ')}`}
                  </Copy>
                </View>
              ))}
          {expanded && history.records.length > visibleCount && (
            <RiskButton
              label="Show more recorded checkpoints"
              onPress={() =>
                setVisibleCount(count => count + visibleHistoryPage)
              }
            />
          )}
          {canLoadMore && (
            <RiskButton
              label={
                loading ? 'Loading checkpoints…' : 'Load earlier checkpoints'
              }
              disabled={loading}
              onPress={onMore}
            />
          )}
          {pageError && <Copy muted>{pageError}</Copy>}
        </>
      )}
      {data.period !== 'today' && (
        <RiskButton
          label="Explore a retrospective scenario"
          onPress={() => onScenario(history?.missingReferenceDates[0])}
        />
      )}
    </Panel>
  );
}

export function RiskScenario({
  period,
  initialDate,
  onClose,
}: {
  period: AssessmentPeriod;
  initialDate?: string;
  onClose: () => void;
}) {
  const { ui, styles } = useRiskStyles();
  const [date, setDate] = useState(initialDate ?? '');
  const [useTarget, setUseTarget] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RetrospectiveResult>();
  async function run() {
    setLoading(true);
    try {
      setResult(
        await readRetrospectiveRiskScenario(period, date.trim(), {
          useCurrentTarget: useTarget,
        }),
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <RiskSheet title="Retrospective scenario" onClose={onClose}>
      <Copy muted>
        Reconstruct a past window from retained evidence. The result stays
        separate from recorded history.
      </Copy>
      <Text style={styles.label}>Reference date (YYYY-MM-DD)</Text>
      <TextInput
        accessibilityLabel="Reference date"
        placeholder="YYYY-MM-DD"
        placeholderTextColor={ui.muted}
        editable={!loading}
        value={date}
        onChangeText={value => {
          setDate(value);
          setResult(undefined);
        }}
        style={[
          s.input,
          {
            backgroundColor: ui.input,
            color: ui.text,
            borderColor: ui.inputBorder,
          },
        ]}
      />
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel="Use current daily target"
        accessibilityState={{ checked: useTarget, disabled: loading }}
        disabled={loading}
        onPress={() => {
          setUseTarget(value => !value);
          setResult(undefined);
        }}
        style={[s.selection, s.toggle, { backgroundColor: ui.selected }]}
      >
        <Text style={styles.buttonText}>
          Current daily target: {useTarget ? 'Use in scenario' : 'Off'}
        </Text>
      </Pressable>
      <RiskButton
        label={loading ? 'Calculating scenario…' : 'Calculate scenario'}
        onPress={run}
        disabled={loading || !/^\d{4}-\d{2}-\d{2}$/.test(date.trim())}
      />
      {result?.status === 'retrospective-scenario' && (
        <>
          <Copy>
            {result.targetBasis === 'current-configuration'
              ? 'Scenario under your current target.'
              : 'Historical target unknown.'}
          </Copy>
          <Copy>
            {result.checkpoint.score === null
              ? 'Composite unavailable'
              : `${number(result.checkpoint.score)} / 100`}{' '}
            · {dateLabel(result.checkpoint.referenceDate, true)}
          </Copy>
          <Copy muted>{result.limitation}</Copy>
        </>
      )}
      {result &&
        result.status !== 'retrospective-scenario' &&
        result.reasons.map(reason => (
          <Copy key={reason} muted>
            {riskReasonExplanations[reason]}
          </Copy>
        ))}
    </RiskSheet>
  );
}
const s = StyleSheet.create({
  stack: { gap: 7 },
  selection: { borderRadius: 13, padding: 10, gap: 3 },
  toggle: { minHeight: 44 },
  pointButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  record: { borderTopWidth: 1, paddingVertical: 7 },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 16,
  },
});
