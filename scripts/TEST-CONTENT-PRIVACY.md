# Run the Android content privacy checks

Use Windows PowerShell 5.1 or later, `adb.exe` on `PATH`, and an unlocked Android 11 test phone with USB debugging authorized. Install a CognitiveGuard build with the Content Intelligence settings from this checkout. Set the app and phone to English for the UI labels. A supported installed app such as YouTube is needed for the consent lifecycle. Keep the test phone connected and keep CognitiveGuard in the foreground during automated steps.

From the repository root, start with the read-only checks. The runner can launch CognitiveGuard and navigate its UI. If onboarding requires permissions, review them on the phone and grant them only if you approve. The runner pauses while an Android permission screen is open.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-content-privacy.ps1
```

Use a dedicated profile with no current Content Intelligence consent for the full lifecycle. The script asks you to type `TEST CONSENT` before it selects an app or temporarily grants, pauses, resumes, and revokes test consent. An outdated consent record, if present, can be overwritten by the grant. The runner protects existing valid consent and reports those scenarios as blocked.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-content-privacy.ps1 -ExerciseConsent
```

- If multiple devices are connected, add `-Serial` with the device ID from `adb devices`.
- If prompted during the test, go to **Android Settings → Accessibility → Installed services** or **Installed apps → CognitiveGuard**. Enable the service if you approve Android's disclosure and return to CognitiveGuard using **Back**. If the runner asks you to restore the permission, use the same screen to switch it off. It reads the permission and never grants it for you.
- The main tabs are available without optional permissions. The Usage and Behaviour Intelligence smoke test requires Usage Access. If Accessibility is already enabled, the app hides the disclosure-gated settings action and that check is skipped. Default waits are 35 seconds for UI assertions and 120 seconds for manual steps. Use `-UiTimeoutSeconds` or `-ManualTimeoutSeconds` for a slower device.
- Resume and persistence are verified as configuration states while the UI explicitly says event processing is disabled. The runner force-stops only CognitiveGuard during the authorized persistence test. It preserves usage history and uses the app's own revoke flow to clean up test consent and selections.

Timestamped JSON reports under `test-results/content-privacy/` contain per-case status, reasons, durations, totals, and cleanup outcomes. Exit codes are `0` for no failures or blockers, `1` for a failed assertion, and `2` for a blocked test or incomplete cleanup. Skipped cases alone do not fail a run. If cleanup is blocked, follow the report's manual steps.

Outdated consent is **SKIPPED** because the production UI provides no safe fixture. The runner checks the installed UI, configuration persistence, and basic Usage and Behaviour Intelligence rendering. It cannot certify event collection, real-world privacy, or recognition accuracy. UI Automator runs on CognitiveGuard's focused window and temporary on-device dumps are removed. Reports contain no UI XML, application selections, usage values, raw logs, or device identifiers.
