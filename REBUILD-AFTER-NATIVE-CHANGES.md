# Rebuild after Kotlin or Java changes (Windows)

Fast Refresh does not apply Kotlin or Java changes. Rebuild and reinstall the
Android app on your connected phone.

1. Connect the phone with USB debugging enabled and accept the debugging prompt.
2. In a first PowerShell window, start Metro from the project root and leave it
   running:

   ```powershell
   Set-Location 'D:\projects\cognitve-guard'
   npm.cmd start
   ```

3. In a second PowerShell window, rebuild and install the app:

   ```powershell
   Set-Location 'D:\projects\cognitve-guard'
   adb reverse tcp:8081 tcp:8081
   npm.cmd run android
   ```

If Gradle is stuck on stale outputs, clean once and then rebuild:

```powershell
Set-Location 'D:\projects\cognitve-guard'
.\android\gradlew.bat clean
npm.cmd run android
```

You normally do not need to stop Metro. If `adb` is not recognized, use the
Android SDK's `platform-tools\adb.exe` or add that folder to your Windows
`Path`.
