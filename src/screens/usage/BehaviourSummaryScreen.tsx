import React, {useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import Svg, {Circle, Path} from 'react-native-svg';
import type {UseBehaviourIntelligenceResult} from '../../hooks/useBehaviourIntelligence';
import {
  createBehaviourSummary,
  formatSummaryDuration,
} from '../../services/behaviour/behaviourSummaryService';
import type {
  SummaryChartDay,
  SummaryIcon,
  SummaryMetric,
} from '../../services/behaviour/behaviourSummaryService';
import colors from '../../theme/colors';
import {metricLabels} from '../../components/analytics/metricHelp';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';

const forest = '#173E35';
const plum = '#30264E';
const lavender = '#E2D9FF';
const muted = '#52665D';
const white = '#FFFFFF';

const palette = {
  short: {ink: '#6244A5', wash: '#F1EDFF'},
  returns: {ink: '#22508B', wash: '#EAF3FF'},
  checks: {ink: '#79501A', wash: '#FFF4DF'},
  switches: {ink: '#41339B', wash: '#EEECFF'},
  long: {ink: '#11645E', wash: '#E3F5F2'},
  history: {ink: '#145C3C', wash: '#E8F5EE'},
};

const paths = {
  short: 'M3 12h4l3-7 4 14 3-7h4',
  returns: 'M4 10a8 8 0 1 1 2 8M4 4v6h6',
  checks: 'M15 17H5l2-3V10a5 5 0 1 1 10 0v4l2 3h-4ZM10 21h4',
  switches: 'M3 8h16l-4-4m4 4-4 4M21 16H5l4-4m-4 4 4 4',
  long: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  history: 'M4 19V5m0 14h16M8 15l4-4 3 1 5-6',
  back: 'm14 6-6 6 6 6',
  forward: 'M4 12h15m-6-6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  refresh: 'M20 11a8 8 0 0 0-14-5L4 9m0-5v5h5m-5 4a8 8 0 0 0 14 5l2-3m0 5v-5h-5',
  shield: 'M12 2 4 6v6c0 4 3 7 8 10 5-3 8-6 8-10V6l-8-4Zm-3 10 2 2 4-4',
};

function Icon({name, color, size = 22}: {
  name: keyof typeof paths; color: string; size?: number;
}) {
  const ui = useUiTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d={paths[name]} stroke={ui.paint(color, 'graphic')} strokeWidth={1.8}
        strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

export function BehaviourSummaryEntry({onPress}: {onPress: () => void}) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Get My Summary"
      accessibilityHint="Open a summary of your current behaviour analysis"
      onPress={onPress} style={({pressed}) => [s.entry, pressed && s.pressed]}>
      <View style={s.entryMark}><Icon name="short" color={ui.paint("#CFEADB", 'graphic')} /></View>
      <View style={s.flex}>
        <Text style={s.entryTitle}>Get My Summary</Text>
        <Text style={s.entryCopy}>See your habits and what you can try next.</Text>
      </View>
      <Icon name="forward" color={ui.paint("#CFEADB", 'graphic')} />
    </Pressable>
  );
}

function IconTile({name}: {name: SummaryIcon}) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const tone = palette[name];
  return (
    <View style={[s.iconTile, {backgroundColor: tone.wash}]}>
      <Icon name={name} color={ui.paint(tone.ink, 'graphic')} size={20} />
    </View>
  );
}

function Disclosure({title, subtitle, icon, children}: {
  title: string; subtitle?: string; icon?: SummaryIcon; children: React.ReactNode;
}) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={s.disclosure}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{expanded: open}}
        onPress={() => setOpen(previous => !previous)}
        style={({pressed}) => [s.disclosureButton, pressed && s.pressed]}>
        {icon && <IconTile name={icon} />}
        <View style={s.flex}>
          <Text style={s.cardTitle}>{title}</Text>
          {subtitle && <Text style={s.body}>{subtitle}</Text>}
        </View>
        <Icon name={open ? 'up' : 'down'} size={18} color={ui.paint(muted, 'graphic')} />
      </Pressable>
      {open && <View style={s.detail}>{children}</View>}
    </View>
  );
}

function dateLabel(date: string, full = false) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', ...(full ? {year: 'numeric'} : {}),
  });
}

