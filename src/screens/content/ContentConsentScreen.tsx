import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {SafeAreaView} from 'react-native-safe-area-context';

import Svg, {
  Path,
  Rect,
  Circle,
} from 'react-native-svg';

import colors from '../../theme/colors';
import typography from '../../theme/typography';
import shadows from '../../theme/shadows';

import {
  CONTENT_CONSENT_VERSION,
  getContentPrivacyStatus,
  getSupportedContentApps,
  grantContentConsent,
  revokeContentConsent,
  setContentSelectedPackages,
  setContentTrackingEnabled,
} from '../../services/content/contentPrivacyService';

import type {
  ContentPrivacyStatus,
  SupportedContentApp,
  ContentPlatform,
} from '../../services/content/contentPrivacyService';

import {
  requestAccessibilityPermission,
} from '../../services/permissions/permissionService';

type Props = {
  navigation: {
    goBack: () => void;
    addListener?: (event: 'focus', listener: () => void) => () => void;
    isFocused?: () => boolean;
  };
};

const PLATFORM_CONFIG: Record<
  ContentPlatform,
  {
    color: string;
    description: string;
  }
> = {
  YOUTUBE: {
    color: '#DC2626',
    description: 'YouTube Shorts',
  },
  FACEBOOK: {
    color: '#1877F2',
    description: 'Facebook Reels',
  },
  INSTAGRAM: {
    color: '#C13584',
    description: 'Instagram Reels',
  },
  TIKTOK: {
    color: '#202124',
    description: 'Short-form videos',
  },
};

type IconName =
  | 'shield'
  | 'check'
  | 'back'
  | 'play'
  | 'lock'
  | 'pause'
  | 'refresh';

