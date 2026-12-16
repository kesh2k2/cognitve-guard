# PDBRI 1.1 coverage-aware methodology proposal

**Status** Proposed for review. The evaluation runs on local fixtures. CognitiveGuard continues to use PDBRI 1.0 in production.

## Why the current assessment is often unavailable

PDBRI 1.0 requires fully observed local dates for usage intensity and pattern metrics. A single unknown millisecond makes an otherwise well-observed date ineligible. Night windows qualify independently, and the composite requires the same dates in each of its four domains. High elapsed coverage can coexist with no common cohort. This is distinct from a genuinely observed zero or a failure to query the selected period. The existing [Risk Intelligence methodology](RISK-INTELLIGENCE-METHODOLOGY.md) defines the formulas and samples.

### Android 11 evidence supplied for this phase

The device reported weekly observation coverage of 96.5%, zero eligible completed dates, zero evidence quality, and zero invalid, duplicate or overlapping records. The daily reference target was four hours, and the previous completed-period display reported 47 h 44 min. These totals do not attribute foreground use to individual dates or to their certified windows, so they cannot yield a coverage-aware indicator or composite.

| Local date | Observed ms | Expected ms | Missing ms | Gaps | Coverage for display |
| --- | ---: | ---: | ---: | ---: | ---: |
| Dec 10, 2026 | 85,458,274 | 86,400,000 | 941,726 | 23 | 98.910039% |
| Dec 11 | 84,325,057 | 86,400,000 | 2,074,943 | 39 | 97.598446% |
| Dec 12 | 77,724,759 | 86,400,000 | 8,675,241 | 55 | 89.959212% |
| Dec 13 | 83,204,953 | 86,400,000 | 3,195,047 | 35 | 96.302029% |
| Dec 14 | 84,655,481 | 86,400,000 | 1,744,519 | 36 | 97.980881% |

Dec 15 diagnostics were unavailable. Dec 16 was in progress and is outside the completed-date assessment. The five disclosed dates average 96.150121% elapsed coverage. The separately reported 96.5% describes the device's weekly observation and does not establish Dec 15 exposure, gap placement, or night eligibility.

| Daily threshold | Unknown time allowed on a 24-hour date | Passing disclosed dates |
| ---: | ---: | --- |
| 90% | 144 min | 4 · Dec 10, 11, 13, 14 |
| 95% | 72 min | 4 · Dec 10, 11, 13, 14 |
| 97% | 43.2 min | 3 · Dec 10, 11, 14 |
| 98% | 28.8 min | 1 · Dec 10 |
| 99% | 14.4 min | 0 |
| 100% | 0 min | 0 |

Eligibility used exact integer comparisons. Dec 12 falls below 90% and Dec 14 falls below 98% before display rounding. The 95% rule admits the same disclosed dates as 90% while halving the maximum amount of unknown time on a normal date. On its own, 95% still permits up to 72 minutes of unknown time. The four qualifying disclosed dates supply at most 65.131899% of full Week exposure if those are the only usable dates. A composite needs additional qualifying evidence. Device aggregates cannot establish whether it exists.

## Eligibility rules proposed for replay

Let `D` be the half-open interval between consecutive local midnights and `O` the union of verified observation intersected with `D`. Use actual elapsed milliseconds. On a typical DST change a local day is 23 or 25 hours, and some zones have non-hour shifts. For a threshold `p`, test `100 × |O| ≥ p × |D|` before rounding. Use the app's existing Android and JavaScript calendar agreement checks and discard a stale snapshot when its date, zone, access or collection scope changes.

1. Admit a completed date to the daily candidate set at **95%** elapsed coverage and with its largest contiguous unknown interval **at most 60 minutes**. Total unknown time is already limited by the fraction. Apply both checks to the exact observed intervals. Never merge across a positive unknown gap. Track gap count for diagnostics. A small count is no assurance of representativeness, and many short gaps can remove disproportionately many transitions.
2. Apply an independent **90%** night exposure gate and **30-minute** maximum contiguous unknown interval inside either night segment. The regular eight-hour night can still contain 48 unknown minutes in total. Separate adjacent calendar-night segments by their actual daytime interval and cap gaps within their own scope. These limits bound concentration and maintain a separate check for a part of the day where the same gap is proportionally much larger.
3. Enforce completed session provenance, collection cutoff, eligible local-date scope and absence of unsettled usage in the candidate dates. Deduplicate exact copies. The initial replay withholds the candidate for invalid records or unresolved overlapping completed sessions. A duration union can remain descriptive despite an overlap. It provides no assurance that visits can be ordered reliably. Unknown provenance and aggregate-only totals supply no visit or uncertainty evidence. Maintain the underlying shared observation and usage definitions.
4. Report daily and night eligibility independently. For a composite, take the **intersection of valid daily and night dates** and recalculate every domain on it. Independent measurements outside the intersection can be shown with their own window label in a later UI design. Never combine independently scored values over distinct date sets as one assessment. Continue to apply sample eligibility, quality and integrity after taking the intersection.

