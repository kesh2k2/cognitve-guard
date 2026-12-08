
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

import type {
  RootStackParamList,
} from '../../navigation/types';

import SessionIntelligence from './SessionIntelligence';

import colors from '../../theme/colors';

type Props = NativeStackScreenProps<
  RootStackParamList,
  'SessionAnalytics'
>;

const green = '#145C3C';

function SessionAnalyticsScreen({
  route,
  navigation,
}: Props) {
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

  const handleRefreshComplete = React.useCallback(() => {
    setRefreshing(false);
  }, []);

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
            Session Intelligence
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
            tintColor={green}
            colors={[green]}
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

const styles = StyleSheet.create({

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
