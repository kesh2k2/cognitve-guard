# Phase 11.6 implementation report

December 14, 2026

## Functionality

**Digital Behaviour Reports** is available from the Dashboard and Settings on `feature/behaviour-reporting-and-verification`. Both report types work from an authorised, frozen local snapshot for Today, the last seven or thirty local dates, or a custom range of up to 30 dates. Custom dates can represent seven- or fourteen-day observation windows and can compare against a separate earlier period. The user can choose report sections, exclude the complete switching table, omit their profile name, or replace app names with consistent anonymous labels.

The **Personal Wellbeing Report** uses concise usage, behaviour, comparison and recommendation defaults. The **Detailed Digital Behaviour Report** adds application distribution, session and continuous activity evidence, hourly and night-time charts, an observation-aware heatmap, directional switching and a paginated complete pair table. It provides recorded evidence and limitations for voluntary wellbeing discussions. The report includes the requested clinical-boundary statement. Sharing requires an explicit action from the user.

Seven existing colour palettes and Black & White are available, with independent persistence, a reset action and a branded preview. Changing theme reuses the frozen evidence and invalidates an earlier generated PDF. The Android renderer uses CognitiveGuard’s original launcher foreground vector and its official monochrome vector. Preview uses the foreground path artwork locally. The app interface still uses its configured Light, Dark or System appearance. PDFs use white A4 pages, real text, vector charts, running branding, and repeated table headings.

## Architecture and file inventory

| Area | Files |
| --- | --- |
| Report date, privacy, theme and schema contract | Added `src/services/reporting/reportModel.ts` |
| Authorised snapshot assembly and presentation projection | Added `src/services/reporting/reportSnapshot.ts` and `src/services/reporting/reportDocument.ts` |
| Reporting UI and entry points | Added `src/screens/reporting/ReportingScreen.tsx`. Updated `src/navigation/types.ts`, `src/navigation/AppNavigator.tsx`, `src/screens/dashboard/DashboardScreen.tsx` and `src/screens/settings/SettingsScreen.tsx`. |
| Shared comparison helper | Updated `src/services/usage/usageComparisonService.ts` to expose the existing matched elapsed-window calculation to custom reports. Existing Today and rolling inputs use that same function. |
| Android PDF renderer and safety limits | Added `android/app/src/main/java/com/cognitiveguard/ReportPdfRenderer.kt` and `ReportLimits.kt`. |
| Android bridge, PDF handoff and authorisation | Added `android/app/src/main/java/com/cognitiveguard/DigitalReportModule.kt` and `android/app/src/main/res/xml/report_file_paths.xml`. Updated `AndroidManifest.xml`, `MainApplication.kt` and `UsageStatsModule.kt`. |
| Verification | Added `scripts/reportFixture.ts`, `__tests__/reporting/reportDocument.test.ts`, `__tests__/reporting/ReportingScreen.test.tsx` and `android/app/src/test/java/com/cognitiveguard/ReportLimitsTest.kt`. |
| Documentation and samples | Added the [Digital Behaviour Report methodology](DIGITAL-BEHAVIOUR-REPORT-METHODOLOGY.md), this report and the two anonymised sample PDFs below. |

The data flow is authorised range read → existing usage, session, hourly, night-time, heatmap, behaviour, baseline, switching and recommendation reducers → frozen evidence → privacy and section projection → themed preview and Android PDF. The app uses one native range read for the selected period and the relevant historical windows. The earlier-period adapter uses the existing comparison offset and zero-baseline handling. The existing recommendation eligibility, ranking, 80 personalised entries, 82 detectors, six general tips and reference registry were preserved.

The PDF model contains aggregates and prepared text. Android generates the document on a bounded background worker and rechecks Usage Access and history generations before making the file available. Save opens the user-selected Android document location. View and Share use short-lived content URIs backed by a restricted FileProvider directory. Generation, cancellations and failures clean up unpublished files. Saved and shared copies remain under the destination’s control. Privacy options, timing, measurements and limitations are described in the [methodology](DIGITAL-BEHAVIOUR-REPORT-METHODOLOGY.md).

## Reconciliation and automated tests

Identical-snapshot fixtures verified recorded and elapsed usage, the provisional estimate, completed app-attributed totals, hourly and heatmap duration sums, supported historical comparisons and switching totals. Both directions reconcile to the complete pair total, and totals from the reporting fixture match the shared switching service. Coverage tests distinguish missing and observed-zero dates, partial hours, and future hours. Overlap disables unreliable switching and recommendation evidence. Reports disclose when denominators differ. For example, the daily report average uses completed and fully observed dates, whereas the general usage snapshot may average dates with partial or legacy readings.

| Check | Result |
| --- | --- |
| TypeScript and relevant ESLint | Passed. ESLint ran with a zero-warning threshold for changed application and test files. |
| Full Jest regression | **365 tests passed across 28 suites**, up from 356 across 26 suites. Includes Dashboard, Usage, switching, recommendations, profile, appearance, privacy and Android permission navigation plus nine reporting tests. |
| Git whitespace | Passed with Git’s Windows CRLF allowance for files already committed with CRLF. |
| Android release compile and assembly | Kotlin, Android resources, Hermes compilation, ARM native packaging and release signing succeeded. |
| Android unit tests | **59 tests passed across 13 suites** with `:app:testDebugUnitTest`, including two new Kotlin report-limit tests. |

