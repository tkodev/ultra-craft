# Module lifecycle and device controls

Research, 2026-11-08. This is evidence for [historical M10](../history/parity-plan.md), not another roadmap. No discovery, pairing, property write, gateway write, reboot or firmware request was sent during this pass.

The installed UltraWorkspace 1.0.1 binary (release bundle 1.0.1.0) was inspected using the arm64 section of `artifacts/parity/desktop-assembly.txt`. SHA-256: `ea6b297b39b3c627e3a6aa8100b60a0f657eb5bed65d1d2bd54812541bc6babd`. This is ordinary assembly/source inspection, not new REA Evidence output. LineOS source below is retained locally under `/tmp/ultra-craft-research/decompiled-lineos`, with the earlier display and action decompilations under `m4-screensaver-decompiled` and `parity-auto-decompiled`.

## Current module workflow, 2026-12-10

Configuration now exposes wired discovery/add, persistent module order, guarded
removal and a separate gateway apply/recovery workflow. See the
[API contract](../architecture/http-api.md#module-lifecycle) and
[experience design](../design/experience.md#configuration-and-preview). Historical
limitations below describe the state at their recorded dates.

Multiple Vivo endpoints are supported by the inspected protocol: each has its own
serial, CAN address, processor state and upload/cache target. Retained LineOS
`ModuleSupervisor.java` creates a product per endpoint, and `QLinkVivoCube.java`
keeps Wi-Fi/resource state per instance. Evidence is under the ignored
`artifacts/m10-recovery-audit/source/` tree. Hardware evidence covers one cube;
simultaneous multiple-cube operation has not been physically verified.

`QLinkVivoCube.java` lines 94–126 and 243–264 use explicit `extraConfig.netConfig`
when both credentials are present. Otherwise, when CoreBAR hotspot settings are
available, they supply the fallback credentials over CAN. Wi-Fi serves display
transfers; ordinary controls use the module connector. A full gateway apply can
reinitialize retained cubes and reconcile their network settings too. The UI
shows this behavior and preserves imported custom credentials without exposing a
password editor. Gateway registration does not verify installed display assets.

## Rename: implemented locally

`ModuleDetailsDialog::onClickRename` obtains the module use case at `0x100136bac`. Its acceptance callback at `0x100137330` trims the entered text, rejects empty input, and assigns the name at module-bean offset `0xc0` (`0x1001373a0`). It calls the ordinary use-case update and refreshes the displayed label. There is no discovery, pairing or gateway deployment call in this callback.

`ProjectDbModuleBean::populateColumns` reads offset `0xc0` at `0x1000eeb28` and writes JSON key `name` at `0x1000eeba4`. The serializer also contains `gatewayType`, `productId`, `sn`, `netId`, `workMode` and `extraConfig`; these are separate fields. Native profile deployment serializes module `productId`, `serialNo` (from `sn`) and per-profile `config`, without the local module name.

`renameNativeModule(path, {moduleId, name})` in `apps/server/src/modules/hardware/native-module-lifecycle.mjs` changes only the selected module's `columns.name`. It preserves row ID, serial number, network ID, product ID, gateway type, configuration, bindings, attachments and other records. A known native identity is required. Names are trimmed, limited to 100 characters and cannot contain control characters; the length limit is Ultra Craft policy. The return value is `{moduleId, name}`. The workspace should wrap it in its existing revision check, backup and local-edit transaction flow. No hardware deployment is needed to rename this project label.

Fixture checks prove that the generated profile payload is unchanged and that widget references, automation records, unknown fields and attachments survive. They do not establish a new device-side rename feature.

## Add, replace and remove: contracts remain incomplete

| Operation | Recovered desktop/device behavior | Missing requirement before implementation |
| --- | --- | --- |
| Add wired module | `ModuleAddDialogPogoPin` discovers modules, selects records, saves through `ProjectModuleUseCase::saveNewModules`, then deploys complete host/gateway configuration. Discovery, serializer and address allocation are recovered below. | Native defaults for each product, reconciliation with the selected physical device, and verified failure recovery. |
| Add wireless module | Device action 30103 parses `{sn,address}`; completion is a correlated 30104 event with `errorCode: 0`. Address allocation is recovered below. | Native defaults, cancellation/timeout recovery and reversing peripheral network changes. A gateway snapshot alone cannot undo physical pairing. |
| Replace wired module | `ModuleReplaceDialogPogoPin::onAdd` at `0x100199c30` reads replacement `sn`, `name`, `netId`; calls `updateVivoCubeConfig`, `updateConfig`, then `ProjectHostUseCase::deployConfig` at `0x10019a0c8`. | Product compatibility, complete rewritten identity references, Vivo Cube extra assets/configuration, and verified rollback across native and gateway state. |
| Replace wireless module | `ModuleReplaceDialogWireless::onPairSucceed` at `0x10019f0c4` follows the same update/deploy path after pairing; host deployment call at `0x10019f61c`. | All wired replacement requirements plus pairing/address reconciliation and old-device handling. |
| Remove module | `CoreBarWModule::onClickMenuDelete` and `MainDeviceModule::onClickMenuDelete` show confirmation and call the module use case. | Full cleanup semantics are not recovered. Need all profile widget `moduleUid`/`param.uid` references, per-profile module configs, automation conditions/actions, app capabilities, gateway endpoint entries and attachments. Unknown imported records must fail closed. Deleting a SQLite row would not establish complete removal. |

`GatewayConfigWrite.get()` returns `null`, but this does not prevent reconstruction from the owner-confirmed complete project. M1 already recovered the full desktop gateway serializer and captured its result. The exact current project reconstruction matches that capture, as detailed below. Missing readback limits independent reconciliation of device-only or offline endpoints absent from the project; it is not evidence that gateway recovery is impossible. A request acknowledgment still does not establish physical recovery.

Actions 30100/30101 start/stop discovery. `StartDiscoverMessage` selects the mesh gateway only for the literal string `"mesh"`, otherwise it selects CAN. Discovery and pairing result schemas are recovered below. `GetModuleStateMessage` (30730) accepts serial-number strings and reports online state; it is not a full gateway configuration read.

## Broader control inventory

| Control | Evidence and location | Classification / current limit |
| --- | --- | --- |
| Screensaver enable and delay | `ReadWriteManager` registers `BASE_SET`; `BaseSetReadWrite`; `DisplayActivity` toggles the same screensaver configuration. | Remote read/write contract and prior hardware recovery verified. Keep the existing backup/readback flow and documented runtime reload behavior. |
| Screensaver package/preview | App-manager screensaver classification and `PREVIEW_SCREENSAVER` 30742; device picker downloads/applies screensavers. | Separate from ordinary app installation. Existing screensaver state must remain recoverable; do not treat a preview as a settings restore. |
| Brightness | `DisplayActivity.onProgressChanged` calls `SettingsScreen.setBrightnessPercentage`. `GetSceneActionMessage.getCoreBarAction` exposes action `BRIGHT`, target `corebar`, value ID `corebar.bright`; `BrightAction` performs the change. | Both device UI and remote automation capability exist. No ordinary brightness readback handler was found in `ReadWriteManager`; do not label it device-only or invent a settings GET/SET API. |
| Media volume | `GetSceneActionMessage` exposes `VOLUME`, target `corebar`, value ID `corebar.volume`; `VolumeAction` calls `SettingsVolume.setMediaVolumePercentage`. | Remote automation capability exists. Full settings baseline/readback and restore remain unproven. |
| Language and navigation gestures | `DisplayActivity` opens `LangActivity`; navigation uses `GlobalProvider.setConfig` locally. | Device-local UI proven. No matching desktop/API control recovered in this pass. This is not proof that no remote implementation exists. |
| Proximity display option | `DisplayActivity` renders the proximity entry, but the recovered click handler does not implement its action. | Visible code path only; behavior and remote support unproven. |
| Wi-Fi scanning | Desktop `CoreBarApi::startScanWifiList/stopScanWifiList`; 1633/1634 handlers, 1635 results. `WifiScannerHelp` reports secured networks with name/signal/frequency. | Scan capability exists. Does not establish CoreBAR Wi-Fi connection editing. Desktop Vivo Cube Wi-Fi symbols concern module configuration and must not be presented as CoreBAR network settings. |
| Module properties | 30200/30201 read/write `{serialNo,deviceId,propertyId,...}` against CAN or mesh endpoints. | Generic transport is not a safe arbitrary editor. Keep product-specific ranges, readback and recovery; Sense Cube sensitivity has its existing bounded implementation. |
| Dot Key gestures | Native module profiles contain editor actions and `deployConfig` key-code actions. | Existing supported profile-switch gesture editing; adding arbitrary actions needs the action contract and dependency validation. |
| Sense Cube tap | Five native scene slots, desktop rhythm previews and matching device scene loader. | Bounded local profile-switch authoring and removed-scene cleanup are implemented below. Hardware acceptance is separate. |
| Knob Key | `KnobConfig.Detail` has button gestures and clockwise/counterclockwise device targets; capability 1617 lists supported targets. | Desktop/device support proven, not a macOS exclusion. Full native editor serialization and physical validation remain. |
| Vivo Cube | `VivoCubeCodeConfig` extends key gestures with `widgetType`; device supports layer/widget selection. Desktop has dedicated layers/assets/Wi-Fi editors. | Desktop/device support proven. Complete native assets, extra configuration and physical recovery remain unverified. |
| Module firmware | Desktop `ModuleDetailsDialog::onClickOTA`; module actions 30400/30401. | Remote module OTA exists, but package compatibility, recovery and progress are incomplete. No firmware writes tested or exposed by this work. |
| CoreBAR reboot | `MessageFactory` binds `SYS_REBOOT` 20100 to `RebootMessage`, which schedules Android `PowerManager.reboot(null)`. | One owner-approved request passed offline/reconnect observation on 2026-11-09; profile labels, module connectivity, sensitivity and screensaver state were checked. A guarded normal-restart control is now available in Settings; it was validated without repeating the hardware reboot. See [restart evidence](evidence/m10-reboot-hardware.json). |
| Power off, factory reset, CoreBAR firmware update | No matching desktop workflow or complete request contract recovered here. | Unproven, not implemented. Module OTA must not be conflated with CoreBAR OTA. |

`ReadWriteManager` registers only `BASE_SET`, `GATEWAY_CONFIG`, and `APP_LIST` in the inspected build. `GATEWAY_CONFIG` has no readback. This bounds the recovered settings surface; it does not exclude control through automation, module properties, another service or a future firmware version.

## Fresh Dot Key profile switches

Added 2026-11-09. Local authoring now supports creating, clearing, enabling, and disabling a single profile-switch binding on all nine button/gesture combinations. No hardware request was sent for this investigation. The original Button 1 click was read from the private baseline without modifying it or exposing serial numbers.

`ModuleDotKeyProfileEditor::getProfileButtonConfig` (`0x100124594`) maps Button 1/2/3 to key codes 2/1/0. `ModuleCommonKeyConfigPanel::getProfileButtonConfig` (`0x100124ae8`) maps editor `click` to deployment `singleClick`; `doubleClick` and `longPress` retain their names. Disabled gestures are omitted. `MainSceneActionConfigWidget::getProfileSceneActionConfig` (`0x100125428`) also omits gestures with an empty action list; it copies each `actionList[].deployData` into `actions`, and maps prompt text/enabled/background to `name`/`show`/`icon`.

Desktop `changeConfigOption` defaults the enabled checkbox to true (`0x100122240`) and the prompt checkbox to true (`0x100122b80`). The background defaults to an empty string. Prompt labels use `%1-%2`, for example `Button1-Click`, `Button2-Double Click`, and `Button3-Long Press`. Existing prompt settings remain unchanged.

New editor events contain:

```json
{
  "enabled": true,
  "promptEnabled": true,
  "promptText": "Button1-Click",
  "promptDialogBg": "",
  "actionList": [{
    "configDesc": "[Corebar] Switch Profile -> Target",
    "deployData": {
      "id": "profile", "type": "CHANGE_PROFILE",
      "values": [{"id": "1", "value": "profile_2"}]
    },
    "rawData": {
      "id": "profile", "type": "CHANGE_PROFILE", "last": true,
      "name": "Switch Profile", "objectName": "Corebar", "unit": "",
      "components": [{
        "id": "1", "inputType": "STR", "uiType": "SELECT",
        "name": "", "unit": "",
        "options": [{"label": "Target", "value": "profile_2"}]
      }]
    }
  }]
}
```

The example has one option; implementation fills options from the project's profiles, as the desktop selector does. Fresh records use the complete raw editor schema observed in the original baseline, not only a runnable deployment action.

`setDotKeyProfile(path, input)` accepts `operation: "set" | "create" | "clear" | "enable" | "disable"`. Omitted operation retains existing target-edit behavior. Every operation requires `moduleId`, `profileId`, and a valid button/event; `set` and `create` also require `targetProfileId`. It validates module kind and source/target profile existence within a transaction.

Each binding returned by `nativeModuleSettings` now has `state`, `enabled`, `targetProfile`, `canCreate`, `canEdit`, `canClear`, `canEnable`, `canDisable`, and `reason`. The state is `empty`, `enabled`, `disabled`, or `unsupported`. Disabled bindings retain their configured target, while the legacy profile-level `targetProfile` reports only an active matching binding.

Creation requires an empty editor/deployment action slot. Clearing and toggling require exactly one consistent profile-switch action with matching prompt metadata. Disabling keeps the editor action and omits its deployed event; enabling reconstructs that event. Clearing empties the selected editor action list and removes its deployed event. Sibling gestures, modules, foreign fields, and prompt settings survive. Unknown deployed event fields prevent clear/toggle because removing the event would lose their meaning. Imported multiple-action sequences may retain the existing narrow target-edit capability, but cannot be replaced, cleared, or toggled through this bounded control.

Seven tests cover existing target edits, all nine fresh binding lifecycles, disabled target editing, sibling/metadata preservation, malformed and mismatched records, unknown actions, and missing module/profile rejection. These checks establish local serialization and preservation, not physical validation of every gesture.


## Fresh binding hardware check, 2026-11-09

The first Button 2 double-click attempt did not switch profiles; the owner reported
a Sense Cube light flash while pressing the Dot Key. After restoring and retrying
with an explicit switch away from and back to the original profile, the owner
confirmed double-click switched to a Clock-only profile and Button 1 single-click
returned. Disabling Button 2 and repeating the profile transition then passed the
no-switch check. Clearing the binding and deleting the test profile restored the
original project and public module settings. Profile labels matched after reconnect.

The static investigation below explains a matching stale-binding path. It does not
establish that this was the only cause of the failed hardware attempt.
Do not claim every gesture or an automatic reload fix is hardware-verified.
See [acceptance evidence](evidence/m10-dot-hardware.json).

## Why a same-profile deployment can leave stale module bindings

Recovered 2026-11-09 using the existing JADX 0.7.1 jar and selected-class helpers.
This is ordinary static decompilation, not new REA Evidence. The inspected LineOS
APK SHA-256 is `3cc2325501b66fe6a7d653de23a1424dda3e6a5e91c005e3bea6a1d49c8c5f2e`.
New source is retained under `/tmp/ultra-craft-research/m10-reload-decompiled`.

1. `BatchProfileMessage.onMessage` saves the profiles, acknowledges, then invokes
   `BaseProfileMessage.reloadModuleProfile`. This loads scene definitions through
   `ModuleConfigLoad`; its final `reloadConfig()` is empty.
2. `DotKeyModule` holds an `ActionExecutorV2` with a separate gesture-to-scene map.
   Its `ConfigChange` listener rebuilds that map through `setDotKeyConfig`.
   `DotKeyModule.reloadConfig()` is also empty.
3. `ConfigChange` listens to `SwitchModuleConfigEvent`, not `ReloadProfileEvent`.
   Without `forceLoadConfig`, it skips a non-null configuration when its profile ID
   matches the already-loaded ID. A newly added gesture can therefore have a scene
   definition but no entry in the executor map.
4. The ZIP upload emits only `ReloadProfileEvent`, which refreshes homescreen data.
   Action 1103 uses `EventManager.triggerProfileChangeEvent`. `ProfileManager`
   returns early for the current ID, so no module-switch event follows.
5. A real profile change emits `SwitchModuleConfigEvent` after its profile event
   completes, with a further 500 ms delay. This matches the successful retry after
   switching away and back.

The complete JADX parsed use-in list for `SwitchModuleConfigEvent` contains
`EventManager`, `ConfigChange`, and `HomeActivity`; it does not prove the absence
of reflective or future-version paths. `HomeActivity.onResume` emits
`SwitchModuleConfigEvent(currentProfileId, true)` after a non-configuration-change
pause. An actual activity pause/resume should therefore force a reload without
triggering profile-transition automations. The owner subsequently tried Settings
and returned Home, but the fresh Dot Key binding still failed. Do not treat a
settings drawer as proof of this lifecycle transition. A real profile transition
passed the repeated check; opening a separate app and returning Home is being
checked independently.

`moduleBindingsChanged(previousProfiles, nextProfiles)` detects affected deployments
without interpreting unknown module fields. Labels, widget-only edits, defaults and
inventory order do not require this warning. New, removed, replaced or changed
module configurations do. Four tests cover these boundaries and malformed identity
inventories. It performs no device requests.

Integration: persist a module-reload-needed flag after such a deployment. Use only
a physically verified reload path. Only an explicit owner acknowledgment should
clear it; a profile-label readback does not validate module runtime state. Carry the
flag through server restart and widget-only deployments, and also set it after a
failed deployment/rollback that may have changed bindings. Do not silently visit
another profile: this can execute user automations and single-profile projects have
no alternate profile.

## Sense Cube tap profile bindings

The desktop stores `profiles.profile_N.tap.mode1` through `mode5` with the common
scene editor fields: `enabled`, `promptText`, `promptEnabled`, `promptDialogBg` and
`actionList`. `ModuleSenseCubeProfileEditor::saveConfig` writes `deployConfig` from
`getProfileTapConfig`, which calls `TapDetailConfigPanel::getProfileConfig`.
Enabled, nonempty events become `{mode, actions, name, show, icon}`; disabled or
empty events are omitted. The common scene serializer supplies the action/prompt
fields. Desktop prompt defaults are `Tap-Event N`.

| Editor event | Wire mode | Desktop rhythm preview intervals (ms) |
| --- | --- | --- |
| mode1 / Event 1 | 0 | 500 |
| mode2 / Event 2 | 1 | 500, 500 |
| mode3 / Event 3 | 2 | 800, 500 |
| mode4 / Event 4 | 3 | 500, 800 |
| mode5 / Event 5 | 4 | 500, 800, 500 |

Sources in the installed binary: arm64 `getProfileTapConfig` at `0x1001314fc`,
`TapDetailConfigPanel::getProfileConfig` at `0x100131630`,
`getRhythmWidgetIntervals` at `0x100130d6c`, and `getEventName` at `0x10012dd40`.
The x86-64 mode lookup table at `0x100239570` contains integers 0–4. Both slices
are retained in `artifacts/parity/desktop-assembly.txt`. Preview intervals describe
the desktop animation, not measured firmware timing tolerances.

`setSenseCubeProfile` supports creating, editing, enabling, disabling and clearing
one profile-switch action per tap event. `senseCubeBindings` returns capabilities
for each event. Unknown or mismatched imported actions remain protected. Sibling
events, custom prompt settings and unrelated module data survive. Settings edits
remain local until profile deployment. Five persistence tests cover all events,
unknown records, disabled targets and transactional rollback; a DOM test covers
offline local authoring and confirms it sends no immediate hardware-setting write.

### Physical activation is separate from the assigned rhythm

The owner’s first two-tap attempt did not switch profiles, including after an app-to-Home reload. The temporary configuration was removed and the baseline restored. These checks do not distinguish an unrecognized gesture from a scene-execution failure.

[Sanytron’s October 21 release notes](https://hub.sanytron.com/news/ultrabarx-v1-0-1-0-released), checked 2026-11-09, say SenseCube V2 changes the trigger-state gesture from two taps to one tap followed by two consecutive taps. This activation gesture must not be inferred from the desktop’s five action-rhythm previews. The installed module revision and exact timing tolerances remain unverified. The QLink source reports wake state separately from the selected event; LineOS forwards only the selected event to SceneTool. The corrected activation-plus-rhythm test returned to the original profile, confirmed by the owner. This establishes execution of the configured first event; the remaining four rhythms and independent timing tolerances are unverified. After disabling the binding and reloading through Calculator → Home, the owner confirmed the same activation/action sequence left Calculator visible. The temporary profile/binding was then removed and the original project/modules restored. The owner confirmed all four original widgets and Dot Key behaved normally after restoration. No sensitivity or firmware change was made.

### Nearby button presses can activate tap detection

The owner identified mechanical vibration from the nearby Dot Key as the cause of Sense Cube lighting during button presses. This explains the earlier green-LED observations; they do not establish that Sense Cube intercepts or reroutes Dot Key events. Keep this separate from the verified module-binding reload behavior. Sensitivity tuning should compare deliberate taps with accidental activation during ordinary button use. At 75 the owner still needed hard taps, and at 25 could not distinguish the response. Original sensitivity 50 was restored with fresh readback. No preferred change or scale direction was established.

### Removing a tap scene needs an intermediate payload

The shipped `SenseCubeModule.onShockEventReport` executes a scene ID derived from
the current profile, module UID and reported mode. `SceneConfigLoader` registers
only the listed Sense Cube modes, and `SceneManager` retains previous IDs in a map.
Omitting a disabled scene therefore does not remove it. A profile switch alone
does not delete this retained entry.

The earlier JADX Java view has a malformed conditional in `ModuleConfigLoad`.
Its retained smali confirms that `loadSceneConfigSenseCube` runs when the product
equals `SENSE_CUBE` (`if-ne` skips other products); it is not a missing Sense loader.

`senseCubeCleanupProfiles(previousProfiles, nextProfiles)` prepares an intermediate
payload only when a previously active mode is omitted. It registers that mode with
`actions: []`, empty name/icon and `show: false`, then deployment sends the canonical
next payload. The empty scene replaces the old map entry; `SceneExecute.execute`
returns `EMPTY_ACTIONS` before `onStart`, so it executes no action or prompt.
Removed modules retain their identity only in this intermediate payload. Deleted
profiles are briefly retained with `default: false`, no widgets, and only affected
empty module scenes for cleanup, then removed by the canonical payload. This allows
Sense and Knob cleanup to compose without re-registering unrelated old scenes. Unchanged opaque imports are preserved; changed unsupported
tap schemas stop cleanup before writes.

Rollback must compare the attempted candidate to the previous snapshot, and
interrupted recovery must retain the attempted candidate for the same reason.
Three tests cover partial removal, final binding/module removal, profile deletion,
unchanged scenes and unsupported inputs. This adapter is based on static code;
physical tap execution and disable/restore acceptance remain required.

## Complete gateway preview and lifecycle boundaries

Recovered 2026-11-09 by ordinary static assembly and JADX inspection. New selected
classes are retained under `/tmp/ultra-craft-research/m10-lifecycle-decompiled`.
The APK and installed desktop hashes above apply. No discovery, pairing or
gateway request was sent in this pass.

`ProjectHostUseCase::deployConfig` at arm64 `0x1000ffc04` constructs both gateways,
including an empty gateway. `CoreBarApi::deployCoreBarConfig` sends action 30300.
Each native module row contributes exactly this endpoint mapping:

| Gateway field | Native value |
| --- | --- |
| `interfaceType` | `columns.gatewayType`, `can` or `mesh` |
| `uid` | String form of the module row ID |
| `name` | `columns.name` |
| `serialNumber` | `columns.sn` |
| `workMode` | `columns.workMode` |
| `productId` | `columns.productId` |
| `netId` | `columns.netId` |
| `extraConfig` | Complete `columns.extraConfig`, including null |

The request is `{act:30300,data:{canGateway:{endpoints:[]},meshGateway:{endpoints:[]}}}`.
This is a complete inventory replacement. Profile deployment separately identifies
module configurations by `serialNo`, while widgets and sensor automation triggers
refer to the stable native row ID. Replacing a serial and deleting/recreating a row
are therefore different operations.

`serializeGatewayModules(modules)` and `previewNativeGateway(path)` implement the
offline serializer. The latter returns `{request, review}`. Keep `request` private:
it contains serials and imported extra configuration. `review` excludes those
values, reports the project as its baseline source and does not expose deployment.
Unknown gateways/products, duplicate IDs/serials/addresses and unsupported serial
formats fail closed. The eight-byte serial constraint is a bounded implementation
policy for the inspected products, not a claim that every future product uses it.
Imported extra configuration is preserved, not interpreted.

The current owner-confirmed project produced gateway data deeply equal to the
M1 captured desktop action 30300, with two CAN endpoints and an empty mesh gateway.
The private capture is `artifacts/m1/desktop-capture/requests-1793964187247.jsonl`;
serializer assembly and field mapping remain under `artifacts/m1/`. This establishes
project-to-desktop serialization equivalence, not a new hardware round-trip test.

`GatewayConfigWrite.set` clears existing instances, stores the complete configuration
and schedules `ModuleSupervisor.initEndpoints`. The supervisor waits 1,000 ms, then
updates both gateways and recreates endpoint modules. Its acknowledgment precedes
that initialization. A future deployment must retain complete before/after native
and gateway snapshots before writing, then wait for initialization, check the known
endpoint inventory and verify controls. Restoring the snapshot also needs these
checks. Action 30730 online state alone cannot prove no additional offline endpoint
was omitted. The owner-confirmed project is a usable authority; independently
recovering unrecorded device-only endpoints remains unavailable in this contract.

### Discovery, address allocation and pairing

`ModuleSupervisor.discoveryNotify` broadcasts action 30102 with code 200 and the
endpoint's `QLinkProduct.toJson()` result:

```json
{
  "interfaceType": "mesh", "serialNumber": "0000000000000001",
  "workMode": 1, "productId": 268435461, "netId": 3
}
```

`extraConfig` is included when non-null. Discovery does not supply a native UID or
human name. `parseModuleDiscovery` validates this bounded event schema without
provisioning a module. The shipped endpoint factory constructs Dot Key, Knob Key,
Vivo Cube, Sense Cube and PC Boot Card; product IDs are 268435457 through 268435461.
`QLinkProduct` accepts work modes 0 (local) and 1 (remote).

Desktop `ModuleAddDialogPogoPin::getUnusedNetId` (`0x1001880a4`) and wireless
`getUnusedNetId` (`0x100190f08`) first accept an unused preferred ID from 1 to 126.
CAN fallback scans 1 through 125. Wireless fallback scans odd IDs from 3 through
999. Constructors reserve addresses only within the corresponding gateway.
However, shipped `QLinkMeshGateway.pairDevice` rejects addresses above 255.
`allocateModuleAddress(interfaceType, occupied, preferred)` therefore preserves
the desktop preferred/CAN rules but caps mesh fallback at 255; it throws on
exhaustion. This difference is deliberate and covered by boundary tests.

Action 30103 accepts `{sn,address}` and starts mesh pairing asynchronously. Its ACK
does not indicate completion. Action 30104 carries
`{serialNumber,errorCode}`; only error code 0 is success. The parser requires the
expected serial, the correct event and a valid envelope; unrelated events cannot
complete a pending operation. The device reports 1 when another pairing operation
is active and 255 on workflow error. No reliable cancellation or reverse-pairing
contract has been recovered. Pairing changes the peripheral network state, so
restoring only gateway action 30300 is not a demonstrated rollback. The inspected
mesh product-byte mapping recognizes PC Boot Card; it does not prove wireless
support for every product accepted by the generic endpoint schema.

### Removal and replacement references

`reviewNativeModuleReferences(path,moduleId)` inventories known native widget
`moduleUid`, Sense deployment `param.uid`, sensor trigger `DEVICE_STATE.params.id`,
profile `moduleConfigList[].serialNo`, the module's own profile keys and owned
attachment count. `ProjectDbProfileBean::removeModuleConfig` at `0x10012b8ec`
confirms that profile-list entries are matched by serial. The current baseline
profile list is empty, but imported projects need this check. For the confirmed project,
Dot Key has one profile configuration and Sense Cube has six reference paths across
three widgets; neither has owned attachments. The review exposes neither serials
nor attachment names. It explicitly does not enable removal/replacement or claim
that unknown imported actions, plugin data and product assets are reference-free.

Desktop replacement updates the existing bean, calls `updateVivoCubeConfig`, then
`updateConfig` and complete gateway deployment. Keeping its native row ID preserves
the known widget/sensor UID links. Before exposing replacement, recover the exact
product compatibility and additional serial/configuration transformations, including
Vivo assets, and validate physical rollback with a compatible second module.
The desktop delete callback at `0x100184540` invokes module-use-case virtual slot
`0x30`. Its vtable resolves to generic `remove(id)` at `0x1001bba64`, then accessor
`0x1001bcbc4` and `ProjectDatabase::remove` at `0x100031464`. That function executes
only `DELETE FROM json_store WHERE id = ?`. The UI invokes another callback after
success; automatic dependency and attachment cleanup is not established by this
path. Ultra Craft should not equate this row deletion with safe complete removal.
Before exposing removal, establish unknown-reference handling and deployment order
for dependent widgets, automations, scene cleanup and endpoint removal. The pure
review and five tests are preparation for those operations, not claims that they
have been completed.

### Knob Key and Vivo Cube classification

`KnobConfig.Detail` contains `button: KeyCodeConfig`, `clockwise: KnobDevice` and
`counterclockwise: KnobDevice`; a `KnobDevice` has `id` and `type`. Modal types include
audio, lighting, air conditioning, curtain, fan, PC volume/brightness and local
volume/brightness. `GetSupportKnobMessage` action 1617 dynamically filters controllable
entities and also lists `pc:volume`, `local:volume` and `local:bright`. Although
`PC_BRIGHT` exists in the enum, this inspected capability list does not list a PC
brightness target. Capability presence is not full native-editor serialization.

`VivoCubeCodeConfig` extends key-code gestures with `widgetType`. `VivoCubeModule`
uses `ConfigChange` and `ActionExecutor.setVivoCubeConfig`; click, double-click and
long-press select scenes for the active widget. Its layer command writes both layer
and widget IDs through `writeLayerAndWidgetId`. Desktop layers, assets and Wi-Fi
editors remain separate from CoreBAR Wi-Fi settings. Both products are supported
by shipped desktop/device code; their remaining Ultra Craft gaps are product
contracts and hardware validation, not a macOS-only restriction.

## Bounded Knob Key authoring

Recovered 2026-11-09 from the same shipped artifacts using ordinary static
inspection. Selected assembly is retained under `/tmp/ultra-craft-research/m10-knob`
and JADX classes under `m10-knob-decompiled`. No Knob Key is available for physical
acceptance; the Settings page states this limitation.

The native profile object has `button` and `knob` editor sections. Button events
are `click`, `doubleClick` and `longPress` with the same scene editor fields as Dot
Key. `ModuleKnobKeyProfileEditor::getProfileButtonConfig` at `0x10012bbdc` passes
key code **0** to the common serializer. Prompt labels use `Button-Click`,
`Button-Double Click` and `Button-Long Press`.

Rotation editor entries are `knob.turnLeft` and `knob.turnRight`, each containing
`enabled`, `deviceName`, `deviceId` and `deviceType`.
`ModuleCommonKnobConfigPanel::saveCurrentConfig` at `0x100129418` writes these fields;
`onDeviceSelected` at `0x10012ab0c` copies the capability target's name, ID and type.
Its deployment serializer at `0x10012c03c` maps `turnLeft` to `counterclockwise` and
`turnRight` to `clockwise`, keeping only `{id,type}`. The arm64 string-pointer tables
at `0x1002ec0c0` and `0x1002ec0d0` establish that mapping.

`ModuleKnobKeyProfileEditor::saveConfig` at `0x10012afac` combines the button and
rotation results into a single object, without a `detail` wrapper:

```json
{
  "button": {"keyCode": 0, "singleClick": {"actions": [], "name": "", "show": false, "icon": ""}},
  "counterclockwise": {"id": "local:volume", "type": "LOCAL_VOLUME"},
  "clockwise": {"id": "local:bright", "type": "LOCAL_BRIGHT"}
}
```

The button scene above illustrates its shape, not a newly supported empty-button
authoring operation. Absent controls are omitted. When no controls remain, desktop
stores `deployConfig: []`. LineOS `KnobBaseModule` consumes `KnobConfig.Detail`
directly through `ConfigChange`, binds the two rotations and calls `setClick` for
the button. `KnobModule.reloadConfig()` is empty, so runtime reload remains separate
from a successful profile write.

`editKnobKey(path,input)` and `knobKeyBindings(config,knownProfiles)` implement bounded local
authoring. Input requires `moduleId`, `profileId`, `control`, `event` and `operation`:

- Rotation: `control:"rotation"`, event `turnLeft` or `turnRight`, operation
  `create`, `set` or `clear`; create/set require target `local:volume` or `local:bright`.
- Button: `control:"button"`, event `click`, `doubleClick` or `longPress`, operation
  `create`, `set`, `enable`, `disable` or `clear`; create/set require `targetProfileId`.

Targets come from the shipped 1617 capability handler. PC volume and arbitrary
smart-device targets are preserved but not authored by this bounded editor.
Unknown actions, mismatched deployment data and imported unsupported controls are
protected. Edits retain sibling controls, other profiles and foreign fields.

The desktop rotation serializer checks
`knob.enabled`, but its per-direction loop does not check each direction's stored
`enabled` flag. This editor therefore offers clear, not a misleading per-direction
disable toggle; imported false flags remain protected.

The device's configuration callback unbinds rotation targets before processing a
new profile, but only updates the button executor when a button is present.
`ActionExecutor.setClick` does not clear old map entries, and ignores null/empty
action lists. However, `SceneConfigLoader.loadScene(prefix,key,event,mode)` explicitly
calls `SceneManager.remove(sceneId)` for null/empty button events. When a button
remains in the canonical payload, that loader already clears its omitted gestures.

`knobCleanupProfiles(previousProfiles,nextProfiles)` covers removal of the last
button, its module or its profile. It emits an intermediate module config with
`button:{keyCode:0}`, causing all three previous button scenes to be removed. The
canonical payload follows. A deleted profile has no widgets, `default:false`, and
only affected empty module scenes. Unchanged opaque imports are preserved; changed
unsupported key schemas block cleanup before any write.

Compose the Sense and Knob helpers against the same previous snapshot, passing
each intermediate result into the next helper and falling back to the input on
null. Send one combined intermediate request before the canonical request. This
avoids re-registering old scenes from the other product. Three adapter tests cover
last-button/module removal, partial gesture removal, opaque imports and a deleted
profile containing both Sense and Knob scenes in either composition order. Exactly
one final default is preserved. Rollback uses candidate-to-previous snapshots, and
interrupted recovery must retain the attempted candidate. Physical acceptance is
still required before claiming these cleanup paths are hardware-verified.

Four persistence tests cover rotation create/retarget/clear, all button gesture lifecycles,
complete profile-action editor metadata, profile payload projection, unknown data
preservation and invalid input rollback. A DOM test covers local Settings requests
and visible hardware-validation status. These establish serialization and local
behavior, not physical button, rotation or recovery acceptance.

## Vivo Cube layer and asset projection

A further static pass recovered the local layer schema and the separate resource
update path. Selected desktop assembly is retained under
`/tmp/ultra-craft-research/m10-vivo`; device classes are under
`m10-lifecycle-decompiled`. These are ordinary disassembly/JADX sources.
No Vivo Cube hardware is available for acceptance.

`ModuleVivoCubeLayer::createNewLayer` at `0x100113b28` constructs
`{uniqueId,id,name,default,widgets:[]}`. `onSaveEdit` at `0x100106208` stores the
layer array at module `data.dataConfig.layers`. The layer ID allocator starts at
1 and checks through 6. `setDefaultLayer` at `0x1001157cc` updates each layer's
`default` flag by ID. The widget allocator at `0x10010b118` uses IDs
`layerId * 100 + 1` through `layerId * 100 + 6`. Empty widgets receive a new
`uniqueId`, integer `id` and display `name`; this alone is not a complete button.

`VivoCubeWidgetButton::updateWidgetInfoFromUI` at `0x10010d84c` requires an image
and fills `type:1`, `icon`, `iconScalePercent`, `iconUnpressed`, and `iconPressed`.
`makeVivoCubeWidgetFileDbPath` at `0x10010f7bc` uses `widget/<id>/<name>` with names
`rawIcon`, `unpressedIcon`, and `pressedIcon`. Desktop builds a reduced pressed
image separately. Retaining only the original PNG is not the complete contract.

`buildVivoCubeExtraConfig` at `0x1000fbbe8` projects the layers into:

```json
{
  "layers": [{"id": 1, "items": [{"type": 1, "id": 101}]}],
  "defaultLayer": 1
}
```

This layer projection is one part of the module configuration. The same builder
handles separate `netConfig` fields and optionally constructs the resource tree.
`buildVivoCubeWidgetFile` at `0x1000fd054` admits button type 1 and creates
`com_res<widgetId>/`. `buildVivoCubeWidgetButtonFile` at `0x1000fd4d0` loads the
unpressed/pressed attachments, converts them using `PixmapToLVGLBinUtils`, and
writes `default.bin` and `pressed.bin`. A gzip-compressed tar contains the resulting
configuration and resource files. Neither a PNG ZIP nor the CoreBAR image upload
is equivalent.

`ModuleVivoCubeLayer::onClickBtnDeploy` at `0x100116708` builds this archive and
posts `config.tgz` to `/upload?serialNo=<module serial>`. LineOS then invokes the
Vivo module's `updateConfig` path. This is distinct from action 1108 profile
bindings. `ModuleVivoCubeProfileEditor::saveConfig` at `0x100134dc4` looks up editor
bindings using each widget's `uniqueId`, passes widget `id` as the common key
serializer's key code, and adds `widgetType`. Device `VivoCubeCodeConfig` extends
`KeyCodeConfig` accordingly; `VivoCubeModule` dispatches gestures using the active
widget ID. Removing or replacing layers therefore also affects profile bindings,
scene identities and attachments, not just the layer array.

`planVivoLayerAssets(dataConfig)` now provides a pure, bounded layer projection and
attachment-to-resource plan. `nativeVivoLayerReview(path)` exposes recognized
layers without network configuration, serial numbers or opaque imported blobs.
Neither mutates projects nor claims to produce a deployable archive. Three tests
cover projection order, resource paths, ID bounds, unsupported imports, ambiguous
defaults and preservation of private/unrelated data. Full authoring remains gated
on exact LVGL conversion, complete archive/network preservation, binding cleanup,
module-update progress and rollback, and physical acceptance. No speculative
write API or offline edits that ordinary Apply cannot deliver were exposed.

## Ordered module actions, 2026-11-09

`native-module-actions.mjs` shares the six validated native action types with automation and Multi-Action cards. Dot Key's nine gestures, Sense Cube's five tap slots and Knob Key's three button gestures support ordered actions, prompts, disable/enable and clearing. Source indexes preserve opaque metadata when actions move. Unknown or inconsistent editor/deployment pairs remain protected. App launches require fresh capability metadata at editing and deployment.

Knob sequences use `button.<gesture>` in the editor and `deployConfig.button` with `keyCode:0`; rotations and sibling gestures remain intact. An otherwise empty deployment returns to the desktop's `[]` representation. Existing scene-cleanup and reload handling applies to removal. Fixtures cover all 17 slots and preservation of rotation targets. DOM tests cover all three module editors. Knob hardware remains unavailable.

### Camera acceptance and Dot Key cleanup

A temporary profile-transition rule invoked module scene IDs with the recovered `SCENE` action (`id:local.scene`, value ID `sid`). `SceneOperation` calls `SceneManager.startScene` for non-HomeAssistant IDs. `ModuleIdGen` and `SceneConfigLoader` derive the IDs from profile, module UID, product and gesture. This provides unattended execution checks without claiming to simulate physical gestures.

Dot Button 2 double-click and Sense tap mode 0 each ran a seven-second delay followed by return to the baseline. The first Dot disable check still switched: the loader skips keys absent from its list, leaving their scenes registered. `dot-scene-cleanup.mjs` now sends an intermediate empty key entry, then the canonical deployment. The fix applies to gesture disable/clear, profile removal, rollback and interrupted recovery. It composes with Sense and Knob cleanup.

The retry showed both disabled sequences staying on Clock-only. All temporary rules/profiles were removed; project, module and action summaries matched the saved baseline, and the camera showed all four widgets. The earlier retained test scene also received explicit cleanup from its saved snapshot. See [hardware evidence](evidence/m10-module-sequences-hardware.json).

## Normal restart control

Settings now exposes the previously hardware-verified normal restart command
20100. The route requires a fresh project revision and explicit confirmation.
It refuses unconfirmed, dirty or recovering project/automation state, active
installs, active Mac actions/metrics, and unresolved settings recovery. It binds
the request to the project device identity.

The private restart record is written before sending. A disconnect or interrupted
send remains uncertain; there is no automatic replay. A one-minute cooldown
survives server restart. An acknowledgement means the request was accepted, not
that startup completed. The UI retains that result without immediately querying
an offline device; read settings after the homescreen returns. This control does
not expose factory reset or firmware updates. No extra physical reboot was run
for the UI change; the earlier approved offline/reconnect test remains its
hardware evidence. Automated tests cover confirmation, identity, active-work
checks, stale revisions, uncertainty, cooldown persistence and the UI flow.

## Integration rotation targets

Knob rotation authoring now reads action 1617 for light, air, fan, curtain and
audio_player branches. Only advertised terminal targets with the branch's expected
type are accepted. Choices expire after five minutes and clear on restart.
Deployment rechecks every assigned integration target before writing profiles;
restoration retains the saved snapshot even if a provider is unavailable. Local
or applied integration bindings block provider removal until those bindings are
removed and deployed. Mac volume now has a separate opted-in host path, described below.

The live read returned 15 compatible lights and no targets in the other four
branches. No device was operated. Catalog, native serialization, expiry, stale
target rejection, provider dependencies and UI selection have automated coverage.
Physical Knob Key behavior remains unverified because no Knob Key is connected.

## Knob Mac volume

`GetSupportKnobMessage` advertises `{id:"pc:volume",type:"PC_VOLUME"}`.
`PcVolumeController` pushes GET_VOLUME with null payload, waits up to one second
for a reply whose `data.payload` is an integer, then refreshes every five seconds.
Rotation pushes SET_VOLUME with the desired integer percentage. Both use the
ordinary authenticated push envelope (act 1000000). This is separate from
PC_CONTROL command payloads and USB keyboard output.

Ultra Craft now authors this rotation target and implements both messages in the
Mac listener. Marketplace offers an unchecked volume permission only when an
applied Knob profile contains that exact target. Local edits grant no permission;
removing and applying the binding revokes it. Requests validate their envelope
and 0–100 integer value, recheck the applied binding and local desktop-listener
conflict, and execute serially. Queue size is 20; volume has a separate limit of
120 requests per 30 seconds. Failed reads return unavailable, never a fabricated
zero. Stopping clears queued work and disables volume access.

The Mac adapter uses fixed AppleScript commands for output-volume read/set. Only
output-volume commands are sent. Fixture
and UI tests cover opt-in, applied-state permission, malformed messages, ordered
responses, error handling and cancellation. A live read returned a valid percentage;
no volume write was performed. Knob hardware, response timing and rotation remain
unverified. A slow unrelated Mac action in the shared queue can exceed the
firmware's one-second GET_VOLUME wait; this needs hardware acceptance.


## Vivo image byte contract, 2026-11-10

Both desktop architectures establish the image encoder used for `default.bin`
and `pressed.bin`. Arm64 `PixmapToLVGLBinUtils::pixmapToLVGLBin` starts at
`0x1000fde48`; x86-64 starts at `0x100102280`. The input conversion uses Qt
format 17, RGBA8888, confirmed against the [Qt 6.5.3 enum](https://raw.githubusercontent.com/qt/qtbase/v6.5.3/src/gui/image/qimage.h).

The first little-endian uint32 packs format 4 (opaque) or 5 (alpha), width in
bits 10–20 and height in bits 21–31. A second little-endian uint32 stores pixel
payload length. Pixels follow in row order as **big-endian RGB565**. If any pixel
has alpha other than 255, every pixel gains its original alpha byte after the
RGB565 bytes. Color channels are not premultiplied during this conversion.
This is not interchangeable with a generic LVGL encoder that uses little-endian
pixel values or omits the second header word.

`encodeVivoImage` implements this bounded conversion from already-decoded RGBA.
`buildVivoLayerResources` combines it with the existing layer projection and maps
saved unpressed/pressed images to their distinct resource paths. Unrelated images
are excluded, missing/invalid state images fail the entire preparation, and the
1 MiB total limit is explicitly an Ultra Craft policy. Neither function changes
project files or performs hardware requests.

Five tests cover exact opaque/alpha byte vectors, alpha selection, row order,
11-bit dimension limits, invalid buffer sizes, resource mapping and total size.
The three existing layer-projection tests still pass. [Retained instructions and
limits](evidence/m10-vivo-image-contract.json) distinguish static equivalence from
physical acceptance.

Image encoding and preparation from saved image states are implemented. Fresh
image editing/scaling, profile-binding cleanup, module-update progress and rollback
remain separate requirements. No Vivo Cube is available for a physical round trip.
Imported layers remain read-only.

## Offline module preparation, 2026-11-10

Settings → Module preparation now reviews the project inventory, compares a wired
replacement candidate, and prepares a downloadable Vivo `config.tgz`. Preparation
uses a private disposable project copy and leaves working/applied projects and the
device unchanged. Candidate identity comes from manual input, not fresh discovery.
The result is explicitly unapplied. Apply stays disabled.

`prepareNativeVivoArchive` reads only attachments owned by the selected module.
It decodes non-interlaced 8-bit RGB/RGBA PNGs, including all five row filters, and
rejects unsupported transparency, animation, color formats and damaged checksums.
Saved pressed/unpressed states are converted without scaling. The gzip-compressed
ustar archive contains root `config.json` with projected `dataConfig`, plus
`com_res<id>/default.bin` and `pressed.bin`. Network configuration is preserved
separately in the private gateway `extraConfig`; no credentials enter the archive
or review. Missing/ambiguous attachments abort preparation.

Desktop `buildVivoCubeExtraConfig` at `0x1000fbbe8` copies `netConfig` to the extra
configuration and writes only projected `dataConfig` at `0x1000fc784`. It invokes
`packDirectoryToTarGz` at `0x1000fc8a8`. The recursive tar writer uses an empty
relative prefix, so the archive has no enclosing `config/` directory. Independent
system `tar` checks verify the generated paths and binary bytes. This establishes
the offline contract, not peripheral upload or acceptance.

`replaceNativeWiredModule` preserves the existing module ID, name, actions,
widgets, automation references and attachments. It accepts only a same-product,
same-mode CAN replacement without extra configuration. It rewrites exact known
serial fields, rejects other occurrences, and validates the complete gateway
inventory before committing its local transaction. Private before/after rows and
gateway packets are returned for a future recovery journal. The Settings route
runs this exclusively in its disposable copy and returns a sanitized diff.

Gateway recovery still has an exact verification gap: action 30300 acknowledges
before asynchronous endpoint initialization; `GATEWAY_CONFIG` returns null on
read; action 30730 reports serial/online state but cannot establish address, mode,
extra configuration, or complete removal. Sending the previous inventory therefore
cannot yet prove rollback. Mesh pairing also changes the peripheral's network
state with no recovered reverse-pairing operation. A source project can establish
the intended baseline, but it does not resolve these completion signals.

Fresh add/remove, wireless pairing/replacement, Vivo editing/profile cleanup and
module firmware deployment remain unavailable. Add requires native defaults and
authoritative discovery; remove requires complete dependency cleanup rather than
row deletion. Vivo upload/progress needs error, timeout and recovery contracts.
Physical Knob/Vivo/PC Boot acceptance still requires those modules. These are M10
remaining work, not completed features.


## Vivo layer candidate editing, 2026-11-11

Module preparation now supports adding an empty layer, choosing the default,
reordering layers and removing an unbound nondefault layer. Changes accumulate in
one local candidate; Prepare rebuilds `config.tgz` from a disposable copy. The
active project and CoreBAR remain unchanged. The archive contains the new layer
order/default and only retained button resources. Layer names are editor metadata
and are not added to the firmware's reduced configuration schema.

`editNativeVivoLayers` uses the recovered desktop IDs (1–6), unique IDs, empty
widget array and default flags. It preserves unknown module fields, network
settings, surviving identities and all original attachments. Removal checks other
records and the remaining module configuration for widget unique IDs, key codes,
layer IDs and unknown references. A reference blocks removal instead of deleting
an unrecognized binding. Invalid batches roll back atomically. This conservative
scan can reject unrelated numeric collisions; it must not be represented as a
complete imported-binding migration.

The UI exposes only candidate preparation. It cannot apply the archive or persist
candidate edits into the active project. There are still no fresh button-image
editors, bound-widget cleanup, fresh module add/remove, recoverable gateway Apply,
Vivo upload/rollback or OTA. Those remain implementation gaps. Hardware absence
alone does not explain them. The existing 30300 acknowledgement/readback gap and
mesh reverse-pairing gap remain established by the retained shipped handlers.

Twenty-six focused tests cover layer mutation/rollback, source-byte preservation,
archive default/order, private network exclusion, reference rejection, failed edit
handling and the existing PNG/image/archive/gateway contracts. No hardware
requests were made. [Evidence](evidence/m10-vivo-layer-edit.json).

## Vivo button-image candidates, 2026-11-11

Module preparation can now add/edit named buttons from PNGs, change image scale, preview normal/pressed states and remove unbound buttons. Each operation rebuilds the archive from a disposable copy. Existing button identities, bindings, unknown fields and network settings survive image edits. Removal checks configuration references before deleting only that button's three candidate attachments. Invalid batches roll back images and metadata together. Active projects and hardware remain unchanged.

Desktop disassembly and constants establish a normal image bounded by `trunc(scale / 100 * 240)` pixels and a pressed image bounded by 80% of the normal dimensions. Both preserve aspect ratio using integer sizing. The implementation uses alpha-aware bilinear filtering; pixel-for-pixel equivalence with Qt's smooth filter remains unverified. Supported input is non-interlaced 8-bit RGB/RGBA PNG. Empty scaled output, ambiguous attachments and retained assets in a reused slot are rejected.

Sixteen focused tests pass, including exact sizing/color checks, transparent-edge handling, transaction rollback, binding protection, source-byte preservation, HTTP bounds and DOM forms. System `tar` verifies archive contents and generated binary dimensions. The full suite passes 415 tests. Active-project editing, bound-button cleanup and recoverable hardware Apply remain open. [Evidence](evidence/m10-vivo-button-edit.json).

## Module recovery follow-up, 2026-11-11

A deeper SDK trace recovered a read-only Vivo status route: action 30200, proxy device 256, properties 1/2/3/4/6/9 return firmware name/code, runtime, raw screen/Wi-Fi state and the current layer/widget selection. `readNativeVivoStatus` validates the saved Vivo identity and echoed property IDs, returns partial results without raw errors, and stops after a failed read. It deliberately excludes property 7, which contains Wi-Fi credentials, and every write. Four fixture tests pass; no Vivo hardware is available for acceptance.

The upload response is stronger than a transport acknowledgment: it waits for Vivo reply command 49 with result byte zero. However, that SDK callback does not match the command sequence, both waits time out after five seconds, and the inspected proxy exposes no installed-image digest or complete layer configuration. A successful response therefore cannot establish exact installed contents or rollback.

`QLinkGateway.endpointsToJson()` could expose cached endpoint configuration but has no parsed callers in the inspected APK. Discovery is not an equivalent route: CAN and mesh create fresh endpoint objects with null extra configuration. Gateway initialization remains queued one second after persistence; its events report online/boot/discovery rather than complete configuration. Mesh `removeOnlineDevice` removes an online gateway record, not proven peripheral unpairing. These findings narrow the recovery gaps without enabling writes. [Sources and limits](evidence/m10-module-recovery-audit.json).

The status helper is now available through an explicit **Read Vivo device status** button in Module preparation. It uses the saved applied module identity and baseline CoreBAR authentication, with revision, source-change and recovery guards. Loading inventory makes no hardware request; status reads leave local edits and project bytes unchanged. The panel labels unknown screen/Wi-Fi enums as raw values and displays missing fields as unavailable. Seventeen focused helper/workspace/local-save/DOM tests pass. No physical Vivo status read has been attempted.

## Saved local Vivo edits, 2026-11-11

Prepared Vivo layer/button changes can now be saved into the working configuration and exported. Saving validates a disposable copy, checks the revision/source/recovery state, keeps a pre-edit backup and replaces the closed working file atomically. A derived comparison against the applied snapshot survives restart and blocks ordinary profile deployment while Vivo resources differ. Discard restores applied resources while retaining unrelated profile edits and the module name. Null or malformed imported attachments remain reviewable and unchanged.

This closes local persistence; it does not make gateway/resource Apply available. Bound-button migration, fresh module lifecycle, wireless reversal and firmware update recovery remain open. [Persistence evidence](evidence/m10-vivo-local-save.json).

## Bound Vivo button removal, 2026-11-11

Local removal can now explicitly include recognized profile bindings. Desktop
`ModuleVivoCubeProfileEditor::saveConfig` (arm64 `0x100134dc4`) maps each widget's
`uniqueId` editor to a `keyCode`/`widgetType:1` deployment entry. The cleanup checks
both copies, enabled gestures, action payloads and prompt fields before removing
the pair. Unknown, duplicate or inconsistent records block the whole transaction.
Other module/profile fields and other owners' attachments stay intact.

The candidate shows a binding count before local Save. Layer removal also deletes
its buttons' three known image attachments. Discard restores original bindings
only when the difference exactly matches removed original buttons; later unrelated
binding changes remain protected. Tests cover export/restart, exact image/binding
restoration, external references, mismatch rejection and atomic rollback. This
supersedes the earlier bound-button limitation; device resource Apply remains
unavailable. [Evidence](evidence/m10-vivo-local-save.json).

## Available modules and event routing, 2026-11-11

The owner confirmed that Knob Key and Vivo Cube are available but unused, unconnected and unconfigured. PC Boot is not available. The selected project still contains only Dot Key and Sense Cube. Knob connection was requested first; no new module has been provisioned.

CorebarSession now forwards discovery event 30102 and pairing result 30104 to subscribers. Previously it dropped these unsolicited events. A regression test ensures neither event can settle a pending command acknowledgment, even with the same request ID. This prepares discovery handling; it does not implement onboarding or establish pairing/recovery acceptance.

## Bounded wired discovery, 2026-11-12

Settings → Module preparation now offers Scan connected wired modules and Stop module discovery. The authenticated workspace operation checks the revision, source and recovery state before opening a session. Discovery subscribes before action 30100 with `can`, collects events for five seconds, then attempts action 30101 even after a start/wait failure. Listeners are always removed. Results deduplicate serials, bound the inventory to 128, flag conflicting/malformed records and expose only a short identity hash, kind, address, work mode and known-project match. Extra configuration and full serials are omitted.

A missing stop acknowledgment is reported explicitly with a stop retry. No pairing, address allocation, gateway replacement or project edits occur. Live HTTP acceptance discovered the existing Dot Key and Sense Cube, stopped successfully, retained identical project/revision and confirmed both modules online. The new Knob Key and Vivo Cube remain disconnected at the owner’s request. [Evidence](evidence/m10-wired-discovery.json).
