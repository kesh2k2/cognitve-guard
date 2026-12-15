# Risk history and trend methodology

Phases 12.5 and 12.6 add local history, descriptive trends and evidence-grounded explanations to PDBRI v1.0. The underlying indicator formulas, quality gates and overall weights remain those defined in [Risk Intelligence methodology](RISK-INTELLIGENCE-METHODOLOGY.md).

## Checkpoints and target configuration

`createRiskInsightService` evaluates a demand-driven assessment. Week and Month can persist one mutable checkpoint per reference date and configuration. The reference date is the local date on which the assessment was requested. Completed measurements end at the start of that date. Today remains descriptive and is never saved as an assessment checkpoint.

SQLite schema 6 adds `risk_checkpoint` to the existing CognitiveGuard database. Row metadata includes checkpoint ID, period, reference date, collection cutoff, snapshot time, payload version and creation/update times. The versioned JSON payload stores observation dates, timezone, model and measurement definitions, target, score and classification, quality, domain points, reasons and numeric indicator measurements. Risk history stores aggregate evidence without raw sessions, app identities, profile information or native permits.

The checkpoint key includes the period, reference date, time zone, canonical model configuration, measurement identity and target configuration identity. The collection cutoff scopes the row to the active retained usage history. A duplicate timestamp is idempotent. A newer authorised snapshot supersedes the previous current checkpoint, even when corrected evidence takes away an earlier eligible score. An older write cannot replace a newer row. Prior local-date checkpoints are recorded history. Checkpoints with unavailable scores and fully observed zero activity remain explicitly classified.

The optional daily target lives in the app's existing preferences. Values use positive integer milliseconds up to 86,400,000. A stable revision advances when the value changes or is cleared. Reapplying the same value keeps the revision. Setting and clearing have no effect on historical target identities. A target change can lower Usage Intensity without any change in recorded foreground time.

The retained reference-date horizon is 365 local dates. Write-time pruning also bounds each period to 365 records across all model and target configurations, for at most 730 checkpoints in the active scope. Queries impose the retention cutoff and use an indexed cursor, with at most 60 rows per page. The integrated service analyses up to two pages and returns the continuation cursor when more records exist. No checkpoint is guaranteed for a day on which the app did not calculate an assessment. Pruning derived checkpoints leaves the underlying usage data available.

## Retrospective scenarios

The separate retrospective service can read the selected and earlier windows in one authorised range request. It evaluates at the reference date's midnight using retained completed evidence and the current rules for the Android time zone. It respects the collection cutoff, clips observation and comparison at that midnight, and excludes future and provisional events. A known visit spanning the cutoff yields an explicit unavailable result because the historical completed/provisional boundary cannot safely be reconstructed from that visit.

If the historical target was never recorded, the caller can request a scenario with the target marked absent or explicitly choose the current target. The origin and target basis are returned with the result. Scenarios are never saved or mixed into recorded-history comparisons.

## Comparable change

Compatibility checks the model ID and version, canonical configuration, stored measurement and night definition, target value and revision, period, time zone, collection cutoff, quality and observation exposure. Compatible readings require quality of at least 70. Coverage and observed-date proportions may differ by at most 20 percentage points. These are engineering tolerances. The full selected rolling periods must not overlap for a primary comparison. Overlapping checkpoints are available as descriptive history with incompatibility reasons.

Absolute change is `current − previous`, in index points. Relative change is `100 × (current − previous) / previous` and requires a positive previous score. From 58.7 to 46.2, the absolute change is −12.5 and the relative change is approximately −21.2947%. A previous score of zero still supports absolute change, but supplies no percentage baseline. Unavailable scores stay unavailable.

An indicator can be compared using its own quality, cohort and availability even when a composite is absent. Aggregate history also exposes missing reference dates between the oldest and current checked recorded checkpoints. A missing checkpoint contributes no value to a difference, regression or persistence calculation.

## Regression trend

For each eligible observation, x is elapsed milliseconds divided by milliseconds per week, measured from the oldest included reference-date midnight. y is the unrounded PDBRI score. For least squares, writing the normal equations in centered form gives:

- `m = Σ((x − meanX)(y − meanY)) / Σ((x − meanX)²)`
- `b = meanY − m × meanX`

The slope is in index points per elapsed week. The intercept is the fitted value at the oldest reference date. For example, observations of 40, 43 and 50.5 at elapsed weeks 0, 1 and 3.5 give a slope of 3 points per week and an intercept of 40. This calculation uses actual elapsed spacing through local date or daylight-saving changes. It never interpolates missing checkpoints.

The engine takes the newest compatible non-overlapping series with at least three available scores. Duplicate time coordinates, invalid values and zero time variance yield unavailable. Below −1 point per week is DECREASING, above +1 is INCREASING, and the closed interval [−1, +1] is STABLE. The tolerance and minimum sample are v1.0 history engineering rules. The regression describes the retained observations.

## Domain contribution and persistence

A domain's contribution change is `current points − previous points`, equivalently `weight × (current domain score − previous domain score)` for compatible weights. Domain changes must sum to the overall point change within floating-point tolerance. The largest positive and negative changes are returned independently with deterministic tie-breaking in model order. These contributions explain the calculation. They do not establish causation. Behavioural Change stays outside composite contribution totals.

For each indicator, `persistence = 100 × (ELEVATED or HIGH observations) / eligible comparable observations`. It requires at least three non-overlapping eligible observations. Two ELEVATED or HIGH observations out of four give 50%. Unavailable observations are excluded from both counts. Results include the source reference dates and effective observation dates.

## Explanation and personalised actions

The current explanation uses the assessment's actual contribution points, weighted interaction components, reason codes, quality and measured values. Historical explanations use compatible checkpoint results and identify target changes or comparison limitations. When the composite is unavailable, the explanation does not rank fabricated overall contributions.

Personalised actions start from the existing recommendation detector output for the same authorised snapshot. Week and Month candidates are evaluated through the last completed date. Today candidates, where available, retain Today's partial-period identity. The existing eligibility, coverage, feedback, ranking and deduplication rules apply. The service returns up to three primary actions, additional eligible actions, and separate general guidance. The action evidence explicitly carries its recommendation period and its own observation rules. It provides no new evidence for a historical checkpoint.

## Privacy and interpretation

Protected reads and writes use a current native Usage Access permit and the existing usage worker. The service rechecks authorisation before publication and checks request generation, collection scope, target revision, date and time zone around persistence. Usage history deletion removes derived checkpoints and advances the recovery cutoff in the same SQLite transaction. It preserves target preferences. Android app storage reset removes both the app database and preferences. The risk services keep no protected result cache and add no polling or scheduled calculations.

Trend, persistence and action selection are descriptive engineering outputs. They cannot establish clinical change, addiction recovery, cognitive improvement, statistical significance, causality or future outcomes.
