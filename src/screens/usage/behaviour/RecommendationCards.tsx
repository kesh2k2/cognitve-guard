import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import LineIcon from '../../../components/icons/LineIcon';
import { MotionEntrance, useGentleLayout } from '../../../components/motion';
import {
  useDurationFormat,
  usePreferences,
} from '../../../services/preferences/PreferencesProvider';
import { recommendationConfig as config } from '../../../services/recommendations/recommendationConfig';
import {
  buildRecommendationMessage,
  evidenceValue,
  insightPeriodLabel,
} from '../../../services/recommendations/recommendationMessageBuilder';
import { recommendationReferences } from '../../../services/recommendations/recommendationReferences';
import { actionTemplates } from '../../../services/recommendations/recommendationActions';
import { generalGuidance } from '../../../services/recommendations/recommendationKnowledgeBase';
import { selectRecommendations } from '../../../services/recommendations/recommendationRankingService';
import type { FeedbackChoice } from '../../../services/recommendations/recommendationFeedback';
import type {
  Recommendation,
  RecommendationCategory,
  RecommendationResult,
} from '../../../services/recommendations/recommendationTypes';
import { useUiTheme } from '../../../theme/ThemeProvider';

const categories = {
  activity: { label: 'Usage', icon: 'phone', tone: 'mint' },
  night: { label: 'Night-time', icon: 'moon', tone: 'violet' },
  continuous: { label: 'Long stretches', icon: 'hourglass', tone: 'teal' },
  switching: { label: 'Switching', icon: 'repeat', tone: 'blue' },
  connections: { label: 'App connections', icon: 'layers', tone: 'teal' },
  checking: { label: 'Checking', icon: 'returns', tone: 'amber' },
  fragmentation: { label: 'Brief visits', icon: 'sessions', tone: 'rose' },
  timing: { label: 'Time of day', icon: 'clock', tone: 'violet' },
  history: { label: 'Usual patterns', icon: 'chart', tone: 'blue' },
  supportive: { label: 'Recent changes', icon: 'leaf', tone: 'mint' },
  combined: { label: 'Combined patterns', icon: 'bolt', tone: 'amber' },
} as const;

type CardProps = {
  item: Recommendation;
  names: ReadonlyMap<string, string>;
  onOpen?: () => void;
  compact?: boolean;
  feedback?: FeedbackChoice;
  onFeedback?: (choice: FeedbackChoice | 'clear') => void;
  feedbackBusy?: boolean;
};

const feedbackOptions = [
  ['helpful', 'Helpful'],
  ['not-relevant', 'Not relevant'],
  ['dismissed', 'Dismiss'],
] as const;

