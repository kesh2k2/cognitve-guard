
import React, {useState} from 'react';

import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack';

import {
  Svg,
  Path,
  Circle,
} from 'react-native-svg';

import type {
  RootStackParamList,
} from '../../navigation/types';

import SessionIntelligence from './SessionIntelligence';

import colors from '../../theme/colors';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'SessionAnalytics'
>;

const green = '#145C3C';

function SessionAnalyticsScreen({
  route,
  navigation,
}: Props) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const insets = useSafeAreaInsets();

  const {
    packageName,
    appName,
    appIcon,
    startDate,
    endDate,
    period,
  } = route.params;

  const [iconFailed, setIconFailed] =
    useState(false);

  const [refreshKey, setRefreshKey] =
    useState(0);

  const [refreshing, setRefreshing] =
    useState(false);

  const periodLabel =
    period === 'today'
      ? 'Today'
      : period === 'week'
        ? 'Week'
        : 'Month';

  const handleRefresh = () => {
    setRefreshing(true);
    setRefreshKey(value => value + 1);
  };

  const handleRefreshComplete =
    React.useCallback(() => {
      setRefreshing(false);
    }, []);

  const openTimeline = () => {
    navigation.navigate(
      'SessionTimeline',
      {
        packageName,
        appName,
        appIcon,
        startDate,
        endDate,
        period,
      },
    );
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}>

      {/* Fixed navigation header */}

      <View style={styles.header}>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => navigation.goBack()}
          style={({pressed}) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}>

          <View style={styles.backArrow} />

        </Pressable>

        <View style={styles.headerContent}>

          <Text style={styles.headerTitle}>
            App Visits
          </Text>

          <Text style={styles.headerSubtitle}>
            Understand your app visits
          </Text>

        </View>

      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={ui.paint(green, 'accent')}
            colors={[ui.paint(green, 'accent')]}
          />
        }>

        {/* Application information */}

        <View style={styles.profileCard}>

          <View style={styles.profileRow}>

            {appIcon && !iconFailed ? (
              <Image
                source={{uri: appIcon}}
                style={styles.appIcon}
                onError={() => setIconFailed(true)}
              />
            ) : (
              <View style={styles.fallbackIcon}>

                <Text style={styles.fallbackText}>
                  {appName.charAt(0).toUpperCase()}
                </Text>

              </View>
            )}

            <View style={styles.profileContent}>

              <Text
                style={styles.appName}
                numberOfLines={2}>
                {appName}
              </Text>

              <Text
                style={styles.packageName}
                numberOfLines={1}>
                {packageName}
              </Text>

            </View>

            <View style={styles.periodBadge}>

              <Text style={styles.periodText}>
                {periodLabel}
              </Text>

            </View>

          </View>

          <View style={styles.divider} />

          <Text style={styles.dateLabel}>
            Selected period
          </Text>

          <Text style={styles.dateValue}>
            {startDate === endDate
              ? startDate
              : `${startDate} — ${endDate}`}
          </Text>

        </View>

        {/* Screen introduction */}

        <View style={styles.introduction}>

          <Text style={styles.eyebrow}>
            UNDERSTAND YOUR BEHAVIOUR
          </Text>

          <Text style={styles.introTitle}>
            Every visit tells a story.
          </Text>

          <Text style={styles.description}>
            Explore how frequently you open this app,
            how long you stay, and how your recorded
            visits are distributed over time.
          </Text>

        </View>

        {/* Activity timeline navigation */}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open activity timeline"
          accessibilityHint="Explore daily visits and intervals"
          onPress={openTimeline}
          style={({pressed}) => [
            styles.timelineCard,
            pressed && styles.pressed,
          ]}>

          <View style={styles.timelineMainRow}>

            <View style={styles.timelineIcon}>

              <Svg
                width={26}
                height={26}
                viewBox="0 0 24 24">

                <Path
                  d="M5 5v14"
                  stroke={ui.paint("#B8DFCA", 'graphic')}
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  fill="none"
                />

                {[5, 12, 19].map(y => (
                  <Circle
                    key={y}
                    cx={5}
                    cy={y}
                    r={2}
                    fill={ui.paint("#B8DFCA", 'graphic')}
                  />
                ))}

                <Path
                  d="M10 5h10M10 12h7M10 19h10"
                  stroke={ui.paint("#B8DFCA", 'graphic')}
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  fill="none"
                />

              </Svg>

            </View>

            <View style={styles.timelineContent}>

              <Text style={styles.timelineTitle}>
                Activity Timeline
              </Text>

              <Text style={styles.timelineDescription}>
                Explore your daily visits,
                intervals and rapid returns.
              </Text>

            </View>

            <Svg
              width={18}
              height={18}
              viewBox="0 0 24 24">

              <Path
                d="M9 18l6-6-6-6"
                stroke={ui.paint("#B8DFCA", 'graphic')}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />

            </Svg>

          </View>

          <View style={styles.timelineDivider} />

          <View style={styles.timelineFooter}>

            <Svg
              width={14}
              height={14}
              viewBox="0 0 24 24">

              <Circle
                cx={12}
                cy={12}
                r={9}
                stroke={ui.paint("#B8DFCA", 'graphic')}
                strokeWidth={1.7}
                fill="none"
              />

              <Path
                d="M12 7v5l3 2"
                stroke={ui.paint("#B8DFCA", 'graphic')}
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />

            </Svg>

            <Text style={styles.timelineFooterText}>
              Explore your daily activity
            </Text>

          </View>

        </Pressable>

        {/* Existing session analytics */}

        <SessionIntelligence
          packageName={packageName}
          startDate={startDate}
          endDate={endDate}
          refreshKey={refreshKey}
          onRefreshComplete={handleRefreshComplete}
        />

        {/* Privacy information */}

        <View style={styles.privacyCard}>

          <View style={styles.privacyIndicator} />

          <View style={styles.privacyContent}>

            <Text style={styles.privacyTitle}>
              Private by design
            </Text>

            <Text style={styles.description}>
              Your session analytics are calculated
              locally on your device. These analytics
              do not require an external server.
            </Text>

          </View>

        </View>

        <Text style={styles.footer}>
          Understand your habits. Take control of your time.
        </Text>

      </ScrollView>

    </View>
  );
}

