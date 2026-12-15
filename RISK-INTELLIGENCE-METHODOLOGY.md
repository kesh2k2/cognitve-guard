# CognitiveGuard Risk Intelligence methodology

## PDBRI v1.0

The Personalised Digital Behaviour Risk Index is a deterministic, research-informed engineering index for reflecting on recorded foreground behaviour. Higher scores represent stronger measured patterns under versioned reference rules. Lower scores carry no guarantee of wellbeing. The service provides no clinical diagnosis, addiction probability, cognitive impairment measurement or statistical confidence estimate.

### Research basis

- **Ryding and Kuss (2020)** reviewed passive methods for observing smartphone usage patterns. Their review supports measuring usage behaviour through logs and reports heterogeneous measurements and constructs. [Addictive Behaviors Reports](https://doi.org/10.1016/j.abrep.2020.100257)
- **Harris et al. (2020)** reviewed 78 self-report scales and found limitations in the reliability and theoretical grounding of many instruments. This is indirect context for keeping passive measurements distinct from self-report constructs. [Frontiers in Psychology](https://doi.org/10.3389/fpsyg.2020.00672)
- **Hartanto et al. (2023)** found no evidence associating objective screen time or screen-checking with deficits in their latent executive function measures. The study comprised 260 young adults and used specific inhibition, switching and working-memory tasks. [Attention, Perception, & Psychophysics](https://pubmed.ncbi.nlm.nih.gov/37188861/)
- **große Deters and Schoedel (2024)** used intensive longitudinal sensing to capture everyday patterns and compared several usage and wellbeing measures. The observed associations were generally small and depended on how the behaviours and outcomes were measured. [Computers in Human Behavior](https://doi.org/10.1016/j.chb.2023.107977)
- **Oulasvirta et al. (2012)** observed brief, repetitive checking in empirical smartphone studies. The CognitiveGuard rule operationalizes recorded visits and returns. Motive and habit strength lie outside the measurement. [Personal and Ubiquitous Computing](https://doi.org/10.1007/s00779-011-0412-2)
- **Carter et al. (2016)** found associations between portable device access or use in the sleep environment and sleep outcomes in children and adolescents. This offers indirect context for observing night-time activity. The reported associations provide no calibrated adult clock-time thresholds. [JAMA Pediatrics](https://doi.org/10.1001/jamapediatrics.2016.2341)

The references establish measurement context, including null and mixed results. All PDBRI thresholds, component and domain weights, sample targets, coverage gates and classification bands are project-defined engineering defaults. They require empirical calibration.

## Measurements and formulas

Let `f(x,a,b) = 100 × min(1, max(0, (x − a)/(b − a)))` with finite inputs and `b > a`. Invalid inputs produce a null result. For example, `f(45,15,60) = 66.666…`.

| ID | Calculation | Measurement and eligibility |
| --- | --- | --- |
| **U** | `f(D/T,1,2)` | D is mean daily completed foreground union duration on eligible dates, including observed zero-use dates. T is an optional finite positive daily target in the same unit. Targets are caller-supplied. |
| **N** | `0.7 f(Mn,15,120) + 0.3 f(Pn,0,1)` | Mn is mean active union minutes per fully observed local-date night bucket. Pn is the fraction of buckets with at least 15 minutes. The bucket comprises 00:00–06:00 and 22:00–24:00 on the same date. An overlap inside a bucket excludes that bucket. Observed zero-use buckets count. |
| **S** | `0.6 f(Sh,5,30) + 0.4 f(Qs,0.2,0.8)` | Sh is different-app switches per eligible visit-active hour. Qs is quick switches divided by switches. The reducer compares consecutive eligible completed visits, with gaps from 0 to 120 seconds inclusive. Quick switches have gaps of at most 30 seconds. Requires at least ten eligible transitions, ten switches and one eligible active hour under the default. The reducer counts same-app transitions toward its transition sample. |
| **C** | `0.6 f(Ch,2,15) + 0.4 f(Rc,0.1,0.6)` | Ch is repeated checks per eligible visit-active hour. Rc is repeated checks divided by eligible completed visits. A check is a positive-gap return to the same app within two minutes, with a return visit of up to five minutes. The broader rapid-return window is five minutes. Requires at least five eligible returns, 20 visits and one eligible active hour. |
| **L** | `0.6 f(Lm,30,120) + 0.4 f(Er,0.1,0.6)` | Lm is the longest continuous block’s active minutes. Er is extended-block active duration divided by all eligible block active duration. Gaps of up to 30 seconds may connect visits but contribute zero active time. An extended block has at least 30 active minutes and a prolonged block at least 60. Inconsistent active durations are rejected. |
| **F** | `f(FI,30,85)` | `FI = 100 × brief eligible visits / eligible visits`. A brief visit lasts up to five minutes. The result carries the existing one-decimal Fragmentation Index and uses its unrounded count ratio in the formula. Requires at least ten eligible completed visits. |
| **B** | `f(Δ,10,100)`, with `Δ = 100 × (Xc − Xb)/Xb` | Xc and Xb are completed foreground union durations across matched current and earlier local-date pairs. Requires at least three pairs. Zero baseline yields the absolute change and an unavailable relative score. A decrease yields a descriptive negative Δ and a bounded score of zero. |

Within N, duration gets more weight than the prevalence of qualifying nights. The two-component interaction and continuous measurements emphasize the magnitude of the main pattern while incorporating a share. The thresholds provide bounded reference spans and reuse existing event definitions where possible. For example, the continuous lower bound coincides with the existing extended-block threshold. A daily target is the user's chosen reference. App transitions, returns, duration and brief-visit share cannot establish cognitive task switching, compulsion, attention or sleep.

### Domains and display

`I = (S + C + F) / 3` and `R = 0.25 U + 0.25 N + 0.25 L + 0.25 I`.

Equal domain weights give each type of evidence the same maximum influence. Grouping the related interaction metrics limits their shared influence to a quarter of the composite. Statistical independence has not been established. The composite requires all four domains, the same effective dates and at least LIMITED quality in each domain. Behavioural Change is reported separately. Unavailable values contribute no points and their weights are never reassigned. Quality is a gate and a separate result.

The bands are LOWER for [0, 25), MODERATE for [25, 50), ELEVATED for [50, 75), and HIGH for [75, 100]. Classification uses full precision. The presentation helper floors to one decimal and preserves the original score if an experimental band boundary would otherwise be crossed. Component and domain contributions are calculated at full precision. The configuration allows a weight-sum tolerance of 10⁻⁹, corresponding to up to 10⁻⁷ points at the score ceiling per weighted sum.

For 360 average minutes and a 240-minute target, U is 50. For 90 mean night minutes and a qualifying share of 1, N is 80. For U = 60, N = 80, S = 70, C = 75, L = 40 and F = 65, I is 70. The contributions are 15, 20, 10 and 17.5, for a composite of 62.5 (ELEVATED). Changing B leaves this calculation unchanged.

### Effective periods and evidence

- **Today** carries elapsed observation status, descriptive activity and separate provisional duration. It has no completed assessment.
- **Week** spans seven rolling local dates through today, with up to six completed dates eligible for scoring. It is the primary assessment period.
- **Month** spans 30 rolling local dates through today, with up to 29 completed dates eligible for scoring. Interpret it over its own observation period.
- Day, visit and block metrics use fully observed completed dates with eligible provenance. An excluded date splits the cohort into separate contiguous runs. The visit reducers exclude boundary-clipped visits and continue to respect their adjacency rules. Continuous and elapsed-duration measures use the eligible part of clipped intervals.
- Night buckets qualify independently. An otherwise valid night can be scored with partial daytime coverage. Any difference between the effective night dates and the other domains suppresses the composite.
- Behavioural Change pairs each completed date with the corresponding date in the preceding rolling window using the existing matched-offset reducer. Both local dates need full observation, equivalent day lengths and completed provenance. Pairs crossing incompatible day lengths, such as a daylight-saving adjustment against a normal date, are excluded. The current window must be inside the snapshot’s comparison watermark.
- Exact duplicates are removed by the existing normalizer. Invalid records fail eligibility. Overlaps leave elapsed union available and suppress the interaction and continuous measures in the affected cohort. Night overlap is evaluated inside its own window. Aggregate-only and mixed dates carrying legacy totals are excluded from session-based scoring because aggregate totals cannot prove visit coverage. Provisional records are kept separate and excluded from scoring.
- The zero-activity state requires full eligible observation across the selected completed cohort. It preserves descriptive zeros. Undefined event ratios and the composite are unavailable. A genuine zero event count can yield a score of zero where its denominator, sample and observation are adequate.

### Evidence quality

`Qi = 100 × min(Ci, Ai, Pi)`. Ci is the observed fraction of relevant elapsed exposure. For U that is completed local-day time. For N it is the two night segments. For S, C, L and F it is the share of elapsed completed days in observation windows eligible for the pattern reducers. B uses matched elapsed windows against expected completed time. Ai is the minimum of `min(1, observed/target)` across the indicator's sample dimensions. Pi is 1 where eligible provenance and integrity can be established and 0 otherwise. Qualification requires at least 70% relevant coverage and any stricter reducer or fully observed window rule.

| Sample | Minimum | Target |
| --- | ---: | ---: |
| Week days or night buckets | 3 | 6 |
| Month days or night buckets | 7 | 21 |
| Switches | 10 | 30 |
| Eligible active minutes for switching or checking | 60 | 180 |
| Checking visits | 20 | 60 |
| Fragmentation visits | 10 | 30 |
| Comparable historical date pairs | 3 | 6 |

STRONG starts at 85, LIMITED starts at 70 and WEAK is below 70. For example, 90% coverage with 15 of 30 target switches and 120 of 180 target active minutes gives quality 50 with eligible provenance. The switching score can be available with a quality warning. The interaction domain inherits its weakest component's quality and the composite inherits its weakest domain's quality.

## Synthetic sensitivity analysis

The deterministic fixtures vary one pattern at a time from a mixed case. The threshold variants scale all normalization bounds and the qualifying-night duration by 0.8 or 1.2, with proportion and percent caps. The domain variant uses U/N/L/I weights of 30/20/30/20%. Quality, eligibility and classification boundaries are held fixed. Table values are rounded for this analysis. Cells show score, band and largest contributing domain. The all-zero contribution case has a four-way tie.

| Pattern | Default | Bounds −20% | Bounds +20% | Alternative weights |
| --- | --- | --- | --- | --- |
| Low observed activity | 0.2 Lower I | 0.5 Lower I | 0.0 Lower (tie) | 0.2 Lower I |
| High target-relative usage | 69.2 Elevated U | 82.7 High U | 53.6 Elevated U | 70.3 Elevated U |
| High night-time usage | 61.7 Elevated N | 80.8 High N | 49.0 Moderate N | 59.3 Elevated N |
| Frequent switching | 61.3 Elevated N | 82.8 High N | 46.7 Moderate N | 59.1 Elevated N |
| Frequent checking | 61.5 Elevated N | 83.3 High N | 46.9 Moderate N | 59.2 Elevated N |
| Highly fragmented usage | 60.4 Elevated N | 81.1 High N | 45.6 Moderate N | 58.4 Elevated N |
| Extended continuous usage | 69.2 Elevated L | 87.2 High L | 57.2 Elevated L | 70.3 Elevated L |
| Mixed elevated patterns | 56.7 Elevated N | 79.6 High N | 41.5 Moderate N | 55.3 Elevated N |
| Missing target | Unavailable | Unavailable | Unavailable | Unavailable |
| Weak switching evidence | Unavailable | Unavailable | Unavailable | Unavailable |

| Indicator or scenario | Default | Bounds −20% | Bounds +20% |
| --- | ---: | ---: | ---: |
| U, mixed | 50.0 | 87.5 | 25.0 |
| N, mixed | 80.0 | 95.0 | 70.0 |
| S, mixed | 44.0 | 61.3 | 32.4 |
| C, mixed | 41.4 | 56.0 | 31.6 |
| L, mixed | 50.0 | 69.5 | 37.0 |
| F, mixed | 54.5 | 81.8 | 37.5 |
| B, matched change | 50.0 | 65.3 | 39.8 |
| U, high usage | 100.0 | 100.0 | 73.6 |
| N, high night usage | 100.0 | 100.0 | 100.0 |
| S, frequent switching | 100.0 | 100.0 | 95.5 |
| C, frequent checking | 100.0 | 100.0 | 96.7 |
| L, extended activity | 100.0 | 100.0 | 100.0 |
| F, highly fragmented usage | 100.0 | 100.0 | 87.5 |
| S, weak evidence | 14.4 | 21.4 | 9.8 |

The alternative weights leave individual scores unchanged. Every elevated scenario crosses at least one classification boundary under a threshold variant. Night remains the largest contributing domain in the switching, checking and fragmentation scenarios because each alone supplies one-third of I. The missing-target and weak-evidence cases stay gated. These are synthetic sensitivity checks. Future validation requires representative samples, independent measurement and outcome definitions, calibration and holdout cohorts, and checks for within-person reliability, observation bias, device differences and boundary stability.

## Authorisation and privacy

The separate [Risk history and trend methodology](RISK-HISTORY-AND-TREND-METHODOLOGY.md) covers demand-driven checkpoint storage, target configuration, historical comparisons and the integrated insight service.

A single authorised range snapshot covers the selected period and earlier dates. The service rechecks the native Usage Access permit after calculation and checks the shared history revision, local date, time zone and caller request generation before returning the assessment. The request includes the period, target and model. Changing these via the consumer service supersedes any pending result. The result retains aggregate evidence and measurement identities for explanation. Calculations are local and the service performs no storage or network operations.
