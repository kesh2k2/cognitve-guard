import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LineIcon from '../../components/icons/LineIcon';
import type { LineIconName } from '../../components/icons/LineIcon';
import { useReducedMotion } from '../../components/motion';
import { useUiTheme } from '../../theme/ThemeProvider';
import { mix } from '../../theme/appearance';
import type { UiTheme } from '../../theme/appearance';
import theme from '../../theme/theme';

const { typography, spacing, shadows } = theme;
function makeStyles(ui: UiTheme) {
  return StyleSheet.create({
    panel: {
      borderRadius: 22,
      borderWidth: 1,
      borderColor: ui.border,
      backgroundColor: ui.surface,
      padding: spacing.lg,
      gap: spacing.md,
      ...shadows.small,
      shadowColor: ui.heroEnd,
    },
    headingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    heading: {
      fontSize: typography.fontSize.lg,
      color: ui.text,
      fontWeight: '700',
      flexShrink: 1,
    },
    text: {
      color: ui.text,
      fontSize: typography.fontSize.sm,
      lineHeight: typography.lineHeight.sm,
    },
    muted: {
      color: ui.secondary,
      fontSize: typography.fontSize.sm,
      lineHeight: typography.lineHeight.sm,
    },
    label: {
      color: ui.secondary,
      fontSize: typography.fontSize.xs,
      fontWeight: '600',
    },
    button: {
      minHeight: 46,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: spacing.sm,
      borderWidth: 1,
      borderColor: ui.border,
      backgroundColor: ui.selected,
    },
    buttonText: {
      color: ui.primary,
      fontWeight: '700',
      fontSize: typography.fontSize.sm,
      flexShrink: 1,
    },
    icon: {
      width: 44,
      height: 44,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 15,
    },
    overlay: {
      flex: 1,
      backgroundColor: `${ui.background}D9`,
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '90%',
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      padding: spacing.lg,
      backgroundColor: ui.modalBackground,
      borderColor: ui.border,
      borderWidth: 1,
      gap: spacing.sm,
    },
    sheetBody: {
      paddingTop: spacing.md,
      paddingBottom: spacing.lg,
      gap: spacing.md,
    },
    bar: {
      height: 7,
      borderRadius: 7,
      backgroundColor: ui.divider,
      overflow: 'hidden',
    },
    fill: { height: '100%', borderRadius: 7 },
    skeleton: { backgroundColor: ui.skeleton, borderRadius: 12 },
  });
}
export function useRiskStyles() {
  const ui = useUiTheme('dashboard');
  const styles = useMemo(() => makeStyles(ui), [ui]);
  return { ui, styles };
}

export function Panel({
  children,
  style,
  testID,
}: React.PropsWithChildren<{ style?: StyleProp<ViewStyle>; testID?: string }>) {
  const { styles } = useRiskStyles();
  return (
    <View testID={testID} style={[styles.panel, style]}>
      {children}
    </View>
  );
}
export function Copy({
  children,
  muted = false,
}: React.PropsWithChildren<{ muted?: boolean }>) {
  const { styles } = useRiskStyles();
  return <Text style={muted ? styles.muted : styles.text}>{children}</Text>;
}
export function SectionTitle({
  title,
  onInfo,
}: {
  title: string;
  onInfo?: () => void;
}) {
  const { styles } = useRiskStyles();
  return (
    <View style={styles.headingRow}>
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      {onInfo && (
        <IconButton label={`About ${title}`} icon="alert" onPress={onInfo} />
      )}
    </View>
  );
}
export function IconButton({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: LineIconName;
  onPress: () => void;
}) {
  const { ui, styles } = useRiskStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.icon,
        { backgroundColor: pressed ? ui.pressed : ui.selected },
      ]}
    >
      <LineIcon name={icon} color={ui.primary} size={19} />
    </Pressable>
  );
}
export function RiskButton({
  label,
  onPress,
  disabled = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: LineIconName;
}) {
  const { ui, styles } = useRiskStyles();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: pressed ? ui.pressed : ui.selected,
          opacity: disabled ? 0.6 : 1,
        },
      ]}
    >
      {icon && <LineIcon name={icon} color={ui.primary} size={18} />}
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}
export function RiskSheet({
  title,
  children,
  onClose,
  closeLabel = 'Close',
}: React.PropsWithChildren<{
  title: string;
  onClose: () => void;
  closeLabel?: string;
}>) {
  const { styles } = useRiskStyles();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  return (
    <Modal
      animationType={reduced ? 'none' : 'slide'}
      visible
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}
          testID="risk-sheet"
        >
          <View style={styles.headingRow}>
            <Text accessibilityRole="header" style={styles.heading}>
              {title}
            </Text>
            <RiskButton label={closeLabel} onPress={onClose} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.sheetBody}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function useRiskProgress(value: number, duration = 420) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? value : 0)).current;
  useEffect(() => {
    if (reduced) {
      progress.setValue(value);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: value,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [duration, progress, reduced, value]);
  return progress;
}

export function RiskBar({
  value,
  color,
  label,
}: {
  value: number | null;
  color: string;
  label: string;
}) {
  const { ui, styles } = useRiskStyles();
  const progress = useRiskProgress(value ?? 0);
  return (
    <View
      accessibilityRole={value === null ? undefined : 'progressbar'}
      accessibilityLabel={label}
      accessibilityValue={
        value === null
          ? undefined
          : { min: 0, max: 100, now: Math.round(value) }
      }
      style={[styles.bar, { backgroundColor: mix(ui.divider, color, 0.12) }]}
    >
      {value !== null && (
        <Animated.View
          style={[
            styles.fill,
            {
              backgroundColor: color,
              width: progress.interpolate({
                inputRange: [0, 100],
                outputRange: ['0%', '100%'],
                extrapolate: 'clamp',
              }),
            },
          ]}
        />
      )}
    </View>
  );
}
