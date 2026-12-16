import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useGentleLayout } from '../../components/motion';
import { BEHAVIOUR_CONFIG } from '../../services/behaviour/behaviourConfig';
import { useDurationFormat } from '../../services/preferences/PreferencesProvider';
import { preferredDuration } from '../../services/preferences/localPreferences';
import {
  defaultRiskConfig,
  domainIds,
  indicatorIds,
} from '../../services/risk/riskConfig';
import { indicatorExplanations } from '../../services/risk/riskExplanationService';
import { riskReferences } from '../../services/risk/riskReferences';
import type { RiskIndicator } from '../../services/risk/riskTypes';
import {
  bandNames,
  behaviourNames,
  behaviourReading,
  dateLabel,
  indicators,
  metricLabel,
  metricValue,
  number,
  percent,
  qualityLabel,
  sampleLabels,
  scoreInk,
  targetDuration,
} from './riskPresentation';
import {
  Copy,
  Panel,
  RiskBar,
  RiskButton,
  RiskSheet,
  SectionTitle,
  useRiskStyles,
} from './RiskUi';
import type { RiskView } from './useRiskDashboard';

export function RiskTargetEditor({
  initial,
  onSave,
  onClose,
}: {
  initial: number | null;
  onSave: (value: number | null) => Promise<void>;
  onClose: () => void;
}) {
  const { ui, styles } = useRiskStyles();
  const [hours, setHours] = useState(
    initial === null ? '' : String(Math.floor(initial / 3_600_000)),
  );
  const [minutes, setMinutes] = useState(
    initial === null ? '' : String(Math.floor(initial / 60_000) % 60),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const duration = targetDuration(hours, minutes);
  async function save(value: number | null) {
    setBusy(true);
    setError(undefined);
    try {
      await onSave(value);
      onClose();
    } catch {
      setError('Could not update your daily usage target. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <RiskSheet
      title="Daily usage target"
      closeLabel="Cancel"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <Copy muted>
        Choose a daily reference from 1 minute to 24 hours. Changes apply to new
        assessments and keep past targets on record.
      </Copy>
      <View style={s.inputRow}>
        {(
          [
            ['Hours', hours, setHours],
            ['Minutes', minutes, setMinutes],
          ] as const
        ).map(([label, value, setValue]) => (
          <View key={label} style={s.field}>
            <Text style={styles.label}>{label}</Text>
            <TextInput
              accessibilityLabel={label}
              value={value}
              onChangeText={setValue}
              keyboardType="number-pad"
              maxLength={2}
              editable={!busy}
              placeholder="0"
              placeholderTextColor={ui.muted}
              style={[
                s.input,
                {
                  backgroundColor: ui.input,
                  borderColor: ui.inputBorder,
                  color: ui.text,
                },
              ]}
            />
          </View>
        ))}
      </View>
      {duration !== null && (
        <Text style={styles.heading}>
          Selected duration:{' '}
          {preferredDuration(duration, {
            durationStyle: 'words',
            showSeconds: false,
          })}
        </Text>
      )}
      {duration === null && (hours !== '' || minutes !== '') && (
        <Copy muted>
          Enter a positive duration with minutes between 0 and 59.
        </Copy>
      )}
      {error && (
        <Text
          accessibilityRole="alert"
          style={[styles.text, { color: ui.semantic.error }]}
        >
          {error}
        </Text>
      )}
      <RiskButton
        label={busy ? 'Saving target…' : 'Save target'}
        disabled={busy || duration === null}
        onPress={() => {
          if (duration !== null) save(duration);
        }}
      />
      {initial !== null && (
        <RiskButton
          label="Clear target"
          disabled={busy}
          onPress={() => save(null)}
        />
      )}
    </RiskSheet>
  );
}

export function RiskQuality({
  data,
  onIndicator,
}: {
  data: RiskView;
  onIndicator: (id: RiskIndicator) => void;
}) {
  const { ui, styles } = useRiskStyles();
  const [expanded, setExpanded] = useState(false);
  const layout = useGentleLayout();
  const { evidence, overall, coverageAware } = data.assessment;
  const coverage = evidence.dayCoverage;
  const exclusionLabels = {
    IN_PROGRESS: 'date still in progress',
    BEFORE_COLLECTION: 'before the collection cutoff',
    OBSERVATION_GAPS: 'gaps in observation',
    NO_OBSERVATION: 'no verified observation',
    LEGACY_TOTALS: 'legacy daily totals present',
    PROVISIONAL_USAGE: 'provisional use present',
  } as const;
  return (
    <Panel testID="risk-quality">
      <SectionTitle title="Evidence quality" />
      {data.period === 'today' ? (
        <Copy muted>
          Today is still in progress. Completed observation dates support the
          composite assessment.
        </Copy>
      ) : (
        <>
          <Text style={styles.heading}>
            {qualityLabel(overall.quality.classification)} ·{' '}
            {number(overall.quality.score)} / 100
          </Text>
          <RiskBar
            value={overall.quality.score}
            color={ui.primary}
            label="Overall evidence quality"
          />
          <Copy>
            {evidence.effectiveDates.length} eligible completed dates ·{' '}
            {coverage.expectedMs > 0
              ? percent(coverage.observedMs / coverage.expectedMs)
              : 'Unavailable'}{' '}
            day coverage
          </Copy>
        </>
      )}
      <Copy muted>
        Evidence quality describes observation coverage, sample adequacy, and
        integrity.
      </Copy>
      {coverageAware?.limited && coverageAware.range && (
        <>
          <Copy>
            Possible score on the assessed dates ·{' '}
            {number(Math.floor(coverageAware.range.lower * 10) / 10)}–
            {number(Math.ceil(coverageAware.range.upper * 10) / 10)} / 100
          </Copy>
          <Copy muted>
            {coverageAware.stableBand === null
              ? 'Missing activity could change the risk level.'
              : 'The assessed dates stay in the same risk level across this range.'}
            {!coverageAware.fullPeriod &&
              ' Some completed dates are outside this range.'}
          </Copy>
        </>
      )}
      <RiskButton
        label={expanded ? 'Hide evidence details' : 'View evidence details'}
        onPress={() => {
          layout();
          setExpanded(value => !value);
        }}
      />
      {expanded && (
        <>
          <Copy>
            Selected dates · {dateLabel(evidence.range.startDate)} to{' '}
            {dateLabel(evidence.range.endDate, true)} · {evidence.timeZoneId}
          </Copy>
          <Copy muted>
            {evidence.effectiveDates.length
              ? `Eligible dates: ${evidence.effectiveDates
                  .map(date => dateLabel(date))
                  .join(', ')}`
              : 'No eligible completed dates.'}
          </Copy>
          <Copy muted>
            {evidence.quality.invalidRecords} invalid ·{' '}
            {evidence.quality.duplicateRecords} duplicate ·{' '}
            {evidence.quality.overlappingRecords} overlapping records
          </Copy>
          <Copy muted>
            Collection cutoff ·{' '}
            {new Date(evidence.collectionStartMs).toLocaleString()}
          </Copy>
          {evidence.days.map(day => (
            <View
              key={day.date}
              style={[s.reference, { borderColor: ui.divider }]}
            >
              <Copy>
                {dateLabel(day.date)} ·{' '}
                {evidence.effectiveDates.includes(day.date)
                  ? 'Eligible completed date'
                  : 'Outside the scoring cohort'}
              </Copy>
              <Copy muted>
                {day.coverageState} · {day.observedMs} / {day.expectedMs} ms
                observed
                {day.expectedMs > 0
                  ? ` (${percent(day.observedMs / day.expectedMs)})`
                  : ''}
                {' · '}
                {day.gapCount} gaps, {day.gapMs} ms missing
              </Copy>
              <Copy muted>
                Sources ·{' '}
                {day.sources.join(', ') ||
                  (day.full
                    ? 'No completed visits recorded'
                    : 'No recorded session evidence')}
              </Copy>
              {!!day.exclusions.length && (
                <Copy muted>
                  {day.exclusions
                    .map(reason => exclusionLabels[reason])
                    .join(', ')}
                </Copy>
              )}
            </View>
          ))}
          {indicatorIds.map(id => (
            <RiskButton
              key={id}
              label={`${indicators[id].label} · ${qualityLabel(
                data.assessment.indicators[id].quality.classification,
              )}`}
              onPress={() => onIndicator(id)}
            />
          ))}
        </>
      )}
    </Panel>
  );
}

export function RiskIndicatorDetails({
  data,
  id,
  onClose,
  children,
}: React.PropsWithChildren<{
  data: RiskView;
  id: RiskIndicator;
  onClose: () => void;
}>) {
  const format = useDurationFormat();
  const { ui, styles } = useRiskStyles();
  const item = data.assessment.indicators[id];
  const observed = behaviourReading(data, id, format);
  const { quality } = item;
  const { patterns } = data.assessment.evidence;
  const reducerSample =
    id === 'S'
      ? {
          label: 'Eligible transitions',
          observed: patterns.eligibleTransitions,
          minimum: Math.max(
            BEHAVIOUR_CONFIG.appSwitching.minimumEligibleTransitions,
            quality.samples.find(sample => sample.id === 'switches')?.minimum ??
              0,
          ),
        }
      : id === 'C'
      ? {
          label: 'Eligible returns',
          observed: patterns.returns,
          minimum: BEHAVIOUR_CONFIG.reopening.minimumEligibleReturns,
        }
      : id === 'L'
      ? {
          label: 'Eligible block sessions',
          observed: patterns.blockSessions,
          minimum: BEHAVIOUR_CONFIG.continuousUsage.minimumSessionCount,
        }
      : null;
  return (
    <RiskSheet title={behaviourNames[id]} onClose={onClose}>
      {observed.value && <Copy>{observed.value}</Copy>}
      {observed.provisional && (
        <Copy muted>{observed.provisional} provisional</Copy>
      )}
      <Text
        style={[styles.heading, { color: scoreInk(ui, item.classification) }]}
      >
        {item.displayScore === null
          ? 'Score unavailable'
          : `${number(item.displayScore)} / 100 · ${
              item.classification ? bandNames[item.classification] : ''
            }`}
      </Text>
      <Copy>{item.explanation}</Copy>
      {id === 'B' && (
        <Copy muted>
          This comparison provides context alongside the composite.
        </Copy>
      )}
      <Text style={styles.heading}>Recorded measurements</Text>
      <Copy muted>Model indicator · {indicators[id].label}</Copy>
      {item.metrics.map(metric => (
        <Copy key={metric.id} muted>
          {metricLabel(metric.id)} · {metricValue(metric, format)}
        </Copy>
      ))}
      <Text style={styles.heading}>How it was scored</Text>
      {item.components.map(component => (
        <Copy key={component.id} muted>
          {metricLabel(component.id)} · reference range{' '}
          {number(component.lower)} to {number(component.upper)} ·{' '}
          {percent(component.weight)} weight
          {component.contribution === null
            ? ''
            : ` · ${number(component.contribution)} points`}
        </Copy>
      ))}
      <Text style={styles.heading}>Evidence and eligibility</Text>
      <Copy>
        {qualityLabel(quality.classification)} · {number(quality.score)}/100 ·{' '}
        {quality.coverage.expectedMs > 0
          ? percent(quality.coverage.ratio)
          : 'Unavailable'}{' '}
        coverage
      </Copy>
      <Copy muted>
        {item.effectiveDates.length
          ? `Effective dates: ${item.effectiveDates
              .map(date => dateLabel(date))
              .join(', ')}`
          : 'No eligible effective dates.'}{' '}
        {quality.provenance
          ? 'Integrity checks passed.'
          : 'Evidence integrity requirements were not established.'}
      </Copy>
      {quality.samples.map(sample => (
        <Copy key={sample.id} muted>
          {sampleLabels[sample.id]} · {number(sample.observed)} observed ·{' '}
          {sample.minimum} required · {sample.target} quality target
        </Copy>
      ))}
      {reducerSample && (
        <Copy muted>
          {reducerSample.label} · {reducerSample.observed} observed ·{' '}
          {reducerSample.minimum} required
        </Copy>
      )}
      {item.reasonExplanations.map(reason => (
        <Copy key={reason} muted>
          {reason}
        </Copy>
      ))}
      <Copy muted>{item.limitation}</Copy>
      {children}
      {!!item.references.length && (
        <Text style={styles.heading}>Research context</Text>
      )}
      {item.references.map(key => (
        <View key={key} style={[s.reference, { borderColor: ui.divider }]}>
          <Copy>
            {riskReferences[key].title} ({riskReferences[key].year})
          </Copy>
          <Copy muted>{riskReferences[key].limitation}</Copy>
        </View>
      ))}
    </RiskSheet>
  );
}

export function RiskMethodology({ onClose }: { onClose: () => void }) {
  const { styles } = useRiskStyles();
  return (
    <RiskSheet title="About the risk index" onClose={onClose}>
      <Copy>
        The Personalised Digital Behaviour Risk Index is a research-informed
        engineering measure for behavioural awareness. Higher scores indicate
        stronger measured patterns under the model’s reference rules.
      </Copy>
      <Copy muted>
        The index has no clinical interpretation. Usage records alone cannot
        establish addiction, attention span, memory, or mental health.
      </Copy>
      <Text style={styles.heading}>What goes into the score</Text>
      <Copy>
        The composite combines usage intensity, night-time usage, continuous
        use, and interaction patterns. App switching, repeated checking, and
        fragmentation form the interaction domain. Matched historical deviation
        is shown separately.
      </Copy>
      {indicatorIds.map(id => (
        <Copy key={id} muted>
          {indicators[id].label} · {indicatorExplanations[id][0]}
        </Copy>
      ))}
      <Text style={styles.heading}>Model formulas</Text>
      <Copy muted>
        Each component scales from 0 to 100 using 100 × clamp((value − lower) /
        (upper − lower), 0, 1). Weighted components make up each indicator.
      </Copy>
      <Copy muted>
        Composite weights ·{' '}
        {domainIds
          .map(
            id =>
              `${
                id === 'I' ? 'Interaction patterns' : indicators[id].label
              } ${percent(defaultRiskConfig.domains[id])}`,
          )
          .join(' · ')}
      </Copy>
      <Copy muted>
        Evidence quality is 100 times the lowest of coverage, sample adequacy,
        and eligible provenance. Historical deviation does not contribute to the
        composite.
      </Copy>
      <Text style={styles.heading}>When scores are available</Text>
      <Copy muted>
        The optional daily target provides a personal reference for usage
        intensity. Coverage, sample adequacy and record integrity determine
        which indicators can be shown. Today remains descriptive.
      </Copy>
      <Copy muted>
        Week and Month require at least 95% daily tracking with gaps of at most
        60 minutes, and at least 90% night tracking with gaps of at most 30
        minutes in either night segment. The combined score uses the same
        completed dates for each habit and requires evidence quality of at least
        70 out of 100.
      </Copy>
      <Copy muted>
        Historical comparisons require compatible targets, model rules, time
        zones, and non-overlapping observed periods. Retrospective scenarios are
        separate from recorded history.
      </Copy>
    </RiskSheet>
  );
}
const s = StyleSheet.create({
  inputRow: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, gap: 5 },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 17,
  },
  reference: { borderTopWidth: 1, paddingTop: 7, gap: 4 },
});
