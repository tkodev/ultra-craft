# Additional desktop parity gaps

Audited 2026-11-08 against the installed macOS app and Ultra Craft source. Installed `CFBundleShortVersionString` is `1.0.1`; earlier research names the release bundle `1.0.1.0`. The binary SHA-256 and selected symbols are retained in [static evidence](evidence/desktop-parity-symbols.json).

This pass uses ordinary `nm -C` symbol inspection plus source review, not a live desktop walkthrough or new REA decompilation. Symbols establish code paths worth tracing, not successful behavior or a complete UI inventory. No app was launched and no hardware request was sent.

## How to use this audit

This is research evidence, not a second plan. Current scope, priorities and milestone status live only in [the plan](../plan.md). The desktop features below may be intentionally excluded or adapted for the web app.

The table below records gaps at the original audit date. It is not current implementation status: import/export, profile deletion/presentation, active-profile selection, groups, action sequences and several module editors have since landed. Native project windows and tray behavior were excluded by the owner. Follow the plan and linked contract evidence for current coverage.

## Additional coverage

| Gap | Desktop evidence | Ultra Craft gap / next check |
| --- | --- | --- |
| Project lifecycle | `ProjectManager::createProject/openProject/closeProject/getRecentList`, `MainWindow::menuSaveProjectAs` | Requires an existing export selected through environment configuration and restart. Add a project chooser, new/open/close, recent projects and Save As; prove fresh project and host/module provisioning before removing the import prerequisite. |
| Profile deletion and dependency cleanup | `MainProfileWidget::onClickDeleteProfile`, `ProjectProfileUseCase::removeProfileAndClearAssociated` | No native delete operation. Must handle default profile and module/automation references, not just delete a database row. |
| Profile presentation | `MainProfilePanel::onEditProfileIcon`; recovered serializer includes `showName` and `icon` | Fields are preserved but not editable through Ultra Craft. Recover label-visibility controls and icon asset handling. |
| Switch active profile independently of default | `CoreBarApi::setCurrentProfile`, `MainWindow::setCurrentProfile` | Editor selection is local; deployment selects the default. Trace desktop selection behavior before adding a separate live switch control. |
| Module onboarding and replacement | `startDiscoveryModule`, `pairMeshModule`, module add/replace dialogs, `onClickMenuReplace` | Ultra Craft operates on imported module records. Discovery, wired/wireless add, replace, remove and rename need explicit workflows that preserve bindings. |
| Knob Key support | `ModuleKnobKeyProfileEditor`, `ModuleCommonKnobConfigPanel`, `getKnobCtrlDeviceTree` | No knob target/rotation/button editor. Not covered by testing Dot Key Button 1. Hardware availability remains separate from implementation coverage. |
| Sense Cube tap actions | `ModuleSenseCubeProfileEditor::getProfileTapConfig`, tap-mode panel and rhythm widget | Sensitivity is only one setting. Tap patterns and their actions need schema and runtime verification. |
| Vivo Cube support | Layer creation/deletion/default/deployment, widget editing/assets, Wi-Fi configuration/readback symbols | Entire additional editor surface absent: layers, widgets, icons, event bindings and network configuration. Do not mistake its Wi-Fi support for CoreBAR Wi-Fi control. |
| Module firmware lifecycle | `ModuleDetailsDialog::onClickOTA`, `ModuleOTADialog`, `startEpOTA/sendEpOTAData` | Desktop has module OTA code; Ultra Craft has none. Recover package compatibility/progress/failure handling. This does not establish CoreBAR firmware update support or authorize flashing. |
| Multi-action cards and PC-control groups | `CoreBarCardMAMultiAction`, `CoreBarCardPCCtrlGroup` and their editors | These need configuration independently of automation rules. Recover grouping, action sequence and any timing options. |
| Host action families | `SceneOSCtrlHotKey/InputText/OpenFile/StartApp/ExecCmd` | URL opening alone is insufficient. Need macOS execution semantics, permissions, lifecycle and explicit scope for each action family. Inventory is not permission to execute commands. |
| App-provided actions | `SceneAppCapabilityConfig::loadActions/loadParams`, `getAppCapabilityActionParamValues` | Apps expose more than a launcher and Web UI. Recover dynamic action/parameter/value selection for scenes and bindings, including dependent values and pagination. |
| Widget-specific configuration and assets | World-clock timezone list, white-noise sound list, AccuWeather integration, icon scale editor | Dedicated options and data sources are needed. General label editing and Website icon scaling do not cover these editors. Asset replacement/deletion must preserve unrelated files. |
| Desktop background lifecycle | `MainWindow::createTrayIcon`, `SettingsWindow::createAutoStartItem`, `Settings::setAutoStart` | Ultra Craft is started manually and its host-action listener must be re-enabled after restart. Define launch-at-login, background operation, reconnect and explicit runtime opt-in. Match user-visible behavior without requiring a native shell if a local service suffices. |
| Appearance and language | `Settings::getThemeFileName/setThemeFileName/getLanguage` | Ultra Craft currently has one dark theme and English copy. Theme support has setter evidence; a user-facing language selector still needs confirmation. |

## Gaps not yet established as desktop features

Do not call these parity requirements solely because they would be useful: native profile duplication, undo/redo, cross-profile copy/paste, automatic complete device import, automatic conflict merging, multi-CoreBAR management, CoreBAR firmware updates, or every device-local display/network control. They remain audit questions. The separate telemetry experiment's duplicate/import/delete features do not count as native project support.

The new/open/Save As and module provisioning gaps are especially important: the existing one-time UltraWorkspace-export requirement prevents a fully independent first-time setup. Full device readback may still be unavailable even after project creation is supported.

## Coverage inventory

