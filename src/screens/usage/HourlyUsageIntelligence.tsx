
import React, {useMemo, useState} from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type {
  SessionAnalytics,
} from '../../services/usage/sessionAnalyticsService';

import {
  calculateHourlyUsageAnalytics,
  formatHourlyDuration,
} from '../../services/usage/hourlyAnalyticsService';

import colors from '../../theme/colors';

type Props = {
  analytics: SessionAnalytics;
};

const green = '#145C3C';
const lightGreen = '#80B99A';
const nightGreen = '#52796F';

export default function HourlyUsageIntelligence({
  analytics,
}: Props) {
  const data = useMemo(
    () => calculateHourlyUsageAnalytics(analytics),
    [analytics],
  );

  const periodKey = `${data.startDate}:${data.endDate}`;

  const [selection, setSelection] = useState<{
    key: string;
    hour: number;
  } | null>(null);

  const selectedHour =
    selection?.key === periodKey
      ? selection.hour
      : data.peakHour?.hour ?? 0;

  const selected = data.hours[selectedHour];

  const nightDuration = data.hours
    .filter(item => item.isNightTime)
    .reduce(
      (total, item) => total + item.durationMs,
      0,
    );

  const nightPercentage =
    data.totalDurationMs > 0
      ? (nightDuration / data.totalDurationMs) * 100
      : 0;

  const afterMidnightDuration = data.hours
    .filter(item => item.hour < 6)
    .reduce(
      (total, item) => total + item.durationMs,
      0,
    );

  const timeGroups = [
    {
      label: 'Morning',
      range: '6 AM – 12 PM',
      start: 6,
      end: 12,
      color: '#9BCDB0',
    },
    {
      label: 'Afternoon',
      range: '12 PM – 6 PM',
      start: 12,
      end: 18,
      color: '#56A67A',
    },
    {
      label: 'Evening',
      range: '6 PM – 10 PM',
      start: 18,
      end: 22,
      color: '#176B43',
    },
    {
      label: 'Night',
      range: '10 PM – 6 AM',
      start: 22,
      end: 6,
      color: nightGreen,
    },
  ].map(group => {
    const durationMs = data.hours
      .filter(item =>
        group.start < group.end
          ? item.hour >= group.start &&
            item.hour < group.end
          : item.hour >= group.start ||
            item.hour < group.end,
      )
      .reduce(
        (total, item) => total + item.durationMs,
        0,
      );

    return {
      ...group,
      durationMs,
      percentage:
        data.totalDurationMs > 0
          ? durationMs / data.totalDurationMs * 100
          : 0,
    };
  });

  const busiestPeriod = timeGroups.reduce(
    (best, current) =>
      current.durationMs > best.durationMs
        ? current
        : best,
    timeGroups[0],
  );

  return (
    <View style={s.container}>
      <Text style={s.eyebrow}>
        DAILY ACTIVITY PATTERNS
      </Text>

      <Text style={s.title}>
        When do you use this app?
      </Text>

      <Text style={s.muted}>
        Discover which times of the day account
        for most of your recorded app usage.
      </Text>

      {!data.hasRecordedUsage ? (
        <View style={s.note}>
          <Text style={s.heading}>
            No recorded activity yet
          </Text>

          <Text style={s.muted}>
            Hourly patterns will appear when
            completed visits are available.
            Missing records do not necessarily
            mean there was no usage.
          </Text>
        </View>
      ) : (
        <>
          <View style={s.metrics}>
            <View style={s.metric}>
              <Text style={s.muted}>
                Busiest hour
              </Text>

              <Text style={s.value}>
                {data.peakHour?.label ?? '—'}
              </Text>

              <Text style={s.muted}>
                {data.peakHours.length > 1
                  ? `${data.peakHours.length} hours tied`
                  : data.peakHour?.rangeLabel}
              </Text>

              <Text style={s.detail}>
                {formatHourlyDuration(
                  data.peakHour?.durationMs ?? 0,
                )}
              </Text>
            </View>

            <View style={s.metric}>
              <Text style={s.muted}>
                Active hourly periods
              </Text>

              <Text style={s.value}>
                {data.activeHours} / 24
              </Text>

              <Text style={s.muted}>
                Hour categories with recorded use
              </Text>
            </View>
          </View>

          <Text style={s.heading}>
            Activity by hour
          </Text>

          <Text style={s.muted}>
            {data.isSingleDay
              ? 'Recorded usage during each hour.'
              : 'Usage at the same hour is combined across all selected dates.'}
          </Text>

          <View style={s.chart}>
            {data.hours.map(item => {
              const isSelected =
                item.hour === selectedHour;

              return (
                <Pressable
                  key={item.hour}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: isSelected,
                  }}
                  accessibilityLabel={
                    `${item.rangeLabel}, ` +
                    formatHourlyDuration(
                      item.durationMs,
                    )
                  }
                  onPress={() =>
                    setSelection({
                      key: periodKey,
                      hour: item.hour,
                    })
                  }
                  style={[
                    s.barSlot,
                    isSelected && s.selectedSlot,
                  ]}>
                  <View
                    style={[
                      s.bar,
                      {
                        height:
                          item.durationMs > 0
                            ? Math.max(
                                3,
                                item.intensity * 120,
                              )
                            : 3,

                        backgroundColor: isSelected
                          ? green
                          : item.durationMs === 0
                            ? '#DCE4DF'
                            : item.isNightTime
                              ? nightGreen
                              : lightGreen,
                      },
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>

          <View style={s.axis}>
            {[
              '12 AM',
              '6 AM',
              '12 PM',
              '6 PM',
              '12 AM',
            ].map((label, index) => (
              <Text
                key={index}
                style={s.axisLabel}>
                {label}
              </Text>
            ))}
          </View>

          <View style={s.legendRow}>
            <View style={s.legendItem}>
              <View
                style={[
                  s.swatch,
                  {backgroundColor: lightGreen},
                ]}
              />
              <Text style={s.muted}>Daytime</Text>
            </View>

            <View style={s.legendItem}>
              <View
                style={[
                  s.swatch,
                  {backgroundColor: nightGreen},
                ]}
              />
              <Text style={s.muted}>Night-time</Text>
            </View>
          </View>

          <View style={s.selectedCard}>
            <Text style={s.muted}>
              SELECTED HOUR
            </Text>

            <Text style={s.heading}>
              {selected.rangeLabel}
            </Text>

            <Text style={s.largeValue}>
              {formatHourlyDuration(
                selected.durationMs,
              )}
            </Text>

            <View style={s.divider} />

            <View style={s.between}>
              <Text style={s.muted}>
                Visits during this hour
              </Text>

              <Text style={s.heading}>
                {selected.sessionCount}
              </Text>
            </View>

            <View style={s.between}>
              <Text style={s.muted}>
                Share of recorded usage
              </Text>

              <Text style={s.heading}>
                {selected.percentage.toFixed(1)}%
              </Text>
            </View>

            {selected.durationMs === 0 && (
              <Text style={s.muted}>
                No usage was recorded during
                this hourly period.
              </Text>
            )}
          </View>

          <Text style={s.muted}>
            Tap any bar to explore that hour.
            A visit spanning multiple hours may
            appear in more than one hourly count.
          </Text>

          <View style={s.divider} />

          <Text style={s.heading}>
            Your daily routine
          </Text>

          <Text style={s.muted}>
            See how your recorded app usage
            is distributed throughout the day.
          </Text>

          {timeGroups.map(group => (
            <View
              key={group.label}
              style={s.group}>
              <View style={s.between}>
                <View style={s.groupLabel}>
                  <Text style={s.heading}>
                    {group.label}
                  </Text>

                  <Text style={s.muted}>
                    {group.range}
                  </Text>
                </View>

                <View style={s.right}>
                  <Text style={s.heading}>
                    {formatHourlyDuration(
                      group.durationMs,
                    )}
                  </Text>

                  <Text style={s.muted}>
                    {group.percentage.toFixed(1)}%
                  </Text>
                </View>
              </View>

              <View style={s.track}>
                <View
                  style={[
                    s.fill,
                    {
                      width:
                        `${group.percentage}%` as `${number}%`,
                      backgroundColor: group.color,
                    },
                  ]}
                />
              </View>
            </View>
          ))}

          <View style={s.note}>
            <Text style={s.heading}>
              Your most active time of day
            </Text>

            <Text style={s.muted}>
              {busiestPeriod.percentage.toFixed(1)}%
              {' of your recorded usage was during '}
              {busiestPeriod.label.toLowerCase()}
              {' hours ('}
              {busiestPeriod.range}
              {').'}
            </Text>
          </View>

          <View style={s.nightCard}>
            <Text style={s.nightEyebrow}>
              NIGHT-TIME ACTIVITY
            </Text>

            <Text style={s.nightTitle}>
              How much do you use this app at night?
            </Text>

            <Text style={s.nightValue}>
              {formatHourlyDuration(nightDuration)}
            </Text>

            <Text style={s.nightMuted}>
              Recorded between 10 PM and 6 AM
            </Text>

            <View style={s.nightTrack}>
              <View
                style={[
                  s.nightFill,
                  {
                    width:
                      `${nightPercentage}%` as `${number}%`,
                  },
                ]}
              />
            </View>

            <Text style={s.nightText}>
              {nightPercentage.toFixed(1)}% of your
              total recorded usage
            </Text>

            <View style={s.nightDivider} />

            <Text style={s.nightMuted}>
              AFTER MIDNIGHT
            </Text>

            <Text style={s.nightSecondaryValue}>
              {formatHourlyDuration(
                afterMidnightDuration,
              )}
            </Text>

            <Text style={s.nightMuted}>
              Between 12 AM and 6 AM
            </Text>

            <View style={s.nightDivider} />

            <Text style={s.nightText}>
              {nightDuration > 0
                ? 'If this usage overlaps with your intended sleep time, consider setting a personal bedtime routine.'
                : 'No night-time usage was recorded for this period. Records may still be incomplete.'}
            </Text>
          </View>

          <Text style={s.heading}>
            Understand your routine
          </Text>

          <View style={s.note}>
            <Text style={s.heading}>
              When you use your phone matters
            </Text>

            <Text style={s.muted}>
              {data.insight}
            </Text>
          </View>

          <Text style={s.muted}>
            Based on completed recorded visits
            in the device's local time. Today
            may be incomplete. Night-time usage
            does not measure sleep quality.
          </Text>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    gap: 14,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 8,
  },

  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.3,
    color: green,
  },

  title: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  heading: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  muted: {
    fontSize: 12,
    lineHeight: 19,
    color: colors.textSecondary,
  },

  metrics: {
    flexDirection: 'row',
    gap: 10,
  },

  metric: {
    flex: 1,
    backgroundColor: '#F1F7F3',
    borderRadius: 16,
    padding: 13,
    gap: 6,
  },

  value: {
    fontSize: 23,
    fontWeight: '700',
    color: green,
  },

  detail: {
    fontSize: 13,
    fontWeight: '600',
    color: green,
  },

  chart: {
    height: 140,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  barSlot: {
    flex: 1,
    height: 140,
    justifyContent: 'flex-end',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },

  selectedSlot: {
    backgroundColor: '#EAF4ED',
  },

  bar: {
    width: '100%',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },

  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  axisLabel: {
    fontSize: 9,
    color: colors.textSecondary,
  },

  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },

  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  swatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },

  selectedCard: {
    backgroundColor: '#F1F7F3',
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },

  largeValue: {
    fontSize: 28,
    fontWeight: '700',
    color: green,
  },

  between: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
  },

  group: {
    gap: 9,
    paddingVertical: 4,
  },

  groupLabel: {
    flex: 1,
    gap: 3,
  },

  right: {
    alignItems: 'flex-end',
    gap: 3,
  },

  track: {
    height: 8,
    backgroundColor: '#E4ECE6',
    borderRadius: 5,
    overflow: 'hidden',
  },

  fill: {
    height: 8,
    borderRadius: 5,
  },

  note: {
    backgroundColor: '#F1F7F3',
    padding: 14,
    borderRadius: 14,
    gap: 7,
  },

  nightCard: {
    backgroundColor: '#173E35',
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },

  nightEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: '#A9D5C0',
  },

  nightTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    lineHeight: 26,
  },

  nightValue: {
    fontSize: 32,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  nightSecondaryValue: {
    fontSize: 23,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  nightMuted: {
    fontSize: 12,
    lineHeight: 19,
    color: '#BBD9CA',
  },

  nightText: {
    fontSize: 13,
    lineHeight: 21,
    color: '#E4F2EA',
  },

  nightTrack: {
    height: 8,
    backgroundColor: '#FFFFFF25',
    borderRadius: 5,
    overflow: 'hidden',
  },

  nightFill: {
    height: 8,
    borderRadius: 5,
    backgroundColor: '#9BCDB0',
  },

  nightDivider: {
    height: 1,
    backgroundColor: '#FFFFFF25',
  },
});
