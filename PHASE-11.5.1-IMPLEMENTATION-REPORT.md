# Phase 11.5.1 implementation report

December 14, 2026

## Scientific knowledge base update

The latest evaluation build contains **80 personalised recommendation entries**, **82 behaviour detectors**, **six general tips** and **16 verified references**. It uses one offline pipeline for Dashboard and Personal Insights. [Current methodology and full knowledge base](RECOMMENDATION-METHODOLOGY.md)

- **Practical actions lead the cards.** A long night stretch can prompt putting the phone out of reach before intended bedtime. Short return visits can prompt checking optional updates earlier. Frequent switches with mostly longer gaps suggest simplifying one multi-app activity. Frequent short-gap switches suggest finishing a step first. More accumulated daily use can prompt swapping one optional phone activity, even when no individual stretch qualifies for a screen break.
- **Context affects eligibility and rank.** App-growth and checking advice requires the same app and matched elapsed window. The peak-hour combination requires the same recorded hour. An extended stretch and quick switching must co-occur in the same block. Source classification and scope govern scientific applicability. Frequency and gap duration are distinct measurements. The final score and diversity tolerance are documented in the methodology.
- **General guidance is available in a separate expandable section.** Its six tips do not consume personalised positions. The existing actions for Helpful, Not relevant, Dismiss and Reset continue to use local rule IDs. The earlier matched-day reduction feedback ID applies to its consolidated action.
- **Verification.** TypeScript passed, followed by 65 tests across five focused Jest suites covering the engine, insight cards, Dashboard service, Dashboard UI and permission navigation. The offline Android release build passed with release lint excluded, and Android Build Tools verified APK Signature Scheme v2 for API 30. Full regression and physical-device evaluation remain deferred.
- **Latest APK.** [app-release.apk](android/app/build/outputs/apk/release/app-release.apk) · 37,374,628 bytes · development signing · `arm64-v8a` and `armeabi-v7a` · SHA-256 `0f25023ca1b0264e5415e919b4bb4785a7f38eb2aac57284f167405e7726460f`. The packaged Hermes bundle contains the new general guidance, action disclosure and same-app matching paths.

The supplied brief ends mid-sentence in its final section. The implementation follows the preceding autonomy requirements and leaves all suggested actions optional.

## Original 64-rule rollout

CognitiveGuard began generating offline recommendations from completed usage records with **64 rules across 11 categories**, including six combined patterns. The Dashboard displayed up to two suggestions. **Your Personal Insights** introduced Today, Week and Month views, category filters, expandable evidence, supporting analytics and local feedback.

## Previous behaviour

The Dashboard built a fixed sequence of observations and kept the first entries in two categories. App connections and one weekly suggestion could take the available positions regardless of the strength of other evidence. The Digital Summary used a separate small set of templates and grouped different observations under the same advice. A shared pipeline now evaluates the eligible registry and orders the results from the evidence. The Behaviour Intelligence detail screen continues to show its existing descriptive observations and measured evidence.

## Implementation