The largest gap among `g` gaps and `G` missing milliseconds lies between `ceil(G/g)` and `G`. The four 95%-passing disclosed dates have less than 60 minutes missing in total, so each would meet the proposed daily cap. Their night exposure, continuous runs and visit samples remain unknown. The caps are engineering loss limits. Their selection is provisional and should be tested against real aggregate gap distributions and replayed loss patterns.

## Usage intensity and night uncertainty

For any eligible scope `W` (day or night), let `V` be the union of validated completed foreground intervals, `o = |O ∩ W|`, `E = |W|`, `g = E − o`, and `u = |V ∩ O ∩ W|`. A visit contributes to `u` only inside certified observed intervals. Time outside those intervals has no confirmed activity state. Given integrity within the observed portion and one elapsed timeline, at least `u` and at most all `g` missing milliseconds can be active. The resulting interval is `[u, min(E, u + g)]`. Known inactivity already within `O` cannot add to the upper endpoint. Exact observed zeros can be distinguished from a zero lower endpoint under partial observation. This is a deterministic range conditional on the quality of the observations.

For `k` common eligible dates, average each endpoint with the same denominator `k`. Let `f(x,a,b) = 100 × clamp((x − a)/(b − a), 0, 1)`. For a positive daily target `T`, apply the existing monotone transform `U = f(mean daily usage / T, 1, 2)` to both mean endpoints. No target makes U and the composite unavailable. A single U score is defensible if the unrounded normalized interval collapses, including saturation. For example, with a four-hour target and mean recorded use of 300 minutes plus 30 mean unknown minutes, U is **25 to 37.5**. With 480 minutes already recorded, U is **100** at both endpoints.

Calculate night coverage from the unchanged local-clock buckets `00:00–06:00` and `22:00–24:00` on each date. Compute bounded mean night minutes and a qualifying-date fraction from the same night cohort. At least 15 observed active minutes makes a night definitely qualifying. An upper bound of less than 15 makes it definitely below the threshold. The remaining cases may qualify. Use `[definitely qualifying / k, possibly qualifying / k]`. With positive fixed weights and monotone terms, apply `N = 0.7 f(mean minutes,15,120) + 0.3 f(qualifying fraction,0,1)` at the lower and upper endpoints. Both extrema can be attained by assigning all unknown night time to inactivity or activity respectively, conditional on scope and provenance. For six nights with one recording 10 minutes and allowing up to 20 and five fully observed zero nights, the night-mean normalization stays zero and N is **0 to 5**, due to the qualification uncertainty. Daily coverage alone cannot establish observed night behaviour.

## Pattern indicators and evidence quality

| Indicator | Measurement over observed runs | Whole-cohort interpretation under missing time |
| --- | --- | --- |
| S · App switching | Count eligible consecutive different-app switches and quick switches inside one observed run. Use switches per complete eligible visit-active hour and quick switches per switch. Keep the existing 120-second and 30-second definitions. | Both numerators and denominators change when unseen visits or boundaries are restored. Use the observed-window estimate. The replay uses a conservative score range of 0–100 for a missing portion. |
| C · Repeated checking | Count same-app returns inside one run. Keep the existing five-minute return and two-minute repeated-check gaps, positive-gap check, and five-minute return-visit limit. Use complete eligible visit-active hours and complete eligible visits. | Missing visits can break, create or obscure eligible sequences and alter both following denominators. Use the observed-window estimate and a conservative range of 0–100. |
| L · Continuous usage | Segment on every unknown interval before applying the existing maximum 30-second observed separation rule. Use the observed maximum active block and extended active duration over total observed eligible block activity. Reliable clipped fragments can contribute elapsed time. | The largest known block is a lower bound on the maximum for the same cohort. The replay uses `0.6 f(observed maximum minutes,30,120)` as a conservative L lower score bound and 100 as the ceiling. The extended-share term can move in either direction and supplies no tighter general bound. |
| F · Fragmentation | Pool brief complete visits (at most five minutes) over complete eligible visits within observed runs. Use the unrounded ratio. | Loss can shorten a recorded fragment or remove a visit from eligibility. The complete-visit estimate can move either way. Use a conservative range of 0–100. |

