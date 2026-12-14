
import React, {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import Svg, {
  Path,
  Circle,
} from 'react-native-svg';
import {useThemedStyles, useUiTheme} from '../../../theme/ThemeProvider';
import {useReducedMotion} from '../../../components/motion';

/**
 * CognitiveGuard
 *
 * Reusable Behaviour Intelligence
 * metric card.
 *
 * This component is responsible
 * only for presenting measurements.
 *
 * No behavioural calculations
 * or database operations occur here.
 */

export type BehaviourMetricIconName =
  | 'fragmentation'
  | 'reopening'
  | 'checking'
  | 'switching'
  | 'continuous';

export type BehaviourMetricDetail = {
  label: string;
  value: string;
};

export type BehaviourMetricCardProps = {
  title: string;
  subtitle: string;
  value: string;
  icon: BehaviourMetricIconName;

  description: string;

  details: readonly BehaviourMetricDetail[];

  explanation: string;

  progress?: number | null;

  available: boolean;

  unavailableReason?: string;

  expanded: boolean;

  onToggle: () => void;
};

const COLORS = {
  green: '#145C3C',
  dark: '#173E35',
  light: '#E8F3EC',
  muted: '#527064',
  border: '#D5E9DB',
  accent: '#4E9C71',
  white: '#FFFFFF',
};

/**
 * Lightweight SVG icons.
 *
 * Reuses the installed
 * react-native-svg dependency.
 */
function MetricIcon({
  name,
  size = 23,
  color = COLORS.green,
}: {
  name: BehaviourMetricIconName;
  size?: number;
  color?: string;
}) {
  const common = {
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24">

      {name === 'fragmentation' && (
        <>
          <Path
            d="M3 18V10M9 18V4M15 18V13M21 18V7"
            {...common}
          />

          <Path
            d="M2 21h20"
            {...common}
          />
        </>
      )}

      {name === 'reopening' && (
        <>
          <Path
            d="M4 10a8 8 0 1 1 2 8"
            {...common}
          />

          <Path
            d="M4 4v6h6"
            {...common}
          />

          <Path
            d="M12 7v5l3 2"
            {...common}
          />
        </>
      )}

      {name === 'checking' && (
        <>
          <Path
            d="M20 7H7a4 4 0 0 0-4 4"
            {...common}
          />

          <Path
            d="M16 3l4 4-4 4"
            {...common}
          />

          <Path
            d="M4 17h13a4 4 0 0 0 4-4"
            {...common}
          />

          <Path
            d="M8 13l-4 4 4 4"
            {...common}
          />
        </>
      )}

      {name === 'switching' && (
        <>
          <Path
            d="M3 7h18M16 2l5 5-5 5"
            {...common}
          />

          <Path
            d="M21 17H3M8 12l-5 5 5 5"
            {...common}
          />
        </>
      )}

      {name === 'continuous' && (
        <>
          <Circle
            cx={12}
            cy={14}
            r={8}
            {...common}
          />

          <Path
            d="M9 2h6M12 2v4M12 10v4l4 2"
            {...common}
          />
        </>
      )}

    </Svg>
  );
}

/**
 * Expand/collapse indicator.
 */
function Chevron() {
  const ui = useUiTheme();
  return (
    <Svg
      width={19}
      height={19}
      viewBox="0 0 24 24">

      <Path
        d="M6 9l6 6 6-6"
        stroke={ui.paint(COLORS.muted, 'graphic')}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

    </Svg>
  );
}

/**
 * Informational icon.
 */
function InformationIcon() {
  const ui = useUiTheme();
  return (
    <Svg
      width={18}
      height={18}
      viewBox="0 0 24 24">

      <Circle
        cx={12}
        cy={12}
        r={9}
        stroke={ui.paint(COLORS.green, 'graphic')}
        strokeWidth={1.6}
        fill="none"
      />

      <Path
        d="M12 11v5M12 7v.1"
        stroke={ui.paint(COLORS.green, 'graphic')}
        strokeWidth={1.8}
        strokeLinecap="round"
        fill="none"
      />

    </Svg>
  );
}

/**
 * Main reusable metric card.
 */
function BehaviourMetricCard({
  title,
  subtitle,
  value,
  icon,
  description,
  details,
  explanation,
  progress,
  available,
  unavailableReason,
  expanded,
  onToggle,
}: BehaviourMetricCardProps) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const animation =
    useRef(
      new Animated.Value(
        expanded ? 1 : 0,
      ),
    ).current;
  const reduceMotion = useReducedMotion();

  const [
    showDetails,
    setShowDetails,
  ] = useState(expanded);

  /**
   * Lightweight native-driven
   * opacity and rotation animation.
   */
  useEffect(() => {
    animation.stopAnimation();
    if (reduceMotion) {
      animation.setValue(expanded ? 1 : 0);
      setShowDetails(expanded);
      return;
    }

    if (expanded) {
      setShowDetails(true);
    }

    const transition =
      Animated.timing(
        animation,
        {
          toValue: expanded ? 1 : 0,
          duration: 180,
          useNativeDriver: true,
        },
      );

    transition.start(
      ({finished}) => {
        if (
          finished &&
          !expanded
        ) {
          setShowDetails(false);
        }
      },
    );

    return () => {
      transition.stop();
    };
  }, [
    expanded,
    animation,
    reduceMotion,
  ]);

  const rotation =
    animation.interpolate({
      inputRange: [0, 1],
      outputRange: [
        '0deg',
        '180deg',
      ],
    });

  /**
   * Protect progress rendering
   * against invalid measurements.
   */
  const validProgress =
    available &&
    typeof progress === 'number' &&
    Number.isFinite(progress) &&
    progress >= 0 &&
    progress <= 100
      ? progress
      : null;

  const progressWidth:
    `${number}%` =
      `${validProgress ?? 0}%`;

  return (
    <View style={s.card}>

      {/* Interactive card header */}

      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={
          `${title}: ${available ? value : 'Unavailable'}`
        }
        accessibilityHint={
          expanded
            ? 'Collapse measurement details'
            : 'Expand measurement details'
        }
        accessibilityState={{
          expanded,
        }}
        android_ripple={{
          color: ui.paint("#E8F3EC", 'text'),
        }}
        style={s.pressable}>

        <View style={s.header}>

          <View style={s.iconBox}>
            <MetricIcon name={icon} />
          </View>

          <View style={s.heading}>

            <Text style={s.title}>
              {title}
            </Text>

            <Text style={s.subtitle}>
              {subtitle}
            </Text>

          </View>

          <Animated.View
            style={{
              transform: [
                {
                  rotate: rotation,
                },
              ],
            }}>

            <Chevron />

          </Animated.View>

        </View>

        <Text
          style={[
            s.value,
            !available &&
              s.unavailableValue,
          ]}>

          {available
            ? value
            : '—'}

        </Text>

        {validProgress !== null && (
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={title}
            accessibilityValue={{
              min: 0,
              max: 100,
              now: Math.round(
                validProgress,
              ),
            }}
            style={s.progressTrack}>

            <View
              style={[
                s.progressFill,
                {
                  width: progressWidth,
                },
              ]}
            />

          </View>
        )}

        {!available && (
          <Text style={s.unavailableText}>
            {unavailableReason ??
              'Insufficient recorded data'}
          </Text>
        )}

      </Pressable>

      {/* Expandable measurement details */}

      {showDetails && (
        <Animated.View
          accessibilityElementsHidden={
            !expanded
          }
          importantForAccessibility={
            expanded
              ? 'auto'
              : 'no-hide-descendants'
          }
          style={[
            s.detailsContainer,
            {
              opacity: animation,
            },
          ]}>

          <Text style={s.description}>
            {description}
          </Text>

          {details.length > 0 && (
            <View style={s.detailsList}>

              {details.map(
                (detail, index) => (
                  <View
                    key={`${detail.label}-${index}`}
                    style={[
                      s.detailRow,

                      index <
                        details.length - 1 &&
                        s.detailBorder,
                    ]}>

                    <Text
                      style={s.detailLabel}>
                      {detail.label}
                    </Text>

                    <Text
                      style={s.detailValue}>
                      {detail.value}
                    </Text>

                  </View>
                ),
              )}

            </View>
          )}

          <View style={s.explanationBox}>

            <InformationIcon />

            <Text style={s.explanation}>
              {explanation}
            </Text>

          </View>

        </Animated.View>
      )}

    </View>
  );
}

