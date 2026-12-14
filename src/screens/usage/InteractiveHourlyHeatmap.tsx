
import React, {
  useMemo,
  useState,
} from 'react';

import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type {
  SessionAnalytics,
} from '../../services/usage/sessionAnalyticsService';

import {
  calculateHourlyHeatmap,
  formatHeatmapHour,
  formatHeatmapHourRange,
} from '../../services/usage/hourlyHeatmapService';

import {
  formatHourlyDuration,
} from '../../services/usage/hourlyAnalyticsService';

import colors from '../../theme/colors';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';
import {mix} from '../../theme/appearance';

type Props = {
  analytics: SessionAnalytics;
};

type CellSelection = {
  periodKey: string;
  date: string;
  hour: number;
};

const GREEN = '#145C3C';

const CELL_WIDTH = 30;
const CELL_HEIGHT = 30;
const CELL_GAP = 4;
const ROW_HEIGHT = 38;

const HEATMAP_COLORS = [
  '#E8EEEA',
  '#C9E4D2',
  '#91C6A5',
  '#4E9C71',
  '#145C3C',
];

function intensityIndex(intensity: number): number {
  const normalized = Math.max(
    0,
    Math.min(1, intensity),
  );

  return Math.ceil(normalized * 4);
}

function formatDisplayDate(
  date: string,
): string {
  return new Date(
    `${date}T00:00:00`,
  ).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function InteractiveHourlyHeatmap({
  analytics,
}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const end = ui.palette === 'pastel' ? ui.category('blue').ink : ui.chartSeries;
  const heat = HEATMAP_COLORS.map((_, index) =>
    index === 0 ? ui.secondarySurface : mix(ui.surface, end, index / 4 * 0.92));
  const data = useMemo(
    () => calculateHourlyHeatmap(analytics),
    [analytics],
  );

  const periodKey =
    `${data.startDate}:${data.endDate}`;

  const [selection, setSelection] =
    useState<CellSelection | null>(null);

  const selectedDay =
    selection?.periodKey === periodKey
      ? data.days.find(
          day => day.date === selection.date,
        )
      : undefined;

  const selectedCell =
    selectedDay && selection
      ? selectedDay.hours[selection.hour]
      : data.peakCell ??
        data.days[0]?.hours[0] ??
        null;

  const selectedDate = data.days.find(
    day => day.date === selectedCell?.date,
  );

  return (
    <View style={s.container}>
      <Text style={s.eyebrow}>
        HOURLY USAGE HEATMAP
      </Text>

      <Text style={s.title}>
        Discover your activity patterns
      </Text>

      <Text style={s.muted}>
        Explore your recorded app usage by
        calendar date and hour.
      </Text>

      <View style={s.metrics}>
        <View style={s.metric}>
          <Text style={s.muted}>
            Peak hourly usage
          </Text>

          <Text style={s.metricValue}>
            {data.hasRecordedUsage
              ? formatHourlyDuration(
                  data.maxCellDurationMs,
                )
              : '—'}
          </Text>

          <Text style={s.small}>
            Highest recorded hourly cell
          </Text>
        </View>

        <View style={s.metric}>
          <Text style={s.muted}>
            Active hourly cells
          </Text>

          <Text style={s.metricValue}>
            {data.activeCells} / {data.totalCells}
          </Text>

          <Text style={s.small}>
            Across {data.periodDays}{' '}
            {data.periodDays === 1
              ? 'day'
              : 'days'}
          </Text>
        </View>
      </View>

      {!data.hasRecordedUsage && (
        <View style={s.note}>
          <Text style={s.heading}>
            No recorded activity yet
          </Text>

          <Text style={s.muted}>
            Hourly activity will appear as
            completed usage sessions become
            available.
          </Text>
        </View>
      )}

      <View style={s.between}>
        <Text style={s.heading}>
          Activity by date and hour
        </Text>

        <Text style={s.small}>
          Swipe horizontally
        </Text>
      </View>

      <View style={s.heatmapContainer}>

        {/* Fixed date labels */}

        <View style={s.dateColumn}>
          <View style={s.axisHeader}>
            <Text style={s.small}>
              DATE
            </Text>
          </View>

          {data.days.map(day => (
            <View
              key={day.date}
              style={s.dateRow}>

              <Text style={s.dayLabel}>
                {day.dayLabel}
                {day.isToday ? ' *' : ''}
              </Text>

              <Text style={s.small}>
                {day.dateLabel}
              </Text>

            </View>
          ))}
        </View>

        {/* Scrollable hourly cells */}

        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          style={s.hourScroll}
          contentContainerStyle={
            s.hourContent
          }>

          <View>
            <View style={s.hourAxis}>
              {Array.from(
                {length: 24},
                (_, hour) => (
                  <View
                    key={hour}
                    style={s.hourLabel}>

                    <Text style={s.axisText}>
                      {hour % 3 === 0
                        ? formatHeatmapHour(hour)
                        : ''}
                    </Text>

                  </View>
                ),
              )}
            </View>

            {data.days.map(day => (
              <View
                key={day.date}
                style={s.heatmapRow}>

                {day.hours.map(cell => {
                  const isSelected =
                    selectedCell?.date ===
                      cell.date &&
                    selectedCell?.hour ===
                      cell.hour;

                  return (
                    <Pressable
                      key={cell.hour}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: isSelected,
                      }}
                      accessibilityLabel={
                        `${formatDisplayDate(
                          cell.date,
                        )}, ` +
                        `${formatHeatmapHourRange(
                          cell.hour,
                        )}, ` +
                        formatHourlyDuration(
                          cell.durationMs,
                        )
                      }
                      onPress={() =>
                        setSelection({
                          periodKey,
                          date: cell.date,
                          hour: cell.hour,
                        })
                      }
                      style={({pressed}) => [
                        s.cell,
                        {
                          backgroundColor:
                            heat[intensityIndex(cell.intensity)],
                          opacity: pressed
                            ? 0.65
                            : 1,
                        },
                        isSelected &&
                          s.selectedCell,
                      ]}
                    />
                  );
                })}

              </View>
            ))}
          </View>

        </ScrollView>
      </View>

      {/* Colour legend */}

      <View style={s.legend}>
        <Text style={s.small}>
          No record
        </Text>

        {heat.map(color => (
          <View
            key={color}
            style={[
              s.legendCell,
              {
                backgroundColor: color,
              },
            ]}
          />
        ))}

        <Text style={s.small}>
          Higher usage
        </Text>
      </View>

      <Text style={s.small}>
        Colours represent relative recorded
        usage within the selected date range.
        Stronger colours indicate longer usage.
        * Today may be incomplete.
      </Text>

      {/* Selected hourly period */}

      {selectedCell && (
        <View style={s.selectedCard}>
          <Text style={s.eyebrow}>
            SELECTED HOURLY PERIOD
          </Text>

          <Text style={s.selectedDate}>
            {formatDisplayDate(
              selectedCell.date,
            )}
          </Text>

          <Text style={s.muted}>
            {formatHeatmapHourRange(
              selectedCell.hour,
            )}
          </Text>

          <Text style={s.largeValue}>
            {formatHourlyDuration(
              selectedCell.durationMs,
            )}
          </Text>

          <Text style={s.muted}>
            Recorded usage during this hour
          </Text>

          <View style={s.divider} />

          <View style={s.between}>
            <Text style={s.muted}>
              Recorded visits
            </Text>

            <Text style={s.heading}>
              {selectedCell.sessionCount}
            </Text>
          </View>

          <View style={s.between}>
            <Text style={s.muted}>
              Share of period usage
            </Text>

            <Text style={s.heading}>
              {selectedCell.percentage.toFixed(1)}%
            </Text>
          </View>

          <View style={s.between}>
            <Text style={s.muted}>
              Total recorded usage that day
            </Text>

            <Text style={s.heading}>
              {formatHourlyDuration(
                selectedDate?.totalDurationMs ??
                  0,
              )}
            </Text>
          </View>

          {selectedCell.isNightTime && (
            <View style={s.nightBadge}>
              <Text style={s.nightText}>
                Night-time period
              </Text>
            </View>
          )}

          {selectedCell.durationMs === 0 && (
            <Text style={s.muted}>
              No usage was recorded for this
              hourly period. This does not
              necessarily mean there was no
              activity.
            </Text>
          )}
        </View>
      )}

      {/* Usage awareness insight */}

      <View style={s.note}>
        <Text style={s.heading}>
          Understand your activity patterns
        </Text>

        <Text style={s.muted}>
          {data.insight}
        </Text>
      </View>

      <Text style={s.small}>
        Based on completed recorded visits
        in your device's local time. A visit
        spanning multiple hours may appear
        in more than one hourly cell.
        Analytics are calculated locally
        on your device.
      </Text>

    </View>
  );
}