The current reducers exclude clipped visits where the metric depends on a complete visit. A clipped row also cannot be skipped to manufacture a direct transition. Active duration or visit counts pooled across runs must keep the underlying event denominators. Unknown gaps may occur around unlocks, rapid activity changes or device transitions. For example, the replay loses some daytime visits and raises the reported switches per eligible active hour because it loses an even larger share of the denominator. An availability gate based on elapsed time does not quantify this selection bias. Whole-cohort range endpoints for S, C, L and F are conservative envelopes. They need not be jointly attainable and supply no sampling confidence level.

Keep `Q_i = 100 × min(C_i, A_i, P_i)`. `C_i` uses certified exposure on the **common cohort** over all relevant completed exposure in the **selected period**. For N use corresponding night exposure. Removing a date reduces the numerator and leaves its expected exposure in the denominator. `A_i` is the smallest capped ratio of actual to target sample. `P_i` is 1 for eligible integrity and provenance and 0 otherwise. Keep the existing 70 coverage and composite-quality gates and Strong threshold of 85. A high quality score measures exposure, provenance and sample adequacy. Selection bias and interval width are separate.

| Configured sample | Minimum for measurement | Target | Minimum count or time for 70% target adequacy |
| --- | ---: | ---: | ---: |
| Week completed dates or night buckets | 3 | 6 | 5 |
| Month completed dates or night buckets | 7 | 21 | 15 |
| Switches | 10 | 30 | 21 |
| S or C eligible visit-active minutes | 60 | 180 | 126 |
| C completed visits | 20 | 60 | 42 |
| F eligible visits | 10 | 30 | 21 |
| B historical pairs | 3 | 6 | 5 |

Keep the reducer gates for at least ten eligible transitions, at least five eligible same-app returns within the broader return rule, and at least one session for L. Actual elapsed exposure can be more restrictive than the sample table. With ordinary dates, at least five Week dates are needed for 70% exposure. Month needs at least 21 fully observed dates or potentially 22 when all admitted dates are at 95%. For example, 21 of 29 dates observed at exactly 95% provide about 68.79% period exposure. Conversely 11 switches can yield an eligible switching measurement but only 36.67 points of sample quality, before other quality constraints. Evidence must pass in every required domain.

## Composite, presentation and use of history

Preserve `I = (S + C + F)/3` and `R = 0.25 × (U + N + L + I)`. Require all six composite indicators, all four domains, shared dates and minimum domain quality of 70. The interaction and composite inherit the weakest contributing quality. Missing evidence yields an unavailable result, with the denominator and weights unchanged.

For an eligible cohort the non-negative weighted sum of lower endpoints is a lower bound and the weighted sum of upper endpoints is an upper bound. This follows by multiplying each indicator inequality by its weight and adding. Use the same rule for I and R. A common cohort missing an entire date has no complete-selected-period range from this calculation. When every completed date belongs to the cohort, eligible endpoint ranges apply to the whole selected completed period. U and N use tight exposure-based bounds conditional on the records. The remaining indicator envelopes can make the composite range broad, even when exposure is high. A collapsed interval supports a point. A nonzero interval whose unrounded endpoints share a band supports that band with its range. For an interval crossing 25, 50 or 75, show the range and a multiple-band explanation, with no definitive band. Scope the text to the dates assessed. The current scalar gauge stays unavailable where the evidence yields an uncertain range until an interval presentation is approved.

The replay also computes a diagnostic index for the observed windows with the existing weights and reducers. It uses recorded daily and night quantities and pattern estimates in the observed runs. This is useful for replay comparisons. Its point and band do not establish whole-period risk or supply a lower bound on the composite. The proposed first release would show observed measurements alongside range and readiness diagnostics and reserve the scalar gauge for a defensible point. Keep Today descriptive.

For Personal Baseline Deviation retain fully observed compatible date pairs as the default in this proposal. Reuse the collection cutoff, provenance, comparable sample minimum, comparison watermark, and existing zero-baseline rule. B remains outside R. A prospective observed-window comparison can pair equivalent local-clock offsets with the same offset-change and fold structure, intersect the observation masks, and measure both sides on that identical overlap. Require meaningful paired exposure and at least the current three valid pairs before any eligible result. Use the existing full exposure and quality denominators before displaying a comparison. Report it as a comparison of matched observed windows. In replay, two 60-minute visits at the same local time appear as 40 vs 60 minutes when differently placed gaps are ignored. Intersecting the masks yields 40 vs 40 across 23 h 20 min of common exposure. A zero prior yields an absolute difference and no relative score. If a later analysis bounds genuinely comparable complete totals `[Clo, Chi]` and `[Blo, Bhi]` with `Blo > 0`, relative change is bounded by `[100(Clo/Bhi−1), 100(Chi/Blo−1)]`. A baseline interval touching zero cannot support a finite general percentage range. A change range spanning zero cannot establish a direction.

### Checkpoints and retrospective evaluation

