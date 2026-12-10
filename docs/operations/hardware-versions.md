# Installed hardware and software versions

Updated 2026-12-09. This records installed versions separately from downloaded
release assets. Unknown or owner-reported values are not device readbacks.

| Component | Installed or last verified version | Source and status |
| --- | --- | --- |
| CoreBAR Android | Android 10 | Wireless ADB readback on 2026-12-09. |
| CoreBAR LineOS | **1.0.10, code 10010500** | Installed package version verified through wireless ADB on 2026-12-09 after the owner's manual update; also matches discovery. |
| CoreBAR CoreBridge | **1.0.5, code 5** | Installed package version verified through wireless ADB on 2026-12-09 after the owner's manual update. |
| Vivo Cube | **V2, owner-confirmed installed** | Owner reported the update on 2026-12-09. Exact post-update version string/code has not been read back. Earlier device readback was `V1.0.2`; do not treat that as the current version or equate its numbering with V2. |
| Sense Cube | **Installed version unverified; downloaded V2 firmware not applied** | Owner confirmed on 2026-12-09 that the module is disconnected and its firmware has not been uploaded. The retained V2 binary is an available update, not evidence of installation. |
| Knob Key | Unverified | No verified firmware version recorded. The vendor advertises a v3 update, but installation is not confirmed. |
| Dot Key | Unverified | No verified firmware version recorded. |

No LineOS or CoreBridge APK was installed by the agent during the wireless ADB
attempts. Access briefly worked, then disconnected before a full backup. The owner
subsequently chose to update manually. The saved protocol inventory is not a
restorable device backup.

Wireless ADB was subsequently repaired by enabling Android's underlying debugging
flag, which was off while the Wi-Fi switch was on. Reconnect, reboot and idle
checks passed. See [repair details](../research/remote-control.md#wireless-adb-repair-2026-12-09).

## Follow-up

- Check the app-inventory protocol against updated LineOS/CoreBridge; the current inspection request fails while profile/module reads succeed.
- Read Vivo Cube's exact firmware string/code and recheck its display/resources.
- When Sense Cube is reconnected, read its installed version before applying V2.
- Record Knob Key and Dot Key versions when available.

The [plan](../plan.md) owns scheduling. [Release assets](../../vendor/sanytron/README.md)
and their [manifest](../../vendor/sanytron/manifest.json) identify downloaded files;
they do not establish which versions are installed.
