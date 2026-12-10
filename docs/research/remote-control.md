# CoreBAR remote control

## Wireless ADB repair (2026-12-09)

The Wi-Fi switch and Android's underlying debugging setting disagreed. A live
root-shell capture found `persist.sys.wifi_adb.enabled=1` and TCP port 5555,
but `settings get global adb_enabled` returned `0`. Persistent USB mode was
`none`; current USB mode/state were `mtp`.

The device's `/vendor/etc/init/hw/init.sun50iw10p1.usb.rc` starts/restarts `adbd`
when the Wi-Fi property changes to 1. Android's `/init.usb.configfs.rc` stops that
same daemon during `sys.usb.config=none` transitions and restarts it for modes
containing `adb`. The Wi-Fi property need not change when Android stops the daemon,
so its switch can remain on while the TCP listener is gone. The exact init event
for each earlier disconnect was not captured, but the conflicting settings and
restart rules were verified on this device.

Applied one reversible settings change through the authorized root ADB shell:

```sh
adb -s 192.168.1.173:5555 shell settings put global adb_enabled 1
```

Android automatically changed persistent/current USB configuration to `adb`.
Wi-Fi ADB remained enabled. No firmware/init files, authentication settings,
watchdog, or background helper were changed. The default USB function remains
**No data transfer**; that setting is separate from debugging. File transfer mode
alone was not a fix.

Verification passed:

- USB reconfiguration requests for MTP and no data transfer recovered with ADB
  running. Final configuration was `adb` in both cases; this does not prove MTP
  file transfer works on this hardware.
- Explicit client disconnect/reconnect succeeded without touching CoreBAR.
- A normal reboot returned root ADB automatically after about 48 seconds. Both
  debugging settings remained 1, the daemon was running, and port 5555 was open.
- A further 60-second idle check retained the same daemon and working shell.
- The pre/post reboot homescreen layout and protocol profile/module summaries
  matched. The existing disconnected-sensor tiles still show zero; no profile
  deployment or sensor repair was performed.

Keep Wi-Fi ADB and the underlying debugging flag enabled for remote access. The
user can still disable them. Rolling back `adb_enabled` to 0 can terminate remote
access and reintroduce the conflict, so retain physical access before doing so.
Original values and verification captures are private under
`artifacts/adb-recovery-20261209/`; sanitized evidence is in
[evidence/wireless-adb-repair.json](evidence/wireless-adb-repair.json).

Separate compatibility follow-up: the existing protocol app-inventory read failed
both before and after reboot on the updated software. Profile/module reads and
ADB package-version reads succeeded. This is recorded in the active plan.

Static JADX inspection found no incoming callers to LineOS 1.0.10's unchanged
`RootAdbUtils` helper and no ADB/USB-configuration control commands in the inspected
CoreBridge 1.0.5 code/native strings. Its HID writer opens `/dev/hidg0` without
configuring the gadget. These bounded findings are retained privately under
`artifacts/adb-daemon-20261209/`; they do not exclude every dynamic runtime path.

Investigated 2026-11-10 against retained LineOS 1.0.9(9) and CoreBridge 1.0.4.4. Remote screen capture, touch input and live mirroring passed on 2026-11-10 after the owner enabled Wi-Fi ADB. Earlier unsuccessful checks below are retained as history. Priorities and owner intervention stay in [the plan](../plan.md).

## Verified access

The owner held the notification Settings gear to open native Android Settings, repeatedly tapped Build number, then opened System → Advanced → Developer options and enabled **Wi-Fi ADB**. USB configuration was present but left unchanged. No helper APK was installed.

ADB then advertised `_adb._tcp` on `192.168.1.173:5555`; `adb connect` succeeded with device model CB01, Android 10. `screencap` returned the native 1424 × 280 display. An injected downward swipe opened the notification panel; taps opened Task Manager and Settings. No task cleanup or settings toggle was pressed. These are physical UI effects, not just command acknowledgements.