## Android PDF samples and benchmark

The compiled Kotlin renderer ran on a Samsung SM-M022G with Android 11 API 30. Two synthetic datasets produced both report types in every palette, for 16 actual Android PDFs. The Detailed fixture kept all 231 switching pairs in the complete table. The harness separately rejected an unsupported schema and verified zero exported bytes when rendering was interrupted by cancellation.

| Synthetic report | Pages per palette | File size range | Native render time across palettes |
| --- | ---: | ---: | ---: |
| Personal | 4 | 394,759–396,216 bytes | 394–1,251 ms, median 501 ms |
| Detailed | 16 | 450,430–461,255 bytes | 1,023–1,417 ms, median 1,100 ms |

The renderer readings cover native PDF drawing and file writing. They exclude the React Native preview, real usage reads and the Android chooser. The post-render Java heap change ranged from approximately −1.9 MB to +1.1 MB and is not a peak-memory measurement. Garbage collection can account for a negative change. Android PdfRenderer rendered representative covers in all eight palettes and the colour and monochrome pages used for layout inspection. Text extraction and bounds checks passed on 160 PDF pages. The extracted text and PDF metadata contained no private fixture labels, package identities or profile name.

- [Anonymised Personal Wellbeing sample, Emerald Nature](output/pdf/cognitiveguard-personal-sample.pdf) · 4 pages, 394,762 bytes.
- [Anonymised Detailed Digital Behaviour sample, Black & White](output/pdf/cognitiveguard-detailed-sample.pdf) · 16 pages, 451,975 bytes.

## APK artifact

[Signed standalone Android APK](android/app/build/outputs/apk/release/app-release.apk) · **37,493,324 bytes**

- Package `com.cognitiveguard`, version `1.0`, version code `1`, min SDK `24`, target SDK `36`.
- Supports `arm64-v8a` and `armeabi-v7a`.
- SHA-256 `0a345debe020648d9e3dd6ef505c23d95f3ed8529e6e661f2452936caaef0687`.
- Android Build Tools verified APK Signature Scheme v2 for Android 11 API 30. The development signing certificate SHA-256 remains `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.
- The 2,368,616-byte embedded Hermes bundle contains the report screen, PDF bridge call sites and existing complete Switching Map. The release includes the bundle for standalone operation. The installed app launch on the test phone remains deferred.

### Build limitations and deferred checks

The full release-lint attempt failed in `:app:lintVitalReportRelease` because offline Gradle could not resolve `com.android.tools.lint:lint-gradle:32.2.1` from `:app:androidLintTool`. Release assembly completed in 44 seconds with `lintVitalRelease`, `lintVitalReportRelease` and `lintVitalAnalyzeRelease` excluded. Gradle and Metro emitted existing plugin and React Native compatibility warnings. Jest emitted an existing onboarding SafeAreaView deprecation. The initially selected `:app:testReleaseUnitTest` task was unavailable. The project’s supported `:app:testDebugUnitTest` suite passed.

The connected Android 11 device ran the actual PDF renderer with synthetic input in an isolated process. End-to-end testing of the updated installed app, SAF and share recipient flows, TalkBack, large type, real profile settings and revocation during app interaction are deferred. No app update, uninstall or history deletion was performed on that handset. Android’s chooser does not provide a reliable delivered or cancelled result for each share target. Java heap deltas during the renderer run reflect garbage collection and exclude Android native allocation. Very large reports can hit explicit page or input limits, and can be regenerated with fewer sections or a shorter range.

## Physical Android 11 checklist

1. Use an isolated evaluation installation or an authorised compatible in-place update. Launch the signed APK offline without Metro and verify Dashboard, Settings, Usage and Personal Insights entry points.
2. Open both report types for Today, seven dates, thirty dates and a custom fourteen-date period. Verify dates, tracking notices, previously verified totals, the provisional note, local midnight rollover and an earlier comparison without overlap.
3. Select each of the eight report themes. Compare the preview and exported colours and branding. Reset the report theme and verify that Dashboard and Usage keep their prior palettes. Repeat with Light, Dark and System appearance, high system font size and reduced motion.
4. Export a report with the profile name excluded and app names anonymised. Verify no tracked app icons, package IDs, actual names or profile identifiers appear. Inspect chart legends and a grayscale print.
5. Save through Android’s document picker, view through a PDF viewer and share to an authorised test destination. Exercise picker cancellation, no compatible viewer, insufficient storage, a write error and the PDF generation cancel action.
6. Background or close the reporting screen during generation. Revoke Usage Access during generation and while the save picker is open. Restore permission and verify a fresh preview. Use disposable history for deletion tests. Verify published external copies remain under the owner’s control.
7. Inspect short and dense reports for pagination, clipped labels, repeated table headers and assurance that all observed pairs appear in the complete table. Profile available memory and responsiveness on a low-memory handset.
8. Exercise TalkBack on report options, appearance, preview and export controls. Compare Dashboard totals, Usage analytics, app switching, recommendation evidence and existing navigation against the same frozen fixture where available.