function UsageChart({days, today}: {days: SummaryChartDay[]; today: string}) {
  const s = useThemedStyles(sBase);
  const [selectedDate, setSelectedDate] = useState(days[days.length - 1]?.date);
  const [viewportWidth, setViewportWidth] = useState(0);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const positioned = useRef(false);
  const selected = days.find(day => day.date === selectedDate);
  const scale = Math.max(1, ...days.map(day => day.durationMs ?? 0));
  const visibleDays = Math.max(1, Math.min(days.length, Math.floor(viewportWidth / 44)));
  const dayWidth = viewportWidth / visibleDays;
  const scrollable = days.length > visibleDays;

  return (
    <View style={s.chart}>
      <View style={s.chartHeader}>
        <Text style={s.chartLabel}>Daily active time</Text>
        {selected && (
          <Text accessibilityLiveRegion="polite" style={s.chartReadout}>
            {dateLabel(selected.date)} · {selected.durationMs === null
              ? 'No record'
              : formatSummaryDuration(selected.durationMs)}
            {selected.date === today ? ' · Partial day' : ''}
          </Text>
        )}
      </View>
      <ScrollView
        horizontal
        ref={scroll}
        style={s.chartViewport}
        onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}
        snapToInterval={scrollable && dayWidth > 0 ? dayWidth : undefined}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={scrollable}
        onContentSizeChange={() => {
          if (dayWidth > 0 && !positioned.current && scroll.current) {
            scroll.current.scrollToEnd({animated: false});
            positioned.current = true;
          }
        }}>
        {dayWidth > 0 && days.map(day => {
          const active = selectedDate === day.date;
          const value = day.durationMs;
          const height = value ? Math.max(4, value / scale * 34) : 2;
          return (
            <Pressable key={day.date} accessibilityRole="button"
              accessibilityState={{selected: active}}
              accessibilityLabel={`${dateLabel(day.date, true)}, ${value === null ? 'no record' : formatSummaryDuration(value)}${day.date === today ? ', partial day' : ''}`}
              onPress={() => setSelectedDate(day.date)}
              style={({pressed}) => [s.chartDay, {width: dayWidth}, active && s.chartDaySelected, pressed && s.pressed]}>
              <View style={s.chartTrack}>
                {value === null ? <View style={s.chartMissing} /> : (
                  <View style={[s.chartBar, {height},
                    active && s.chartBarSelected]} />
                )}
              </View>
              <Text style={[s.chartDayText, active && s.chartDayTextSelected]}>
                {Number(day.date.slice(-2))}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function MetricCard({metric}: {metric: SummaryMetric}) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const [open, setOpen] = useState(false);
  const tone = metric.value === null ? {ink: muted, wash: '#F0F3F1'} : palette[metric.id];
  const value = metric.value === null ? 'Unavailable' : metric.unit === 'duration'
    ? formatSummaryDuration(metric.value) : `${metric.value}${metric.unit === 'percent' ? '%' : ''}`;
  const circumference = 2 * Math.PI * 18;

  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{expanded: open}}
      onPress={() => setOpen(previous => !previous)}
      style={({pressed}) => [s.metric, {backgroundColor: tone.wash}, pressed && s.pressed]}>
      <View style={s.metricHead}>
        {metric.unit === 'percent' && metric.value !== null ? (
          <Svg width={44} height={44} viewBox="0 0 44 44" accessible={false}>
            <Circle cx={22} cy={22} r={18} stroke={ui.paint(tone.ink, 'graphic')} strokeOpacity={0.16} strokeWidth={4} fill="none" />
            {metric.value > 0 && (
              <Circle cx={22} cy={22} r={18} stroke={ui.paint(tone.ink, 'graphic')} strokeWidth={4} fill="none"
                rotation={-90} origin="22,22" strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - metric.value / 100)} />
            )}
          </Svg>
        ) : (
          <View style={s.metricMark}><Icon name={metric.id} color={ui.paint(tone.ink, 'graphic')} /></View>
        )}
        <Icon name={open ? 'up' : 'down'} size={17} color={ui.paint(tone.ink, 'graphic')} />
      </View>
      <Text style={[s.metricValue, {color: ui.paint(tone.ink, 'text')}]}>{value}</Text>
      <Text style={s.cardTitle}>{{
        short: metricLabels.short,
        returns: 'Share of quick app reopens',
        checks: metricLabels.checking,
        long: metricLabels.stretch,
        switches: metricLabels.switching,
      }[metric.id]}</Text>
      <Text style={s.body}>{metric.caption}</Text>
      {open && <Text style={s.metricDetail}>{metric.detail}</Text>}
    </Pressable>
  );
}