const sBase = StyleSheet.create({
  container: {
    gap: 14,
    paddingTop: 18,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },

  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.3,
    color: GREEN,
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

  small: {
    fontSize: 10,
    lineHeight: 16,
    color: colors.textSecondary,
  },

  metrics: {
    flexDirection: 'row',
    gap: 10,
  },

  metric: {
    flex: 1,
    padding: 13,
    gap: 6,
    borderRadius: 16,
    backgroundColor: '#F1F7F3',
  },

  metricValue: {
    fontSize: 21,
    fontWeight: '700',
    color: GREEN,
  },

  between: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },

  heatmapContainer: {
    flexDirection: 'row',
    padding: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    overflow: 'hidden',
  },

  dateColumn: {
    width: 60,
    paddingRight: 8,
  },

  axisHeader: {
    height: 30,
    justifyContent: 'center',
  },

  dateRow: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
  },

  dayLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  hourScroll: {
    flex: 1,
  },

  hourContent: {
    paddingBottom: 8,
    paddingRight: 4,
  },

  hourAxis: {
    height: 30,
    flexDirection: 'row',
    gap: CELL_GAP,
    alignItems: 'center',
  },

  hourLabel: {
    width: CELL_WIDTH,
    alignItems: 'center',
  },

  axisText: {
    fontSize: 9,
    fontWeight: '600',
    color: colors.textSecondary,
  },

  heatmapRow: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: CELL_GAP,
  },

  cell: {
    width: CELL_WIDTH,
    height: CELL_HEIGHT,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: 'transparent',
  },

  selectedCell: {
    borderColor: '#173E35',
  },

  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },

  legendCell: {
    width: 15,
    height: 15,
    borderRadius: 3,
  },

  selectedCard: {
    padding: 16,
    gap: 10,
    borderRadius: 18,
    backgroundColor: '#F1F7F3',
  },

  selectedDate: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  largeValue: {
    fontSize: 30,
    fontWeight: '700',
    color: GREEN,
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
  },

  nightBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#DCEBE5',
  },

  nightText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#173E35',
  },

  note: {
    backgroundColor: '#F1F7F3',
    padding: 14,
    borderRadius: 14,
    gap: 7,
  },
});
