import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ActivityIndicator,
  Keyboard,
  NativeModules,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Svg, { Path } from 'react-native-svg';
import LineIcon from '../../components/icons/LineIcon';
import type { RootStackParamList } from '../../navigation/types';
import { usePermissions } from '../../services/permissions/PermissionProvider';
import { usePreferences } from '../../services/preferences/PreferencesProvider';
import { projectReport } from '../../services/reporting/reportDocument';
import {
  defaultReportTheme,
  defaultReportAnonymisation,
  personalSections,
  presetDates,
  reportThemes,
  resolveReportTheme,
  sectionIds,
  sections,
  shiftDate,
  type ReportConfiguration,
  type ReportDocument,
  type ReportPeriod,
  type ReportSection,
  type ReportTheme,
  type ReportType,
} from '../../services/reporting/reportModel';
import { readReportSnapshot } from '../../services/reporting/reportSnapshot';
import { usagePermissionError } from '../../services/usage/usageMetadata';
import {
  getUsageSnapshotGeneration,
  readUsageSnapshotRevision,
  subscribeUsageSnapshotInvalidation,
} from '../../services/usage/usageRangeService';
import { useThemedStyles, useUiTheme } from '../../theme/ThemeProvider';
import {
  DashboardHeading,
  DashboardPanel,
} from '../dashboard/components/DashboardPanel';
import { dashboardColors as c } from '../dashboard/dashboardTheme';
import UsageAccessGate from '../usage/UsageAccessGate';

type Receipt = { id: string; pages: number; bytes: number; durationMs: number };
type ReportRead = Awaited<ReturnType<typeof readReportSnapshot>>;
type NativeReport = {
  getAppAnonymisation?(): Promise<boolean>;
  saveAppAnonymisation?(value: boolean): Promise<boolean>;
  getTheme(): Promise<unknown>;
  saveTheme(value: ReportTheme): Promise<unknown>;
  generate(model: string, permit: string): Promise<Receipt>;
  cancel(): void;
  discard(id: string): void;
  savePdf(id: string): Promise<string>;
  sharePdf(id: string): Promise<string>;
  openPdf(id: string): Promise<string>;
};
const periods: { id: ReportPeriod; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Last 7 dates' },
  { id: 'month', label: 'Last 30 dates' },
  { id: 'custom', label: 'Custom' },
];
const reportTypes: { id: ReportType; label: string }[] = [
  { id: 'personal', label: 'Personal Wellbeing Report' },
  { id: 'detailed', label: 'Detailed Digital Behaviour Report' },
];

