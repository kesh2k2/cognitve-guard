import React, { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import MetricInfo from '../../components/analytics/MetricInfo';
import { metricLabels } from '../../components/analytics/metricHelp';
import type { MetricId } from '../../components/analytics/metricHelp';
import type { RootStackParamList } from '../../navigation/types';
import { usePermissions } from '../../services/permissions/PermissionProvider';
import { requestUsageAccess } from '../../services/permissions/permissionService';
import {
  useDurationFormat,
  usePreferences,
} from '../../services/preferences/PreferencesProvider';
import { defaultProfile } from '../../services/preferences/localPreferences';
import type { DurationPreferences } from '../../services/preferences/localPreferences';
import {
  deleteLocalUsageHistory,
  getUsageHistoryControl,
} from '../../services/usage/usageHistoryControlService';
import type { UsageHistoryControl } from '../../services/usage/usageHistoryControlService';
import { DashboardShield } from '../dashboard/components/DashboardArt';
import {
  DashboardHeading,
  DashboardPanel,
} from '../dashboard/components/DashboardPanel';
import {
  ProfileAvatar,
  SettingsPage,
  SettingAction,
  preferenceStyles as pBase,
} from './PreferencesLayout';
import {useThemedStyles} from '../../theme/ThemeProvider';

const help: MetricId[] = [
  'phone',
  'visits',
  'switching',
  'quickSwitches',
  'reopens',
  'checking',
  'night',
  'usual',
  'coverage',
  'live',
];

function UsageAccessSettings() {
  const p = useThemedStyles(pBase);
  const { usageAccess } = usePermissions();
  return (
    <DashboardPanel>
      <DashboardHeading title="Usage Access" icon="lock" />
      <Text accessibilityLiveRegion="polite" style={p.title}>
        {usageAccess === null
          ? 'Checking'
          : usageAccess
          ? 'Enabled'
          : 'Disabled'}
      </Text>
      <Text style={p.copy}>
        Android Usage Access lets CognitiveGuard read when apps were used and
        for how long.
      </Text>
      <SettingAction
        label="Open Usage Access settings"
        onPress={requestUsageAccess}
      />
    </DashboardPanel>
  );
}

export function PrivacyScreen() {
  const p = useThemedStyles(pBase);
  const { usageHistoryRevision } = usePermissions();
  const [policy, setPolicy] = useState<UsageHistoryControl | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const deleting = useRef(false);
  useEffect(() => {
    let active = true;
    getUsageHistoryControl()
      .then(result => {
        if (active) setPolicy(result);
      })
      .catch(() => {
        if (active) setPolicy(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [usageHistoryRevision]);
  const remove = async () => {
    if (deleting.current) return;
    deleting.current = true;
    setBusy(true);
    setStatus('');
    try {
      const result = await deleteLocalUsageHistory();
      setPolicy(result);
      setStatus(
        'Usage history deleted. New tracking starts from the saved cutoff.',
      );
    } catch {
      setStatus('Could not delete local usage history.');
    } finally {
      deleting.current = false;
      setBusy(false);
    }
  };
  return (
    <SettingsPage title="Privacy">
      <DashboardPanel>
        <DashboardHeading title="Local data" icon="shield" />
        <Text style={p.copy}>
          CognitiveGuard processes usage records on this device. Usage Access
          supplies app activity times. Your profile is also saved locally.
        </Text>
      </DashboardPanel>
      <UsageAccessSettings />
      <DashboardPanel>
        <DashboardHeading title="Usage history" icon="clock" />
        <Text style={p.copy}>
          {loading
            ? 'Checking history settings…'
            : !policy
            ? 'History settings are currently unavailable.'
            : policy.collectionStartMs > 0
            ? `Tracking from ${new Date(
                policy.collectionStartMs,
              ).toLocaleString()}.`
            : 'Tracking uses existing local history.'}
        </Text>
        {policy && (
          <SettingAction
            label="Delete local usage history"
            danger
            disabled={busy}
            onPress={() =>
              Alert.alert(
                'Delete local usage history?',
                'This permanently removes stored app usage, visits and tracking coverage. Usage before the new cutoff will stay excluded. Your profile and onboarding setup are kept.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete history',
                    style: 'destructive',
                    onPress: remove,
                  },
                ],
              )
            }
          />
        )}
        {status !== '' && (
          <Text accessibilityLiveRegion="polite" style={p.feedback}>
            {status}
          </Text>
        )}
      </DashboardPanel>
    </SettingsPage>
  );
}

export default function SettingsScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'Settings'>) {
  const p = useThemedStyles(pBase);
  const styles = useThemedStyles(stylesBase);
  const { preferences, saveDuration, saveProfile } = usePreferences();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const sample = useDurationFormat();
  const save = async (
    action: () => Promise<void>,
    success: string,
    failure: string,
  ) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await action();
      setStatus(success);
    } catch {
      setStatus(failure);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const change = (duration: DurationPreferences) =>
    save(
      () => saveDuration(duration),
      'Display preference saved.',
      'Could not save the display preference.',
    );
  return (
    <SettingsPage title="Settings" back={navigation.goBack}>
      <DashboardPanel>
        <DashboardHeading title="Profile" icon="user" />
        <View style={p.row}>
          <ProfileAvatar avatar={preferences.avatar} photoUri={preferences.photoUri} />
          <Text style={[p.title, p.flex]}>
            {preferences.displayName || 'Your profile'}
          </Text>
        </View>
        <SettingAction
          label="View profile"
          onPress={() => navigation.navigate('MyProfile')}
        />
        <SettingAction
          label="Edit profile or avatar"
          onPress={() => navigation.navigate('MyProfile', { edit: true })}
        />
        {(preferences.occupation !== '' || preferences.photoUri ||
          preferences.avatar !== defaultProfile.avatar) && (
          <SettingAction
            label="Reset optional profile details"
            disabled={busy}
            onPress={() =>
              Alert.alert(
                'Reset optional profile details?',
                'This clears your occupation and restores the built-in leaf avatar.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Reset',
                    onPress: () =>
                      save(
                        () =>
                          saveProfile({
                            ...defaultProfile,
                            displayName: preferences.displayName,
                          }, {kind: 'remove'}),
                        'Optional profile details reset.',
                        'Could not reset optional profile details.',
                      ),
                  },
                ],
              )
            }
          />
        )}
      </DashboardPanel>
      <DashboardPanel>
        <DashboardHeading title="Appearance & Themes" icon="settings" />
        <Text style={p.copy}>Light, dark or system appearance and independent Dashboard and Usage themes.</Text>
        <SettingAction label="Open appearance settings" onPress={() => navigation.navigate('AppearanceThemes')} />
      </DashboardPanel>
      <DashboardPanel>
        <DashboardHeading title="Digital Behaviour Reports" icon="report" />
        <SettingAction label="Open Digital Behaviour Reports" onPress={() => navigation.navigate('DigitalReports')} />
      </DashboardPanel>
      <DashboardPanel>
        <DashboardHeading title="Display" icon="settings" />
        <Text style={p.copy}>
          Duration format on Dashboard and switching details. Example:{' '}
          {sample(3_672_000)}
        </Text>
        <SettingAction
          label={
            preferences.durationStyle === 'compact'
              ? 'Use words for durations'
              : 'Use compact durations'
          }
          disabled={busy}
          onPress={() =>
            change({
              durationStyle:
                preferences.durationStyle === 'compact' ? 'words' : 'compact',
              showSeconds: preferences.showSeconds,
            })
          }
        />
        <View style={p.row}>
          <Text style={[p.copy, p.flex]}>Show seconds</Text>
          <Switch
            accessibilityLabel="Show seconds"
            disabled={busy}
            value={preferences.showSeconds}
            onValueChange={showSeconds =>
              change({ durationStyle: preferences.durationStyle, showSeconds })
            }
          />
        </View>
        {status !== '' && (
          <Text accessibilityLiveRegion="polite" style={p.feedback}>
            {status}
          </Text>
        )}
      </DashboardPanel>
      <UsageAccessSettings />
      <DashboardPanel>
        <DashboardHeading title="Privacy and local history" icon="shield" />
        <Text style={p.copy}>
          View the current tracking cutoff and manage stored usage history.
        </Text>
        <SettingAction
          label="Open privacy controls"
          onPress={() => navigation.popTo('Main', { screen: 'Privacy' })}
        />
      </DashboardPanel>
      <DashboardPanel>
        <DashboardHeading title="Help with measurements" icon="bulb" />
        {help.map(metric => (
          <View key={metric} style={styles.helpRow}>
            <Text style={[p.copy, p.flex]}>{metricLabels[metric]}</Text>
            <MetricInfo metric={metric} />
          </View>
        ))}
      </DashboardPanel>
      <DashboardPanel>
        <DashboardHeading title="About CognitiveGuard" icon="leaf" />
        <View style={p.row}>
          <DashboardShield />
          <View style={p.flex}>
            <Text style={p.title}>CognitiveGuard</Text>
            <Text style={p.copy}>
              {preferences.version
                ? `Version ${preferences.version}`
                : 'Version information unavailable'}
            </Text>
          </View>
        </View>
        <Text style={p.copy}>
          Understand your digital habits using records processed on your device.
          Android tracking gaps and incomplete visits can affect measurements.
        </Text>
      </DashboardPanel>
    </SettingsPage>
  );
}

const stylesBase = StyleSheet.create({
  helpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#DCEBE1',
  },
});
