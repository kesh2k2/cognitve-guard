
import {SESSION_THRESHOLDS} from '../usage/sessionAnalyticsService';

/**
 * CognitiveGuard Digital Behaviour Intelligence Engine
 * (CDBIE)
 *
 * Central configuration for behavioural analytics.
 *
 * Thresholds are configurable descriptive rules,
 * not clinically validated cognitive risk limits.
 */

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * Shared time conversion constants.
 */
export const BEHAVIOUR_TIME = {
  secondMs: SECOND_MS,
  minuteMs: MINUTE_MS,
  hourMs: HOUR_MS,
} as const;

/**
 * Behaviour Intelligence configuration.
 */
export const BEHAVIOUR_CONFIG = {
  /**
   * Configuration version.
   */
  version: '1.0.0',

  /**
   * Dataset processing.
   */
  data: {
    lookbackDays: 1,

    maxAnalysisDays: 31,

    excludeBoundaryClippedSessionsFromVisitMetrics: true,
  },

  /**
   * Session duration classification.
   *
   * Reuses the existing session analytics thresholds
   * to maintain consistency across the application.
   */
  session: {
    briefSessionMs:
      SESSION_THRESHOLDS.shortSessionMs,

    regularSessionUpperMs:
      SESSION_THRESHOLDS.mediumSessionMs,

    longSessionMs:
      SESSION_THRESHOLDS.longSessionMs,
  },

  /**
   * Fragmentation analysis.
   */
  fragmentation: {
    minimumSessionCount: 10,

    highBriefSessionPercentage: 60,
  },

  /**
   * Rapid reopening and repeated checking.
   */
  reopening: {
    rapidReturnThresholdMs:
      5 * MINUTE_MS,

    repeatedCheckGapMs:
      2 * MINUTE_MS,

    repeatedCheckSessionMs:
      SESSION_THRESHOLDS.shortSessionMs,

    minimumEligibleReturns: 5,

    highRapidReturnPercentage: 40,

    repeatedCheckInsightCount: 5,
  },

  /**
   * Application switching.
   *
   * Long gaps are excluded from direct switching
   * observations.
   */
  appSwitching: {
    maximumTransitionGapMs:
      2 * MINUTE_MS,

    rapidSwitchThresholdMs:
      30 * SECOND_MS,

    minimumEligibleTransitions: 5,

    minimumSwitchesForInsight: 10,
  },

  /**
   * Continuous usage analysis.
   *
   * A block may include short gaps between sessions.
   * Extended usage classification is based on active
   * recorded duration rather than elapsed block time.
   */
  continuousUsage: {
    maximumSessionGapMs:
      30 * SECOND_MS,

    extendedUsageThresholdMs:
      30 * MINUTE_MS,

    prolongedUsageThresholdMs:
      HOUR_MS,

    minimumSessionCount: 1,
  },

  /**
   * Historical personal baseline.
   *
   * The baseline should use previous calendar days
   * without overlapping the current comparison period.
   */
  baseline: {
    historyDays: 7,

    minimumRecordedDays: 3,

    significantChangePercentage: 20,
  },

  /**
   * Behavioural insight generation.
   */
  insights: {
    maximumInsights: 6,

    includeDataQualityInsights: true,
  },
} as const;

/**
 * Configuration type inferred from the
 * central configuration object.
 */
export type BehaviourConfig =
  typeof BEHAVIOUR_CONFIG;