| Area | Files |
| --- | --- |
| Evidence model and extraction | Added `recommendationTypes.ts`, `recommendationEvidenceService.ts`, `recommendationEvidenceHelpers.ts`, `recommendationPatternEvidence.ts`, `recommendationTimingEvidence.ts`, `recommendationHistoryEvidence.ts` and `recommendationSwitchEvidence.ts` under `src/services/recommendations/`. |
| Eligibility, ranking and wording | Added `recommendationConfig.ts`, `recommendationRegistry.ts`, `recommendationRankingService.ts`, `recommendationEngine.ts`, `recommendationActions.ts`, `recommendationMessageBuilder.ts` and `recommendationReferences.ts` in the same directory. Added `recommendationFeedback.ts` for local preference validation. |
| Dashboard integration | Updated `dashboardService.ts`, `dashboardTypes.ts`, `DashboardScreen.tsx`, `DashboardEvidence.tsx` and `DashboardExplore.tsx`. Retired `personalisedInsights.ts`, the former fixed-order Dashboard generator. |
| Behaviour and permissions | Updated `behaviourIntelligenceService.ts`, `behaviourTypes.ts`, `switchingAnalytics.ts`, `useBehaviourIntelligence.ts` and `UsageAccessGate.tsx` to reuse the current range snapshot, carry the same coverage into comparisons and invalidate protected evidence on access or history changes. |
| Personal Insights and navigation | Added `RecommendationCards.tsx` and `recommendationDestinations.ts`. Updated `BehaviourSummaryScreen.tsx`, `BehaviourIntelligenceScreen.tsx`, `BehaviourInsights.tsx`, `HourlyAnalyticsScreen.tsx`, `NightTimeAnalyticsScreen.tsx` and navigation `types.ts`. Existing Hourly and Night-time screens now also accept an all-app scope. |
| Persistence | Updated `localPreferences.ts`, `PreferencesProvider.tsx` and Android `AppSettingsModule.kt`. Feedback uses the app-private settings store. |
| Verification and documentation | Added `recommendationEngine.test.ts`, `RecommendationCard.test.tsx` and `RECOMMENDATION-METHODOLOGY.md`. Updated the Dashboard service, Dashboard UI and permission-navigation test expectations for the new experience. |

### Evidence and selection

Each evaluation starts with one authorised snapshot and reuses the existing completed-session, usage comparison, baseline, hourly, night-time, continuous-usage, fragmentation, reopening and app-switching calculations. Measurements retain source, period, eligible sample, coverage, application identities and comparison values. App-pair totals and directions come from the same aggregation as the Switching Map. The denominator for pair shares is all eligible switches over the same period.

Historical baseline advice uses reliable completed days, with at least three in both samples. Metrics outside the existing baseline, such as night use, repeated checking, quick switching and app-pair trends, compare fully tracked dates matched by weekday. A zero denominator produces no relative change. A documented zero in an otherwise reliable baseline can support a newly recorded night pattern. Current-day usage compares only complete matched elapsed portions.

The ranking uses per-rule strength and sample thresholds. It weights magnitude, frequency, persistence, recency and actionability at 30%, 20%, 20%, 15% and 15%. Evidence quality scales the result. Shared groups and action text suppress repetitions and opposing suggestions. Combined cards require every component to qualify and use the weakest contributing signal when scoring. The long-block combination additionally verifies that the eligible switches occurred within the same extended block. The [methodology](RECOMMENDATION-METHODOLOGY.md) includes all rule IDs, thresholds, calculations, sample evidence, expected messages and limitations.

### Presentation and feedback

Personal Insights extends the Digital Summary route. Cards show observations, measurements, optional actions and supporting analytics. Expanding a card reveals the source, period, count, coverage, data limitations and comparative bars where supported. The existing themes supply semantic colours for Light, Dark and System. The Dashboard keeps its other cards and Switching Map preview. View All Insights opens the period of the leading Dashboard suggestion, and other periods remain selectable.

Helpful and Not relevant adjust ordering. Dismiss hides the rule until reset. The store saves a bounded mapping of rule ID to feedback choice. It stores no usage measurements, app identities or recommendation history. Reset insight feedback is available on the Personal Insights screen. Tracking-quality messages remain independent of feedback.

### Refresh and privacy

The engine runs locally. The Dashboard reuses its existing snapshot and refresh schedule. Personal Insights uses the Behaviour Intelligence screen's focused refresh and memoizes display selection by snapshot and feedback. A weakly keyed snapshot cache reuses daily calculations across the Dashboard's Today and Week evaluations. App labels use the existing metadata batch and cache. The native usage query, polling architecture and tracking algorithms remain the existing ones. Usage Access revision, history revision and stale request checks guard protected evidence before it can be presented again.

## Science and remaining limits

