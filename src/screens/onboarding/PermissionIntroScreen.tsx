import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';

import {
  getPermissionStatus,
  requestAccessibilityPermission,
  requestNotifications,
  requestOverlayPermission,
  requestUsageAccess,
} from '../../services/permissions/permissionService';

import colors from '../../theme/colors';
import typography from '../../theme/typography';

type PermissionIntroScreenProps = {
  navigation: {
    navigate: (screen: string) => void;
    goBack: () => void;
    getParent: () =>
      | {
          navigate: (screen: string) => void;
        }
      | undefined;
  };
};

type PermissionState = {
  usageAccess: boolean;
  notifications: boolean;
  accessibility: boolean;
  overlay: boolean;
};

const initialPermissionState: PermissionState = {
  usageAccess: false,
  notifications: false,
  accessibility: false,
  overlay: false,
};

function PermissionIntroScreen({
  navigation,
}: PermissionIntroScreenProps) {
  const [permissions, setPermissions] = useState<PermissionState>(
    initialPermissionState,
  );

  const [loading, setLoading] = useState(false);

  /**
   * Load current permission status.
   */
  const loadPermissionStatus = useCallback(async () => {
    try {
      const status = await getPermissionStatus();

      setPermissions(status);
    } catch (error) {
      console.error(
        'Failed to load permission status:',
        error,
      );
    }
  }, []);

  /**
   * Check permissions whenever this screen
   * becomes active again.
   *
   * This is important because the user may go to
   * Android Settings and then return to the app.
   */
  useFocusEffect(
    useCallback(() => {
      loadPermissionStatus();
    }, [loadPermissionStatus]),
  );

  useEffect(() => {
    loadPermissionStatus();
  }, [loadPermissionStatus]);

  /**
   * Request notification permission.
   */
  const handleNotificationPermission = async () => {
    setLoading(true);

    try {
      const granted = await requestNotifications();

      await loadPermissionStatus();

      if (!granted) {
        Alert.alert(
          'Notification Permission',
          'Notification permission is needed for reminders and helpful wellbeing notifications.',
        );
      }
    } catch (error) {
      console.error(
        'Notification permission error:',
        error,
      );
    } finally {
      setLoading(false);
    }
  };

  /**
   * Open Usage Access settings.
   */
  const handleUsageAccess = async () => {
    await requestUsageAccess();
  };

  /**
   * Open Accessibility settings.
   */
  const handleAccessibility = async () => {
    await requestAccessibilityPermission();
  };

  /**
   * Open Overlay settings.
   */
  const handleOverlay = async () => {
    await requestOverlayPermission();
  };

  /**
   * Required permissions.
   *
   * Overlay is optional at this stage.
   */
  const allRequiredPermissionsGranted =
    permissions.usageAccess &&
    permissions.notifications &&
    permissions.accessibility;

  /**
   * Continue to the main application.
   */
  const handleContinue = () => {
    if (!allRequiredPermissionsGranted) {
      Alert.alert(
        'Permissions Required',
        'Please enable all required permissions before continuing to CognitiveGuard.',
      );

      return;
    }

    navigation.getParent()?.navigate('Main');
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={({pressed}) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}>
          <View style={styles.backArrow}>
            <View style={styles.backArrowHead} />
            <View style={styles.backArrowLine} />
          </View>
        </Pressable>

        <View style={styles.progressContainer}>
          <View style={styles.progressTrack}>
            <View style={styles.progressFill} />
          </View>

          <Text style={styles.progressText}>4 of 4</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Title Section */}
        <View style={styles.titleSection}>
          <View style={styles.mainIconCircle}>
            <ShieldIcon />
          </View>

          <Text style={styles.title}>
            Give CognitiveGuard
            {'\n'}
            the permissions it needs
          </Text>

          <Text style={styles.subtitle}>
            These permissions help CognitiveGuard understand
            your usage and provide helpful interventions.
          </Text>
        </View>

        {/* Usage Access */}
        <PermissionCard
          icon={<ClockIcon />}
          title="Usage Access"
          description="Allows CognitiveGuard to measure screen time and app usage. Only usage metadata is used."
          granted={permissions.usageAccess}
          onPress={handleUsageAccess}
        />

        {/* Notifications */}
        <PermissionCard
          icon={<BellIcon />}
          title="Notifications"
          description="Used for gentle reminders, progress updates, and wellbeing interventions."
          granted={permissions.notifications}
          loading={loading}
          onPress={handleNotificationPermission}
        />

        {/* Accessibility */}
        <PermissionCard
          icon={<AccessibilityIcon />}
          title="Accessibility Service"
          description="Helps detect continuous scrolling patterns and provide optional interventions."
          granted={permissions.accessibility}
          onPress={handleAccessibility}
        />

        {/* Overlay */}
        <PermissionCard
          icon={<MonitorIcon />}
          title="Display Over Other Apps"
          description="Allows CognitiveGuard to show a gentle intervention overlay when needed."
          granted={permissions.overlay}
          optional
          onPress={handleOverlay}
        />

        {/* Privacy Notice */}
        <View style={styles.privacyBox}>
          <View style={styles.privacyIconContainer}>
            <LockIcon />
          </View>

          <View style={styles.privacyContent}>
            <Text style={styles.privacyTitle}>
              Your privacy stays in your hands
            </Text>

            <Text style={styles.privacyText}>
              CognitiveGuard does not read your messages,
              passwords, photos, contacts, or keyboard input.
              Usage information is processed locally whenever
              possible.
            </Text>
          </View>
        </View>

        <View style={styles.bottomSpace} />
      </ScrollView>

      {/* Bottom Action */}
      <View style={styles.bottomContainer}>
        <Pressable
          onPress={handleContinue}
          style={({pressed}) => [
            styles.continueButton,
            !allRequiredPermissionsGranted &&
              styles.continueButtonDisabled,
            pressed && styles.pressed,
          ]}>
          {allRequiredPermissionsGranted ? (
            <>
              <Text style={styles.continueButtonText}>
                Continue to CognitiveGuard
              </Text>

              <CheckIcon />
            </>
          ) : (
            <Text style={styles.continueButtonText}>
              Enable Required Permissions
            </Text>
          )}
        </Pressable>

        <Text style={styles.bottomHint}>
          You can change these permissions later in Settings.
        </Text>
      </View>
    </View>
  );
}