const stylesBase = StyleSheet.create({

  root: {
    flex: 1,
    backgroundColor: colors.background,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 14,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  backButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  pressed: {
    opacity: 0.65,
  },

  backArrow: {
    width: 12,
    height: 12,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderColor: green,
    transform: [{rotate: '45deg'}],
    marginLeft: 4,
  },

  headerContent: {
    flex: 1,
    gap: 3,
  },

  headerTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  headerSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
  },

  content: {
    padding: 20,
    paddingBottom: 30,
    gap: 16,
  },

  profileCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },

  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  appIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
  },

  fallbackIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: green,
    alignItems: 'center',
    justifyContent: 'center',
  },

  fallbackText: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  profileContent: {
    flex: 1,
    gap: 4,
  },

  appName: {
    fontSize: 19,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  packageName: {
    fontSize: 11,
    color: colors.textSecondary,
  },

  periodBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#E4F0E8',
    borderRadius: 10,
  },

  periodText: {
    fontSize: 11,
    fontWeight: '700',
    color: green,
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
  },

  dateLabel: {
    fontSize: 11,
    color: colors.textSecondary,
  },

  dateValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  introduction: {
    gap: 9,
    paddingVertical: 8,
  },

  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: green,
  },

  introTitle: {
    fontSize: 25,
    fontWeight: '700',
    lineHeight: 32,
    color: colors.textPrimary,
  },

  description: {
    fontSize: 13,
    lineHeight: 21,
    color: colors.textSecondary,
  },

  timelineCard: {
    backgroundColor: '#173E35',
    borderRadius: 20,
    padding: 18,
    gap: 14,
  },

  timelineMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },

  timelineIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#31574D',
    alignItems: 'center',
    justifyContent: 'center',
  },

  timelineContent: {
    flex: 1,
    gap: 6,
  },

  timelineTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  timelineDescription: {
    fontSize: 12,
    lineHeight: 18,
    color: '#B8DFCA',
  },

  timelineDivider: {
    height: 1,
    backgroundColor: '#31574D',
  },

  timelineFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },

  timelineFooterText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#B8DFCA',
  },

  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#EAF4ED',
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },

  privacyIndicator: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: green,
    marginTop: 5,
  },

  privacyContent: {
    flex: 1,
    gap: 5,
  },

  privacyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: green,
  },

  footer: {
    textAlign: 'center',
    fontSize: 11,
    lineHeight: 18,
    color: colors.textMuted,
    paddingVertical: 10,
  },

});

export default SessionAnalyticsScreen;
