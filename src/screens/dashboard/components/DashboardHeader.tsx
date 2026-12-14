import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import LineIcon from '../../../components/icons/LineIcon';
import theme from '../../../theme/theme';
import { dashboardColors } from '../dashboardTheme';
import { DashboardShield, GreetingArt } from './DashboardArt';
import { usePreferences } from '../../../services/preferences/PreferencesProvider';
import { ProfileAvatar } from '../../settings/PreferencesLayout';
import {useThemedStyles, useUiTheme} from '../../../theme/ThemeProvider';

const { spacing, typography } = theme;

export default function DashboardHeader({
  now,
  onProfile,
  onSettings,
}: {
  now: Date;
  onProfile: () => void;
  onSettings: () => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const { preferences } = usePreferences();
  const hour = now.getHours();
  const afternoon = hour >= 12 && hour < 18;
  const greeting =
    hour < 12 ? 'Good morning' : afternoon ? 'Good afternoon' : 'Good evening';
  const date = now.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  return (
    <View style={styles.header}>
      <View style={styles.brand}>
        <DashboardShield />
        <View style={styles.brandText}>
          <Text
            style={styles.wordmark}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            CognitiveGuard
          </Text>
          <Text style={styles.subtitle}>
            Digital Wellbeing &amp; Usage Intelligence
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open My Profile"
            onPress={onProfile}
            style={styles.headerAction}
          >
            <ProfileAvatar avatar={preferences.avatar} photoUri={preferences.photoUri} size={36} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Settings"
            onPress={onSettings}
            style={styles.headerAction}
          >
            <LineIcon
              name="settings"
              size={21}
              color={dashboardColors.darkGreen}
            />
          </Pressable>
        </View>
      </View>
      <View style={styles.greetingRow}>
        <View style={styles.greeting}>
          <GreetingArt afternoon={afternoon} />
          <Text accessibilityRole="header" style={styles.greetingText}>
            {preferences.displayName
              ? `${greeting}, ${preferences.displayName}!`
              : `${greeting}!`}
          </Text>
        </View>
        <View style={styles.date}>
          <LineIcon name="calendar" color={ui.paint(dashboardColors.emerald, 'graphic')} size={15} />
          <Text
            accessibilityLabel={now.toLocaleDateString(undefined, {
              dateStyle: 'full',
            })}
            style={styles.dateLabel}
          >
            {date}
          </Text>
        </View>
      </View>
    </View>
  );
}

const stylesBase = StyleSheet.create({
  header: { gap: spacing.md, marginBottom: spacing.xs },
  headerActions: { flexDirection: 'row', gap: 3 },
  headerAction: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E8F4EC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  brandText: { flex: 1 },
  wordmark: {
    fontSize: 25,
    letterSpacing: -0.9,
    color: dashboardColors.darkGreen,
    fontWeight: typography.fontWeight.bold,
  },
  subtitle: { fontSize: 12, color: dashboardColors.secondary },
  greetingRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  greeting: {
    flexDirection: 'row',
    flexShrink: 1,
    alignItems: 'center',
    gap: spacing.sm,
  },
  greetingText: {
    flexShrink: 1,
    fontSize: 25,
    color: dashboardColors.ink,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: -0.7,
  },
  date: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 20,
    backgroundColor: '#F0F8F2',
    borderWidth: 1,
    borderColor: '#DDEDE3',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  dateLabel: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    color: dashboardColors.darkGreen,
  },
});
