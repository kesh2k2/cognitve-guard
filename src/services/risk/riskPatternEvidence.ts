import { calculateAppSwitching } from '../behaviour/appSwitchingService';
import { BEHAVIOUR_CONFIG } from '../behaviour/behaviourConfig';
import { getEligibleBehaviourSessions } from '../behaviour/behaviourDataService';
import type {
  BehaviourDataset,
  BehaviourSession,
} from '../behaviour/behaviourTypes';
import { calculateContinuousUsage } from '../behaviour/continuousUsageService';
import { calculateFragmentation } from '../behaviour/fragmentationService';
import { calculateRapidReopening } from '../behaviour/rapidReopeningService';
import { observationCheck } from '../usage/usageObservation';
import type { UsageWindow } from '../usage/usageRangeService';

export function measureRiskPatterns(
  dataset: BehaviourDataset,
  runs: readonly UsageWindow[],
) {
  const totals = {
    eligibleTransitions: 0,
    switches: 0,
    quickSwitches: 0,
    returns: 0,
    checks: 0,
    visits: 0,
    briefVisits: 0,
    visitActiveMs: 0,
    activeMs: 0,
    longestActiveMs: 0,
    extendedActiveMs: 0,
    prolongedBlocks: 0,
    blockSessions: 0,
    overlappingRecords: 0,
  };
  let first = 0;
  for (const { startMs, endMs } of runs) {
    while (
      first < dataset.sessions.length &&
      dataset.sessions[first].endTimestamp <= startMs
    )
      first++;
    const sessions: BehaviourSession[] = [];
    let latestEnd = startMs;
    let overlaps = 0;
    for (
      let i = first;
      i < dataset.sessions.length && dataset.sessions[i].startTimestamp < endMs;
      i++
    ) {
      const session = dataset.sessions[i];
      const startTimestamp = Math.max(startMs, session.startTimestamp);
      const endTimestamp = Math.min(endMs, session.endTimestamp);
      if (endTimestamp <= startTimestamp) continue;
      if (startTimestamp < latestEnd) overlaps++;
      latestEnd = Math.max(latestEnd, endTimestamp);
      sessions.push({
        ...session,
        startTimestamp,
        endTimestamp,
        durationMs: endTimestamp - startTimestamp,
        isStartClipped: startTimestamp !== session.originalStartTimestamp,
        isEndClipped: endTimestamp !== session.originalEndTimestamp,
      });
    }
    const scoped = {
      ...dataset,
      sessions,
      quality: {
        ...dataset.quality,
        hasOverlappingSessions: overlaps > 0,
        overlappingSessionCount: overlaps,
      },
    };
    const switching = calculateAppSwitching(
      scoped,
      observationCheck([{ startMs, endMs }]),
    );
    const reopening = calculateRapidReopening(scoped);
    const fragmentation = calculateFragmentation(scoped);
    const continuous = calculateContinuousUsage(scoped);

    totals.eligibleTransitions += switching?.eligibleTransitionCount ?? 0;
    totals.switches += switching?.totalSwitchCount ?? 0;
    totals.quickSwitches += switching?.rapidSwitchCount ?? 0;
    totals.returns += reopening.eligibleReturnCount;
    totals.checks += reopening.repeatedCheckCount;
    totals.visits += fragmentation.eligibleSessionCount;
    totals.briefVisits += fragmentation.briefSessionCount;
    totals.visitActiveMs += getEligibleBehaviourSessions(scoped).reduce(
      (sum, row) => sum + row.durationMs,
      0,
    );
    totals.blockSessions += sessions.length;
    totals.overlappingRecords += overlaps;
    totals.longestActiveMs = Math.max(
      totals.longestActiveMs,
      continuous.longestActiveUsageDurationMs,
    );
    totals.extendedActiveMs += continuous.totalExtendedUsageDurationMs;
    for (const block of continuous.blocks) {
      totals.activeMs += block.activeUsageDurationMs;
      if (
        block.activeUsageDurationMs >=
        BEHAVIOUR_CONFIG.continuousUsage.prolongedUsageThresholdMs
      ) {
        totals.prolongedBlocks++;
      }
    }
  }
  return totals;
}
