import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Svg, { Path } from 'react-native-svg';
import type { RootStackParamList } from '../../navigation/types';
import { usePreferences } from '../../services/preferences/PreferencesProvider';
import {
  defaultAppearance,
  normaliseAppearance,
  paletteOptions,
  resolveTheme,
} from '../../theme/appearance';
import type {
  AppearanceMode,
  PaletteId,
  UiTheme,
} from '../../theme/appearance';
import { effectiveDark, useUiTheme } from '../../theme/ThemeProvider';
import { GradientFill } from '../dashboard/components/DashboardArt';
import {
  DashboardHeading,
  DashboardPanel,
} from '../dashboard/components/DashboardPanel';
import { SettingAction, SettingsPage } from './PreferencesLayout';

const modes: { id: AppearanceMode; name: string }[] = [
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
  { id: 'system', name: 'System Default' },
];
const ids = Object.keys(paletteOptions) as PaletteId[];

function ThemeSample({
  theme,
  dashboard,
}: {
  theme: UiTheme;
  dashboard: boolean;
}) {
  const categories = dashboard
    ? (['blue', 'violet', 'rose', 'amber'] as const)
    : (['mint', 'blue', 'violet', 'teal'] as const);
  return (
    <View
      style={[
        styles.sample,
        { backgroundColor: theme.background, borderColor: theme.border },
      ]}
    >
      <View
        style={[
          styles.sampleHero,
          { backgroundColor: dashboard ? theme.heroEnd : theme.surface },
        ]}
      >
        {dashboard && (
          <GradientFill start={theme.heroStart} end={theme.heroEnd} />
        )}
        <Text
          style={{
            color: dashboard ? theme.onAccent : theme.text,
            fontWeight: '700',
          }}
        >
          {dashboard ? 'Your Digital Wellbeing' : 'Usage summary'}
        </Text>
        <Text style={{ color: dashboard ? theme.onAccent : theme.secondary }}>
          {dashboard ? 'Screen time' : 'Illustrative activity trend'}
        </Text>
        {!dashboard && (
          <Svg
            width="100%"
            height={24}
            viewBox="0 0 220 24"
            preserveAspectRatio="none"
            accessible={false}
          >
            <Path d="M0 22H220" stroke={theme.chartGrid} />
            <Path
              d="M0 20L34 13L66 17L104 7L137 14L180 4L220 9"
              fill="none"
              stroke={theme.chartSeries}
              strokeWidth={2.5}
            />
          </Svg>
        )}
      </View>
      <View style={styles.swatches} accessible={false}>
        {categories.map(id => (
          <View
            key={id}
            style={[
              styles.sampleTile,
              {
                backgroundColor: theme.category(id).surface,
                borderColor: theme.category(id).edge,
              },
            ]}
          >
            <View
              style={[
                styles.sampleMark,
                { backgroundColor: theme.category(id).ink },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={[styles.sampleButton, { backgroundColor: theme.selected }]}>
        <Text style={{ color: theme.primary, fontWeight: '700' }}>
          {dashboard ? 'Quick actions' : 'See app activity'}
        </Text>
      </View>
    </View>
  );
}

function Palettes({
  value,
  onChange,
  reset,
  dashboard,
  dark,
  busy,
}: {
  value: PaletteId;
  onChange: (value: PaletteId) => void;
  reset: () => void;
  dashboard: boolean;
  dark: boolean;
  busy: boolean;
}) {
  const theme = useUiTheme('shared');
  const area = dashboard ? 'dashboard' : 'usage';
  return (
    <DashboardPanel>
      <DashboardHeading
        title={dashboard ? 'Dashboard Theme' : 'Usage Theme'}
        icon={dashboard ? 'home' : 'chart'}
      />
      <View style={styles.options}>
        {ids.map(id => {
          const preset = resolveTheme(id, dark, area);
          const checked = id === value;
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityLabel={paletteOptions[id].name}
              accessibilityState={{ checked, disabled: busy }}
              disabled={busy}
              onPress={() => onChange(id)}
              style={[
                styles.palette,
                {
                  backgroundColor: theme.input,
                  borderColor: checked ? theme.primary : theme.border,
                },
              ]}
            >
              <View
                style={[styles.mini, { backgroundColor: preset.background }]}
                accessible={false}
              >
                <View
                  style={[
                    styles.miniHero,
                    { backgroundColor: preset.heroStart },
                  ]}
                />
                <View style={styles.swatches}>
                  {[
                    preset.primary,
                    preset.primaryLight,
                    paletteOptions[id].glow,
                  ].map((color, index) => (
                    <View
                      key={index}
                      style={[styles.swatch, { backgroundColor: color }]}
                    />
                  ))}
                </View>
              </View>
              <Text style={{ color: theme.text, fontWeight: '600' }}>
                {paletteOptions[id].name}
              </Text>
              {checked && (
                <Text style={{ color: theme.primary, fontSize: 12 }}>
                  Selected
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: theme.secondary }}>Illustrative preview</Text>
      <ThemeSample
        theme={resolveTheme(value, dark, area)}
        dashboard={dashboard}
      />
      <SettingAction
        label={dashboard ? 'Reset Dashboard theme' : 'Reset Usage theme'}
        disabled={busy}
        onPress={reset}
      />
    </DashboardPanel>
  );
}

export default function AppearanceScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'AppearanceThemes'>) {
  const ui = useUiTheme('shared');
  const system = useColorScheme();
  const { preferences, saveAppearance, loading, loadError, retryPreferences } =
    usePreferences();
  const [pending, setPending] = useState<typeof defaultAppearance | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [failed, setFailed] = useState(false);
  const lock = useRef(false);
  const saved = normaliseAppearance(preferences);
  const preview = pending ?? saved;
  const dark = effectiveDark(preview.appearanceMode, system);
  const dirty =
    preview.appearanceMode !== saved.appearanceMode ||
    preview.dashboardTheme !== saved.dashboardTheme ||
    preview.usageTheme !== saved.usageTheme;
  const update = (values: Partial<typeof defaultAppearance>) => {
    setFeedback('');
    setPending({ ...preview, ...values });
  };

  async function apply() {
    if (lock.current || !dirty) return;
    lock.current = true;
    setBusy(true);
    setFeedback('');
    setFailed(false);
    try {
      await saveAppearance(preview);
      setPending(null);
      setFeedback('Appearance saved on this device.');
    } catch {
      setFailed(true);
      setFeedback(
        'Could not save appearance. Your previous appearance is still applied. Try saving again.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <SettingsPage title="Appearance & Themes" back={navigation.goBack}>
      {loading ? (
        <ActivityIndicator
          accessibilityLabel="Loading appearance settings"
          color={ui.primary}
        />
      ) : loadError ? (
        <DashboardPanel>
          <Text accessibilityRole="alert" style={{ color: ui.semantic.error }}>
            {loadError}
          </Text>
          <SettingAction
            label="Retry loading appearance settings"
            onPress={retryPreferences}
          />
        </DashboardPanel>
      ) : (
        <>
          <DashboardPanel>
            <DashboardHeading title="Appearance mode" icon="sun" />
            <Text style={{ color: ui.secondary }}>
              Choices preview immediately. Select Save Changes to apply them
              across the app.
            </Text>
            <View style={styles.options}>
              {modes.map(({ id, name }) => {
                const checked = preview.appearanceMode === id;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked, disabled: busy }}
                    disabled={busy}
                    onPress={() => update({ appearanceMode: id })}
                    style={[
                      styles.mode,
                      {
                        backgroundColor: checked ? ui.selected : ui.input,
                        borderColor: checked ? ui.primary : ui.border,
                      },
                    ]}
                  >
                    <Text style={{ color: ui.text, fontWeight: '600' }}>
                      {name}
                      {checked ? ' ✓' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </DashboardPanel>
          <Palettes
            dashboard
            value={preview.dashboardTheme}
            dark={dark}
            busy={busy}
            onChange={dashboardTheme => update({ dashboardTheme })}
            reset={() =>
              update({ dashboardTheme: defaultAppearance.dashboardTheme })
            }
          />
          <Palettes
            dashboard={false}
            value={preview.usageTheme}
            dark={dark}
            busy={busy}
            onChange={usageTheme => update({ usageTheme })}
            reset={() => update({ usageTheme: defaultAppearance.usageTheme })}
          />
          <DashboardPanel>
            <SettingAction
              label="Reset all appearance preferences"
              disabled={busy}
              onPress={() => update(defaultAppearance)}
            />
            <SettingAction
              label={busy ? 'Saving changes…' : 'Save Changes'}
              disabled={!dirty || busy}
              onPress={apply}
            />
            {feedback !== '' && (
              <Text
                accessibilityLiveRegion="polite"
                style={{
                  color: failed ? ui.semantic.error : ui.semantic.success,
                }}
              >
                {feedback}
              </Text>
            )}
          </DashboardPanel>
        </>
      )}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mode: {
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 46,
    paddingHorizontal: 9,
    justifyContent: 'center',
  },
  palette: {
    flexBasis: '46%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: 7,
    gap: 3,
  },
  mini: { padding: 3, borderRadius: 5, gap: 3 },
  miniHero: { height: 11, borderRadius: 3 },
  swatches: { flexDirection: 'row', gap: 5 },
  swatch: { height: 5, flex: 1, borderRadius: 3 },
  sample: { borderWidth: 1, padding: 8, borderRadius: 12, gap: 6 },
  sampleHero: { overflow: 'hidden', borderRadius: 8, padding: 8, gap: 3 },
  sampleTile: {
    flex: 1,
    height: 23,
    borderRadius: 6,
    borderWidth: 1,
    padding: 4,
  },
  sampleMark: { height: 4, width: 14, borderRadius: 2 },
  sampleButton: {
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
});
