# Run on a real Android device (Windows)

## Prepare the phone

1. Enable **Developer options** and **USB debugging** on the Android phone.
2. Connect the phone to the computer with USB and unlock it.
3. Accept the phone's prompt to allow USB debugging.

Make sure Android Studio's Android SDK is installed and `JAVA_HOME` points to
an installed JDK 17. The SDK's `platform-tools` folder must be available on
`Path` for the `adb` command.

## Install dependencies (first run only)

Open PowerShell in the project root:

```powershell
Set-Location 'D:\projects\cognitve-guard'
npm.cmd ci
```

## Start the app

Open two PowerShell windows in the project root.

In the first window, start Metro and leave it running:

```powershell
Set-Location 'D:\projects\cognitve-guard'
npm.cmd start
```

In the second window, check that the phone is connected, forward Metro's port
over USB, and build/install the app:

```powershell
Set-Location 'D:\projects\cognitve-guard'
adb devices
adb reverse tcp:8081 tcp:8081
npm.cmd run android
```

The phone should appear in `adb devices` with the status `device`. If it shows
`unauthorized`, unlock the phone and accept the USB debugging prompt, then run
`adb devices` again.

If PowerShell cannot find `adb`, use the SDK's full path instead:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices
& $adb reverse tcp:8081 tcp:8081
```

If the Android SDK is installed in a non-default location, replace
`$env:LOCALAPPDATA\Android\Sdk` with the SDK folder shown in Android Studio's
SDK Manager.


`````install

adb devices

adb install -r "D:\projects\cognitve-guard\android\app\build\outputs\apk\release\app-release.apk"

adb shell am start -n com.cognitiveguard/.MainActivity