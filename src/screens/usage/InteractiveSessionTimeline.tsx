
import React, {
  useState,
} from 'react';

import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  Svg,
  Rect,
  Line,
} from 'react-native-svg';

import type {
  TimelineDay,
  TimelineSession,
  TimelineVisitType,
} from '../../services/usage/sessionTimelineService';

import {
  formatTimelineTime,
  getTimelineVisitLabel,
  TIMELINE_CONFIG,
} from '../../services/usage/sessionTimelineService';

import {
  formatHourlyDuration,
} from '../../services/usage/hourlyAnalyticsService';

import colors from '../../theme/colors';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';

type Props = {
  day: TimelineDay;
};

type Selection = {
  date: string;
  sessionId: string;
};

const GREEN = '#145C3C';
const DARK_GREEN = '#173E35';
const LIGHT_GREEN = '#B8DFCA';

const INITIAL_VISIBLE_SESSIONS = 15;
const LOAD_MORE_COUNT = 15;

const VISIT_COLORS: Record<
  TimelineVisitType,
  string
> = {
  brief: '#B8DFCA',
  regular: '#80B99A',
  extended: '#4E9C71',
  long: '#145C3C',
};

function formatDuration(
  duration: number | null,
): string {
  if (duration === null) {
    return '—';
  }

  return formatHourlyDuration(duration);
}

