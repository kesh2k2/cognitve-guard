import React, { useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LineIcon from '../../components/icons/LineIcon';
import type { Avatar } from '../../services/preferences/localPreferences';
import { dashboardColors as c } from '../dashboard/dashboardTheme';
import { useThemedStyles, useUiTheme } from '../../theme/ThemeProvider';

const avatarColors: Record<Avatar, [string, string]> = {
  leaf: ['#DDF3E5', '#087543'],
  sun: ['#FFF0D1', '#955208'],
  moon: ['#EEE6FA', '#6546A8'],
  shield: ['#E2EFFA', '#24639B'],
};

export function ProfileAvatar({
  avatar,
  size = 45,
  photoUri,
}: {
  avatar: Avatar;
  size?: number;
  photoUri?: string | null;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [backgroundColor, ink] = avatarColors[avatar];
  return (
    <View
      style={[
        styles.avatar,
        { backgroundColor, width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      {photoUri && failedUri !== photoUri ? (
        <Image
          accessible={false}
          source={{ uri: photoUri }}
          onError={() => setFailedUri(photoUri)}
          style={{ width: size, height: size, borderRadius: size / 2 }}
        />
      ) : (
        <LineIcon
          name={avatar}
          color={ui.paint(ink, 'graphic')}
          size={Math.round(size * 0.56)}
        />
      )}
    </View>
  );
}

export function SettingsPage({
  title,
  back,
  children,
}: React.PropsWithChildren<{ title: string; back?: () => void }>) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  return (
    <SafeAreaView
      style={styles.root}
      edges={
        back ? ['top', 'bottom', 'left', 'right'] : ['top', 'left', 'right']
      }
    >
      <View style={styles.header}>
        {back && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={back}
            style={styles.backButton}
          >
            <View style={styles.back}>
              <LineIcon name="arrow" color={ui.paint(c.emerald, 'graphic')} />
            </View>
          </Pressable>
        )}
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function SettingAction({
  label,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(stylesBase);
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        danger && styles.danger,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.actionText, danger && styles.dangerText]}>
        {label}
      </Text>
    </Pressable>
  );
}

export const preferenceStyles = StyleSheet.create({
  copy: { fontSize: 14, color: c.secondary, lineHeight: 21 },
  title: { fontSize: 18, color: c.ink, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
  feedback: { fontSize: 14, color: c.darkGreen, paddingVertical: 4 },
});

const stylesBase = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.background },
  header: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 4,
  },
  title: {
    flex: 1,
    color: c.ink,
    fontSize: 24,
    fontWeight: '700',
    marginLeft: 5,
  },
  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    padding: 14,
    gap: 11,
    paddingBottom: 26,
  },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  back: { transform: [{ rotate: '180deg' }] },
  action: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: '#EAF5EE',
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  actionText: { fontSize: 14, color: c.darkGreen, fontWeight: '700' },
  danger: { backgroundColor: '#FAEBE8' },
  dangerText: { color: '#852F30' },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.76 },
});