scrcpy 5.0.1's default Allwinner H.264 encoder stalled during startup. Explicit software H.264 encoding worked: a 12.7-second recording contains 59 frames at 1424 × 280. A live mirror was then left running with audio forwarding and clipboard synchronization disabled:

```sh
adb connect 192.168.1.173:5555
artifacts/tooling/scrcpy-macos-aarch64-v5.0.1/scrcpy \
  --serial=192.168.1.173:5555 --force-adb-forward \
  --video-encoder=c2.android.avc.encoder --max-fps=15 \
  --no-audio --no-clipboard-autosync --window-title='CoreBAR · Ultra Craft'
```

The tested command includes forced ADB forwarding; whether that option is necessary was not isolated. After a later normal reboot, port5555 refused connections while the authenticated API and both modules recovered. The owner confirms Wi-Fi ADB remains enabled in Settings. A fresh reconnect still failed and mDNS listed no ADB service; the owner toggled the setting off/on. Immediate retries still failed, but on 2026-11-11 ADB reconnected on5555 and advertised `_adb._tcp`. Screenshots confirmed the original four widgets with populated sensor readings; both modules reported online and media volume remained1/15. The recovery delay and cause are not established. scrcpy mouse injection has not been tested separately; remote taps/swipes were verified with `adb shell input`. Device-side artifacts are scrcpy's temporary server and a UI hierarchy dump, not an installed app. [Live evidence](evidence/remote-control-live.json).

Application-protocol recovery initially remained blocked. Restarting LineOS alone did not fix it; restarting CoreBridge (`com.ultrabar.hub/.service.CoreSmartHub`) restored 30710 responses. Private quiescent snapshots were taken first. Profile 95 was then removed through Ultra Craft; project/modules matched the saved baseline, fresh readback listed only profile 2, and direct screenshots showed all four original widgets. [Acceptance evidence](evidence/m11-remote-acceptance.json).

## UltraWorkspace handshake

The working native connection is a LAN application protocol:

1. Discover with `discovery.ultrabar` on UDP 5319. CoreBAR advertises its identity and TCP port, observed as 7431.
2. Connect using TLS 1.3. Messages are newline-delimited JSON with `id`, `act`, and `data`.
3. First pairing sends action 101 with a client ID and name. CoreBridge replies with state 0 and opens a ten-second confirmation dialog.
4. Acceptance returns state 1 and a token. CoreBridge stores the authorization; the inspected build permits up to ten entries and reuses an existing client's token.
5. Later connections send action 100 with the saved token. Successful authentication removes the authentication handler and permits application messages.

Ultra Craft already implements and has hardware-verified this flow. Pairing does not enable Android debugging or grant a shell. See [protocol details](../architecture/corebar-protocol.md), [discovery source](../../packages/corebar/src/corebar.ts), and [session source](../../packages/corebar/src/corebar-session.ts).

CoreBridge's `BusinessProcessor.process` forwards authenticated requests through `MessageBridgeServer` as `TCP_REQUEST`. LineOS handles profile operations separately. On this investigation's fresh check, authentication succeeded but action 30710 timed out. The owner confirmed swipes and Settings still work. This points toward the application forwarding/response path, not failed pairing; the exact fault is unproven.

## Remote-control paths checked