function formatDate(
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

function formatSessionEnd(
  session: TimelineSession,
): string {
  const time = formatTimelineTime(
    session.endTimestamp,
  );

  const end = new Date(
    session.endTimestamp,
  );

  const start = new Date(
    session.startTimestamp,
  );

  if (
    end.getFullYear() !== start.getFullYear() ||
    end.getMonth() !== start.getMonth() ||
    end.getDate() !== start.getDate()
  ) {
    return `${time} (next day)`;
  }

  return time;
}

export default function InteractiveSessionTimeline({
  day,
}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const [selection, setSelection] =
    useState<Selection | null>(null);

  const [pagination, setPagination] =
    useState({
      date: day.date,
      limit: INITIAL_VISIBLE_SESSIONS,
    });

  const selectedId =
    selection?.date === day.date
      ? selection.sessionId
      : null;

  const selectedSession =
    day.sessions.find(
      session =>
        session.id === selectedId,
    ) ?? null;

  const visibleCount =
    pagination.date === day.date
      ? pagination.limit
      : INITIAL_VISIBLE_SESSIONS;

  const visibleSessions =
    day.sessions.slice(
      0,
      visibleCount,
    );

  const remainingCount = Math.max(
    0,
    day.sessions.length -
      visibleSessions.length,
  );

  const rapidReturnMinutes =
    TIMELINE_CONFIG
      .rapidReturnThresholdMs /
    60000;

  const hasContinuation =
    day.sessions.some(
      session =>
        session.continuesFromPreviousDay ||
        session.continuesToNextDay,
    );

  const toggleSession = (
    session: TimelineSession,
  ) => {
    if (selectedId === session.id) {
      setSelection(null);
      return;
    }

    setSelection({
      date: day.date,
      sessionId: session.id,
    });
  };

  return (
    <View style={s.container}>

      {/* Section introduction */}

      <Text style={s.eyebrow}>
        SESSION ACTIVITY TIMELINE
      </Text>

      <Text style={s.title}>
        Every visit tells a story
      </Text>

      <Text style={s.muted}>
        Explore the timing, duration and
        intervals between your recorded
        app visits.
      </Text>

      <Text style={s.dateTitle}>
        {formatDate(day.date)}
      </Text>

      {day.isToday && (
        <Text style={s.small}>
          Today is still in progress.
          Recent activity may not yet
          be recorded.
        </Text>
      )}

      {/* Daily summary */}

      <View style={s.hero}>
        <Text style={s.heroLabel}>
          TOTAL RECORDED ACTIVITY
        </Text>

        <Text style={s.heroValue}>
          {formatDuration(
            day.totalDurationMs,
          )}
        </Text>

        <View style={s.heroDivider} />

        <View style={s.metricRow}>
          <View style={s.heroMetric}>
            <Text style={s.heroLabel}>
              Recorded visits
            </Text>

            <Text style={s.heroMetricValue}>
              {day.sessionCount}
            </Text>
          </View>

          <View style={s.heroMetric}>
            <Text style={s.heroLabel}>
              Longest visit
            </Text>

            <Text style={s.heroMetricValue}>
              {day.hasRecordedUsage
                ? formatDuration(
                    day.longestSessionDurationMs,
                  )
                : '—'}
            </Text>
          </View>
        </View>

        <View style={s.metricRow}>
          <View style={s.heroMetric}>
            <Text style={s.heroLabel}>
              Rapid returns
            </Text>

            <Text style={s.heroMetricValue}>
              {day.rapidReturnCount}
            </Text>
          </View>

          <View style={s.heroMetric}>
            <Text style={s.heroLabel}>
              Average visit
            </Text>

            <Text style={s.heroMetricValue}>
              {day.hasRecordedUsage
                ? formatDuration(
                    day.averageSessionDurationMs,
                  )
                : '—'}
            </Text>
          </View>
        </View>
      </View>

      {!day.hasRecordedUsage ? (
        <View style={s.note}>
          <Text style={s.heading}>
            No recorded visits
          </Text>

          <Text style={s.muted}>
            No completed usage sessions
            are available for this date.
            This does not necessarily mean
            there was no activity.
          </Text>
        </View>
      ) : (
        <>

          {/* Daily visual activity strip */}

          <View style={s.section}>
            <Text style={s.heading}>
              Your day at a glance
            </Text>

            <Text style={s.muted}>
              See when your recorded visits
              occurred throughout the day.
            </Text>

            <View style={s.chartCard}>
              <Svg
                width="100%"
                height={48}
                viewBox="0 0 320 48">

                <Rect
                  x={0}
                  y={8}
                  width={320}
                  height={30}
                  rx={5}
                  fill={ui.paint("#E5EDE7", 'graphic')}
                />

                {[80, 160, 240].map(x => (
                  <Line
                    key={x}
                    x1={x}
                    x2={x}
                    y1={8}
                    y2={38}
                    stroke={ui.paint("#C7D8CD", 'graphic')}
                    strokeWidth={0.8}
                  />
                ))}

                {day.sessions.map(session => (
                  <Rect
                    key={session.id}
                    x={
                      session.startPosition *
                      3.2
                    }
                    y={8}
                    width={
                      session.widthPercentage *
                      3.2
                    }
                    height={30}
                    fill={
                      selectedId === session.id
                        ? DARK_GREEN
                        : VISIT_COLORS[
                            session.visitType
                          ]
                    }
                    opacity={
                      selectedId &&
                      selectedId !== session.id
                        ? 0.55
                        : 1
                    }
                  />
                ))}

              </Svg>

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
                    style={s.axisText}>
                    {label}
                  </Text>
                ))}
              </View>

              <View style={s.legend}>
                {(
                  Object.keys(
                    VISIT_COLORS,
                  ) as TimelineVisitType[]
                ).map(type => (
                  <View
                    key={type}
                    style={s.legendItem}>

                    <View
                      style={[
                        s.legendDot,
                        {
                          backgroundColor:
                            VISIT_COLORS[type],
                        },
                      ]}
                    />

                    <Text style={s.small}>
                      {getTimelineVisitLabel(
                        type,
                      )}
                    </Text>

                  </View>
                ))}
              </View>

              {selectedSession && (
                <Text style={s.chartSelection}>
                  Selected: {' '}
                  {formatTimelineTime(
                    selectedSession.startTimestamp,
                  )}
                  {' — '}
                  {formatDuration(
                    selectedSession.durationMs,
                  )}
                </Text>
              )}

              <Text style={s.small}>
                Very short visits may be
                difficult to see on a full-day
                scale. Explore the visit cards
                below for exact durations.
              </Text>
            </View>
          </View>

          {/* First and last activity */}

          <View style={s.metricRow}>
            <View style={s.metric}>
              <Text style={s.muted}>
                First activity
              </Text>

              <Text style={s.timeValue}>
                {day.firstActivityTimestamp !== null
                  ? formatTimelineTime(
                      day.firstActivityTimestamp,
                    )
                  : '—'}
              </Text>
            </View>

            <View style={s.metric}>
              <Text style={s.muted}>
                Last activity
              </Text>

              <Text style={s.timeValue}>
                {day.lastActivityTimestamp !== null
                  ? formatSessionEnd(
                      day.sessions.reduce(
                        (latest, session) =>
                          session.endTimestamp >
                          latest.endTimestamp
                            ? session
                            : latest,
                      ),
                    )
                  : '—'}
              </Text>
            </View>
          </View>

          {/* Gap intelligence */}

          <View style={s.section}>
            <Text style={s.heading}>
              Time between visits
            </Text>

            <View style={s.metric}>
              <Text style={s.muted}>
                Average interval
              </Text>

              <Text style={s.metricValue}>
                {formatDuration(
                  day.averageGapMs,
                )}
              </Text>
            </View>

            <View style={s.metricRow}>
              <View style={s.metric}>
                <Text style={s.muted}>
                  Shortest interval
                </Text>

                <Text style={s.metricValue}>
                  {formatDuration(
                    day.shortestGapMs,
                  )}
                </Text>
              </View>

              <View style={s.metric}>
                <Text style={s.muted}>
                  Longest interval
                </Text>

                <Text style={s.metricValue}>
                  {formatDuration(
                    day.longestGapMs,
                  )}
                </Text>
              </View>
            </View>

            <Text style={s.small}>
              Intervals represent time between
              recorded visits to this app,
              not confirmed screen-off time.
            </Text>
          </View>

          {/* Chronological activity history */}

          <View style={s.section}>
            <View style={s.between}>
              <Text style={s.heading}>
                Recorded visits
              </Text>

              <Text style={s.small}>
                {day.sessionCount} visits
              </Text>
            </View>

            <Text style={s.muted}>
              Tap a visit to explore
              its details.
            </Text>

            {visibleSessions.map(
              (session, index) => {
                const isSelected =
                  selectedId === session.id;

                return (
                  <View
                    key={session.id}
                    style={s.timelineItem}>

                    {/* Gap before this visit */}

                    {session.gapBeforeMs !== null && (
                      <View style={s.gapRow}>
                        <View style={s.markerColumn}>
                          <View style={s.gapLine} />
                        </View>

                        <View style={s.gapContent}>
                          <Text style={s.small}>
                            {formatDuration(
                              session.gapBeforeMs,
                            )}
                            {' between recorded visits'}
                          </Text>
                        </View>
                      </View>
                    )}

                    <View style={s.visitRow}>
                      <View style={s.markerColumn}>

                        <View
                          style={[
                            s.marker,
                            {
                              backgroundColor:
                                VISIT_COLORS[
                                  session.visitType
                                ],
                            },
                            isSelected &&
                              s.activeMarker,
                          ]}
                        />

                        {index <
                          visibleSessions.length - 1 && (
                          <View style={s.connector} />
                        )}

                      </View>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{
                          expanded: isSelected,
                        }}
                        accessibilityLabel={
                          `${getTimelineVisitLabel(
                            session.visitType,
                          )}, ` +
                          `${formatTimelineTime(
                            session.startTimestamp,
                          )}, ` +
                          formatDuration(
                            session.durationMs,
                          )
                        }
                        onPress={() =>
                          toggleSession(session)
                        }
                        style={({pressed}) => [
                          s.visitCard,
                          isSelected &&
                            s.activeVisitCard,
                          pressed && s.pressed,
                        ]}>

                        <View style={s.between}>
                          <Text style={s.visitType}>
                            {getTimelineVisitLabel(
                              session.visitType,
                            )}
                          </Text>

                          <Text style={s.visitDuration}>
                            {formatDuration(
                              session.durationMs,
                            )}
                          </Text>
                        </View>

                        <Text style={s.visitTime}>
                          {formatTimelineTime(
                            session.startTimestamp,
                          )}
                          {' — '}
                          {formatSessionEnd(session)}
                        </Text>

                        <View style={s.tags}>

                          {session.isRapidReturn && (
                            <View style={s.rapidTag}>
                              <Text style={s.rapidText}>
                                Rapid return
                              </Text>
                            </View>
                          )}

                          {session.isLongestVisit && (
                            <View style={s.greenTag}>
                              <Text style={s.greenTagText}>
                                Longest visit
                              </Text>
                            </View>
                          )}

                          {session.continuesFromPreviousDay && (
                            <View style={s.greenTag}>
                              <Text style={s.greenTagText}>
                                From previous day
                              </Text>
                            </View>
                          )}

                          {session.continuesToNextDay && (
                            <View style={s.greenTag}>
                              <Text style={s.greenTagText}>
                                Continues next day
                              </Text>
                            </View>
                          )}

                        </View>

                        {/* Expanded session details */}

                        {isSelected && (
                          <View style={s.expanded}>
                            <View style={s.divider} />

                            <Text style={s.eyebrow}>
                              VISIT DETAILS
                            </Text>

                            <Text style={s.detailValue}>
                              {formatDuration(
                                session.durationMs,
                              )}
                            </Text>

                            <Text style={s.muted}>
                              Recorded foreground
                              duration on this date
                            </Text>

                            <View style={s.between}>
                              <Text style={s.muted}>
                                Visit position
                              </Text>

                              <Text style={s.heading}>
                                {index + 1} of{' '}
                                {day.sessionCount}
                              </Text>
                            </View>

                            <View style={s.between}>
                              <Text style={s.muted}>
                                Share of daily usage
                              </Text>

                              <Text style={s.heading}>
                                {day.totalDurationMs > 0
                                  ? (
                                      session.durationMs /
                                      day.totalDurationMs *
                                      100
                                    ).toFixed(1)
                                  : '0.0'}
                                %
                              </Text>
                            </View>

                            <View style={s.between}>
                              <Text style={s.muted}>
                                Previous interval
                              </Text>

                              <Text style={s.heading}>
                                {formatDuration(
                                  session.gapBeforeMs,
                                )}
                              </Text>
                            </View>

                            <View style={s.between}>
                              <Text style={s.muted}>
                                Following interval
                              </Text>

                              <Text style={s.heading}>
                                {formatDuration(
                                  session.gapAfterMs,
                                )}
                              </Text>
                            </View>

                          </View>
                        )}

                        <Text style={s.expandLabel}>
                          {isSelected
                            ? 'Hide details'
                            : 'View details'}
                        </Text>

                      </Pressable>
                    </View>
                  </View>
                );
              },
            )}

            {/* Incremental rendering */}

            {remainingCount > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  setPagination({
                    date: day.date,
                    limit:
                      visibleCount +
                      LOAD_MORE_COUNT,
                  })
                }
                style={({pressed}) => [
                  s.loadMore,
                  pressed && s.pressed,
                ]}>

                <Text style={s.loadMoreText}>
                  Show more visits
                </Text>

                <Text style={s.small}>
                  {remainingCount} remaining
                </Text>

              </Pressable>
            )}

            <Text style={s.small}>
              Showing {visibleSessions.length}
              {' of '}
              {day.sessionCount} recorded visits
            </Text>

          </View>

          {/* Descriptive behaviour observation */}

          <View style={s.note}>
            <Text style={s.eyebrow}>
              USAGE OBSERVATION
            </Text>

            <Text style={s.heading}>
              Understand your activity
            </Text>

            <Text style={s.muted}>
              {day.insight}
            </Text>

            <Text style={s.small}>
              A rapid return means a new
              recorded visit after a positive
              interval of up to{' '}
              {rapidReturnMinutes} minutes.
            </Text>
          </View>

          {hasContinuation && (
            <View style={s.note}>
              <Text style={s.heading}>
                Sessions crossing midnight
              </Text>

              <Text style={s.muted}>
                Visits spanning multiple dates
                are divided into daily segments.
                Daily visit counts may therefore
                include parts of the same
                original session.
              </Text>
            </View>
          )}

        </>
      )}

      {/* Privacy and interpretation */}

      <Text style={s.small}>
        Based on completed recorded sessions
        in your device's local time.
        These observations describe app usage
        patterns, not attention levels,
        addiction or cognitive health.
        All calculations are performed locally.
      </Text>

    </View>
  );
}

