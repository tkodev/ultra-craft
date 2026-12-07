# Desktop deployment contract

Recovered from UltraWorkSpace 1.0.1.0 ARM64 assembly on 2026-11-06, then compared with desktop requests captured by a loopback-only simulator. Profile and gateway payloads matched for the current baseline. This does not verify physical restoration. [Assembly evidence](../research/evidence/desktop-profile-serializer.json) includes executable identity and addresses; [runtime comparison](../research/evidence/m1-desktop-capture.json) records the bounded capture. Hopper was unavailable because macOS denied Apple Events; ordinary `nm`/`otool` analysis supplied the static findings.

## Profile payload

`ProjectProfileUseCase::deployAllProfiles` loads all profiles and calls `makeDeployData` for each. `CoreBarApi::deployProfiles` sends the resulting array as action 1108 with an eight-second listener timeout.

```js
{
  id: `profile_${profile.id}`,
  name: profile.columns.name,
  showName: profile.columns.showName,
  icon: profile.columns.icon,
  iconScale: 100,
  default: profile.columns.preferred,
  widget: widgets.map(widget => widget.data.deploymentData),
  module: modulesWithConfig.map(module => ({
    productId: module.columns.productId,
    serialNo: module.columns.sn,
    config: module.data.profiles[profileId].deployConfig
  }))
}
```

Widget selection uses `k1 = String(profile.id)`. Missing/null/empty module configuration is omitted. The profile parser requires typed name, showName, icon, and preferred fields. Profile `data.moduleConfigList` and `widgetConfigList` are not used by this serializer.

Queries order by `sort_id ASC` with no explicit tie-breaker. The baseline's module records share a sort value; a preview must flag this uncertainty rather than claim a portable exact order. Preserve `deploymentData.id` independently of the editor widget UID, and preserve unknown widget parameters.

Key addresses: profile serialization `0x1001cb900`, profile ID construction `0x1000a13a0`, profile field parsing `0x1001bdbb0`, profile send `0x1001cce60`.

## Module identity and gateway configuration

The desktop deliberately uses the decimal module database row ID as the device endpoint UID. It sends that UID alongside the hardware serial in gateway configuration before profile deployment. Therefore the stored widget `param.uid` does not require conversion to a serial number.

`ProjectHostUseCase::deployConfig` constructs endpoints with interfaceType, uid, name, serialNumber, workMode, productId, netId, and extraConfig. It groups `can` endpoints under `canGateway.endpoints` and `mesh` endpoints under `meshGateway.endpoints`. `CoreBarApi::deployCoreBarConfig` sends action 30300 with a five-second listener timeout.

Key addresses: endpoint UID construction `0x1000ffe8c`, serial association `0x100100030`, gateway send `0x100100d9c`.

## Full deployment is broader

The deployment thread sequences gateway configuration, profiles, integrations, automation, and asset upload. Local widget icons use a `widget_icon` attachment exported under the editor UID plus `.png`; PC-control groups have additional icon extraction. The asset path includes `core_bar_assets.zip` and `/upload/zip`.

A profile JSON preview excludes those other stages. It cannot restore missing gateway configuration, apps, assets, automation, or arbitrary runtime changes. Do not send an empty gateway/module list to establish compatibility: it is configuration, not a read.

## Implemented proof

`npm run native:preview -- source.umpf artifacts/m1/new-preview.json` creates a private offline profile-request preview from a closed SQLite export. It sends nothing, preserves the source, rejects malformed required fields/orphan widgets, and flags tied ordering. The report includes its source hash and always marks deployment and restoration unverified.

The real baseline produced one profile with three widgets. Tests cover differing editor/deployment IDs, module-row UID preservation, profile references, unknown widget parameters, ordering, and malformed input. Preview content can include private module identifiers or app settings; keep it in ignored storage.

## Desktop capture

The renamed adapter export reopened with all three widgets and both downloaded plugins. Only its host connection was changed to a synthetic identity at 127.0.0.1. All non-host records and four attachments matched the adapter export. Socket inspection confirmed that the desktop connected to the local simulator.

