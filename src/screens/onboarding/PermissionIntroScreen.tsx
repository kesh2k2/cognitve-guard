import React, {useEffect, useRef, useState} from 'react';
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
import {CONTENT_INTELLIGENCE_VISIBLE} from '../../config/featureFlags';

import {
  requestAccessibilityPermission,
  requestNotifications,
  requestOverlayPermission,
  requestUsageAccess,
} from '../../services/permissions/permissionService';
import {usePermissions} from '../../services/permissions/PermissionProvider';
import type {PermissionStatus} from '../../services/permissions/permissionStatus';
import {configureUsageHistory} from '../../services/usage/usageHistoryControlService';
import type {HistoricalImportChoice} from '../../services/usage/usageHistoryControlService';

import colors from '../../theme/colors';
import typography from '../../theme/typography';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';

type PermissionIntroScreenProps = {
  navigation: {goBack: () => void};
  onComplete: () => Promise<void>;
};

type PendingAction = keyof PermissionStatus | 'continue';
const historyChoices = [
  {value: 'from-now', title: 'Start from now', description: 'Record usage from the time you finish setup. Earlier Android usage stays excluded.'},
  {value: 'import', title: 'Import available history', description: 'Include up to seven previous days of usage events that Android still holds. History may be incomplete and stays on this device.'},
] as const;

function PermissionIntroScreen({
  navigation,
  onComplete,
}: PermissionIntroScreenProps) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const {permissions, refreshPermissions} = usePermissions();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [historyChoice, setHistoryChoice] = useState<HistoricalImportChoice | null>(null);
  const activeAction = useRef<PendingAction | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const runAction = async (action: PendingAction, perform: () => Promise<unknown>) => {
    if (activeAction.current) {
      return;
    }
    activeAction.current = action;
    setPending(action);
    try {
      await perform();
      if (mounted.current && action !== 'continue') {
        await refreshPermissions(action === 'notifications');
      }
    } catch (error) {
      console.error('CognitiveGuard permission screen action failed:', error);
      if (mounted.current && action === 'continue') {
        Alert.alert('Unable to save setup', 'Please try continuing to CognitiveGuard again.');
      }
    } finally {
      activeAction.current = null;
      if (mounted.current) {
        setPending(null);
      }
    }
  };

  const permissionAction = (permission: keyof PermissionStatus, perform: () => Promise<unknown>) => ({
    granted: permissions?.[permission] === true,
    loading: permissions === null || pending === permission,
    disabled: pending !== null,
    onPress: () => runAction(permission, perform),
  });
  const finish = () => {
    if (!historyChoice) return;
    runAction('continue', async () => {
      await configureUsageHistory(historyChoice);
      await onComplete();
    });
  };
  const canContinue = historyChoice !== null && pending === null;

  return (
    <View style={styles.container}>
      <StatusBar barStyle={ui.dark ? 'light-content' : 'dark-content'} />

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
            Manage CognitiveGuard permissions
          </Text>

          <Text style={styles.subtitle}>
            Usage Access is required for usage analytics. You can continue
            without granting permissions.
          </Text>
        </View>

        {/* Usage Access */}
        <PermissionCard
          icon={<ClockIcon />}
          title="Usage Access"
          description="Required to view screen time and app usage analytics. Uses app usage metadata."
          {...permissionAction('usageAccess', requestUsageAccess)}
        />

        {/* Notifications */}
        <PermissionCard
          icon={<BellIcon />}
          title="Notifications"
          description="Controls whether Android allows notifications from CognitiveGuard."
          optional
          {...permissionAction('notifications', requestNotifications)}
        />

        {CONTENT_INTELLIGENCE_VISIBLE && (
          <PermissionCard
            icon={<AccessibilityIcon />}
            title="Accessibility Service"
            description="Used to configure the optional Content Intelligence prototype. Event processing is disabled in this build."
            optional
            {...permissionAction('accessibility', requestAccessibilityPermission)}
          />
        )}

        {/* Overlay */}
        <PermissionCard
          icon={<MonitorIcon />}
          title="Display Over Other Apps"
          description="Reserved for optional overlays. Usage analytics and privacy settings are available without it."
          optional
          {...permissionAction('overlay', requestOverlayPermission)}
        />

        <View accessibilityRole="radiogroup" style={styles.historyChoices}>
          <Text accessibilityRole="header" style={styles.privacyTitle}>Usage history</Text>
          {historyChoices.map(choice => (
            <Pressable
              key={choice.value}
              accessibilityRole="radio"
              accessibilityLabel={choice.title}
              accessibilityState={{checked: historyChoice === choice.value, disabled: pending !== null}}
              disabled={pending !== null}
              onPress={() => setHistoryChoice(choice.value)}
              style={[styles.historyChoice, historyChoice === choice.value && styles.historyChoiceSelected]}>
              <Text style={styles.privacyTitle}>{choice.title}</Text>
              <Text style={styles.privacyText}>{choice.description}</Text>
            </Pressable>
          ))}
        </View>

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
          accessibilityRole="button"
          disabled={!canContinue}
          onPress={finish}
          style={({pressed}) => [
            styles.continueButton,
            !canContinue && styles.continueButtonDisabled,
            pressed && styles.pressed,
          ]}>
          {pending === 'continue' ? (
            <ActivityIndicator size="small" color={ui.paint(colors.white, 'graphic')} />
          ) : (
            <>
              <Text style={styles.continueButtonText}>
                Continue to CognitiveGuard
              </Text>

              <CheckIcon />
            </>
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
  disabled,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  granted: boolean;
  optional?: boolean;
  loading?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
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
          accessibilityRole="button"
          accessibilityLabel={granted ? title + ': Enabled' : 'Enable ' + title}
          disabled={disabled || loading || granted}
          style={({pressed}) => [
            styles.actionButton,
            granted && styles.actionButtonGranted,
            pressed && styles.pressed,
          ]}>
          {loading ? (
            <ActivityIndicator
              size="small"
              color={ui.paint(colors.primary, 'graphic')}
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
  const styles = useThemedStyles(stylesBase);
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
  const styles = useThemedStyles(stylesBase);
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
  const styles = useThemedStyles(stylesBase);
  return (
    <View style={styles.clockIcon}>
      <View style={styles.clockHandVertical} />
      <View style={styles.clockHandHorizontal} />
    </View>
  );
}

function BellIcon() {
  const styles = useThemedStyles(stylesBase);
  return (
    <View style={styles.bellIcon}>
      <View style={styles.bellBody} />
      <View style={styles.bellBottom} />
      <View style={styles.bellDot} />
    </View>
  );
}

function AccessibilityIcon() {
  const styles = useThemedStyles(stylesBase);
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
  const styles = useThemedStyles(stylesBase);
  return (
    <View style={styles.monitorIcon}>
      <View style={styles.monitorScreen} />
      <View style={styles.monitorStand} />
      <View style={styles.monitorBase} />
    </View>
  );
}

function LockIcon() {
  const styles = useThemedStyles(stylesBase);
  return (
    <View style={styles.lockIcon}>
      <View style={styles.lockShackle} />
      <View style={styles.lockBody} />
      <View style={styles.lockKeyhole} />
    </View>
  );
}

function CheckIcon({small = false}: {small?: boolean}) {
  const styles = useThemedStyles(stylesBase);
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

const stylesBase = StyleSheet.create({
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

  historyChoices: {gap: 8, marginBottom: 16},
  historyChoice: {
    gap: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  historyChoiceSelected: {borderColor: colors.primary, backgroundColor: colors.primaryLight},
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