function Action({
  label,
  onPress,
  selected,
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const styles = useThemedStyles(base);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.button,
        selected && styles.selected,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

function Toggle({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(base);
  return (
    <View style={styles.toggle}>
      <Text style={[styles.body, styles.fill]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
      />
    </View>
  );
}

const shield =
  'M54 25 C45 30 35 33 28 35 L28 51 C28 66 38 77 54 83 C70 77 80 66 80 51 L80 35 C73 33 63 30 54 25 Z';
const insert =
  'M54 29 C46 33 38 36 32 38 L32 51 C32 64 40 74 54 79 C68 74 76 64 76 51 L76 38 C70 36 62 33 54 29 Z';
const leaf =
  'M53 61 C40 61 36 53 35 44 C46 45 54 52 54 59 C55 47 62 39 73 37 C72 49 66 56 57 58 C55 62 55 67 55 72 L52 72 C52 67 52 65 53 61 Z';

function PrintedPreview({
  theme,
  type,
  model,
}: {
  theme: ReportTheme;
  type: ReportType;
  model?: ReportDocument;
}) {
  const palette = reportThemes[theme];
  const title = reportTypes.find(item => item.id === type)!.label;
  const summary = model?.blocks[0];
  const metrics = model?.blocks.find(
    block => block.kind === 'table' && block.title === 'Usage overview',
  );
  return (
    <View
      accessibilityLabel={`${palette.name} report preview`}
      style={[paper.sheet, { borderColor: palette.glow }]}
    >
      <View style={[paper.brand, { backgroundColor: palette.light }]}>
        <Svg width={52} height={52} viewBox="17 16 74 77" accessible={false}>
          <Path
            d={shield}
            fill={theme === 'monochrome' ? '#101010' : '#F5FFF8'}
          />
          <Path
            d={insert}
            fill={theme === 'monochrome' ? '#FFFFFF' : '#C6ECD4'}
          />
          <Path
            d={leaf}
            fill={theme === 'monochrome' ? '#101010' : '#176842'}
          />
        </Svg>
        <View style={base.fill}>
          <Text style={[paper.brandName, { color: palette.strong }]}>
            CognitiveGuard
          </Text>
          <Text accessibilityRole="header" style={paper.title}>
            {title}
          </Text>
        </View>
      </View>
      {model && (
        <>
          <Text style={paper.copy}>
            {model.dates.startDate} to {model.dates.endDate} · {model.zone}
          </Text>
          <Text style={[paper.label, { color: palette.strong }]}>
            {summary?.title}
          </Text>
          {summary?.kind === 'note' && (
            <Text style={paper.copy}>{summary.text}</Text>
          )}
          {metrics?.kind === 'table' && (
            <View style={paper.metrics}>
              {metrics.rows.slice(0, 3).map(([label, value]) => (
                <View
                  key={label}
                  style={[paper.metric, { backgroundColor: palette.light }]}
                >
                  <Text style={paper.copy}>{label}</Text>
                  <Text style={[paper.metricValue, { color: palette.strong }]}>
                    {value}
                  </Text>
                </View>
              ))}
            </View>
          )}
          <Text style={paper.copy}>
            {model.privacy}{' '}
            {model.profileName
              ? `Prepared for ${model.profileName}.`
              : 'Profile name excluded.'}
          </Text>
        </>
      )}
    </View>
  );
}

export default function ReportingScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'DigitalReports'>) {
  const styles = useThemedStyles(base);
  const ui = useUiTheme();
  const { preferences } = usePreferences();
  const { usageAccess, usageAccessRevision, refreshPermissions } =
    usePermissions();
  const revision = useSyncExternalStore(
    subscribeUsageSnapshotInvalidation,
    readUsageSnapshotRevision,
  );
  const native: NativeReport | undefined = NativeModules.DigitalReportModule;
  const [period, setPeriod] = useState<ReportPeriod>('today');
  const [dates, setDates] = useState(() => presetDates('today'));
  const [earlier, setEarlier] = useState('');
  const [type, setType] = useState<ReportType>('personal');
  const [sectionChoices, setSections] = useState<ReadonlySet<ReportSection>>(
    () => new Set(personalSections),
  );
  const [anonymise, setAnonymous] = useState<boolean>();
  const [includeName, setIncludeName] = useState(false);
  const [theme, setTheme] = useState<ReportTheme>(defaultReportTheme);
  const [frozen, setFrozen] = useState<ReportRead>();
  const [pdf, setPdf] = useState<{ model: ReportDocument; receipt: Receipt }>();
  const [busy, setBusy] = useState<'reading' | 'rendering'>();
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState('');
  const [blockedRevision, setBlockedRevision] = useState<number>();
  const operation = useRef(0);
  const activePdf = useRef<Receipt>(undefined);
  const themeRequest = useRef(0);
  const privacyRequest = useRef(0);
  const mounted = useRef(false);
  const currentEvidence =
    usageAccess === true &&
    frozen?.revision === revision &&
    blockedRevision !== usageAccessRevision
      ? frozen
      : undefined;

  const invalidatePdf = useCallback(() => {
    operation.current++;
    native?.cancel();
    if (activePdf.current) native?.discard(activePdf.current.id);
    activePdf.current = undefined;
    setPdf(undefined);
    setBusy(undefined);
  }, [native]);
  useEffect(() => {
    let active = true;
    const saved = native?.getAppAnonymisation?.();
    if (saved) {
      saved
        .then(value => {
          if (active) setAnonymous(value === true);
        })
        .catch(() => {
          if (active) {
            setAnonymous(true);
            setNotice(
              'Saved privacy could not be read. Anonymous labels selected.',
            );
          }
        });
    } else setAnonymous(defaultReportAnonymisation);
    return () => {
      active = false;
    };
  }, [native]);

  useEffect(() => {
    mounted.current = true;
    const expected = themeRequest.current;
    native
      ?.getTheme()
      .then(value => {
        if (mounted.current && expected === themeRequest.current)
          setTheme(resolveReportTheme(value));
      })
      .catch(() => {});
    return () => {
      mounted.current = false;
    };
  }, [native]);
  useEffect(() => {
    setFrozen(undefined);
    invalidatePdf();
  }, [invalidatePdf, revision, usageAccess]);
  useFocusEffect(
    useCallback(
      () => () => {
        setFrozen(undefined);
        invalidatePdf();
      },
      [invalidatePdf],
    ),
  );

  const config = useMemo<ReportConfiguration>(
    () => ({
      type,
      sections: sectionIds.filter(
        section =>
          sectionChoices.has(section) &&
          (section !== 'connections' || sectionChoices.has('switching')),
      ),
      anonymise: anonymise ?? true,
      theme,
      ...(includeName && { profileName: preferences.displayName }),
    }),
    [
      anonymise,
      includeName,
      preferences.displayName,
      sectionChoices,
      theme,
      type,
    ],
  );
  const model = useMemo(
    () =>
      currentEvidence
        ? projectReport(currentEvidence.evidence, config)
        : undefined,
    [config, currentEvidence],
  );
  useEffect(() => {
    if (activePdf.current && pdf?.model !== model) invalidatePdf();
  }, [invalidatePdf, model, pdf?.model]);
  const currentPdf = pdf?.model === model && model ? pdf?.receipt : undefined;

  function showFailure(error: unknown) {
    if (usagePermissionError(error)) {
      setBlockedRevision(usageAccessRevision);
      setFrozen(undefined);
      invalidatePdf();
      refreshPermissions();
      return;
    }
    setNotice(
      error instanceof Error
        ? error.message
        : 'The report could not be prepared. Try again.',
    );
  }

  function changeConfig(update: () => void) {
    if (busy === 'rendering' || activePdf.current) invalidatePdf();
    setNotice('');
    update();
  }

  function changeDates(update: () => void) {
    invalidatePdf();
    setFrozen(undefined);
    setNotice('');
    update();
  }

  function pickTheme(value: ReportTheme) {
    const request = ++themeRequest.current;
    changeConfig(() => setTheme(value));
    native?.saveTheme(value).catch(() => {
      if (themeRequest.current === request && mounted.current)
        setNotice(
          'The theme was applied for this report. Saving it for next time failed.',
        );
    });
  }

  function pickAnonymisation(value: boolean) {
    const request = ++privacyRequest.current;
    changeConfig(() => setAnonymous(value));
    native?.saveAppAnonymisation?.(value).catch(() => {
      if (mounted.current && privacyRequest.current === request)
        setNotice(
          'This report uses your selection. Saving it for next time failed.',
        );
    });
  }

  async function prepare() {
    if (busy || usageAccess !== true || anonymise === undefined) return;
    Keyboard.dismiss();
    invalidatePdf();
    const id = operation.current;
    setNotice('');
    setFrozen(undefined);
    setBusy('reading');
    try {
      const selected = period === 'custom' ? dates : presetDates(period);
      const read = await readReportSnapshot(
        selected,
        period === 'custom' ? earlier.trim() : undefined,
        preferences.version ?? '1.0',
      );
      if (
        id === operation.current &&
        read.revision === getUsageSnapshotGeneration()
      )
        setFrozen(read);
    } catch (error) {
      if (id === operation.current) showFailure(error);
    } finally {
      if (id === operation.current) setBusy(undefined);
    }
  }

  async function generate() {
    if (busy || !currentEvidence || !model || !native) return;
    const id = ++operation.current;
    setBusy('rendering');
    setNotice('');
    try {
      const receipt = await native.generate(
        JSON.stringify(model),
        currentEvidence.permit,
      );
      if (
        id === operation.current &&
        currentEvidence.revision === getUsageSnapshotGeneration()
      ) {
        activePdf.current = receipt;
        setPdf({ model, receipt });
      } else native.discard(receipt.id);
    } catch (error) {
      if (id === operation.current) showFailure(error);
    } finally {
      if (id === operation.current) setBusy(undefined);
    }
  }

  async function exportPdf(action: 'savePdf' | 'sharePdf' | 'openPdf') {
    if (
      !native ||
      !currentPdf ||
      exporting ||
      currentEvidence?.revision !== getUsageSnapshotGeneration()
    )
      return;
    setExporting(true);
    setNotice('');
    try {
      const outcome = await native[action](currentPdf.id);
      if (mounted.current)
        setNotice(
          outcome === 'saved'
            ? 'PDF saved.'
            : outcome === 'cancelled'
            ? 'Save cancelled.'
            : action === 'sharePdf'
            ? 'Choose who receives the report in the Android share sheet.'
            : 'PDF handed to your Android viewer.',
        );
    } catch (error) {
      if (mounted.current) showFailure(error);
    } finally {
      if (mounted.current) setExporting(false);
    }
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={navigation.goBack}
          style={styles.back}
        >
          <View style={styles.backIcon}>
            <LineIcon name="arrow" color={ui.primary} />
          </View>
        </Pressable>
        <View style={styles.fill}>
          <Text style={styles.brand}>CognitiveGuard</Text>
          <Text accessibilityRole="header" style={styles.title}>
            Digital Behaviour Reports
          </Text>
        </View>
      </View>
      <UsageAccessGate blocked={blockedRevision === usageAccessRevision}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <DashboardPanel>
            <DashboardHeading title="Report type" icon="report" />
            <View style={styles.row}>
              {reportTypes.map(item => (
                <Action
                  key={item.id}
                  label={item.label}
                  selected={item.id === type}
                  onPress={() =>
                    changeConfig(() => {
                      setType(item.id);
                      setSections(
                        new Set(
                          item.id === 'personal'
                            ? personalSections
                            : sectionIds,
                        ),
                      );
                    })
                  }
                />
              ))}
            </View>
          </DashboardPanel>
          <DashboardPanel>
            <DashboardHeading title="Observation period" icon="calendar" />
            <View style={styles.row}>
              {periods.map(item => (
                <Action
                  key={item.id}
                  label={item.label}
                  selected={item.id === period}
                  onPress={() => {
                    if (item.id === period) return;
                    changeDates(() => {
                      setPeriod(item.id);
                      if (item.id !== 'custom') setDates(presetDates(item.id));
                    });
                  }}
                />
              ))}
            </View>
            {period === 'custom' ? (
              <>
                <Text style={styles.body}>
                  Use YYYY-MM-DD. Custom reports cover up to 30 local dates.
                </Text>
                <Text style={styles.body}>Start date</Text>
                <TextInput
                  style={styles.input}
                  accessibilityLabel="Start date"
                  value={dates.startDate}
                  maxLength={10}
                  onChangeText={startDate =>
                    changeDates(() => setDates({ ...dates, startDate }))
                  }
                />
                <Text style={styles.body}>End date</Text>
                <TextInput
                  style={styles.input}
                  accessibilityLabel="End date"
                  value={dates.endDate}
                  maxLength={10}
                  onChangeText={endDate =>
                    changeDates(() => setDates({ ...dates, endDate }))
                  }
                />
                <View style={styles.row}>
                  <Action
                    label="Use last 14 dates"
                    onPress={() =>
                      changeDates(() => {
                        const { endDate } = presetDates('today');
                        setDates({
                          startDate: shiftDate(endDate, -13),
                          endDate,
                        });
                      })
                    }
                  />
                </View>
                <Text style={styles.body}>
                  Earlier comparison start (optional)
                </Text>
                <TextInput
                  style={styles.input}
                  accessibilityLabel="Earlier comparison start"
                  value={earlier}
                  maxLength={10}
                  placeholder="Previous period by default"
                  placeholderTextColor={ui.secondary}
                  onChangeText={value => changeDates(() => setEarlier(value))}
                />
              </>
            ) : (
              <Text style={styles.body}>
                {dates.startDate} to {dates.endDate}
              </Text>
            )}
          </DashboardPanel>
          <DashboardPanel>
            <DashboardHeading title="Included sections" icon="layers" />
            {sectionIds.map(id => (
              <Toggle
                key={id}
                label={sections[id]}
                value={
                  sectionChoices.has(id) &&
                  (id !== 'connections' || sectionChoices.has('switching'))
                }
                disabled={
                  id === 'connections' && !sectionChoices.has('switching')
                }
                onChange={enabled =>
                  changeConfig(() =>
                    setSections(previous => {
                      const next = new Set(previous);
                      if (enabled) next.add(id);
                      else next.delete(id);
                      return next;
                    }),
                  )
                }
              />
            ))}
          </DashboardPanel>
          <DashboardPanel>
            <DashboardHeading title="Export privacy" icon="lock" />
            <Toggle
              label="Include profile name"
              value={includeName}
              disabled={!preferences.displayName}
              onChange={value => changeConfig(() => setIncludeName(value))}
            />
            <Toggle
              label="Anonymise application names"
              value={anonymise ?? defaultReportAnonymisation}
              disabled={anonymise === undefined}
              onChange={pickAnonymisation}
            />
            <Text style={styles.body} accessibilityLiveRegion="polite">
              {anonymise === undefined
                ? 'Loading app name preference…'
                : anonymise
                ? 'The PDF will show anonymous app labels and hide application icons.'
                : 'The PDF will show actual app names and available switching map icons.'}
            </Text>
            <Text style={styles.body}>
              Anonymous reports use consistent app labels. Usage patterns may
              still reveal personal information. Saved or shared copies stay
              under the owner’s control.
            </Text>
          </DashboardPanel>
          <DashboardPanel>
            <DashboardHeading title="Report Theme" icon="sun" />
            <View style={styles.row}>
              {(Object.keys(reportThemes) as ReportTheme[]).map(value => {
                const palette = reportThemes[value];
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="button"
                    accessibilityLabel={palette.name}
                    accessibilityState={{ selected: theme === value }}
                    onPress={() => pickTheme(value)}
                    style={[
                      styles.themeButton,
                      theme === value && styles.selected,
                    ]}
                  >
                    <View
                      style={[
                        paper.swatch,
                        {
                          backgroundColor: palette.primary,
                          borderColor: palette.strong,
                        },
                      ]}
                    >
                      <View
                        style={[
                          paper.swatchAccent,
                          { backgroundColor: palette.glow },
                        ]}
                      />
                    </View>
                    <Text style={styles.buttonText}>
                      {palette.name}
                      {theme === value ? ' ✓' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Action
              label="Reset Report Theme"
              onPress={() => pickTheme(defaultReportTheme)}
            />
          </DashboardPanel>
          <DashboardPanel>
            <DashboardHeading title="Report preview" icon="chart" />
            <PrintedPreview theme={theme} type={type} model={model} />
            <Text style={styles.body}>
              {config.sections.length
                ? config.sections.map(id => sections[id]).join(' · ')
                : 'Summary and coverage only'}
            </Text>
            {model ? (
              <Text style={styles.body}>
                Frozen snapshot · {new Date(model.snapshotAt).toLocaleString()}
              </Text>
            ) : (
              <Text style={styles.body}>
                Prepare a preview to read coverage and measurements for the
                selected dates.
              </Text>
            )}
            <View style={styles.row}>
              <Action
                label={model ? 'Refresh Preview' : 'Prepare Preview'}
                disabled={Boolean(busy) || exporting || anonymise === undefined}
                onPress={prepare}
              />
              <Action
                label="Generate PDF"
                disabled={
                  !model || Boolean(busy) || exporting || Boolean(currentPdf)
                }
                onPress={generate}
              />
              {busy && (
                <Action
                  label={
                    busy === 'rendering'
                      ? 'Cancel Generation'
                      : 'Cancel Preview'
                  }
                  onPress={() => {
                    invalidatePdf();
                    setNotice('Request cancelled.');
                  }}
                />
              )}
            </View>
            {busy && (
              <ActivityIndicator
                color={ui.primary}
                accessibilityLabel={
                  busy === 'reading'
                    ? 'Preparing report preview'
                    : 'Generating PDF'
                }
              />
            )}
            {currentPdf && (
              <Text style={styles.body}>
                {currentPdf.pages} pages · {Math.ceil(currentPdf.bytes / 1024)}{' '}
                KB
              </Text>
            )}
            <View style={styles.row}>
              <Action
                label="Open PDF"
                disabled={!currentPdf || exporting}
                onPress={() => exportPdf('openPdf')}
              />
              <Action
                label="Save PDF"
                disabled={!currentPdf || exporting}
                onPress={() => exportPdf('savePdf')}
              />
              <Action
                label="Share PDF"
                disabled={!currentPdf || exporting}
                onPress={() => exportPdf('sharePdf')}
              />
            </View>
            {notice.length > 0 && (
              <Text accessibilityLiveRegion="polite" style={styles.body}>
                {notice}
              </Text>
            )}
          </DashboardPanel>
        </ScrollView>
      </UsageAccessGate>
    </SafeAreaView>
  );
}

const paper = StyleSheet.create({
  sheet: {
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
    padding: 10,
    gap: 7,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 10,
    padding: 7,
  },
  brandName: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 17, fontWeight: '700', color: '#152722' },
  copy: { fontSize: 13, color: '#364743', lineHeight: 18 },
  label: { fontSize: 15, fontWeight: '700' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metric: { flexGrow: 1, flexBasis: 120, padding: 8, borderRadius: 8 },
  metricValue: { fontSize: 16, fontWeight: '700' },
  swatch: { width: 20, height: 20, borderRadius: 10, borderWidth: 1 },
  swatchAccent: { width: 8, height: 8, borderRadius: 4, margin: 4 },
});
const base = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: 10, gap: 6 },
  back: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backIcon: { transform: [{ rotate: '180deg' }] },
  fill: { flex: 1 },
  brand: { color: c.emerald, fontSize: 12, fontWeight: '700' },
  title: { color: c.ink, fontSize: 21, fontWeight: '700' },
  body: { color: c.secondary, fontSize: 14, lineHeight: 20 },
  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    padding: 12,
    paddingBottom: 28,
    gap: 10,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  button: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#E8F5EE',
    alignSelf: 'flex-start',
  },
  buttonText: { color: c.darkGreen, fontWeight: '700', flexShrink: 1 },
  themeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    padding: 8,
    borderRadius: 9,
    backgroundColor: '#EFF6F1',
    gap: 7,
  },
  selected: {
    borderWidth: 1,
    borderColor: '#65A987',
    backgroundColor: '#CFEADB',
  },
  disabled: { opacity: 0.52 },
  toggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    minHeight: 44,
    color: c.ink,
    backgroundColor: '#EFF6F1',
    borderColor: '#A8C8B5',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
  },
});
