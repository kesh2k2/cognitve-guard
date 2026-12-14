import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import LineIcon from '../../../components/icons/LineIcon';
import type { LineIconName } from '../../../components/icons/LineIcon';
import theme from '../../../theme/theme';
import { dashboardColors, dashboardSurface } from '../dashboardTheme';
import {useThemedStyles, useUiTheme} from '../../../theme/ThemeProvider';

const { spacing, typography } = theme;

export function DashboardPanel({ children }: React.PropsWithChildren) {
  const styles = useThemedStyles(stylesBase);
  return <View style={styles.panel}>{children}</View>;
}

export function DashboardHeading({
  icon,
  title,
  caption,
  action,
}: {
  icon: LineIconName;
  title: string;
  caption?: string;
  action?: { label: string; accessibilityLabel: string; onPress: () => void };
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  return (
    <View style={styles.heading}>
      <LineIcon
        name={icon}
        color={ui.paint(dashboardColors.emerald, 'graphic')}
        size={23}
        filled={icon === 'chart'}
      />
      <View style={styles.headingText}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {caption && <Text style={styles.caption}>{caption}</Text>}
      </View>
      {action && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel}
          onPress={action.onPress}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={styles.actionText}>{action.label}</Text>
          <LineIcon name="arrow" size={15} color={ui.paint(dashboardColors.emerald, 'graphic')} />
        </Pressable>
      )}
    </View>
  );
}

export function DashboardNotice({ children }: { children: string }) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  return (
    <View style={styles.notice}>
      <LineIcon name="alert" size={18} color={ui.paint(dashboardColors.emerald, 'graphic')} />
      <Text accessibilityRole="alert" style={styles.noticeText}>
        {children}
      </Text>
    </View>
  );
}

const stylesBase = StyleSheet.create({
  panel: { ...dashboardSurface, padding: 13, gap: 6 },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 31,
  },
  headingText: { flex: 1 },
  title: {
    fontSize: 18,
    fontWeight: typography.fontWeight.bold,
    color: dashboardColors.ink,
    letterSpacing: -0.4,
  },
  caption: {
    fontSize: typography.fontSize.xs,
    color: dashboardColors.secondary,
    marginTop: 2,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.xs,
    minHeight: 44,
    maxWidth: '38%',
    paddingLeft: 4,
  },
  actionText: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.bold,
    color: dashboardColors.emerald,
  },
  pressed: { opacity: 0.65 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: '#EAF5EE',
    borderWidth: 1,
    borderColor: dashboardColors.edge,
    borderRadius: 14,
  },
  noticeText: {
    flex: 1,
    color: dashboardColors.darkGreen,
    fontSize: typography.fontSize.xs,
  },
});