| Path | Finding |
| --- | --- |
| ADB over current USB connection | `adb devices -l` is empty. Mac USB enumeration finds WCH UART TO KB-MS_V1.8, vendor 6790/product 57897. This establishes a keyboard/mouse bridge, not Android USB access. |
| Network ADB | No ADB mDNS services; TCP 5554 and 5555 refuse connections. Native TLS 7431 and asset HTTP 8080 accept connections. A bounded TCP-connect sweep checked at least ports 1–10100 and found 7431/8080; it was stopped before completing all ports. Port 15607 also refused a separate connection. No exhaustive absence claim is made. |
| Firmware ADB helper | `RootAdbUtils.tryEnableAdbOnBoot` attempts `su`, sets `persist.adb.tcp.port`, and restarts adbd within the first 40 seconds of boot. Its fallback opens Android wireless/developer settings. Fresh REA static reference analysis found zero incoming using nodes. This is not an exposed command or proof of runtime root access. |
| Settings UI | Inspected LineOS `SetActivity`/`AboutActivity` do not expose developer settings. Version long presses open update dialogs; serial long press clears language selection. Neither is an ADB entry. The owner confirmed on 2026-11-10 that holding the notification Settings gear opens native Android Settings. Developer/debugging controls remain unverified. About may also be hidden beyond the horizontally draggable LineOS settings row. |
| Native TCP and HTTP | No screen-capture or touch-injection command found in the inspected registries/controllers. `RemoteActivity` is a shortcut grid, not remote Android control. Existing accessibility code tracks idle/screensaver activity rather than accepting remote gestures. |
| Helper APK installation | Action 30600 resolves app packages through the vendor catalog. HTTP upload paths handle module archives and image assets, not a verified arbitrary APK installer. A separate candidate exists: the live marketplace has UltraBar Files 1.2 (`com.ultrabar.filemanager`), whose inspected `installApk` method opens local APKs through Android PackageInstaller. USB-drive installation remains untested. |
| Separate USB-OTG port | Owner connected USB-OTG, then repeated with the known-working PC-LINK cable directly to the Mac, preserving separate power and removing the other USB cable. No notification or debugging prompt appeared. ADB remained empty and no Android USB interface appeared. WCH remained enumerated, so the physical routing/identity is not fully isolated. |

## Earlier candidate routes (superseded by verified Wi-Fi ADB)