function Icon({
  name,
  color = colors.primary,
  size = 24,
}: {
  name: IconName;
  color?: string;
  size?: number;
}) {
  const paths: Record<IconName, string> = {
    shield:
      'M12 3L21 7V12C21 17 17 20 12 22C7 20 3 17 3 12V7L12 3Z M8 12L11 15L16 9',
    check: 'M5 12L10 17L19 7',
    back: 'M15 5L8 12L15 19',
    play: 'M8 5L19 12L8 19Z',
    lock:
      'M7 11V7A5 5 0 0 1 17 7V11 M5 11H19V21H5Z',
    pause: 'M9 5V19 M15 5V19',
    refresh:
      'M20 11A8 8 0 1 0 18 18 M20 4V11H13',
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

function PlatformIcon({
  platform,
}: {
  platform: ContentPlatform;
}) {
  return (
    <View
      style={[
        styles.platformIcon,
        {
          backgroundColor:
            PLATFORM_CONFIG[platform].color,
        },
      ]}>
      <Svg width={25} height={25} viewBox="0 0 24 24">
        {platform === 'YOUTUBE' && (
          <>
            <Rect
              x={2}
              y={5}
              width={20}
              height={14}
              rx={4}
              fill="#FFFFFF"
            />
            <Path
              d="M10 8L16 12L10 16Z"
              fill="#DC2626"
            />
          </>
        )}

        {platform === 'FACEBOOK' && (
          <Path
            d="M14 22V13H17L18 9H14V7C14 5 15 5 18 5V2H15C11 2 10 4 10 7V9H7V13H10V22Z"
            fill="#FFFFFF"
          />
        )}

        {platform === 'INSTAGRAM' && (
          <>
            <Rect
              x={3}
              y={3}
              width={18}
              height={18}
              rx={5}
              stroke="#FFFFFF"
              strokeWidth={2}
              fill="none"
            />
            <Circle
              cx={12}
              cy={12}
              r={4}
              stroke="#FFFFFF"
              strokeWidth={2}
              fill="none"
            />
            <Circle
              cx={17.5}
              cy={6.5}
              r={1.3}
              fill="#FFFFFF"
            />
          </>
        )}

        {platform === 'TIKTOK' && (
          <Path
            d="M14 3H17C17 6 19 8 22 8V11C20 11 18 10 17 9V17C17 21 13 23 9 21C5 19 5 14 8 12C10 11 12 11 13 12V15C11 14 9 15 9 17C9 20 14 20 14 17Z"
            fill="#FFFFFF"
          />
        )}
      </Svg>
    </View>
  );
}

function CheckBox({
  checked,
}: {
  checked: boolean;
}) {
  return (
    <View
      style={[
        styles.checkbox,
        checked && styles.checkboxSelected,
      ]}>
      {checked && (
        <Icon
          name="check"
          size={16}
          color={colors.white}
        />
      )}
    </View>
  );
}

function ContentConsentScreen({
  navigation,
}: Props) {
  const [status, setStatus] =
    useState<ContentPrivacyStatus | null>(null);

  const [applications, setApplications] =
    useState<SupportedContentApp[]>([]);

  const [selectedPackages, setSelectedPackages] =
    useState<string[]>([]);

  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const mounted = useRef(false);
  const operationRunning = useRef(false);
  const openingAccessibilitySettings = useRef(false);
  const requestId = useRef(0);
  const refreshing = useRef(false);
  const previousStatus = useRef<ContentPrivacyStatus | null>(null);

  const fadeAnim =
    useRef(new Animated.Value(0)).current;

  const slideAnim =
    useRef(new Animated.Value(18)).current;

  const loadData = useCallback(
    async (preserveSelection = false) => {
      if (!mounted.current || refreshing.current) {
        return;
      }
      const currentRequest = ++requestId.current;
      refreshing.current = true;
      setLoading(true);

      try {
        setError(null);

        const [privacyStatus, apps] =
          await Promise.all([
            getContentPrivacyStatus(),
            getSupportedContentApps(),
          ]);

        if (
          !mounted.current ||
          currentRequest !== requestId.current
        ) {
          return;
        }

        if (
          privacyStatus.requiredConsentVersion !== CONTENT_CONSENT_VERSION ||
          (privacyStatus.hasConsent &&
            privacyStatus.grantedConsentVersion !== CONTENT_CONSENT_VERSION)
        ) {
          throw new Error('Consent version mismatch.');
        }

        const previous = previousStatus.current;
        const consentChanged = !previous ||
          previous.hasConsent !== privacyStatus.hasConsent ||
          previous.grantedConsentVersion !== privacyStatus.grantedConsentVersion;
        previousStatus.current = privacyStatus;
        if (consentChanged) {
          setAgreed(false);
        }
        setStatus(privacyStatus);
        setApplications(apps);

        const installedPackages = new Set(
          apps.map(app => app.packageName),
        );

        setSelectedPackages(previousSection => {
          const source = preserveSelection && !consentChanged
            ? previousSection
            : privacyStatus.selectedPackages;

          return source.filter(packageName =>
            installedPackages.has(packageName),
          );
        });
      } catch {
        if (
          mounted.current &&
          currentRequest === requestId.current
        ) {
          previousStatus.current = null;
          setStatus(null);
          setAgreed(false);
          setSelectedPackages([]);

          setError(
            'Unable to read compatible privacy settings. Please rebuild or update the app and try again.',
          );
        }
      } finally {
        if (
          mounted.current &&
          currentRequest === requestId.current
        ) {
          refreshing.current = false;
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    mounted.current = true;

    loadData();

    const animation = Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 450,
        useNativeDriver: true,
      }),

      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 450,
        useNativeDriver: true,
      }),
    ]);

    animation.start();

    const refreshFocusedScreen = () => {
      if (!operationRunning.current && navigation.isFocused?.() !== false) {
        loadData(true);
      }
    };
    const unsubscribeFocus = navigation.addListener?.('focus', refreshFocusedScreen);
    const subscription =
      AppState.addEventListener(
        'change',
        nextState => {
          if (nextState === 'active') {
            refreshFocusedScreen();
          } else if (!operationRunning.current && refreshing.current) {
            requestId.current += 1;
            refreshing.current = false;
          }
        },
      );

    return () => {
      mounted.current = false;
      requestId.current += 1;
      refreshing.current = false;
      unsubscribeFocus?.();
      subscription.remove();
      animation.stop();
    };
  }, [loadData, fadeAnim, slideAnim, navigation]);

  const toggleApplication = (
    packageName: string,
  ) => {
    if (busy || refreshing.current) {
      return;
    }

    setSelectedPackages(previous =>
      previous.includes(packageName)
        ? previous.filter(
            item => item !== packageName,
          )
        : [...previous, packageName],
    );
  };

  const runOperation = async (
    operation: () => Promise<void>,
  ) => {
    if (operationRunning.current || refreshing.current) {
      return;
    }

    operationRunning.current = true;
    requestId.current += 1;

    setBusy(true);
    setError(null);

    try {
      await operation();

      if (mounted.current) {
        await loadData();
      }
    } catch {
      if (mounted.current) {
        await loadData();
      }
      if (mounted.current) {
        Alert.alert(
          'Unable to complete action',
          'Please review your current privacy settings and try again.',
        );
      }
    } finally {
      operationRunning.current = false;

      if (mounted.current) {
        setBusy(false);
      }
    }
  };

  const requireSuccess = (
    success: boolean,
  ) => {
    if (!success) {
      throw new Error(
        'Native privacy operation was rejected.',
      );
    }
  };

  const handleEnable = () => {
    if (
      !status ||
      !status.accessibilityEnabled ||
      busy ||
      refreshing.current ||
      selectedPackages.length === 0
    ) {
      return;
    }

    if (!status.hasConsent && !agreed) {
      return;
    }

    runOperation(async () => {
      if (!status.hasConsent) {
        requireSuccess(
          await grantContentConsent(),
        );
      }

      requireSuccess(
        await setContentTrackingEnabled(false),
      );

      requireSuccess(
        await setContentSelectedPackages(
          selectedPackages,
        ),
      );

      requireSuccess(
        await setContentTrackingEnabled(true),
      );

      if (mounted.current) {
        setAgreed(false);
      }
    });
  };

  const openAccessibilitySettings = async () => {
    if (openingAccessibilitySettings.current) {
      return;
    }
    openingAccessibilitySettings.current = true;
    try {
      await requestAccessibilityPermission();
    } finally {
      openingAccessibilitySettings.current = false;
    }
  };

  const handlePause = () => {
    runOperation(async () => {
      requireSuccess(
        await setContentTrackingEnabled(false),
      );
    });
  };

  const handleSaveSelection = () => {
    runOperation(async () => {
      requireSuccess(
        await setContentSelectedPackages(
          selectedPackages,
        ),
      );
    });
  };

  const handleRevoke = () => {
    Alert.alert(
      'Revoke content consent?',
      'This disables content monitoring and removes your selected applications. It does not delete existing usage history.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Revoke consent',
          style: 'destructive',
          onPress: () => {
            runOperation(async () => {
              requireSuccess(
                await revokeContentConsent(),
              );

              if (mounted.current) {
                setAgreed(false);
              }
            });
          },
        },
      ],
    );
  };

  const selectionChanged =
    status !== null &&
    (
      selectedPackages.length !==
        status.selectedPackages.length ||
      selectedPackages.some(
        packageName =>
          !status.selectedPackages.includes(
            packageName,
          ),
      )
    );

  const canEnable =
    !busy &&
    !loading &&
    status?.accessibilityEnabled === true &&
    selectedPackages.length > 0 &&
    (status.hasConsent || agreed);

  const statusLabel = !status?.hasConsent
    ? 'Not configured'
    : !status.accessibilityEnabled
      ? 'Permission required'
      : status.trackingEnabled
        ? status.eventProcessingEnabled
          ? 'Monitoring configured'
          : 'Configured — processing disabled'
        : 'Paused';

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          disabled={busy}
          onPress={() => navigation.goBack()}>
          <Icon name="back" />
        </Pressable>

        <View style={styles.headerContent}>
          <Text style={styles.headerTitle}>
            Content Intelligence
          </Text>

          <Text style={styles.headerSubtitle}>
            Metadata-only prototype
          </Text>
        </View>

        <Pressable
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Refresh settings"
          disabled={busy || loading}
          onPress={() => loadData()}>
          <Icon name="refresh" size={21} />
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator
            size="large"
            color={colors.primary}
          />

          <Text style={styles.description}>
            Loading privacy settings...
          </Text>
        </View>
      ) : error || !status ? (
        <View style={styles.center}>
          <Icon name="shield" size={42} />

          <Text style={styles.sectionTitle}>
            Settings unavailable
          </Text>

          <Text style={styles.description}>
            {error ||
              'Unable to load privacy settings.'}
          </Text>

          <Pressable
            style={styles.primaryButton}
            onPress={() => {
              setLoading(true);
              loadData();
            }}>
            <Text style={styles.primaryButtonText}>
              Try again
            </Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}>

          <Animated.View
            style={[
              styles.content,
              {
                opacity: fadeAnim,
                transform: [
                  {translateY: slideAnim},
                ],
              },
            ]}>

            {/* Hero */}

            <View style={styles.hero}>
              <View style={styles.heroDecoration} />

              <View style={styles.heroIcon}>
                <Icon
                  name="play"
                  size={29}
                  color={colors.white}
                />
              </View>

              <Text style={styles.heroEyebrow}>
                DIGITAL WELLBEING
              </Text>

              <Text style={styles.heroTitle}>
                Beyond screen time.
              </Text>

              <Text style={styles.heroDescription}>
                Explore an experimental approach to
                digital wellbeing. Video recognition
                is not available in this version.
              </Text>

              <View style={styles.heroPrivacy}>
                <Icon
                  name="lock"
                  size={16}
                  color="#CDE8D8"
                />

                <Text style={styles.heroPrivacyText}>
                  Private by design
                </Text>
              </View>
            </View>

            {/* Monitoring status */}

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                Monitoring status
              </Text>

              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusDot,
                    status.trackingAllowed
                      ? styles.statusConfigured
                      : styles.statusInactive,
                  ]}
                />

                <Text style={styles.statusText}>
                  {statusLabel}
                </Text>
              </View>

              <Text style={styles.description}>
                These settings authorize a metadata-only
                prototype. {status.eventProcessingEnabled
                  ? 'Processing is permitted only when privacy and device safeguards allow it.'
                  : 'Event processing is disabled in this build.'} Video detection and
                classification are not available.
              </Text>
            </View>

            {/* Privacy disclosure */}

            <View style={styles.card}>
              <View style={styles.row}>
                <View style={styles.smallIcon}>
                  <Icon name="lock" />
                </View>

                <Text style={styles.sectionTitle}>
                  Your privacy comes first
                </Text>
              </View>

              <Text style={styles.description}>
                With your permission, this prototype uses
                Android Accessibility events from selected
                apps to process application identifiers,
                scroll and window event types, and event
                times based on device uptime.
              </Text>

              <Text style={styles.description}>
                Accessibility is a sensitive Android permission.
                Events may occur on private screens too.
                This prototype does not inspect screen text,
                titles, captions, or accessibility nodes.
              </Text>

              {[
                'Prototype event processing stays on your device.',
                'Titles, captions, messages and passwords are not read by this processor.',
                'Temporary filter timestamps are held in memory only.',
                'Event metadata is not saved to a database or sent to a server.',
                'You can pause monitoring or revoke consent.',
              ].map(item => (
                <View
                  key={item}
                  style={styles.privacyPoint}>
                  <Icon name="check" size={17} />

                  <Text style={styles.privacyText}>
                    {item}
                  </Text>
                </View>
              ))}

              <View style={styles.notice}>
                <Text style={styles.noticeText}>
                  Scroll and window events do not identify videos
                  or distinguish private and public screens.
                  Future screen-content analysis requires a
                  separate disclosure and fresh consent.
                </Text>
              </View>
            </View>

            {/* Application selection */}

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Select applications
              </Text>

              <Text style={styles.description}>
                {selectedPackages.length} selected
              </Text>
            </View>

            {applications.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.itemTitle}>
                  No supported apps found
                </Text>

                <Text style={styles.description}>
                  Install a supported version of
                  YouTube, Facebook, Instagram
                  or TikTok and refresh this page.
                </Text>
              </View>
            ) : (
              applications.map(app => {
                const selected =
                  selectedPackages.includes(
                    app.packageName,
                  );

                return (
                  <Pressable
                    key={app.packageName}
                    accessibilityRole="checkbox"
                    accessibilityState={{
                      checked: selected,
                      disabled: busy,
                    }}
                    disabled={busy}
                    onPress={() =>
                      toggleApplication(
                        app.packageName,
                      )
                    }
                    style={[
                      styles.appCard,
                      selected &&
                        styles.appCardSelected,
                    ]}>

                    <PlatformIcon
                      platform={app.platform}
                    />

                    <View style={styles.flex}>
                      <Text style={styles.itemTitle}>
                        {app.appName}
                      </Text>

                      <Text
                        style={styles.description}>
                        {
                          PLATFORM_CONFIG[
                            app.platform
                          ].description
                        }
                      </Text>
                    </View>

                    <CheckBox checked={selected} />
                  </Pressable>
                );
              })
            )}

            {/* Consent */}

            {!status.hasConsent && (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: agreed,
                  disabled: busy,
                }}
                disabled={busy}
                style={styles.consentCard}
                onPress={() =>
                  setAgreed(previous => !previous)
                }>

                <CheckBox checked={agreed} />

                <Text style={styles.consentText}>
                  I understand the information above and agree
                  to on-device processing of interaction
                  metadata from my selected applications
                  for this experimental prototype.
                </Text>
              </Pressable>
            )}

            {/* Accessibility permission */}

            <View style={styles.card}>
              <View style={styles.row}>
                <View style={styles.smallIcon}>
                  <Icon name="shield" />
                </View>

                <View style={styles.flex}>
                  <Text style={styles.itemTitle}>
                    Accessibility access
                  </Text>

                  <Text style={styles.description}>
                    {status.accessibilityEnabled
                      ? 'Permission enabled'
                      : 'Permission not enabled'}
                  </Text>
                </View>
              </View>

              {!status.accessibilityEnabled && (
                <Pressable
                  style={styles.secondaryButton}
                  disabled={busy || (!status.hasConsent && !agreed)}
                  onPress={openAccessibilitySettings}>
                  <Text
                    style={styles.secondaryButtonText}>
                    Open Accessibility settings
                  </Text>
                </Pressable>
              )}
              {!status.accessibilityEnabled && !status.hasConsent && !agreed && (
                <Text style={styles.description}>
                  Review the disclosure and tick the consent checkbox before opening settings.
                </Text>
              )}
            </View>

            {/* Actions */}

            {status.trackingEnabled ? (
              <>
                {selectionChanged && (
                  <Pressable
                    style={[
                      styles.primaryButton,
                      busy && styles.disabled,
                    ]}
                    disabled={busy}
                    onPress={handleSaveSelection}>
                    <Text
                      style={styles.primaryButtonText}>
                      Save application selection
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  style={styles.secondaryButton}
                  disabled={busy}
                  onPress={handlePause}>
                  <Icon name="pause" size={20} />

                  <Text
                    style={styles.secondaryButtonText}>
                    Pause monitoring
                  </Text>
                </Pressable>
              </>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{
                  disabled: !canEnable,
                }}
                disabled={!canEnable}
                style={[
                  styles.primaryButton,
                  !canEnable && styles.disabled,
                ]}
                onPress={handleEnable}>

                {busy ? (
                  <ActivityIndicator
                    color={colors.white}
                  />
                ) : (
                  <Text
                    style={styles.primaryButtonText}>
                    {status.hasConsent
                      ? 'Resume monitoring'
                      : 'Enable metadata prototype'}
                  </Text>
                )}
              </Pressable>
            )}

            {status.hasConsent && (
              <Pressable
                disabled={busy}
                style={styles.revokeButton}
                onPress={handleRevoke}>
                <Text style={styles.revokeText}>
                  Revoke content consent
                </Text>
              </Pressable>
            )}

            {!status.hasConsent && (
              <Pressable
                disabled={busy}
                style={styles.revokeButton}
                onPress={() => navigation.goBack()}>
                <Text style={styles.laterText}>
                  Maybe later
                </Text>
              </Pressable>
            )}

            <View style={styles.footer}>
              <Icon name="shield" size={16} />

              <Text style={styles.footerText}>
                Your device. Your data. Your choice.
              </Text>
            </View>

          </Animated.View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 12,
  },

  headerButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  headerContent: {
    flex: 1,
  },

  headerTitle: {
    color: colors.textPrimary,
    fontSize: typography.fontSize.lg,
    fontWeight: '700',
  },

  headerSubtitle: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
  },

  scrollContent: {
    paddingHorizontal: 18,
    paddingBottom: 28,
  },

  content: {
    gap: 14,
  },

  hero: {
    backgroundColor: colors.primaryDark,
    borderRadius: 26,
    padding: 24,
    overflow: 'hidden',
    ...shadows.medium,
  },

  heroDecoration: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: '#FFFFFF0D',
    right: -75,
    top: -65,
  },

  heroIcon: {
    width: 58,
    height: 58,
    borderRadius: 19,
    backgroundColor: '#FFFFFF20',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },

  heroEyebrow: {
    fontSize: 10,
    letterSpacing: 1.6,
    fontWeight: '700',
    color: '#B8DFCA',
  },

  heroTitle: {
    marginTop: 8,
    fontSize: 30,
    lineHeight: 37,
    color: colors.white,
    fontWeight: '700',
  },

  heroDescription: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 22,
    color: '#D5E9DB',
  },

  heroPrivacy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 20,
  },

  heroPrivacyText: {
    color: '#CDE8D8',
    fontSize: 12,
    fontWeight: '500',
  },

  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 18,
    gap: 10,
    ...shadows.small,
  },

  sectionTitle: {
    fontSize: typography.fontSize.md,
    fontWeight: '700',
    color: colors.textPrimary,
    flexShrink: 1,
  },

  description: {
    fontSize: typography.fontSize.sm,
    lineHeight: 21,
    color: colors.textSecondary,
  },

  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },

  statusConfigured: {
    backgroundColor: colors.success,
  },

  statusInactive: {
    backgroundColor: colors.warning,
  },

  statusText: {
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: '600',
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  flex: {
    flex: 1,
  },

  smallIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  itemTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  privacyPoint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 3,
  },

  privacyText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 20,
    color: colors.textSecondary,
  },

  notice: {
    backgroundColor: '#FFF8E8',
    padding: 12,
    borderRadius: 12,
    marginTop: 5,
  },

  noticeText: {
    color: '#80621D',
    fontSize: 12,
    lineHeight: 19,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },

  appCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 17,
    padding: 15,
    gap: 12,
  },

  appCardSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },

  platformIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },

  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  checkboxSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  consentCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    backgroundColor: colors.primaryLight,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },

  consentText: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 21,
  },

  primaryButton: {
    minHeight: 54,
    borderRadius: 17,
    padding: 15,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },

  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.white,
    textAlign: 'center',
  },

  secondaryButton: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },

  secondaryButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },

  disabled: {
    opacity: 0.45,
  },

  revokeButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },

  revokeText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: '600',
  },

  laterText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },

  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
  },

  footerText: {
    color: colors.textMuted,
    fontSize: 11,
  },

  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 15,
  },
});

export default ContentConsentScreen;
