# Windows development setup

CognitiveGuard is a React Native app with native Android code. On Windows, you
can develop and run the **Android** app. Building the iOS app requires macOS and
Xcode; CocoaPods and Xcode are not needed for Windows Android development.

## 1. Install the required desktop tools

Open **Command Prompt** and run these commands. Windows 10/11 needs the
[Windows Package Manager (`winget`)](https://learn.microsoft.com/windows/package-manager/winget/).
If `winget` is not recognized, install or update **App Installer** from the
Microsoft Store, then open a new Command Prompt.

```cmd
winget install --id Git.Git --exact --accept-source-agreements --accept-package-agreements
winget install --id OpenJS.NodeJS.LTS --exact --accept-source-agreements --accept-package-agreements
winget install --id EclipseAdoptium.Temurin.17.JDK --exact --accept-source-agreements --accept-package-agreements
winget install --id Google.AndroidStudio --exact --accept-source-agreements --accept-package-agreements
```

Close and reopen Command Prompt after installation. Check the tools are
available:

```cmd
git --version
node --version
npm --version
java -version
```

Requirements:

- **Node.js 22.11.0 or newer**. The Node.js LTS installer includes npm.
- **JDK 17** (64-bit). If `java -version` does not report Java 17, set
  `JAVA_HOME` to the installed JDK 17 folder in Windows' Environment Variables,
  and add `%JAVA_HOME%\bin` to your user `Path`.
- **Android Studio**, which provides the Android SDK and emulator.
- **Git**, if you need to clone the repository.

## 2. Install Android SDK components

Open Android Studio and complete its first-run setup. In Android Studio, open
**More Actions > SDK Manager** (or **Tools > SDK Manager**) and install:

### SDK Platforms tab

- **Android API 37.0** (Android SDK Platform 37.0)

### SDK Tools tab

Enable **Show Package Details** if necessary, then install:

- **Android SDK Build-Tools 37.0.0**
- **Android SDK Platform-Tools**
- **Android SDK Command-line Tools (latest)**
- **Android Emulator**
- **NDK (Side by side) 27.1.12297006**

Click **Apply** and accept the Android SDK licenses. These versions match the
project's Android Gradle configuration. You do not need to install Gradle,
Kotlin, or the NDK separately from other websites: the Gradle wrapper and SDK
Manager handle them.

If you prefer Command Prompt, install **Android SDK Command-line Tools
(latest)** from SDK Manager first, then use the Android CLI to install the
project SDK components:

```cmd
set "SDK=%LOCALAPPDATA%\Android\Sdk"
"%SDK%\cmdline-tools\latest\bin\android.exe" --no-metrics --sdk="%SDK%" sdk install ^
  platforms/android-37.0 build-tools/37.0.0 platform-tools ^
  ndk/27.1.12297006 emulator
```

If you chose a non-default SDK location, replace
`%LOCALAPPDATA%\Android\Sdk` in those commands with that location.

The usual SDK location is:

```text
%LOCALAPPDATA%\Android\Sdk
```

If Android Studio installed the SDK somewhere else, use that location instead.
Set the `ANDROID_HOME` user environment variable to the SDK location:

```cmd
setx ANDROID_HOME "%LOCALAPPDATA%\Android\Sdk"
```

For `adb` and the emulator to work from Command Prompt, add these entries to
your user `Path` in **Windows Settings > System > About > Advanced system
settings > Environment Variables**:

```text
%ANDROID_HOME%\platform-tools
%ANDROID_HOME%\emulator
```

Close and reopen Command Prompt after changing environment variables. Check:

```cmd
echo %ANDROID_HOME%
adb --version
```

## 3. Get the project and install JavaScript dependencies

If you do not already have the project files, clone the repository and enter
its folder:

```cmd
git clone https://github.com/kesh2k2/cognitve-guard.git
cd cognitve-guard
```

From the folder containing `package.json`, install the exact dependencies from
the committed lockfile:

```cmd
npm ci
```

You do **not** need to install the React Native libraries globally. `npm ci`
installs all direct app and development dependencies at the versions/ranges
declared by `package.json`, with the resolved versions pinned by
`package-lock.json`.

The project's direct packages are:

- **App:** `react` 19.2.3, `react-native` 0.87.1,
  `@react-native/new-app-screen` 0.87.1,
  `@react-navigation/bottom-tabs` ^7.19.2,
  `@react-navigation/native` ^7.4.1,
  `@react-navigation/native-stack` ^7.19.2,
  `react-native-safe-area-context` ^5.10.0, and
  `react-native-screens` ^4.28.0.
- **React Native tooling:** `@react-native-community/cli` 20.2.0,
  `@react-native-community/cli-platform-android` 20.2.0,
  `@react-native-community/cli-platform-ios` 20.2.0,
  `@react-native/babel-preset` 0.87.1,
  `@react-native/eslint-config` 0.87.1,
  `@react-native/jest-preset` 0.87.1,
  `@react-native/metro-config` 0.87.1, and
  `@react-native/typescript-config` 0.87.1.
- **JavaScript tooling:** `@babel/core` ^7.25.2,
  `@babel/preset-env` ^7.25.3, `@babel/runtime` ^7.25.0,
  `@types/jest` ^29.5.13, `@types/react` ^19.2.0,
  `@types/react-test-renderer` ^19.1.0, `eslint` ^8.19.0,
  `jest` ^29.6.3, `prettier` 2.8.8,
  `react-test-renderer` 19.2.3, and `typescript` ^6.0.3.

The native Android Gradle and Kotlin plugins are downloaded by Gradle when
building; they are not npm packages to install globally.

## 4. Start an Android device and run the app

In Android Studio, open **Device Manager**, create an Android emulator using an
Android 37.0 Google APIs system image, and start it. Alternatively, connect an
Android phone with USB debugging enabled. Verify that Android sees the device:

The emulator system image is a large optional download. To install it from
Command Prompt, run:

```cmd
set "SDK=%LOCALAPPDATA%\Android\Sdk"
"%SDK%\cmdline-tools\latest\bin\android.exe" --no-metrics --sdk="%SDK%" sdk install ^
  system-images/android-37.0/google_apis/x86_64
```

```cmd
adb devices
```

Open **two** Command Prompt windows in the project folder.

In the first window, start Metro:

```cmd
npm start
```

In the second window, build and launch the Android app:

```cmd
npm run android
```

Leave Metro running while developing. Changes to JavaScript and TypeScript
should appear through React Native Fast Refresh.

## Useful project commands

Run these from the project folder:

```cmd
npm test
npm run lint
```

## Troubleshooting

- **`node` or `java` is not recognized:** reopen Command Prompt; if needed,
  check the relevant installer and Windows `Path`/`JAVA_HOME` settings.
- **Android SDK not found:** confirm `ANDROID_HOME` points to the SDK folder
  Android Studio actually uses, then reopen Command Prompt.
- **SDK component or license errors:** install the exact SDK components in
  SDK Manager and accept the licenses there.
- **No devices found:** start the emulator in Device Manager or enable USB
  debugging on the connected phone, then check `adb devices`.
- **Dependency install errors:** make sure the current directory contains
  `package.json` and use `npm ci`.
- **iOS build command:** iOS builds are not supported on Windows; use a Mac
  with Xcode.
