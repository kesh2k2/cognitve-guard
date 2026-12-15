# Scrolling feasibility device test guide

## Get the Android 11 phone ready

Use Windows PowerShell from the repository root. Use an authorised test phone and a USB data cable. On the phone, enable Developer options and USB debugging if you approve. Unlock it and accept its USB debugging prompt for this computer. Android Studio and an emulator are optional. The console commands below use Android SDK Platform Tools. [Android Debug Bridge guide](https://developer.android.com/tools/adb)

```powershell
$adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe'
Test-Path -LiteralPath $adb
& $adb devices -l
```

If the path is missing, set `$adb` to the installed `adb.exe` path. An empty list means no phone is available through ADB. An `unauthorized` result needs approval on the phone. If multiple devices appear, insert `-s <serial>` immediately after `& $adb` in every command. Omit serial numbers from saved results.

```powershell
& $adb shell getprop ro.product.model
& $adb shell getprop ro.build.version.release
& $adb shell getprop ro.build.version.sdk
```

## Build and update CognitiveGuard

Use the repository's normal Android SDK and Java setup. Build a debug APK and replace the installed package in place. ADB's `-r` option keeps the existing app data when the update is compatible. If Android reports an incompatible signing key, downgrade, or storage error, record the blocker and stop the install attempt. Leave the existing installation and its data intact. [ADB install options](https://developer.android.com/tools/adb)

```powershell
Push-Location .\android
try {
  .\gradlew.bat :app:assembleDebug
  if ($LASTEXITCODE -ne 0) { throw 'Debug build failed.' }
} finally {
  Pop-Location
}
& $adb install -r '.\android\app\build\outputs\apk\debug\app-debug.apk'
```

The debug panel is a native Activity. It can open directly through ADB without starting Metro. Use the normal React Native development setup if you also need to open the existing React Native screens.

## Enable the diagnostic and consent

1. On the phone, open **Settings → Accessibility → Installed services** or **Installed apps**, open **CognitiveGuard**, and enable the service after reviewing Android's disclosure. ADB does not grant the permission.
2. Launch the debug panel.

   ```powershell
   & $adb shell am start -W -n 'com.cognitiveguard/.scrolling.ScrollDiagnosticActivity'
   ```

3. Tap **Enable diagnostics**. Confirm that the panel reports **Service: available**. Select one visible app for single-app measurements. Select two only for the selected-app-switch test. Check the test-consent box and tap **Grant test consent**.
4. Enter setup, scripted activity and observation durations. The defaults are 15, 60 and 30 seconds. The maximum total is five minutes. Tap **Start test session** and start an external stopwatch at the same time. During setup switch to the selected app and open the planned surface. A selected-app window transition is needed before events can be accepted. If there is no attributed observation, repeat the setup or record an attribution blocker.
5. Follow the planned gestures during the activity window and keep the same screen visible without touching it during the observation window. The diagnostic stops at its deadline. To stop early, return to the panel and tap **Stop collection**. For a completed run tap **Read aggregate summary**. Read the three phase counts and use the scripted activity count for gesture ratios. Editing the local fields or reading a summary does not start another run.
6. Manually transcribe aggregate results to the template below. The panel exposes no raw event stream. Record whether the report had attributed observation and whether the timestamp ring evicted any entries.

The package list below returns versions for visible installed targets without installing or opening any of them. Empty output for a package means its version could not be read.

```powershell
$scrollApps = @(
  'com.facebook.katana', 'com.facebook.lite', 'com.instagram.android',
  'com.instagram.lite', 'com.google.android.youtube',
  'com.zhiliaoapp.musically', 'com.zhiliaoapp.musically.go', 'com.ss.android.ugc.trill'
)
foreach ($package in $scrollApps) {
  $version = & $adb shell dumpsys package $package | Select-String 'versionName=|versionCode='
  if ($version) { Write-Output $package; $version | Select-Object -First 2 }
}
```

## Gesture and episode trials

Repeat the core gesture trials at least three times per available app and surface where practical. Record the app version, surface, actual manually counted gestures and timing deviations. Surface labels such as Feed, Reels and Shorts are supplied by the tester.

| Trial | Timed activity | Following observation |
| --- | --- | --- |
| Slow | 20 slow swipes spaced roughly 3 seconds apart. Use a 75-second window for timing margin. | 30 seconds stationary. |
| Normal | 20 swipes at the tester's normal rhythm. Keep the planned intervals consistent across repetitions. | 30 seconds stationary. |
| Rapid | 20 rapid swipes, maintaining manual count. | 30 seconds stationary. |
| Reverse | 10 separate swipes in the opposite direction. | 30 seconds stationary. |
| Passive | Set scripted activity to zero, then leave the surface visible after setup. | Record a touch-free 30–60 seconds. |
| Inertia | Use a short activity window and make one swipe just before the end. Release and let the view settle. | Record the following callbacks without touching. Note uncertain release timing. |
| Automatic | Use a natural auto-scroll feature only if it exists and record the enabling tap separately. | Observe the automatic activity. Record unavailable if the surface lacks this mode. |
| Controlled pauses | Make two short groups of 3–5 swipes with one planned gap between the groups. Repeat with gaps near and on either side of 2, 5, 10, 15, 30 and 60 seconds. | Compare the candidate episode counts and spans. Record any times or behaviours that made the pause ambiguous. |

Use the scripted activity count divided by the human's gesture count for the **event-to-gesture ratio**, with a blank ratio for zero gestures. If the entire activity window was not observed or the timing was missed, label that run incomplete. A ratio above one can reflect multiple callbacks for a gesture, inertia, or other view movement. A ratio below one does not identify particular missed gestures. A helper using a separate stopwatch may mark predefined windows before a run. The current panel provides aggregate phase windows. Report individual missed or unexpected gesture windows only if independently timed observations and matching event-window evidence are available.

For the controlled pauses, compare each candidate with the two scripted groups. Fewer observed episodes may be a false merge or a missed group. More observed episodes may be false splitting or extra automatic activity. Mark ambiguous runs when summary evidence cannot distinguish the possibilities. If the buffer evicted timestamps, repeat with a smaller run before interpreting episode counts.

## Scenario checklist

Mark each case **executed**, **not installed or unavailable**, or **not run**. Record observations rather than inferring a pass from the expected result.

| Area | Cases |
| --- | --- |
| Content surfaces | Facebook Feed and Reels, Facebook Lite Feed and Reels if present, Instagram Feed and Reels, Instagram Lite Feed and Reels if present, YouTube Shorts, TikTok Feed, ordinary YouTube video playback without scrolling, static page without interaction. |
| Gesture patterns | Slow, normal, rapid, reverse, inertial, natural automatic, long pauses, scrolling followed by a stationary pause. |
| Attribution | Selected app A → selected app B → A, selected app → unselected app, and selected app → Android Home. Scroll only in the consented apps during normal tests. In the unselected test, any callback should be rejected or unattributed. |
| Device state | Turn the screen off mid-run. Repeat with lock and unlock. Reopen the panel and check the termination reason. Run a fresh session to test recovery. |
| Revocation | While a test is active, open the panel and revoke test consent, or switch Accessibility off manually in Settings. Reopen the panel and confirm the old summary is gone. Enabling Accessibility again requires new test consent. |
| Background | Open the selected app with the diagnostic panel backgrounded, then use Recents to remove CognitiveGuard's task. Test manually restarting the Accessibility Service. Try a reboot only on a dedicated phone if appropriate. Recheck session and consent state after each transition. |

For limited resource observations, compare the same app/surface and test length with diagnostics disabled and then enabled. Read process memory and one CPU snapshot at comparable points. Process data includes React Native and other app components, and short runs cannot establish long-term battery impact.

```powershell
& $adb shell dumpsys meminfo com.cognitiveguard
$scrollProcessId = (& $adb shell pidof com.cognitiveguard).Trim()
if ($scrollProcessId -match '^\d+$') { & $adb shell top -b -n 1 -p $scrollProcessId }
```

## End the test and record results

Tap **Stop collection**, **Revoke test consent**, and **Disable diagnostics**, in that order. For the permission test, also restore the Accessibility setting manually to its pre-test state. Future runs begin with explicit consent and may require relaunching the panel. The procedure leaves existing usage and risk history intact.

| Field | Record |
| --- | --- |
| Phone and app | Model, Android/API, package, app version, manually selected surface |
| Run | Anonymous run ID, repetition, foreground or lifecycle scenario, observation/termination status |
| Script | Setup/activity/observation lengths, pattern and pause, manual gesture total, observed timing deviations |
| Exposure and counts | Session and attributed uptime, received/accepted/rejected by reason, accepted by app and phase, repeated timestamps, rate, gesture ratio |
| Gaps and episodes | Min/max/mean, retained median, histogram, per-threshold episode count/singles/longest/total, false merges/splits/misses or ambiguous |
| Bounds and cost | Buffer capacity/retained/evicted, callback mean and max, paired process memory or CPU if collected |
| Outcome | Executed or blocker, reproducibility notes, provisional decision for this app/surface |

Do not include screen recordings, screen text, account names, video titles, or device serials in the test notes.