The local registry includes nine verified references. Work-task switching experiments inform conditional wording about unfinished activities, experimental syntheses on planning and self-monitoring inform optional actions, and professional sleep-hygiene guidance supports conditional suggestions relative to intended bedtime. The methodology includes population limitations and distinguishes findings from app-specific thresholds. [Leroy’s work-task experiments](https://www.sciencedirect.com/science/article/pii/S0749597809000399), [Harkin and colleagues’ meta-analysis](https://pubmed.ncbi.nlm.nih.gov/26479070/), [Gollwitzer and Sheeran’s meta-analysis](https://doi.org/10.1016/S0065-2601(06)38002-1), [AASM sleep guidance](https://sleepeducation.org/healthy-sleep/healthy-sleep-habits/)

Private app content, task purpose, voluntary versus necessary use, actual bedtime, visual attention, cognitive performance and personal goals are unavailable from the recorded measurements. Rules requiring these inputs are unsupported. Reduced usage is described as an observed change and leaves its value to the user. The night recurrence rule counts local dates, so one night can contribute to two dates. Conservative quality gates may leave a sparse or partially tracked period with only the descriptive overview. Threshold calibration, low-memory device profiling and hands-on theme and navigation verification are deferred.

## Synthetic integration example

The build-readiness smoke check fed the Dashboard mapper 17 completed four-minute visits alternating between **Reader** and **Notes**, with a 15-second gap. The map and recommendation evidence both returned **16 switches**, split **8 each way**. The app-pair candidate reported **100% of eligible switches** for that pair. The combined candidate used the same 16 transitions inside a measured **68-minute active block** and offered an optional pause at a stopping point. These outcomes came from the synthetic fixture, and normal ranking still determined which candidates occupied the Dashboard slots.

## Build-readiness results

| Check | Result |
| --- | --- |
| TypeScript | `node_modules/.bin/tsc.cmd --noEmit` passed. |
| Integration smoke check | The Dashboard mapper, existing Switching Map, recommendation evaluation and message construction ran with a synthetic completed-session snapshot. Counts and active block duration matched. |
| Android release | Offline Gradle release assembly passed using the existing Gradle cache. Gradle compiled Kotlin and packaged the Hermes release bundle. The release-lint tasks were excluded, as in Phase 11.5. Gradle reported existing compatibility deprecations. |
| APK artifact verification | Android Build Tools identified `com.cognitiveguard` version `1.0` (code `1`) for `armeabi-v7a` and `arm64-v8a`. The APK signature verified with v2 for Android 11 (API 30). The embedded 2,249,452-byte Hermes bundle contains the Personal Insights title, the combined switching rule and the feedback bridge name. |
| Deferred | The prepared Jest cases and the full regression suite were left for Phase 11.6. Device installation, launch, offline interaction and end-to-end permission and history transitions remain unverified. |

**Original APK before the knowledge base update** · 37,340,912 bytes · development-signed evaluation build.

**SHA-256** · `5bb1e304d1634053d0b4753f5f54cc4d95ec619cc428193a1bb28a9875971279`

## Phase 11.6 verification coverage

| Area | Prepared verification |
| --- | --- |
| Evidence and eligibility | New cases cover completed records, Map directions and denominators, missing evidence, overlapping and duplicate records, clock changes, incomplete coverage, provisional activity, observed zero and matched historical days. |
| Ranking and claims | New cases cover stable ties, duplicates and conflict groups, dismissal, combined eligibility, positive night changes and reference IDs. Review card copy for autonomy and scientific boundaries. |
| Native lifecycle and integration | Existing Dashboard and permission-navigation cases now use Personal Insights. Exercise revoked permission during a read, restoration with a fresh snapshot, history deletion while cards are open and feedback persistence and reset on Android. |
| Presentation and existing features | New cases exercise themed cards, System appearance resolution, analytics links and evidence disclosure. Evaluate both palette families, enlarged type, the narrow-phone Dashboard, chart disclosures and the Switching Map on-device. Verify profile, appearance, privacy and animations through their existing entry points. |