/* =========================================================
   Permission Card
========================================================= */

function PermissionCard({
  icon,
  title,
  description,
  granted,
  optional = false,
  loading = false,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  granted: boolean;
  optional?: boolean;
  loading?: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.permissionCard}>
      <View style={styles.permissionIcon}>{icon}</View>

      <View style={styles.permissionContent}>
        <View style={styles.permissionTitleRow}>
          <Text style={styles.permissionTitle}>
            {title}
          </Text>

          <StatusBadge
            granted={granted}
            optional={optional}
          />
        </View>

        <Text style={styles.permissionDescription}>
          {description}
        </Text>

        <Pressable
          onPress={onPress}
          disabled={loading}
          style={({pressed}) => [
            styles.actionButton,
            granted && styles.actionButtonGranted,
            pressed && styles.pressed,
          ]}>
          {loading ? (
            <ActivityIndicator
              size="small"
              color={colors.primary}
            />
          ) : (
            <Text
              style={[
                styles.actionButtonText,
                granted &&
                  styles.actionButtonTextGranted,
              ]}>
              {granted ? 'Enabled' : 'Enable'}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

/* =========================================================
   Status Badge
========================================================= */

function StatusBadge({
  granted,
  optional = false,
}: {
  granted: boolean;
  optional?: boolean;
}) {
  if (granted) {
    return (
      <View style={styles.statusGranted}>
        <CheckIcon small />

        <Text style={styles.statusGrantedText}>
          Enabled
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.statusPending}>
      <Text style={styles.statusPendingText}>
        {optional ? 'Optional' : 'Required'}
      </Text>
    </View>
  );
}

/* =========================================================
   Custom Icons
   No external icon library required.
========================================================= */

function ShieldIcon() {
  return (
    <View style={styles.shieldIcon}>
      <View style={styles.shieldTop} />
      <View style={styles.shieldLeft} />
      <View style={styles.shieldRight} />
      <View style={styles.shieldBottom} />

      <View style={styles.shieldCheck}>
        <View style={styles.shieldCheckShort} />
        <View style={styles.shieldCheckLong} />
      </View>
    </View>
  );
}

function ClockIcon() {
  return (
    <View style={styles.clockIcon}>
      <View style={styles.clockHandVertical} />
      <View style={styles.clockHandHorizontal} />
    </View>
  );
}

function BellIcon() {
  return (
    <View style={styles.bellIcon}>
      <View style={styles.bellBody} />
      <View style={styles.bellBottom} />
      <View style={styles.bellDot} />
    </View>
  );
}

function AccessibilityIcon() {
  return (
    <View style={styles.accessibilityIcon}>
      <View style={styles.accessibilityHead} />

      <View style={styles.accessibilityBody} />

      <View style={styles.accessibilityLeftArm} />
      <View style={styles.accessibilityRightArm} />

      <View style={styles.accessibilityLeftLeg} />
      <View style={styles.accessibilityRightLeg} />
    </View>
  );
}

function MonitorIcon() {
  return (
    <View style={styles.monitorIcon}>
      <View style={styles.monitorScreen} />
      <View style={styles.monitorStand} />
      <View style={styles.monitorBase} />
    </View>
  );
}

function LockIcon() {
  return (
    <View style={styles.lockIcon}>
      <View style={styles.lockShackle} />
      <View style={styles.lockBody} />
      <View style={styles.lockKeyhole} />
    </View>
  );
}

function CheckIcon({small = false}: {small?: boolean}) {
  return (
    <View
      style={[
        styles.checkIcon,
        small && styles.checkIconSmall,
      ]}>
      <View
        style={[
          styles.checkShort,
          small && styles.checkShortSmall,
        ]}
      />

      <View
        style={[
          styles.checkLong,
          small && styles.checkLongSmall,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },

  /* Header */

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },

  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },

  backArrow: {
    width: 20,
    height: 20,
    position: 'relative',
  },

  backArrowHead: {
    position: 'absolute',
    width: 9,
    height: 9,
    left: 1,
    top: 5,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderColor: colors.textPrimary,
    transform: [{rotate: '45deg'}],
  },

  backArrowLine: {
    position: 'absolute',
    width: 14,
    height: 2,
    left: 4,
    top: 9,
    borderRadius: 1,
    backgroundColor: colors.textPrimary,
  },

  progressContainer: {
    flex: 1,
    marginLeft: 16,
  },

  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },

  progressFill: {
    width: '100%',
    height: '100%',
    borderRadius: 3,
    backgroundColor: colors.primary,
  },

  progressText: {
    marginTop: 5,
    fontSize: typography.fontSize.xs,
    color: colors.textMuted,
    fontWeight: typography.fontWeight.medium,
  },

  /* Scroll */

  scrollView: {
    flex: 1,
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },

  /* Title */

  titleSection: {
    alignItems: 'center',
    marginBottom: 22,
  },

  mainIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },

  title: {
    textAlign: 'center',
    fontSize: typography.fontSize.xxl,
    lineHeight: 34,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },

  subtitle: {
    marginTop: 10,
    textAlign: 'center',
    fontSize: typography.fontSize.sm,
    lineHeight: 21,
    color: colors.textSecondary,
    maxWidth: 340,
  },

  /* Permission Cards */

  permissionCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 15,
    marginBottom: 12,
  },

  permissionIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },

  permissionContent: {
    flex: 1,
  },

  permissionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  permissionTitle: {
    flex: 1,
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    paddingRight: 6,
  },

  permissionDescription: {
    marginTop: 6,
    fontSize: typography.fontSize.xs,
    lineHeight: 18,
    color: colors.textSecondary,
  },

  actionButton: {
    alignSelf: 'flex-start',
    minWidth: 82,
    height: 36,
    paddingHorizontal: 15,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },

  actionButtonGranted: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },

  actionButtonText: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primary,
  },

  actionButtonTextGranted: {
    color: colors.success,
  },

  /* Status */

  statusGranted: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
  },

  statusGrantedText: {
    marginLeft: 3,
    fontSize: 10,
    fontWeight: typography.fontWeight.semibold,
    color: colors.success,
  },

  statusPending: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: colors.surfaceSecondary,
  },

  statusPendingText: {
    fontSize: 10,
    fontWeight: typography.fontWeight.medium,
    color: colors.textMuted,
  },

  /* Privacy */

  privacyBox: {
    flexDirection: 'row',
    backgroundColor: colors.primaryLight,
    borderRadius: 18,
    padding: 15,
    marginTop: 4,
  },

  privacyIconContainer: {
    width: 32,
    alignItems: 'center',
    paddingTop: 1,
    marginRight: 8,
  },

  privacyContent: {
    flex: 1,
  },

  privacyTitle: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primaryDark,
  },

  privacyText: {
    marginTop: 5,
    fontSize: typography.fontSize.xs,
    lineHeight: 18,
    color: colors.textSecondary,
  },

  bottomSpace: {
    height: 24,
  },

  /* Bottom */

  bottomContainer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },

  continueButton: {
    minHeight: 54,
    borderRadius: 27,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },

  continueButtonDisabled: {
    backgroundColor: colors.textMuted,
  },

  continueButtonText: {
    color: colors.textWhite,
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },

  bottomHint: {
    textAlign: 'center',
    marginTop: 8,
    fontSize: 11,
    color: colors.textMuted,
  },

  pressed: {
    opacity: 0.75,
  },

  /* Shield Icon */

  shieldIcon: {
    width: 30,
    height: 34,
    position: 'relative',
  },

  shieldTop: {
    position: 'absolute',
    width: 22,
    height: 22,
    left: 4,
    top: 1,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 6,
    transform: [{rotate: '45deg'}],
  },

  shieldLeft: {
    position: 'absolute',
    width: 2,
    height: 13,
    left: 4,
    top: 10,
    backgroundColor: colors.primary,
    transform: [{rotate: '-8deg'}],
  },

  shieldRight: {
    position: 'absolute',
    width: 2,
    height: 13,
    right: 4,
    top: 10,
    backgroundColor: colors.primary,
    transform: [{rotate: '8deg'}],
  },

  shieldBottom: {
    position: 'absolute',
    width: 2,
    height: 10,
    left: 14,
    bottom: 0,
    backgroundColor: colors.primary,
  },

  shieldCheck: {
    position: 'absolute',
    left: 9,
    top: 14,
    width: 13,
    height: 10,
  },

  shieldCheckShort: {
    position: 'absolute',
    width: 5,
    height: 2,
    left: 0,
    top: 4,
    borderRadius: 1,
    backgroundColor: colors.primary,
    transform: [{rotate: '45deg'}],
  },

  shieldCheckLong: {
    position: 'absolute',
    width: 9,
    height: 2,
    left: 4,
    top: 3,
    borderRadius: 1,
    backgroundColor: colors.primary,
    transform: [{rotate: '-45deg'}],
  },

  /* Clock */

  clockIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.primary,
    position: 'relative',
  },

  clockHandVertical: {
    position: 'absolute',
    width: 2,
    height: 7,
    left: 10,
    top: 4,
    backgroundColor: colors.primary,
    borderRadius: 1,
  },

  clockHandHorizontal: {
    position: 'absolute',
    width: 6,
    height: 2,
    left: 10,
    top: 10,
    backgroundColor: colors.primary,
    borderRadius: 1,
  },

  /* Bell */

  bellIcon: {
    width: 24,
    height: 26,
    position: 'relative',
    alignItems: 'center',
  },

  bellBody: {
    width: 17,
    height: 17,
    marginTop: 4,
    borderWidth: 2,
    borderColor: colors.primary,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomWidth: 0,
  },

  bellBottom: {
    width: 21,
    height: 2,
    backgroundColor: colors.primary,
    borderRadius: 1,
    marginTop: 0,
  },

  bellDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
    marginTop: 3,
  },

  /* Accessibility */

  accessibilityIcon: {
    width: 26,
    height: 27,
    position: 'relative',
  },

  accessibilityHead: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
    left: 10,
    top: 0,
  },

  accessibilityBody: {
    position: 'absolute',
    width: 3,
    height: 13,
    backgroundColor: colors.primary,
    borderRadius: 2,
    left: 11.5,
    top: 7,
  },

  accessibilityLeftArm: {
    position: 'absolute',
    width: 11,
    height: 3,
    backgroundColor: colors.primary,
    borderRadius: 2,
    left: 1,
    top: 8,
    transform: [{rotate: '18deg'}],
  },

  accessibilityRightArm: {
    position: 'absolute',
    width: 11,
    height: 3,
    backgroundColor: colors.primary,
    borderRadius: 2,
    right: 1,
    top: 8,
    transform: [{rotate: '-18deg'}],
  },

  accessibilityLeftLeg: {
    position: 'absolute',
    width: 3,
    height: 11,
    backgroundColor: colors.primary,
    borderRadius: 2,
    left: 7,
    top: 16,
    transform: [{rotate: '28deg'}],
  },

  accessibilityRightLeg: {
    position: 'absolute',
    width: 3,
    height: 11,
    backgroundColor: colors.primary,
    borderRadius: 2,
    right: 7,
    top: 16,
    transform: [{rotate: '-28deg'}],
  },

  /* Monitor */

  monitorIcon: {
    width: 26,
    height: 25,
    position: 'relative',
    alignItems: 'center',
  },

  monitorScreen: {
    width: 24,
    height: 16,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 3,
  },

  monitorStand: {
    width: 2,
    height: 5,
    backgroundColor: colors.primary,
  },

  monitorBase: {
    width: 11,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.primary,
  },

  /* Lock */

  lockIcon: {
    width: 22,
    height: 25,
    position: 'relative',
    alignItems: 'center',
  },

  lockShackle: {
    position: 'absolute',
    width: 12,
    height: 11,
    borderWidth: 2,
    borderColor: colors.primaryDark,
    borderBottomWidth: 0,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    top: 0,
  },

  lockBody: {
    position: 'absolute',
    width: 19,
    height: 14,
    backgroundColor: colors.primaryDark,
    borderRadius: 3,
    bottom: 0,
  },

  lockKeyhole: {
    position: 'absolute',
    width: 4,
    height: 7,
    borderRadius: 2,
    backgroundColor: colors.primaryLight,
    bottom: 4,
  },

  /* Check */

  checkIcon: {
    width: 18,
    height: 18,
    position: 'relative',
    marginLeft: 8,
  },

  checkShort: {
    position: 'absolute',
    width: 6,
    height: 2,
    backgroundColor: colors.textWhite,
    borderRadius: 1,
    left: 1,
    top: 10,
    transform: [{rotate: '45deg'}],
  },

  checkLong: {
    position: 'absolute',
    width: 11,
    height: 2,
    backgroundColor: colors.textWhite,
    borderRadius: 1,
    left: 5,
    top: 8,
    transform: [{rotate: '-45deg'}],
  },

  checkIconSmall: {
    width: 11,
    height: 11,
    marginLeft: 0,
  },

  checkShortSmall: {
    width: 4,
    height: 1.5,
    left: 0,
    top: 6,
  },

  checkLongSmall: {
    width: 7,
    height: 1.5,
    left: 3,
    top: 5,
  },
});

export default PermissionIntroScreen;