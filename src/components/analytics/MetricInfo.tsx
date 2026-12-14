import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import theme from '../../theme/theme';
import { metricHelp, metricLabels } from './metricHelp';
import type { MetricId } from './metricHelp';
import {useThemedStyles} from '../../theme/ThemeProvider';
import {useReducedMotion} from '../motion';

const { colors, spacing, typography } = theme;

function MetricInfoButton({
  label,
  onPress,
  onDark,
}: {
  label: string;
  onPress: () => void;
  onDark?: boolean;
}) {
  const styles = useThemedStyles(stylesBase);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`About ${label}`}
      onPress={onPress}
      style={styles.infoButton}
    >
      <Text style={[styles.infoGlyph, onDark && styles.infoOnDark]}>i</Text>
    </Pressable>
  );
}

function MetricInfoSheet({
  metric,
  onClose,
}: {
  metric: MetricId;
  onClose: () => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const help = metricHelp[metric];
  return (
    <Modal transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessible={false}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) },
          ]}
        >
          <View style={styles.sheetHeader}>
            <Text accessibilityRole="header" style={styles.title}>
              {metricLabels[metric]}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close explanation"
              onPress={onClose}
              style={styles.close}
            >
              <Text style={styles.closeText}>Done</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            {(
              [
                ['What it means', help.meaning],
                ['How we measure it', help.measurement],
                ['Why it’s useful', help.relevance],
                ['What to keep in mind', help.limits],
                ['Example', help.example],
              ] as const
            ).map(
              ([label, content]) =>
                content && (
                  <View key={label} style={styles.paragraph}>
                    <Text accessibilityRole="header" style={styles.section}>
                      {label}
                    </Text>
                    <Text style={styles.text}>{content}</Text>
                  </View>
                ),
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default function MetricInfo({
  metric,
  onDark,
}: {
  metric: MetricId;
  onDark?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <MetricInfoButton
        label={metricLabels[metric]}
        onDark={onDark}
        onPress={() => setOpen(true)}
      />
      {open && (
        <MetricInfoSheet metric={metric} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

const stylesBase = StyleSheet.create({
  infoButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoGlyph: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 15,
    textAlign: 'center',
    width: 17,
    height: 17,
    borderWidth: 1,
    borderRadius: 9,
    borderColor: colors.primary,
    color: colors.primary,
  },
  infoOnDark: { color: '#D4F7E3', borderColor: '#D4F7E3' },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: '#102C2370',
  },
  sheet: {
    maxHeight: '85%',
    backgroundColor: colors.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: spacing.sm,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  title: {
    flex: 1,
    fontSize: typography.fontSize.lg,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  close: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
  },
  closeText: {
    color: colors.primaryDark,
    fontWeight: '700',
    fontSize: typography.fontSize.sm,
  },
  body: { padding: spacing.xl, paddingTop: spacing.sm, gap: spacing.lg },
  paragraph: { gap: spacing.xs },
  section: {
    fontSize: typography.fontSize.sm,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  text: {
    fontSize: typography.fontSize.sm,
    color: colors.textPrimary,
    lineHeight: typography.lineHeight.sm,
  },
});