For this project, the observed sequence was gateway action 30300, profiles 1108, empty automation list 30500, HTTP POST `/upload/zip`, and profile selection 1103. The multipart upload contained only a `file` field named `core_bar_assets.zip`, an empty 22-byte ZIP. Plugin pack/icon attachments were not included in that asset archive. The empty 30500 list is automation, not integration; this classification was corrected by ARM64 inspection on 2026-11-08. Integration configuration uses 1010.

The simulator initially rejected the integration stage, then the missing upload endpoint produced a separate desktop error. After supplying simulated responses, every captured action received code 200. The HTTP response used the recovered `{state:200,msg:"ok",data:0}` shape. These responses establish desktop request behavior, not hardware acceptance or persistence.

The subsequent hardware rename/restore test succeeded: both names were read after reconnecting, and the owner confirmed the clock, Sense Cube widgets, and Dot Key still work as before. Nonempty assets and broader project schemas remain unverified. See [hardware evidence](../research/evidence/m1-hardware-recovery.json) and the [imported-project authority policy](profile-formats.md#authority-and-recovery-policy).

## M2 app widgets and homescreen refresh

Calculator uses `{id:"com.ultrabar.calculator",type:"APPS"}` in `deploymentData`. The native row is `profileCbWidget`, with `columns.widgetType="app"`, a separate editor UID, and data fields `package`, `name`, `iconUrl`, and `type="APPS"`. LineOS resolves the installed package's name/icon; it has no per-widget settings. Duplicate package placements within a profile are currently rejected.

Action 1108 updates stored profiles and reloads modules, but does not reload HomeActivity. Action 1103 skips a profile-change event when that profile is already active. This explained acknowledged writes that left old tiles visible.

`UploadServiceIns.uploadZip` emits `ReloadProfileEvent` after extraction, including for an empty ZIP. HomeActivity handles it by reloading its data. The upload handler defaults `isFull` to true, which deletes existing files. Ultra Craft explicitly uses `POST /upload/zip?isFull=false`, one multipart `file` named `core_bar_assets.zip`, and a bounded ZIP. Empty archives still provide refresh; new supported plugin icons are stored as PNG files under `image/{editorUID}.png`. Candidate and rollback snapshots supply their own validated archives. It requires HTTP success and `{state:200,data:<extracted image count>}`, then selects the default profile. The request goes to the same IPv4 host after identity-checked TLS authentication; no pairing token is sent over HTTP. This is an incremental refresh/asset upload; it does not delete stale device assets. Nonempty uploads have automated coverage and were acknowledged on hardware on 2026-11-09; the owner confirmed Zoom and OBS icons fit without clipping. The temporary profile was removed and the original project restored. The original zero-only check incorrectly rolled back a successful upload and has been corrected.

The repaired sound tile uses `SENSE_CUBE_AUDIO` with `param.uid` pointing to the existing Sense Cube module row. Desktop metadata: `typeId=senseCubeSound`, `extra=SENSE_CUBE_AUDIO`, `icon=:/profile/image/icon_md_sense_cube_sound_level.png`. ARM64 addresses 0x100148f34–0x100148fd8 establish these fields. LineOS SenseCubeAudioParamConverter uses the same UID parameter as the temperature widget.

The owner confirmed Calculator-only launch, reordering, and subsequent four-widget restoration. The original three-record export was incomplete; this hardware acceptance supersedes the assumption that its contents represented every visible widget.

### Owned image deployment, 2026-11-11

The incremental path above remains the compatibility fallback. Recognized icons now use private per-deployment directories, with manifest/archive persistence before upload and receipt persistence before applied state. Namespace paths exist only in transport requests; exports retain their canonical image paths. After verified replacement or rollback, cleanup scans source, working, applied and all retained recovery configurations before sending an empty ZIP with `isFull=true` to that exact owned directory. It never clears the global image directory. Unknown outcomes retain journals without automatic retry. Hardware rendering, replacement, cleanup and baseline restoration passed. See [evidence](../research/evidence/weather-assets-alternatives.json).