Use version `1.1` and a distinct canonical configuration and measurement identity including coverage caps, window definitions, cohort selection, observation-mask semantics, uncertainty rules and exposure denominators. The existing compatibility checks already distinguish model versions, configurations, measurements, target identities, scope, period and zone. Existing aggregate coverage and cohort-fraction tolerances alone cannot establish compatible time-of-day sampling. Keep partial-date ranges out of scalar trend and persistence until compatible exposure can be demonstrated. Continue comparing eligible, non-overlapping, comparable point results within each version.

Keep historical 1.0 reads and target revisions intact. Add a separate versioned payload for 1.1 intervals and cohort metadata if persistence is approved. Reuse the SQLite table and generation-bound write architecture where compatible. The current validator expects scalar component, domain and band identities, so interval payloads require additive validation and migration tests. Preserve old payload readers, and audit per-period retention so introducing a second model cannot evict old rows unexpectedly. Give 1.1 distinct checkpoint identities and retain model-specific compare filters. Use authorised aggregates only. Retrospective scenarios must identify the methodology and target basis explicitly, stop at the original local reference boundary and remain separate from recorded checkpoints. A scenario with a known straddling visit or unrecoverable provenance remains unavailable.

## Controlled sensitivity results

The eligible synthetic control has six Week or 29 Month dates, 126 minutes recorded per date, a 60-minute target, and fully matched earlier dates. The strict and candidate controls produce 84.450549, High. Masked comparisons use the same known data before removal. A retained synthetic source visit crossing a removed interval is clipped to each observed run. No event is inferred through the break. These runs stress observation loss and do not model how often Android preserves the adjacent event fragments.

| Week replay relative to the full control | Common dates | Observed diagnostic index | Eligible-cohort range | Interpretation |
| --- | ---: | --- | --- | --- |
| Fully observed control | 6 | 84.45 High | 84.45 | Strict and candidate agree |
| One 53.28-minute noon gap per date | 6 | 84.45 High | 55–95 | U saturated and N unchanged. Pattern uncertainty crosses the Elevated and High boundary. |
| Same gaps at 04:00 | 0 | Unavailable | Unavailable | Daily coverage is still 96.3%. Every night fails its gate. |
| 45 seconds into a morning visit, remove 1 minute, plus 20 minutes inside the night visit on each date | 6 | 72.19 Elevated | 37.19–95 | Recorded index falls 12.26 points. Uncertainty spans Moderate through High despite 95.83 quality. |
| One 70-minute noon gap on one date | 5 | Eligible on five-date cohort | No full-period bound | Daily fraction passes 95%, and the maximum gap cap removes that date. |
| Two 35-minute noon gaps on one date | 6 | Eligible at 95% | Applies to all six dates | At 97% or stricter only five dates pass. The elapsed coverage is identical to the single-gap case. |
| Five supplied daily totals, daytime synthetic gaps and sixth day masked | 4 | Unavailable | Unavailable | Insufficient shared selected-week exposure at the 4-hour target. This is a synthetic placement experiment. |

| Indicator | Full control | Active/night-masked diagnostic | Difference |
| --- | ---: | ---: | ---: |
| U | 100.00 | 75.42 | −24.58 |
| N | 80.00 | 66.67 | −13.33 |
| S | 54.29 | 100.00 | +45.71 |
| C | 79.12 | 100.00 | +20.88 |
| L | 80.00 | 46.67 | −33.33 |
| F | 100.00 | 100.00 | 0.00 |
| B | 100.00 | Unavailable | The current fully observed pairs are lost. |

In the active/night mask case, U uses 105.25–126.25 daily minutes and N uses 70–90 night minutes. The long block falls from 90 to 40 verified minutes. A separate 35-minute night gap passes the 90% fraction but fails the 30-minute cap. Separate replays also cover inadequate interaction samples, zero use, bad records, missing targets and 23- and 25-hour local dates with 7- and 9-hour night windows.

## Recommended implementation sequence

Approve the 95% daily fraction, 60-minute daily cap, 90% night fraction, 30-minute night cap, common cohort, exposure denominators and interval semantics as a **shadow evaluation policy** first. Compare 90–100% daily candidates and caps on representative authorised aggregate diagnostics. Record eligibility, interval widths, sample survival, band stability, selected-hours distribution and discrepancies against matched complete-snapshot replays. Assess day and night separately by device, Android version, gap placement, observation density and local-clock change. Resolve the range presentation and retention policy before any activation. Keep the 1.0 checkpoint and recommendation contracts throughout the shadow phase.

This experiment supports engineering trade-offs around availability and missingness. It provides no clinical threshold or outcome calibration, no guarantee of behavioural representativeness, and no probability that a user is in a particular risk band. Validation beyond replay would need independent measurement, representative devices and users, repeated within-person observations and outcome definitions specified in advance.
