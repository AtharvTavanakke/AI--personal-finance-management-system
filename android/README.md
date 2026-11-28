# SmartSpend for Android

A native Android app (Kotlin + WebView) that runs the SmartSpend web app from the parent folder,
fully offline. Data is stored privately on the phone.

## Build in Android Studio (easiest)
1. Install Android Studio (Ladybug 2024.2 or newer).
2. **File → Open** and choose this `android` folder. Let Gradle sync finish.
3. Plug in a phone with USB debugging on (or start an emulator) and press **Run ▶**.

To get an APK file: **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
It will be in `app/build/outputs/apk/debug/app-debug.apk`. Copy it to a phone and install it.

## Build from the command line
Needs JDK 17 or 21 (Android Studio's bundled JBR works) and the Android SDK
(`ANDROID_HOME` set, or a `local.properties` with `sdk.dir=...`).

```
gradlew.bat assembleDebug      # Windows
./gradlew assembleDebug        # macOS/Linux
```

## How it works
- `index.html`, `app.js` and `styles.css` are copied from the folder above at every build,
  so keep editing the web files as usual and rebuild.
- Chart.js is bundled (`app/src/main/webvendor`), so no internet is needed.
- Android extras: CSV export opens the system "Save as" dialog, the back button closes
  dialogs and returns to the dashboard, the status bar follows the app's light/dark theme,
  and you stay logged in between launches.

## Publishing to Google Play
Release builds are currently signed with the debug key so they install directly.
Before uploading to Play, create your own keystore (**Build → Generate Signed App Bundle**)
and change `signingConfig` in `app/build.gradle.kts`.