Each desktop feature needs a row with: desktop label/location, reference version, editable options/defaults, source/module requirements, native representation, deployment/runtime path, Ultra Craft status, evidence and remaining blocker. Use these statuses: uninvestigated, contract recovered, implemented, fixture verified, hardware verified, or platform/hardware unavailable. Preserve unsupported existing records. Do not mark a feature complete merely because it renders a form or receives an acknowledgement.

The retained [LineOS enum evidence](evidence/lineos-widget-type.json) provides these discovery leads. This is not an exhaustive desktop menu inventory and does not prove all types are desktop-addable:

| Candidate group | Firmware types |
| --- | --- |
| Time and information | TIME, WORLD_TIME, TIMER, WEATHER, EMAIL_CARD |
| Audio and apps | AUDIO_PLAYER, SOUNDSCAPE, APPS |
| Computer | CPU, MEMORY, NETWORK, STORAGE, PC_BOOT, PC_CONTROL, HOT_KEY_GROUP |
| Sense Cube | SENSE_CUBE, SENSE_CUBE_TEMP, SENSE_CUBE_HUM, SENSE_CUBE_AUDIO, SENSE_CUBE_RADAR, SENSE_CUBE_ALS |
| Integration entities | AC, CURTAIN, CURTAIN_SWITCH, FAN, HUMIDITY_SENSOR, LIGHT, LIGHT_HS, LIGHT_HS_TEMP, LIGHT_TEMP, SWITCH, TEMPERATURE_SENSOR |
| Scenes and special types | SCENE, SET, UNSUPPORTED |

SET and UNSUPPORTED require classification; do not present them as ordinary widgets without desktop evidence. The retained converter registry covers only types needing conversion and is not a complete supported-widget list.

Automation handlers exist in [retained protocol evidence](evidence/m1-profile-contract.json), with trigger/action schemas and subsequent hardware checks now documented in [automation contracts](automation-contract.md). [Desktop deployment research](../architecture/desktop-deployment.md) establishes integration, automation and asset stages beyond current profile deployment. The baseline simulator capture contained no automation request, so it is insufficient to implement automation.


## Current desktop widget inventory, 2026-11-09

This inventory refines the original symbol audit using complete retained ARM64
menu builders, the native editors/serializers and corresponding LineOS handlers.
Reference versions remain UltraWorkspace 1.0.1.0 and LineOS 1.0.9(9). Addresses below
refer to `artifacts/parity/desktop-assembly.txt`. It is ordinary disassembly/JADX
research, not REA Evidence. Current work priorities still live only in the plan.

The fixed desktop groups are `CBBasicWidgetGroup::getContentItemList`
(`0x1001440f4`), `CBPCCtrlWidgetGroup::getContentItemList` (`0x100146340`),
`CBModuleWidgetGroup::getContentItemList` (`0x10014870c`) and
`CBMultiActionWidgetGroup::getContentItemList` (`0x10014cea0`). The marketplace and
integration groups are dynamic and must also be checked against live metadata.

| Desktop family | Options / native representation | Current evidence / remaining limit |
| --- | --- | --- |
| Clock | TIME, two slots | Hardware verified with restored baseline |
| World Clock | Offset and timezone label, WORLD_TIME | Authoring/fixtures and owner appearance check; recovered city presets now fixture verified, with custom fields retained and two malformed vendor offsets excluded |
| Timer | Name and H:M:S, TIMER | Owner verified start; completion unverified. Full desktop editor has no scene selector |
| AccuWeather | WEATHER plus provider configuration | Key readback/recovery incomplete; no dummy credential writes |
| White Noise | Seven shipped sounds, SOUNDSCAPE | Owner verified play/stop and restoration |
| CPU, memory, storage, network | Native metric cards plus Mac feed | Owner verified readings; independent accuracy unmeasured |
| Keyboard shortcut | hotKey / PC_CONTROL output 5 | Standalone and plugin add/edit/size implemented and fixture verified; physical USB tap still open |
| File, app, website, text, command | PC_CONTROL output 10 | Typed Mac authoring/runtime implemented; recognized imports editable. Website owner check and isolated ordered-command check passed; text permission and physical taps open |
| Sense Cube | Six variants with module UID | Baseline and separate sensor tile appearance verified; measurement accuracy not independently calibrated |
| PC Boot | pcBootCard / PC_BOOT with module UID | Add/retarget and fixtures complete; no compatible module for physical acceptance |
| Multi-Action | SCENE with ordered actions | Profile-return and app-launch taps owner verified; Mac sequence execution camera/marker verified through automation, not tile tap |
| Plugin group | HOT_KEY_GROUP with USB buttons | Owner verified grid; USB button execution still open |
| Installed apps | APPS with eligible package ID | Calculator and Sonos taps verified; Sonos install/removal and HomeAssistant WebUI verified |
| Integration cards | Light variants, switch, scene, AC, curtain variants, fan, temperature and humidity | All eight catalog categories have typed placement; online HomeAssistant sensors verified. Interactive control families still need reversible device-specific acceptance |

The separate [native widget contracts](native-widget-contracts.md) record editor
fields, deployment shapes, import protection and fixture limits. Firmware-only
EMAIL_CARD/SET/UNSUPPORTED enums do not add desktop requirements by themselves.
Timer start/end hooks are preserved if imported, but the complete reference
editor exposes only name and duration.

Broader desktop parity remains partial: app-capability parameter editing,
additional integration matcher coverage, module onboarding/replacement/removal,
Vivo layers/assets/network/deployment and module OTA need
further implementation or recovery evidence. The absence of compatible hardware
is an acceptance blocker, not evidence that those implementations are complete.

Knob PC-volume authoring and its opted-in Mac listener are now fixture verified;
Mac volume readback works locally. Rotation and device dialog behavior remain
unverified without a Knob Key. See the module contract for protocol and limits.