const sBase = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },

  pressable: {
    padding: 16,
    gap: 14,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.light,
    alignItems: 'center',
    justifyContent: 'center',
  },

  heading: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },

  title: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    color: COLORS.dark,
  },

  subtitle: {
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.muted,
  },

  value: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: COLORS.green,
  },

  unavailableValue: {
    color: COLORS.muted,
  },

  unavailableText: {
    fontSize: 11,
    lineHeight: 17,
    color: COLORS.muted,
  },

  progressTrack: {
    height: 8,
    borderRadius: 5,
    backgroundColor: COLORS.light,
    overflow: 'hidden',
  },

  progressFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: COLORS.accent,
  },

  detailsContainer: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 14,
  },

  description: {
    fontSize: 12,
    lineHeight: 20,
    color: COLORS.muted,
  },

  detailsList: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },

  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },

  detailBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#EEF3EF',
  },

  detailLabel: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.muted,
  },

  detailValue: {
    flexShrink: 1,
    maxWidth: '50%',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
    color: COLORS.dark,
  },

  explanationBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.light,
    borderRadius: 12,
    padding: 12,
    gap: 9,
  },

  explanation: {
    flex: 1,
    fontSize: 11,
    lineHeight: 18,
    color: COLORS.green,
  },
});

export default React.memo(
  BehaviourMetricCard,
);