export function RecommendationCard({
  item,
  names,
  compact,
  onOpen,
  feedback,
  onFeedback,
  feedbackBusy,
}: CardProps) {
  const ui = useUiTheme();
  const format = useDurationFormat();
  const gentleLayout = useGentleLayout();
  const [expanded, setExpanded] = useState(false);
  const category = categories[item.category];
  const tone = ui.category(category.tone);
  const message = useMemo(
    () => buildRecommendationMessage(item, names, format),
    [item, names, format],
  );
  const chart = item.evidence.find(
    evidence =>
      evidence.comparison &&
      evidence.unit !== 'days' &&
      evidence.metric !== 'peakShift' &&
      evidence.metric !== 'pairChanged',
  );
  const chartMax = Math.max(
    chart?.value ?? 0,
    chart?.comparison?.value ?? 0,
    1,
  );
  const body = [s.body, { color: ui.secondary }];
  const label = [s.small, { color: ui.text }];
  return (
    <View
      style={[
        s.card,
        { backgroundColor: ui.surface, borderColor: tone.edge },
        compact && s.compact,
      ]}
    >
      <View style={s.header}>
        <View style={[s.icon, { backgroundColor: tone.surface }]}>
          <LineIcon name={category.icon} color={tone.ink} size={19} />
        </View>
        <View style={s.flex}>
          {!compact && (
            <Text style={[s.small, { color: tone.ink }]}>{category.label}</Text>
          )}
          <Text
            accessibilityRole="header"
            style={[s.title, { color: ui.text }]}
          >
            {message.title}
          </Text>
        </View>
      </View>
      <View style={[s.measurement, { backgroundColor: tone.surface }]}>
        {!compact && (
          <Text style={[s.small, { color: tone.ink }]}>What you can do</Text>
        )}
        <Text style={[s.measurementText, { color: tone.ink }]}>
          {message.action}
        </Text>
        {!compact &&
          message.supportingActions?.map(step => (
            <Text key={step} style={[s.body, { color: tone.ink }]}>
              {step}
            </Text>
          ))}
      </View>
      {!compact && <Text style={label}>What we noticed</Text>}
      <Text style={body}>{message.observation}</Text>
      {message.appContext && <Text style={label}>{message.appContext}</Text>}
      {compact && (
        <Text style={body}>{insightPeriodLabel(message.period)}</Text>
      )}
      {!compact && (
        <>
          <Text style={label}>Why this may help</Text>
          <Text style={body}>{message.why}</Text>
        </>
      )}
      {!compact && (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => {
              gentleLayout();
              setExpanded(value => !value);
            }}
            style={s.button}
          >
            <Text style={[s.link, { color: ui.primary }]}>
              Based on your records
            </Text>
            <LineIcon
              color={ui.primary}
              name={expanded ? 'up' : 'down'}
              size={16}
            />
          </Pressable>
          {expanded && (
            <View style={[s.details, { borderTopColor: ui.border }]}>
              <Text style={label}>
                {message.label} · {insightPeriodLabel(message.period)}
              </Text>
              {message.limited && (
                <Text style={body}>Limited tracking information</Text>
              )}
              {chart?.comparison &&
                (
                  [
                    ['Selected', chart.value],
                    ['Earlier', chart.comparison.value],
                  ] as const
                ).map(([name, value]) => (
                  <View
                    key={name}
                    style={s.chartRow}
                    accessible
                    accessibilityLabel={`${name} ${evidenceValue(
                      value,
                      chart.unit,
                      format,
                    )}`}
                  >
                    <Text style={body}>{name}</Text>
                    <View
                      style={[s.chartTrack, { backgroundColor: tone.surface }]}
                    >
                      <View
                        style={[
                          s.chartFill,
                          {
                            width: `${(value / chartMax) * 100}%`,
                            backgroundColor: tone.graph,
                          },
                        ]}
                      />
                    </View>
                    <Text style={body}>
                      {evidenceValue(value, chart.unit, format)}
                    </Text>
                  </View>
                ))}
              {message.lines.map(line => (
                <View key={line.metric} style={s.details}>
                  <Text style={label}>{line.measurement}</Text>
                  {[...new Set(line.details)].map(detail => (
                    <Text key={detail} style={body}>
                      {detail}
                    </Text>
                  ))}
                </View>
              ))}
              <Text style={body}>{message.limitation}</Text>
              {message.restrictions?.map(note => (
                <Text key={note} style={body}>
                  {note}
                </Text>
              ))}
              <Sources
                ids={message.referenceIds}
                classification={message.support}
              />
              {onOpen && (
                <Pressable
                  accessibilityRole="button"
                  onPress={onOpen}
                  style={s.button}
                >
                  <Text style={[s.link, { color: ui.primary }]}>
                    Open supporting analytics
                  </Text>
                  <LineIcon name="arrow" color={ui.primary} size={17} />
                </Pressable>
              )}
            </View>
          )}
          {onFeedback && (
            <View style={s.filters}>
              {feedbackOptions.map(([choice, text]) => (
                <Pressable
                  key={choice}
                  accessibilityRole="button"
                  accessibilityLabel={`${text} · ${message.title}`}
                  accessibilityState={{
                    selected: choice === feedback,
                    disabled: feedbackBusy,
                  }}
                  disabled={feedbackBusy}
                  onPress={() =>
                    onFeedback(choice === feedback ? 'clear' : choice)
                  }
                  style={[
                    s.filter,
                    {
                      backgroundColor:
                        choice === feedback ? tone.surface : ui.surface,
                      borderColor: tone.edge,
                    },
                  ]}
                >
                  <Text style={[s.small, { color: ui.text }]}>{text}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

function Sources({
  ids,
  classification,
}: {
  ids: readonly string[];
  classification?: string;
}) {
  const ui = useUiTheme();
  return (
    <View style={s.details}>
      <Text style={[s.small, { color: ui.text }]}>
        About the advice{classification ? ` · ${classification}` : ''}
      </Text>
      {ids.map(id => {
        const reference = recommendationReferences[id];
        if (!reference) return null;
        return (
          <View key={id} style={s.details}>
            <Text style={[s.small, { color: ui.text }]}>
              {reference.title} · {reference.year}
            </Text>
            <Text style={[s.body, { color: ui.secondary }]}>
              {reference.authors}. {reference.finding}
            </Text>
            <Text style={[s.body, { color: ui.secondary }]}>
              {reference.limitations}
            </Text>
            <Text selectable style={[s.body, { color: ui.primary }]}>
              {reference.url}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function GeneralGuidance() {
  const ui = useUiTheme();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<string>();
  return (
    <View
      style={[s.card, { backgroundColor: ui.surface, borderColor: ui.border }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(value => !value)}
        style={s.button}
      >
        <Text style={[s.link, { color: ui.primary }]}>
          General digital wellbeing tips
        </Text>
        <LineIcon name={open ? 'up' : 'down'} color={ui.primary} size={16} />
      </Pressable>
      {open && (
        <View style={s.list}>
          <Text style={[s.body, { color: ui.secondary }]}>
            Ideas you can try at any time.
          </Text>
          {generalGuidance.map(item => {
            const template = actionTemplates[item.template];
            return (
              <View
                key={item.template}
                style={[s.details, { borderTopColor: ui.border }]}
              >
                <Text style={[s.title, { color: ui.text }]}>{item.title}</Text>
                <Text style={[s.body, { color: ui.secondary }]}>
                  {item.action}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Sources for ${item.title}`}
                  accessibilityState={{ expanded: source === item.template }}
                  onPress={() =>
                    setSource(value =>
                      value === item.template ? undefined : item.template,
                    )
                  }
                  style={s.button}
                >
                  <Text style={[s.link, { color: ui.primary }]}>
                    Why this may help
                  </Text>
                </Pressable>
                {source === item.template && (
                  <Sources
                    ids={template.refs}
                    classification={template.support}
                  />
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function RecommendationList({
  result,
  onOpen,
}: {
  result?: RecommendationResult;
  onOpen: (item: Recommendation, names: ReadonlyMap<string, string>) => void;
}) {
  const ui = useUiTheme();
  const [selected, setSelected] = useState<RecommendationCategory | 'all'>(
    'all',
  );
  const [limit, setLimit] = useState<number>(config.initialLimit);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const {
    preferences: { recommendationFeedback },
    loading,
    loadError,
    saveFeedback,
  } = usePreferences();
  const items = useMemo(
    () =>
      result
        ? selectRecommendations(result.candidates, recommendationFeedback)
        : [],
    [result, recommendationFeedback],
  );
  const feedbackEnabled = saveFeedback && !loading && !loadError;
  const hasFeedback = Object.keys(recommendationFeedback ?? {}).length > 0;
  async function respond(id?: string, choice?: FeedbackChoice | 'clear') {
    if (!saveFeedback || feedbackBusy) return;
    setFeedbackBusy(true);
    try {
      await saveFeedback(id, choice);
      setFeedbackMessage(
        id ? 'Insight feedback saved.' : 'Insight feedback reset.',
      );
    } catch {
      setFeedbackMessage('Could not save insight feedback. Please try again.');
    } finally {
      setFeedbackBusy(false);
    }
  }
  const available = [...new Set(items.map(item => item.category))];
  const active =
    selected !== 'all' && available.includes(selected) ? selected : 'all';
  const visible =
    active === 'all' ? items : items.filter(item => item.category === active);
  return (
    <View style={s.list}>
      <Text accessibilityRole="header" style={[s.heading, { color: ui.text }]}>
        What you can try
      </Text>
      {result?.qualityNote && (
        <Text style={[s.body, { color: ui.secondary }]}>
          {result.qualityNote}
        </Text>
      )}
      {available.length >= 2 && (
        <View style={s.filters}>
          {(['all', ...available] as const).map(category => (
            <Pressable
              key={category}
              accessibilityRole="button"
              accessibilityState={{ selected: active === category }}
              onPress={() => {
                setSelected(category);
                setLimit(config.initialLimit);
              }}
              style={[
                s.filter,
                {
                  backgroundColor:
                    active === category
                      ? ui.category('mint').surface
                      : ui.surface,
                  borderColor: ui.border,
                },
              ]}
            >
              <Text style={[s.small, { color: ui.text }]}>
                {category === 'all' ? 'All' : categories[category].label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      {result &&
        visible.slice(0, limit).map(item => (
          <MotionEntrance distance={4} key={item.id}>
            <RecommendationCard
              item={item}
              names={result.names}
              onOpen={() => onOpen(item, result.names)}
              feedback={recommendationFeedback?.[item.id]}
              feedbackBusy={feedbackBusy}
              onFeedback={
                feedbackEnabled
                  ? choice => void respond(item.id, choice)
                  : undefined
              }
            />
          </MotionEntrance>
        ))}
      {!visible.length && !result?.qualityNote && (
        <Text style={[s.body, { color: ui.secondary }]}>
          {result
            ? result.candidates.length
              ? 'Insights were hidden by your feedback.'
              : 'The available records do not yet support a personal suggestion for this period.'
            : 'Tracking coverage is unavailable for these records. You can still review the recorded activity below.'}
        </Text>
      )}
      {visible.length > limit && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setLimit(count => count + config.pageSize)}
          style={s.button}
        >
          <Text style={[s.link, { color: ui.primary }]}>
            Show {Math.min(config.pageSize, visible.length - limit)} more
            insights
          </Text>
          <LineIcon name="down" color={ui.primary} size={17} />
        </Pressable>
      )}
      {feedbackEnabled && hasFeedback && (
        <Pressable
          accessibilityRole="button"
          disabled={feedbackBusy}
          accessibilityState={{ disabled: feedbackBusy }}
          onPress={() => void respond()}
          style={s.button}
        >
          <Text style={[s.link, { color: ui.primary }]}>
            Reset insight feedback
          </Text>
        </Pressable>
      )}
      {!!feedbackMessage && (
        <Text
          accessibilityLiveRegion="polite"
          style={[s.body, { color: ui.secondary }]}
        >
          {feedbackMessage}
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  list: { gap: 10 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { borderRadius: 18, borderWidth: 1, padding: 14, gap: 7 },
  compact: { padding: 10, gap: 5, borderRadius: 14 },
  title: { fontSize: 16, fontWeight: '800', lineHeight: 21 },
  heading: { fontSize: 19, fontWeight: '800' },
  small: { fontSize: 12, fontWeight: '700' },
  body: { fontSize: 13, lineHeight: 19 },
  measurement: {
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 9,
    gap: 4,
  },
  measurementText: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  button: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  link: { fontSize: 13, flexShrink: 1, fontWeight: '700' },
  details: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'transparent',
    paddingTop: 7,
    gap: 6,
  },
  chartRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  chartTrack: { flex: 1, height: 7, borderRadius: 4 },
  chartFill: { height: 7, borderRadius: 4 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  filter: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
  },
});
