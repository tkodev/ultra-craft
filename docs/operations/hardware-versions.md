# Installed hardware and software versions

Updated 2026-12-09. This records installed versions separately from downloaded
release assets. Unknown or owner-reported values are not device readbacks.

| Component | Installed or last verified version | Source and status |
| --- | --- | --- |
| CoreBAR Android | Android 10 | Wireless ADB readback on 2026-12-09. |
| CoreBAR LineOS | Last verified 1.0.9, code 9 | Wireless ADB readback on 2026-12-09 before the owner began updating manually. Target 1.0.10, code 10010500; completion is not yet confirmed. |
| CoreBAR CoreBridge | Last verified 1.0.4, code 4 | Wireless ADB readback on 2026-12-09 before the manual update. Target 1.0.5, code 5; completion is not yet confirmed. |
| Vivo Cube | **V2, owner-confirmed installed** | Owner reported the update on 2026-12-09. Exact post-update version string/code has not been read back. Earlier device readback was `V1.0.2`; do not treat that as the current version or equate its numbering with V2. |
| Sense Cube | **Installed version unverified; downloaded V2 firmware not applied** | Owner confirmed on 2026-12-09 that the module is disconnected and its firmware has not been uploaded. The retained V2 binary is an available update, not evidence of installation. |
| Knob Key | Unverified | No verified firmware version recorded. The vendor advertises a v3 update, but installation is not confirmed. |
| Dot Key | Unverified | No verified firmware version recorded. |

No LineOS or CoreBridge APK was installed by the agent during the wireless ADB
attempts. Access briefly worked, then disconnected before a full backup. The owner
subsequently chose to update manually. The saved protocol inventory is not a
restorable device backup.

## Follow-up

- Read back LineOS and CoreBridge versions after the owner's manual updates.
- Read Vivo Cube's exact firmware string/code and recheck its display/resources.
- When Sense Cube is reconnected, read its installed version before applying V2.
- Record Knob Key and Dot Key versions when available.

The [plan](../plan.md) owns scheduling. [Release assets](../../vendor/sanytron/README.md)
and their [manifest](../../vendor/sanytron/manifest.json) identify downloaded files;
they do not establish which versions are installed.
