import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { DashboardApplication } from '../../../services/dashboard/dashboardTypes';
import { useDurationFormat } from '../../../services/preferences/PreferencesProvider';
import theme from '../../../theme/theme';
import { dashboardColors } from '../dashboardTheme';
import { DashboardHeading, DashboardPanel } from './DashboardPanel';
import {useThemedStyles} from '../../../theme/ThemeProvider';

const { spacing, typography } = theme;

function AppIcon({ name, uri }: { name: string; uri: string | null }) {
  const styles = useThemedStyles(stylesBase);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '·';
  return uri && failedUri !== uri ? (
    <Image
      source={{ uri }}
      style={styles.appIcon}
      accessibilityIgnoresInvertColors
      onError={() => setFailedUri(uri)}
    />
  ) : (
    <View style={[styles.appIcon, styles.appFallback]}>
      <Text
        accessible={false}
        maxFontSizeMultiplier={1.3}
        style={styles.appInitial}
      >
        {initial}
      </Text>
    </View>
  );
}

function AppRow({
  app,
  wide,
  onOpen,
}: {
  app: DashboardApplication;
  wide: boolean;
  onOpen: () => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const share = Math.min(1, Math.max(0, app.proportion));
  const percentage =
    share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`;
  const duration = useDurationFormat();
  const value = duration(app.attributedMs);
  const bar = (
    <View style={[styles.track, wide && styles.trackWide]}>
      <View style={[styles.bar, { width: `${share * 100}%` }]} />
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${app.name}, ${value}, ${percentage} of app usage${
        app.provisionalMs > 0 ? ', includes a live usage estimate' : ''
      }`}
      accessibilityHint="Opens app analytics"
      onPress={onOpen}
      style={({ pressed }) => [styles.appRow, pressed && styles.pressed]}
    >
      <AppIcon name={app.name} uri={app.iconUri} />
      <View style={[styles.appDetails, wide && styles.appDetailsWide]}>
        <View style={[styles.appText, wide && styles.appTextWide]}>
          <Text numberOfLines={2} style={styles.appName}>
            {app.name}
          </Text>
          {!wide && (
            <Text style={styles.appValue}>
              {value} ({percentage})
            </Text>
          )}
        </View>
        {bar}
        {wide && (
          <Text style={[styles.appValue, styles.appValueWide]}>
            {value} ({percentage})
          </Text>
        )}
      </View>
    </Pressable>
  );
}

export function DashboardApps({
  apps,
  onViewAll,
  onAppPress,
  wide,
}: {
  apps: DashboardApplication[];
  onViewAll: () => void;
  onAppPress: (app: DashboardApplication) => void;
  wide: boolean;
}) {
  const styles = useThemedStyles(stylesBase);
  const visible = apps.slice(0, 3);
  return (
    <DashboardPanel>
      <DashboardHeading
        icon="layers"
        title="Most-used Apps"
        action={
          visible.length
            ? {
                label: 'View all',
                accessibilityLabel: 'View all apps',
                onPress: onViewAll,
              }
            : undefined
        }
      />
      {visible.length > 0 ? (
        <>
          {visible.map(app => (
            <AppRow
              key={app.packageName}
              app={app}
              wide={wide}
              onOpen={() => onAppPress(app)}
            />
          ))}
          {visible.some(app => app.provisionalMs > 0) && (
            <Text style={styles.secondary}>
              App totals can include a live usage estimate.
            </Text>
          )}
        </>
      ) : (
        <Text style={styles.secondary}>No app usage records for today.</Text>
      )}
    </DashboardPanel>
  );
}

const stylesBase = StyleSheet.create({
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 44,
    paddingVertical: 3,
    borderRadius: 8,
  },
  appIcon: { width: 34, height: 34, borderRadius: 8 },
  appFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E0F3E7',
  },
  appInitial: {
    fontSize: 17,
    color: dashboardColors.darkGreen,
    fontWeight: typography.fontWeight.bold,
  },
  appDetails: { flex: 1, minWidth: 0, gap: 5 },
  appDetailsWide: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  appText: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  appTextWide: { width: '24%', justifyContent: 'flex-start' },
  appName: {
    flex: 1,
    color: dashboardColors.ink,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },
  appValue: {
    flexShrink: 1,
    color: dashboardColors.secondary,
    fontSize: typography.fontSize.xs,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  appValueWide: { minWidth: '24%' },
  track: {
    height: 6,
    borderRadius: 5,
    backgroundColor: dashboardColors.track,
    overflow: 'hidden',
  },
  trackWide: { flex: 1 },
  bar: { backgroundColor: '#0B8A50', height: '100%', borderRadius: 5 },
  secondary: {
    fontSize: typography.fontSize.xs,
    color: dashboardColors.secondary,
    paddingVertical: 4,
  },
  pressed: { opacity: 0.74 },
});
