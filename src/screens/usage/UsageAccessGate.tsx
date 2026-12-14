import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePermissions } from '../../services/permissions/PermissionProvider';
import { requestUsageAccess } from '../../services/permissions/permissionService';
import colors from '../../theme/colors';
import typography from '../../theme/typography';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';

function UsageAccessGate({
  children,
  onGoBack,
  blocked = false,
}: React.PropsWithChildren<{ onGoBack?: () => void; blocked?: boolean }>) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const { usageAccess, usageAccessRevision, usageHistoryRevision } = usePermissions();
  const insets = useSafeAreaInsets();
  const openingSettings = useRef(false);

  const openSettings = async () => {
    if (openingSettings.current) {
      return;
    }
    openingSettings.current = true;
    try {
      await requestUsageAccess();
    } finally {
      openingSettings.current = false;
    }
  };

  if (usageAccess === true && !blocked) {
    return <React.Fragment key={`${usageAccessRevision}:${usageHistoryRevision}`}>{children}</React.Fragment>;
  }

  return (
    <View
      style={[styles.container, onGoBack && { paddingTop: insets.top + 16 }]}
    >
      {onGoBack && (
        <Pressable
          accessibilityRole="button"
          onPress={onGoBack}
          style={styles.action}
        >
          <Text style={styles.actionText}>Go back</Text>
        </Pressable>
      )}
      {usageAccess === null ? (
        <ActivityIndicator
          color={ui.paint(colors.primary, 'graphic')}
          accessibilityLabel="Checking Usage Access"
        />
      ) : (
        <>
          <Text style={styles.title}>Usage Access required</Text>
          <Text style={styles.description}>
            Enable Usage Access in Android Settings to view usage and behaviour
            analytics.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={openSettings}
            style={styles.action}
          >
            <Text style={styles.actionText}>Open Usage Access settings</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const stylesBase = StyleSheet.create({
  container: { flex: 1, padding: 20, gap: 12 },
  title: {
    fontSize: typography.fontSize.lg,
    color: colors.textPrimary,
    fontWeight: typography.fontWeight.semibold,
  },
  description: {
    fontSize: typography.fontSize.sm,
    color: colors.textSecondary,
  },
  action: {
    alignSelf: 'flex-start',
    borderRadius: 12,
    padding: 12,
    backgroundColor: colors.primaryLight,
  },
  actionText: {
    color: colors.primary,
    fontWeight: typography.fontWeight.semibold,
  },
});

export default UsageAccessGate;
