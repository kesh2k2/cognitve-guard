# Scrolling behaviour feasibility

## Status

The debug diagnostic collector is implemented. Physical feasibility is pending. On this checkout, `adb devices -l` reported an empty device list. No third-party app version, scroll event, background run, or performance sample was measured on a Samsung device.

## Existing Android infrastructure

CognitiveGuard already registers `CognitiveAccessibilityService` in its manifest and registers the normal Accessibility React Native package in `MainApplication`. The shared service XML declares scroll and window-state events and keeps `canRetrieveWindowContent="false"`. The legacy `ContentConfig.EVENT_PROCESSING_ENABLED` and default tracking flag are off. Its consent preferences, rate filter, classifier path, and disabled TypeScript presentation are separate from this investigation.

The diagnostic reuses the service binding lifecycle, the screen on/off and unlock receiver, the existing screen and keyguard eligibility checks, and the supported package mapping. The launcher queries already present in the manifest support the installed-app picker where Android exposes a package. The diagnostic activity is registered only in the debug source set. The release variant links a no-op hook and has no diagnostic collector or activity. The usage permission and deletion lifecycle continues to protect the separate usage and risk stores. Scroll diagnostics use neither store and hold no data that can be reconstructed from either store.

## Collection and privacy

1. The tester explicitly enables diagnostics, selects visible supported packages, confirms separate test consent, and starts a timed run. Permission must be granted manually in Android Settings and the existing service must be bound, with device-state observation operating. Consent, configuration and results stay in memory.
2. During a run the debug service requests `TYPE_VIEW_SCROLLED` and `TYPE_WINDOW_STATE_CHANGED`. It sets the debug notification timeout to zero to avoid deliberately adding a batching delay. Android or an app may still coalesce, omit, or deliver callbacks late. The debug subscription is disabled outside active sessions. [Android ServiceInfo reference](https://developer.android.com/reference/android/accessibilityservice/AccessibilityServiceInfo)
3. For eligible callbacks the diagnostic reads event type, event uptime and package identity only. Window events establish an inferred foreground attribution, and accepted scroll events must match it. An unknown or unselected package is used to end or reject attribution and contributes only a count when relevant. Its identity is never retained. Detecting a different selected app starts a separate observation segment. [Android AccessibilityEvent reference](https://developer.android.com/reference/android/view/accessibility/AccessibilityEvent)
4. Screen-off or lock stops the current run. An expired run, known observation break, service interruption, or permission/consent loss prevents a candidate episode from continuing across that boundary. The service observes Android's accessibility setting and unbind lifecycle, and checks current entitlement before showing results. A revocation or diagnostic disable discards the running and completed summaries and test state. A new run after rebind requires fresh test consent.
5. The app displays aggregate results in the debug panel for manual recording. It does not export event timestamps, log event data, send network requests, inspect UI content, write a database, or alter accessibility capabilities. No raw AccessibilityEvent object is retained.

### What the measurements represent

Android defines a scroll accessibility event as a view scroll signal. A single swipe can lead to zero, one or multiple callbacks, and a callback can arise from inertia or an automatic change. The app cannot identify the reason for an individual event from this metadata. Event timestamps are compared in the uptime clock domain, with no wall-clock duration inference. [AccessibilityEvent reference](https://developer.android.com/reference/android/view/accessibility/AccessibilityEvent#TYPE_VIEW_SCROLLED) [SystemClock reference](https://developer.android.com/reference/android/os/SystemClock)

| Measurement | Definition |
| --- | --- |
| Received and accepted | Delivered scroll callbacks while the run is active, and callbacks that pass consent, state, selected-app, foreground and timestamp checks. Window events do not contribute to the scroll total. |
| Attributed observation | Uptime between a confirmed selected window event and the next known boundary, clipped to the test window. It measures inferred observation exposure. A missing window event or multi-window display can make the attribution incomplete. |
| Timestamp handling | Reject pre-start, nonpositive, future and out-of-order scroll timestamps. Accept equal timestamps within an eligible segment and record a zero gap. A late window transition terminates known attribution until a fresh boundary is observed. |
| Gaps | Differences between consecutive accepted events inside a segment. Full-run counters give minimum, maximum, mean and fixed-bin distribution. The median uses only internal gaps among retained events. |
| Events per observed minute | Accepted scroll callbacks divided by attributed observation milliseconds, multiplied by 60,000. A zero observation denominator yields unavailable. |
| Activity and passive controls | The tester follows a separate timer. The collector counts events in scheduled setup, scripted activity and post-activity windows. Setting scripted activity to zero yields a passive-control observation window. Human notes determine whether touching actually stopped at the scheduled boundary. |
| Buffer | The newest 4,096 accepted timestamps and their associated gap/segment metadata. Evictions are counted and never reduce full-run accepted counts. |
| Callback timing | Mean and maximum measured native processing time over timed callbacks. It excludes Android delivery time and the one-off summary calculation. This is a diagnostic measure, not a process CPU or battery benchmark. |

A callback's package is an attribution hint, including on phones where split-screen, keyboards, overlays, or dialogs can change which window is reported. The test uses single-app full-screen conditions first. An app that provides unreliable callbacks should be excluded from support on the tested surfaces. Foreground usage analytics cannot substitute for scrolling evidence.

### Candidate episode experiment

Within one observed segment, start an episode with the first accepted event. Join the next event when its timestamp gap is at most the candidate threshold. Close a chain at a larger gap or a known observation boundary. Evaluate **2, 5, 10, 15, 30 and 60 seconds** independently. The observed span is last timestamp minus first timestamp. A single event has a zero span. The span includes time between callbacks and no added inactivity interval.

Each candidate reports episode count, single-event episode count, longest span and total span. These results use only the retained event tail. If the buffer evicts entries, do not infer the full-run episode count or span. The retained part of the first episode may have started earlier. Controlled burst-and-pause trials can reveal false merges or splits relative to the scripted grouping. Long silence can reflect the user stopping or Android delivering no callbacks. Missing callbacks cannot themselves identify an observation boundary. No production gap threshold has been selected.

The test-only crossing algorithm emits once per episode when a newly accepted event brings the observed span to a configured limit. A synthetic sequence reaches 20 minutes under this rule. Passive clock time emits nothing. The state resets on episode close. This algorithm does not dispatch an Android notification or establish background delivery.

## Current decisions

| Measurement | Decision | Basis |
| --- | --- | --- |
| Scroll-event presence | UNVERIFIED | On-device delivery varies by app and surface. |
| Event frequency | UNVERIFIED | Arithmetic verified synthetically. Event delivery, loss and repeatability need device evidence. |
| Physical swipe counting | NO-GO | View scroll callbacks do not identify physical gestures or give a defensible swipe count. |
| Estimated scrolling episodes | UNVERIFIED | Synthetic grouping works. Controlled pauses must establish practical value. |
| Application-specific attribution | UNVERIFIED | Package matching and continuity rules tested synthetically. App/window attribution on the target device is unmeasured. |
| Background monitoring | UNVERIFIED | Permission, service binding, recent-task removal and device restart require device tests. |
| Future threshold-based reminders | UNVERIFIED | The synthetic crossing logic works. Usable live episode evidence and delivery are unverified. |
| Exact active scrolling duration | NO-GO | Timestamp spans include quiet time between events. |
| Short-form video identification | NO-GO | Event metadata cannot establish which content is visible or being consumed. |

| App variant | Package mapping | Surface to label manually | Availability / physical feasibility |
| --- | --- | --- | --- |
| Facebook | `com.facebook.katana` | Feed, Reels if available | Unknown / UNVERIFIED |
| Facebook Lite | `com.facebook.lite` | Feed, Reels if available | Unknown / UNVERIFIED |
| Instagram | `com.instagram.android` | Feed, Reels if available | Unknown / UNVERIFIED |
| Instagram Lite | `com.instagram.lite` | Feed, Reels if available | Unknown / UNVERIFIED |
| YouTube | `com.google.android.youtube` | Shorts, ordinary playback | Unknown / UNVERIFIED |
| TikTok variants | `com.zhiliaoapp.musically`, `com.zhiliaoapp.musically.go`, `com.ss.android.ugc.trill` | Feed, passive playback | Unknown / UNVERIFIED |

The next decision requires the controlled runs in the [device test guide](SCROLLING-FEASIBILITY-DEVICE-TEST-GUIDE.md), including deliberate stationary and playback controls. Review reproducibility separately for each app, version and surface before approving any measurement for Phase 12.9.2.