Prefer an authorized ADB connection followed by [scrcpy](https://github.com/Genymobile/scrcpy), which supports display and input over USB or TCP/IP. [Android's instructions](https://developer.android.com/tools/adb) require enabling debugging and accepting authorization; the UltraWorkspace token is unrelated. The confirmed USB-OTG port did not expose Android in either owner-assisted connection test.

**Android Settings entry confirmed by the owner (2026-11-10):** swipe down to the notification panel, then hold its Settings gear instead of tapping it. Sanytron's [network instructions](https://forum.sanytron.com/t/how-do-i-change-the-ip-address-after-initial-setup/342/2) and six screenshots show this reaching standard Android Settings with a search field. Inspect for Developer options/Wireless debugging without changing network, update or reset settings. The owner successfully opened native Settings this way. The USB-drive/helper route is on hold at their request; next inspect whether developer/wireless debugging controls are available.

Separately, [issue 15](https://github.com/Qinkunex/UltraWorkspace/issues/15) describes holding an icon and dragging horizontally within LineOS Settings to reveal About. Ordinary swipes can exit instead. About's update controls are not Android developer settings. Firmware selectors `8888`/`9999` and older `3344`/`3355` must not be treated as debugging unlocks.

For another USB test, Sanytron [suggests USB-A-to-C through a Mac USB-C adapter](https://forum.sanytron.com/t/beta-testing-invitation-ultrabarx-for-macos/360/34), reporting possible direct C-to-C incompatibility. A later owner still failed through a dock; direct adapter testing remains a candidate, not a fix. Their [Windows driver screenshot](https://github.com/Qinkunex/UltraWorkspace/issues/3) shows CB01 interface 1, VID/PID `1F3A:2000`, unlike our WCH `1A86:E229`. It shows WinUSB selection, not established ADB access; the interface's mode and port remain unknown.

The deferred fallback is to install the permission-free [settings helper](../../helpers/android-settings-helper/README.md) through UltraBar Files from a USB drive, then inspect system debugging settings. This fallback still needs a physical installation test.

Without ADB, scrcpy's [OTG mode](https://github.com/Genymobile/scrcpy/blob/master/doc/otg.md) can supply keyboard/mouse input to compatible Android USB devices but provides no video. It does not turn a WCH keyboard-output bridge into Android input. A custom helper would need an actual installation path plus capture/input authorization. Neither route has passed on this device.

If the USB-file-manager/settings-helper route also fails, obtain the vendor's debugging or USB device-mode procedure. No firmware, debugging setting, authorization list or device configuration was changed during this investigation. Sanytron's [port guide](https://hub.sanytron.com/support/ultrabarx/getting-started) specifies computer USB or fixed 5V for PC-LINK; do not move a PD charger to that port.

The [UltraBar Files author](https://forum.sanytron.com/t/ultrabar-files-android-file-manager-for-ultrabar/395) documents USB storage and APK installation in a newer version. The current catalog APK is 1.2, SHA-256 `f5060e282bb9ac23ee15da82556a8584b5071f522804b7d54c177a00e7b7ae34`; its installer implementation was checked separately. The helper built and passed APK signature/manifest checks with no permissions requested. Hardware behavior remains unverified. A suitable USB drive/adapter would be needed only if this deferred fallback is revisited.

## Evidence and recovery

[Static source manifest](evidence/remote-control-static.json) records APK hashes and retained ordinary JADX excerpts. [REA reference evidence](evidence/remote-control-adb-references.json), ID `ev_b6f57510f81a81756a274d850e0373a3943ccc3d68555be8a0f4fc9de1e6d88a`, reports no RootAdbUtils callers within its static analysis coverage; reflection and dynamic loading remain unknown. Raw package/class inventories are in ignored `artifacts/remote-control/`. Official macOS ARM64 scrcpy 5.0.1 was downloaded locally with its release SHA-256 verified; `--version` works. Its software-encoded mirror subsequently connected successfully, as recorded above.

The earlier USB test's profile 95 has been removed and original profile 2 restored, with matching project/module summaries and visual/readback verification. The recovery journal is `artifacts/m11/manual-usb-direct-journal.json`.

## Native USB output diagnosis, 2026-11-11

The inspected CoreBridge keyboard handler calls `HidKeyboardOut.tapKeys`, which writes `/dev/hidg0`. Read-only kernel inspection identifies its configured gadget as CB01 `1F3A:2000`, with a nine-byte HID report and both HID/tcomm functions bound. Its controller reports **not attached** and speed UNKNOWN. macOS sees WCH `1A86:E229`, but no CB01. These are distinct interfaces; WCH enumeration alone cannot establish this keyboard path.

A remote tap on a single-letter tile left a focused blank TextEdit document empty. The temporary profile was removed, the original project/modules matched, and both modules remained online. No USB mode or gadget configuration changed. The physical cable/port cause is unresolved. Repeat the read-only check with `node scripts/inspect-corebar-usb.mjs <ADB serial>` before testing output again. [Evidence](evidence/m11-usb-native-interface.json).

The owner then connected USB-OTG using the requested USB-A-to-C data cable and Mac adapter, with separate power retained. The native interface still reported not attached. Android already reported device/UFP mode and sink power; the gadget remained bound. One transient `soft_connect` disconnect/connect cycle completed without errors but did not change enumeration. The command semantics were checked against [Linux 4.9 UDC source](https://raw.githubusercontent.com/torvalds/linux/v4.9/drivers/usb/gadget/udc/core.c); CoreBAR runs a vendor 4.9.170 kernel. No USB role, descriptors, functions or persistent properties changed. The final command was connect.

Afterward, the native API responded, both modules were online, the project/modules matched the saved baseline, and all four widgets were visible. Cable, port routing and firmware remain possible causes; this does not identify which one failed. The next useful evidence is a vendor procedure for exposing CB01 `1F3A:2000` on this hardware/firmware, or enumeration on a second host. Further shortcut taps cannot establish output while this interface is unattached.