const sBase = StyleSheet.create({
  container: {
    gap: 16,
  },

  section: {
    gap: 12,
  },

  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: GREEN,
  },

  title: {
    fontSize: 23,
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

  dateTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  hero: {
    backgroundColor: GREEN,
    padding: 20,
    borderRadius: 22,
    gap: 14,
  },

  heroLabel: {
    fontSize: 11,
    lineHeight: 17,
    color: LIGHT_GREEN,
  },

  heroValue: {
    fontSize: 34,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  heroDivider: {
    height: 1,
    backgroundColor: '#4B856A',
  },

  metricRow: {
    flexDirection: 'row',
    gap: 10,
  },

  heroMetric: {
    flex: 1,
    gap: 5,
  },

  heroMetricValue: {
    fontSize: 21,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  metric: {
    flex: 1,
    padding: 14,
    gap: 7,
    backgroundColor: '#F1F7F3',
    borderRadius: 16,
  },

  metricValue: {
    fontSize: 20,
    fontWeight: '700',
    color: GREEN,
  },

  timeValue: {
    fontSize: 15,
    fontWeight: '700',
    color: GREEN,
  },

  chartCard: {
    padding: 14,
    gap: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },

  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  axisText: {
    fontSize: 9,
    color: colors.textSecondary,
  },

  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },

  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },

  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },

  chartSelection: {
    fontSize: 11,
    fontWeight: '600',
    color: GREEN,
  },

  between: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },

  timelineItem: {
    gap: 0,
  },

  gapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },

  gapContent: {
    flex: 1,
    paddingVertical: 9,
  },

  markerColumn: {
    width: 16,
    alignItems: 'center',
  },

  gapLine: {
    width: 2,
    height: 30,
    backgroundColor: '#D5E5DA',
  },

  visitRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },

  marker: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 18,
    borderWidth: 2,
    borderColor: 'transparent',
  },

  activeMarker: {
    backgroundColor: DARK_GREEN,
    borderColor: LIGHT_GREEN,
  },

  connector: {
    flex: 1,
    width: 2,
    backgroundColor: '#D5E5DA',
    marginTop: 4,
  },

  visitCard: {
    flex: 1,
    padding: 14,
    gap: 9,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },

  activeVisitCard: {
    backgroundColor: '#EAF4ED',
    borderColor: '#80B99A',
  },

  visitType: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    flexShrink: 1,
  },

  visitDuration: {
    fontSize: 16,
    fontWeight: '700',
    color: GREEN,
  },

  visitTime: {
    fontSize: 11,
    lineHeight: 18,
    color: colors.textSecondary,
  },

  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },

  rapidTag: {
    backgroundColor: '#FFF1D8',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7,
  },

  rapidText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#8A6326',
  },

  greenTag: {
    backgroundColor: '#DCEBE2',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 7,
  },

  greenTagText: {
    fontSize: 10,
    fontWeight: '600',
    color: GREEN,
  },

  expanded: {
    gap: 12,
  },

  detailValue: {
    fontSize: 27,
    fontWeight: '700',
    color: GREEN,
  },

  divider: {
    height: 1,
    backgroundColor: '#C9DED0',
  },

  expandLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: GREEN,
  },

  loadMore: {
    padding: 14,
    gap: 5,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: '#E4F0E8',
  },

  loadMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: GREEN,
  },

  pressed: {
    opacity: 0.7,
  },

  note: {
    padding: 16,
    gap: 9,
    backgroundColor: '#F1F7F3',
    borderRadius: 16,
  },
});
