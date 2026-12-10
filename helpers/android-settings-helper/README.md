# Ultra Craft Access

Diagnostic APK for opening Android Settings, Developer options or Wireless debugging on CoreBAR. It requests no permissions and makes no settings changes itself. Each button opens a standard Android settings intent; unavailable or restricted screens show an error. It has no network service, remote control, root command or background task.

Build with the existing macOS Android SDK (build tools 37.0.0, platform android-36.1) and Android Studio JDK:

```sh
python3 helpers/android-settings-helper/build.py
```

`ANDROID_SDK_ROOT` and `JAVA_HOME` can override the defaults. Output, intermediate files and the local development signing key stay in ignored `artifacts/android-settings-helper/`. The development key uses the conventional `android` password and is not a production signing identity.

Candidate installation: copy `ultra-craft-access.apk` to a USB drive, open it in UltraBar Files on CoreBAR, and accept Android's installer. This is not yet hardware-verified. The marketplace's UltraBar Files 1.2 contains an APK-opening method using Android's package installer. Installing the helper does not guarantee this firmware exposes system settings or supports ADB.

Choose **Open** in Android's installer to launch **Ultra Craft Access**, then choose a settings screen. Its visibility in LineOS's app list is unverified. Any debugging authorization is a separate on-device choice. Uninstall the helper when no longer needed. See [remote-control research](../../docs/research/remote-control.md) for current findings and recovery state.