function ComparisonBar({title, value, max, current}: {
  title: string; value: number; max: number; current?: boolean;
}) {
  const s = useThemedStyles(sBase);
  const width: `${number}%` = `${value / max * 100}%`;
  return (
    <View style={s.comparisonRow}>
      <View style={s.comparisonLabel}>
        <Text style={s.body}>{title}</Text>
        <Text style={s.cardTitle}>{formatSummaryDuration(value)}</Text>
      </View>
      <View style={s.comparisonTrack}>
        <View style={[s.comparisonFill, {width}, current && s.comparisonCurrent]} />
      </View>
    </View>
  );
}

type Props = {
  analysis: UseBehaviourIntelligenceResult;
  startDate: string;
  endDate: string;
  today: string;
  period: string;
  appName: string | null;
  iconUri?: string;
  onClose: () => void;
};

export default function BehaviourSummaryScreen({
  analysis, startDate, endDate, today, period, appName, iconUri, onClose,
}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const {data, error, loading, refreshing, refresh, retry} = analysis;
  const [failedIconUri, setFailedIconUri] = useState<string>();
  const summary = useMemo(() => data && createBehaviourSummary(data), [data]);
  const top = summary?.suggestions[0];
  const comparison = summary?.comparison;
  const range = startDate === endDate
    ? dateLabel(endDate, true)
    : `${dateLabel(startDate)} – ${dateLabel(endDate, true)}`;

  return (
    <Modal visible animationType="none" onRequestClose={onClose}
      statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider style={s.safe}>
        <StatusBar barStyle={ui.dark ? 'light-content' : 'dark-content'} />
        <SafeAreaView style={s.safe}>
          <View style={s.header}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close summary"
              onPress={onClose} style={({pressed}) => [s.headerButton, pressed && s.pressed]}>
              <Icon name="back" color={ui.paint(forest, 'graphic')} />
            </Pressable>
            <Text accessibilityRole="header" style={s.screenTitle}>Your Digital Story</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Refresh summary"
              accessibilityState={{disabled: loading || refreshing, busy: refreshing}}
              disabled={loading || refreshing} onPress={refresh}
              style={({pressed}) => [s.headerButton, pressed && s.pressed]}>
              {refreshing ? <ActivityIndicator color={ui.paint(forest, 'graphic')} /> : <Icon name="refresh" color={ui.paint(forest, 'graphic')} />}
            </Pressable>
          </View>
          <View style={s.scope}>
            {iconUri && iconUri !== failedIconUri ? (
              <Image source={{uri: iconUri}} style={s.appIcon} onError={() => setFailedIconUri(iconUri)} />
            ) : <Icon name="short" color={ui.paint(forest, 'graphic')} size={19} />}
            <Text style={s.scopeName}>{appName ?? 'All recorded apps'}</Text>
            <Text style={s.period}>{period}</Text>
          </View>
          <Text style={s.dateRange}>{range}</Text>

          <ScrollView contentContainerStyle={s.content}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[ui.paint(forest, 'accent')]} />}>
            {error && (
              <View style={s.notice}>
                <Text accessibilityLiveRegion="polite" style={s.cardTitle}>
                  {summary ? 'Could not refresh. Showing your last summary.' : 'Could not load your summary.'}
                </Text>
                <Pressable accessibilityRole="button" onPress={retry} disabled={refreshing}
                  accessibilityState={{disabled: refreshing}}
                  style={({pressed}) => [s.retry, pressed && s.pressed]}>
                  <Text style={s.link}>Try again</Text>
                </Pressable>
              </View>
            )}
            {!summary && loading && (
              <View style={s.notice}>
                <ActivityIndicator color={ui.paint(forest, 'graphic')} />
                <Text accessibilityLiveRegion="polite" style={s.body}>Preparing your summary…</Text>
              </View>
            )}
            {summary && (
              <>
                <View style={s.hero}>
                  <View style={s.heroTop}>
                    <Text style={s.eyebrow}>Recorded active usage</Text>
                    <Icon name="short" color={lavender} size={20} />
                  </View>
                  <Text style={s.heroValue}>
                    {summary.totalActiveMs === null ? 'Unavailable' : formatSummaryDuration(summary.totalActiveMs)}
                  </Text>
                  <Text accessibilityRole="header" style={s.heroTitle}>{summary.headline}</Text>
                  <Text style={s.heroCopy}>{summary.description}</Text>
                  {comparison && (
                    <Text style={s.heroComparison}>
                      {comparison.direction === 'stable' ? '≈ Similar to usual'
                        : comparison.direction === 'increased' ? '↑ Higher than usual' : '↓ Lower than usual'}
                    </Text>
                  )}
                  {summary.chart.some(day => day.durationMs !== null) && (
                    <UsageChart key={`${startDate}:${endDate}`} days={summary.chart} today={today} />
                  )}
                </View>

                <View style={s.section}>
                  <Text accessibilityRole="header" style={s.sectionTitle}>What you can try</Text>
                  {top ? summary.suggestions.map(item => (
                    <Disclosure key={item.id} title={item.title} subtitle={item.action} icon={item.icon}>
                      <Text style={s.body}>{item.evidence}</Text>
                    </Disclosure>
                  )) : (
                    <Text style={[s.body, s.notice]}>{summary.status === 'limited'
                      ? 'We need records without overlap to offer personal suggestions.'
                      : 'We need more usable recorded activity to offer a personal suggestion.'}</Text>
                  )}
                </View>

                {summary.status !== 'empty' && (
                  <View style={s.section}>
                    <Text accessibilityRole="header" style={s.sectionTitle}>
                      {appName ? 'How you use this app' : 'How you use your phone'}
                    </Text>
                    <View style={s.metrics}>
                      {summary.metrics.map(metric => <MetricCard key={metric.id} metric={metric} />)}
                    </View>
                  </View>
                )}

                <View style={s.section}>
                  <Text accessibilityRole="header" style={s.sectionTitle}>Compared with your usual habits</Text>
                  <View style={s.comparison}>
                    {comparison ? (
                      <>
                        <Text style={s.body}>{comparison.text}</Text>
                        <ComparisonBar title="Selected period daily average" value={comparison.current}
                          max={Math.max(1, comparison.current, comparison.previous)} current />
                        <ComparisonBar title="Earlier daily average" value={comparison.previous}
                          max={Math.max(1, comparison.current, comparison.previous)} />
                        <Text style={s.body}>Based on recorded days before today.</Text>
                      </>
                    ) : (
                      <Text style={s.body}>{summary.status === 'limited'
                        ? 'Overlapping records limit this comparison.'
                        : 'We need more usable records from earlier days and at least one recorded day before today in this period.'}</Text>
                    )}
                  </View>
                </View>

                {top && (
                  <View style={s.smallStep}>
                    <IconTile name="history" />
                    <View style={s.flex}>
                      <Text accessibilityRole="header" style={s.cardTitle}>One small step</Text>
                      <Text style={s.body}>{top.smallStep}</Text>
                    </View>
                  </View>
                )}

                <Disclosure title="Why am I seeing this?">
                  {summary.evidence.map(line => <Text key={line} style={s.body}>{line}</Text>)}
                </Disclosure>
              </>
            )}

            <Pressable accessibilityRole="button" onPress={onClose}
              style={({pressed}) => [s.detailsButton, pressed && s.pressed]}>
              <Text style={s.entryTitle}>Explore detailed analytics</Text>
              <Icon name="forward" color={ui.paint(white, 'graphic')} size={19} />
            </Pressable>
            <View style={s.privacy}>
              <Icon name="shield" color={ui.paint(forest, 'graphic')} size={18} />
              <View style={s.flex}>
                <Text style={s.cardTitle}>Private. Personal. Processed on your device.</Text>
                <Text style={s.body}>This summary describes recorded activity and cannot diagnose medical or psychological conditions.</Text>
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const sBase = StyleSheet.create({
  flex: {flex: 1},
  pressed: {opacity: 0.76},
  entry: {
    backgroundColor: forest, borderRadius: 20, flexDirection: 'row',
    alignItems: 'center', padding: 12, gap: 12,
  },
  entryMark: {
    width: 42, height: 42, borderRadius: 13, backgroundColor: '#315A4D',
    alignItems: 'center', justifyContent: 'center',
  },
  entryTitle: {color: white, fontSize: 16, fontWeight: '700'},
  entryCopy: {color: '#DBEFE5', fontSize: 12, lineHeight: 17, marginTop: 2},
  safe: {flex: 1, backgroundColor: colors.background},
  header: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4, gap: 10},
  headerButton: {
    width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
    backgroundColor: white, borderRadius: 14, borderWidth: 1, borderColor: colors.border,
  },
  screenTitle: {flex: 1, fontSize: 22, fontWeight: '800', color: colors.textPrimary},
  scope: {paddingHorizontal: 17, marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8},
  scopeName: {flex: 1, color: forest, fontWeight: '700', fontSize: 14},
  appIcon: {width: 26, height: 26, borderRadius: 7},
  period: {
    backgroundColor: colors.primaryLight, color: forest, paddingVertical: 4,
    paddingHorizontal: 10, borderRadius: 9, fontWeight: '700', fontSize: 12,
  },
  dateRange: {paddingHorizontal: 17, paddingTop: 4, paddingBottom: 8, color: muted, fontSize: 12},
  content: {paddingHorizontal: 16, paddingTop: 2, paddingBottom: 22, gap: 17},
  hero: {backgroundColor: plum, borderRadius: 23, padding: 15, gap: 4, elevation: 2},
  heroTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8},
  eyebrow: {flexShrink: 1, color: lavender, fontSize: 12, fontWeight: '700', letterSpacing: 0.5},
  heroValue: {fontSize: 33, fontWeight: '800', color: white},
  heroTitle: {fontSize: 18, fontWeight: '800', color: white},
  heroCopy: {color: '#F1EBFF', fontSize: 13, lineHeight: 18},
  heroComparison: {alignSelf: 'flex-start', color: lavender, fontSize: 12, fontWeight: '700', marginTop: 3},
  chart: {marginTop: 5, backgroundColor: '#3D315C', borderRadius: 14, padding: 8},
  chartHeader: {gap: 2, paddingHorizontal: 3, paddingBottom: 4},
  chartLabel: {color: white, fontSize: 12, fontWeight: '700'},
  chartReadout: {color: lavender, fontSize: 12},
  chartViewport: {minHeight: 49},
  chartDay: {paddingVertical: 3, alignItems: 'center', borderRadius: 9},
  chartDaySelected: {backgroundColor: '#554678'},
  chartTrack: {height: 34, justifyContent: 'flex-end', alignItems: 'center'},
  chartBar: {width: 13, borderRadius: 5, backgroundColor: '#B9ABD9'},
  chartBarSelected: {backgroundColor: '#C2F4DE'},
  chartMissing: {width: 12, borderBottomWidth: 1, borderBottomColor: lavender, marginBottom: 2},
  chartDayText: {fontSize: 11, color: lavender},
  chartDayTextSelected: {fontWeight: '800', color: white},
  section: {gap: 8},
  sectionTitle: {fontSize: 19, color: colors.textPrimary, fontWeight: '800'},
  disclosure: {backgroundColor: white, borderColor: colors.border, borderWidth: 1, borderRadius: 16},
  disclosureButton: {flexDirection: 'row', alignItems: 'flex-start', padding: 12, gap: 10, minHeight: 44},
  iconTile: {width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center'},
  cardTitle: {color: colors.textPrimary, fontSize: 14, lineHeight: 19, fontWeight: '700'},
  body: {fontSize: 13, lineHeight: 18, color: muted},
  detail: {margin: 12, marginTop: 0, paddingTop: 9, borderTopWidth: 1, borderColor: colors.divider, gap: 6},
  metrics: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  metric: {flexBasis: '47%', flexGrow: 1, minWidth: 126, borderRadius: 16, padding: 12, gap: 3},
  metricHead: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start'},
  metricMark: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
  metricValue: {fontSize: 21, fontWeight: '800'},
  metricDetail: {fontSize: 13, lineHeight: 19, color: colors.textPrimary, paddingTop: 5},
  comparison: {backgroundColor: white, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 13, gap: 9},
  comparisonRow: {gap: 4},
  comparisonLabel: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 8},
  comparisonTrack: {height: 7, borderRadius: 5, backgroundColor: '#EEEAF6'},
  comparisonFill: {height: 7, borderRadius: 5, backgroundColor: '#8F7AB9'},
  comparisonCurrent: {backgroundColor: '#0D776B'},
  smallStep: {flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: colors.primaryLight},
  notice: {backgroundColor: '#EDF3EF', padding: 12, borderRadius: 14, gap: 6},
  retry: {alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingRight: 12},
  link: {color: forest, fontSize: 14, fontWeight: '700'},
  detailsButton: {
    backgroundColor: forest, borderRadius: 15, padding: 13, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between', gap: 8,
  },
  privacy: {flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 4},
});
