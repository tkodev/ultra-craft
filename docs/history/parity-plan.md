# Previous parity delivery record

Archived 2026-12-09. This is historical scope and evidence, not an active roadmap.
The current delivery order is in [the active plan](../plan.md). Links have been adjusted for this historical location.

## Archived plan contents

Snapshot from 2026-12-09. The following priorities and milestone identifiers are historical. Completed M1–M5 work is retained in [MVP acceptance history](../history/mvp-acceptance.md); discovery findings live in the [gap audit](../research/desktop-parity-gaps.md).

**Hardware update, 2026-12-09:** the owner confirms Vivo Cube is updated to V2.
Sense Cube is disconnected and its downloaded firmware has not been applied.
LineOS 1.0.10 and CoreBridge 1.0.5 are now verified by ADB; Vivo's exact version
string still needs readback. The earlier hardware baseline below predates these updates; use
the [installed-version record](../operations/hardware-versions.md) for current evidence.
Recheck Vivo resources before relying on its earlier cached archive for Apply/Restore.

Wireless ADB's conflicting settings were corrected; reconnect, reboot and idle
checks passed. [Repair evidence](../research/evidence/wireless-adb-repair.json).
Pending post-update compatibility: the current app-inventory protocol read fails,
while profile/module reads and ADB package inspection work. Investigate this in
M7 before further app lifecycle acceptance; no app install/removal was attempted.
The current homescreen has clock, temperature/humidity and presence tiles; it was
left unchanged. Sensor readings are zero with Sense Cube disconnected.

**Earlier hardware baseline (before the December 9 manual updates):** Servers was the active CoreBAR profile: three tiles show live Beszel CPU, memory, disk usage and CPU temperature for Arcturus, Regulus and Sirius. The earlier four-tile Arcturus profile is retained. The original four-widget profile is preserved. Knob Key and Vivo Cube are registered alongside the disconnected Dot Key and Sense Cube; successful CAN joins were verified. Vivo required a normal module restart before its display processor answered reads. The owner confirmed Vivo shows the uploaded white terminal symbol. Upload acknowledgement and guarded restore still need verification. Host actions remain off; metrics sharing is on. ADB screenshots/touch work. Native USB remains unattached after the owner's OTG cable checks.

**Latest completion pass:** all 528 automated tests pass. Desktop exchange passed for all five Mac-action editors and all 16 native widget types, with representative edit/save/reimport checks. Fixes include host PNG attachments, app launch modes and exact World Clock preset labels. Vivo edits now save/export/discard locally, including guarded bound-button removal and read-only device status. Owned image journals are integrated into normal deployment; hardware rendering, replacement and cleanup passed. Wired module discovery is implemented and verified on Dot Key and Sense Cube without changing configuration. M8–M11 remain partial for the engineering and acceptance gaps below. Custom Beszel-backed widgets are now a priority, following the owner’s 2026-12-05 direction.

Replacement direction discussed on 2026-12-06 is recorded in [Android launcher replacement findings](../research/android-launcher-replacement.md). The architecture is proposed; its launcher, event bridge and independent widget proof remain unimplemented.

2026-12-09: the official LineOS 1.0.10 release contains the A2UI renderer and module-event
handlers found in UltraPulse. A three-host Beszel layout now passes local Android
renderer checks for initial display, data updates and unavailable readings. The
owner has now updated CoreBAR; installed versions are verified above.
The owner has selected an Android service and configuration stored on CoreBAR,
with no Docker container or Mac runtime required for widget updates. Provide an
editable Beszel hub URL, secure authentication and host/sensor selection. Next:
implement the provider and its configuration interface, register the three native
cards, then verify updates, configuration persistence, reconnect and reboot on
hardware. How Ultra Craft and UltraWorkspace expose the provider's configuration
still needs implementation and compatibility checks. See the
[current architecture decision](../research/android-launcher-replacement.md#on-device-beszel-provider-decision-2026-12-09) and
[prototype and update instructions](../../tools/beszel-provider/README.md#native-a2ui-prototype-2026-12-09).

## UI/UX redesign (2026-12-09)

The owner requested a modern responsive miltech design for profiles/import/export,
devices/hardware, bar/module/widget editing, automations, marketplace/provider setup
and application settings. The [experience specification](../design/experience.md)
owns flows and proposed interaction rules. The owner selected option 3, with a
flat, non-skeuomorphic interface and faithful widget/Vivo screen previews. The
[refined visual target](../design/concepts/04-focus-workspace-flat.png) keeps the wide
preview and inline editor. No new production UI or hardware changes were made.

Implement within the existing milestones, in this order:

1. **Shared shell and context:** device/profile selection, navigation, draft state,
   review entry point and responsive layout. Prototype the chosen direction before
   migrating the existing app; preserve route compatibility.
2. **Main editor (M8/M10):** visual bar and module selection, contextual content/icon/
   action editors, five-slot capacity, offline module retention and shared apply/recovery.
3. **Profiles and devices (M6/M10):** consolidate configuration import/export under
   Profiles; separate device-wide hardware controls from app settings. Multi-device
   identity, credentials and draft isolation require backend support before activation.
4. **Marketplace and provider setup (M7/M8):** installation lifecycle, dedicated
   configuration subpages and return-to-placement flow. Beszel proves on-CoreBAR URL,
   authentication and host/sensor configuration without a Mac runtime dependency.
5. **Automations and app preferences (M9/M11):** reuse action editing and review;
   add clear app-only settings and runtime controls. Verify every major flow on
   desktop, tablet, mobile and keyboard before retiring old screens.

The visual direction is selected; an interactive prototype remains to be built.
The design specification is not a claim
that proposed autosave, multi-device management, provider forms or native Beszel
service support already exists. Functional milestone gaps remain open.

## Current priority: module features and Beszel widgets

Owner direction, 2026-12-05: retain both module sets. Knob Key and Vivo Cube are now connected and discovered; Dot Key and Sense Cube are offline, with their configuration preserved. Focus on useful module features and custom telemetry displays. Hotkey acceptance is lower priority.

1. **Three-host Beszel homescreen complete:** Arcturus, Regulus and Sirius each have one combined tile with CPU, memory, disk and CPU package temperature. The Servers profile uses three of five slots. Regulus and Sirius show `corehdd` pool usage; Arcturus retains its default disk usage because it does not report that pool. Explicit system/sensor authoring is available in Profiles. ADB verified fit, changing readings, no-op tap, paused state and resume. The original profile and four-tile Beszel profile remain available.
2. **Combined renderer:** a no-op image tile refreshes every 30 seconds through an owned image directory and the existing full-profile refresh. Each generation has a unique path to avoid device caching; only current/previous images remain. Sharing is explicit and off after restart. A timestamp marks the last observation; an abrupt app exit leaves that bitmap visible. Source failures hide values; uncertain device writes stop updates and require normal workspace recovery. Stop sharing before editing profiles, then enable it after applying changes. See [renderer and setup notes](../../tools/beszel-provider/README.md).
3. **Both module sets retained:** local discovery/addition and initial Vivo layer/image preparation are implemented. Fresh CAN joins require uppercase serials; a regression test now covers that. Real Knob/Vivo gateway registration was checked against ADB-persisted full inventory while preserving old records. Knob rotation/button authoring is available; physical rotation acceptance remains separate.
4. **Vivo display work:** the owner confirmed the white terminal symbol (>_) after the upload attempts, establishing visible image delivery despite the timeout. The module reports V1.0.2 and all six display status properties after one normal MCU restart. CoreBAR cached the exact archive; the completing transport is unknown because both the normal upload and a bounded hotspot-URL alternative were attempted. Guarded Apply/Verify/Restore is implemented, but full archive reconciliation and hardware restore acceptance remain pending. A fresh read-only check on 2026-12-06 matched the exact 3,101-byte archive to the saved project. Timeout recovery now offers an explicit cache recheck followed by display confirmation, without another upload. Live guarded Apply/Restore is still pending. No firmware or reset was sent. [Beszel evidence](../research/evidence/beszel-homescreen.json), [module evidence](../research/evidence/new-modules-20261205.json).

Private checkpoints, upload journals and screenshots are under `artifacts/beszel-live-20261205/`; the original project is also retained under `artifacts/modules-20261205/before.umpf`. The active configuration keeps all three profiles and all four module records. General module gateway Apply remains a separate implementation gap from this verified initial setup.

## Target

Match the features exposed by UltraWorkspace: native widgets and their configuration, the vendor APP/Plugin marketplace, installed-app management and configuration Web UIs, automation, integrations, profiles, and CoreBAR/module settings available through the desktop.

Start with the researched macOS UltraWorkspace 1.0.1.0 and CoreBAR LineOS 1.0.9(9). Record the installed desktop version when auditing it. Do not silently change the reference release. Windows-only actions need an explicit platform status; their presence in a pack does not establish macOS support. Device-only controls remain separate unless a desktop route is demonstrated.

Parity means matching behavior and configuration options, not copying the desktop layout. Retain Ultra Craft's modern UI and explicit local-versus-applied state. Existing working features must keep working as coverage grows.

## Priorities and product decisions

Updated 2026-11-08 following owner feedback. Ultra Craft remains a web app. Desktop parity means useful capabilities, not copying desktop window management.

1. **Marketplace page (implemented, M7 slice):** a discoverable sidebar destination, Apps/Plugins catalogs, search, paging, explicit support badges and a library for verified downloads, registered templates and installed-app reads. Complete this before expanding package execution.
2. **Configuration import/export (implemented, M6):** choose a current .umpf in the browser, review its inventory, preserve the prior working configuration, import without editing .env or restarting, and export a portable configuration. Treat switching as importing another configuration. No desktop project chooser, recent-project list or Close Project UI is required. Device association and credentials must remain explicit; importing must never deploy automatically.
3. **App management and Web UIs (M7):** installed apps, configuration access, eligible installs/updates/removal and homescreen placement. HomeAssistant is the proving configurable app. Do not unlock every app by merely removing a Calculator allowlist.
4. **Widgets and plugin actions (M8):** first full add/edit of clock and Sense Cube widgets, layout capacity and icons; then Zoom/OBS hotkeys, grouped/multi-action controls and integration cards. Build shared action handling for later bindings/automation. Unsupported labels must say what Ultra Craft lacks, not claim macOS incompatibility without evidence.
5. **Automation (M9):** reuse proven actions and bindings; create/edit/enable/disable rules with dependency validation and recovery.
6. **Broader device/module controls (M10):** prioritize the owned Dot Key and Sense Cube, module onboarding/replacement and settings exposed by the desktop. Knob Key/Vivo Cube and firmware tooling follow ordinary configuration and require separate verification.
7. **Parity acceptance (M11):** validate supported flows and record remaining gaps. Repeat UI refinement as features land rather than postponing usability to this phase.

Contract research proceeds alongside each feature. M6's entire desktop inventory need not finish before the already-understood marketplace surface can ship. Keep unknown schemas behind explicit limitations until recovered.

**No tray behavior.** Launch-at-login and native desktop packaging are not requirements. Reliable server operation and reconnect/error state are still necessary for host actions; address them during M8 without adding a tray or pretending a closed browser tab is the host runtime. Themes/language are lower priority than functional coverage and require confirmation of useful scope.

## Current gaps

| Area | Current Ultra Craft | Work remaining |
| --- | --- | --- |
| Profiles and project files | Browser import/export, create/rename/default, guarded deletion, widget order/removal, five-slot capacity, incremental PNG assets and recovery | Owned image upload/cleanup and profile-picker rendering verified; historical flat images are retained because ownership is unknown |
| Native widgets | Add/edit Clock, World Clock with vendor presets, Weather location, Timer, six Sense Cube variants, White Noise, PC Boot selection and native Mac metrics; unknown imported records preserved | Weather project key/unit editing implemented; device recovery, forecast acceptance and physical PC Boot acceptance; all 16 native editor types reopened in desktop |
| APP marketplace | Vendor catalog, verified downloads, capability-based placement, general app install/update, guarded non-system uninstall and reconciliation | Sonos lifecycle, HomeAssistant WebUI and vendor package details verified |
| App configuration | Fresh installed-app token/port lookup, backend URL validation, open through Mac default handler | HomeAssistant form and live sensor tiles verified after normal restart; retain recovery guidance |
| Plugin marketplace | Capability-based pack registration/placement; grouped USB shortcuts; editable keys; validated PNGs; opted-in Mac website/text runtime | USB output remains unresolved after USB-OTG A-to-C/adapter and soft-reconnect checks; the native interface is unattached. Mac text now passes ASCII/Unicode delivery after the foreground-app fix; desktop reopen/save/reimport passed for all five Mac-action editors |
| Integrations | Fresh paired-device entity catalog and one-slot entity/scene placement; provider dependencies guarded | Interactive control acceptance across supported families and Weather configuration |
| Automation | Profile, Sense Cube and app-state triggers; multiple triggers; delay/profile/brightness/volume actions; independent recovery | Switch/audio-player triggers and typed app-capability actions implemented; UltraRadio action execution/disable/removal passed. Integration switch off-to-on execution, disable and removal passed. Audio-player transitions and remaining sensor matcher coverage remain. Profile, app-state and Sense Cube light-trigger checks passed. No schedule trigger is registered in the reference firmware. |
| CoreBAR and modules | Screensaver, sensitivity, module names, all Dot gestures and five Sense Cube tap patterns; explicit binding reload notice | Sensitivity calibration, module lifecycle, physical rotation checks and Vivo Cube |
| Deployment/recovery | Profile/PNG rollback, independent automation snapshots, interrupted-write recovery, app reconciliation and cross-feature dependency guards | Remaining USB and broader action acceptance |

The marketplace source is already shared with the desktop; the limitation is supported operations, not a separate curated catalog. See [marketplace contracts](../research/marketplace.md).

The [additional gap audit](../research/desktop-parity-gaps.md) expands these areas with project lifecycle, profile deletion, module provisioning/replacement, Knob Key and Vivo Cube, multi-action groups, app capabilities, module OTA and background operation. It separates static desktop evidence from unverified feature assumptions.

## Milestones

| Milestone | Deliverable | Status |
| --- | --- | --- |
| M1–M5 | Bounded MVP and visual refinement | Complete; see history |
| M6 | Configuration import/export without restart | Complete |
| M7 | Marketplace, app lifecycle and configuration Web UIs | Complete; lifecycle, WebUI and vendor package details verified |
| M8 | Native widgets, integrations and plugin actions | Expanded authoring implemented; physical checks and remaining families in progress |
| M9 | Automation | Profile/sensor/app/integration triggers and typed app-capability actions; representative radio execution passed, remaining matcher/provider checks pending |
| M10 | Broader CoreBAR and module controls | Action sequences, rotation editors, saved Vivo editing/export/status, bound-button cleanup and replacement preparation; recoverable lifecycle/upload remain |
| M11 | Parity acceptance across supported features | Automated acceptance expanded; physical parity checks remain |

M6 and M7 are complete. M8–M10 progressed together where contracts were recovered. Open items remain within their original milestones; they are not renamed as completed scope.


### M6: Configuration import/export and deployment contracts

**Status:** complete for browser configuration import/export, 2026-11-08. `/configuration` reviews uploaded files before activation, retains previous configurations and their recovery records, persists selection across restart, and switches editor/store/settings together. Pairing remains separate and no deployment occurs on import.

Validation: 111 automated tests pass, including HTTP/DOM import, fresh setup, malformed files, stale preview rejection, confirmation, active-install/runtime guards, token-cleaned export, restart and return to previous edits. The local route is available and the live four-widget configuration remains selected and unchanged. No hardware requests were needed for import tests. The full desktop audit and nonempty asset/integration/automation contracts remain work for the milestones that consume them.

- Audit all desktop navigation, widget pickers/editors, marketplace tabs, app actions, integration/automation editors and settings. Map desktop project capabilities to browser configuration import/export; do not reproduce desktop window/project controls. Investigate independent configuration creation and module provisioning separately.
- Implement browser configuration import/export with preflight review, private backups, explicit device association and no automatic deployment.
- Produce the feature-level coverage inventory with evidence and platform limits.
- Use disposable projects and the existing local simulator to capture missing representations and deployment stages. Inspect installed artifacts where runtime observations leave a gap.
- Preserve existing deployment and recovery contracts when selecting configurations. Recover nonempty asset/integration/automation contracts in M8/M9 before those features write them.

**Done when:** configuration import/export works without environment edits or restart, invalid imports preserve the active configuration, previous configuration remains recoverable, and required deployment contracts have fixtures or explicit blockers. Continue recording the wider inventory without calling hypotheses complete.

### M7: Apps, marketplace and configuration Web UIs

Sonos 1.0.1 install, launcher placement/open and uninstall passed on the real CoreBAR. Version and absence were checked after reconnect; the prior app inventory and project summary matched afterward. See [app lifecycle acceptance](../research/evidence/m7-app-lifecycle-hardware.json). HomeAssistant is intentionally configuration-only. One approved normal API restart recovered its WebUI; the owner confirmed the form opened through Ultra Craft. Existing credentials were preserved.

**Status:** complete for the recovered vendor catalog, app lifecycle and configuration flows. Fresh action-1000 metadata drives placement and WebUI access. General vendor install/update and non-system removal include identity, dependency and restart guards. Sonos install/open/removal passed; HomeAssistant’s configuration form passed after a normal restart resolved a timeout also observed through UltraWorkspace. No credentials were changed. Package cards now include vendor icons, author/official metadata, app release notes and expandable plugin previews. Live reads validated all 24 catalog icons and 9 plugin previews. [Details evidence](../research/evidence/m7-marketplace-details.json). See [WebUI evidence](../research/evidence/m7-homeassistant-webui.json). **Depends on:** recovered operation contracts and M6 configuration switching.

- Implemented `/marketplace` with automatic vendor catalog loading, Apps/Plugins search and paging, support/download badges, and a separate library for downloads, registered templates, installed-app reads and host runtime controls. `/store` remains an alias. Unsupported packages are labelled as Ultra Craft limitations, not macOS incompatibility.
- Validation: 106 automated tests pass. Live catalog requests returned 10 apps and the matching Zoom plugin search result. No installation, deployment or runtime enablement occurred during validation. This was the earlier Marketplace-page acceptance; later lifecycle and plugin coverage is described above.
- Match the remaining desktop installed-app/package details and lifecycle behavior.
- Generalize app installation and supported homescreen placement from actual app capabilities. Add update/uninstall with accurate outcomes and dependency handling.
- Open configuration Web UIs for eligible installed apps. Use HomeAssistant as the first proving app because its desktop Web UI was observed.
- Recover the actual host/port/path/token flow. Do not guess URLs or expose session tokens in logs, persisted frontend state or exported projects.
- Open browser configuration through the Mac default handler, including Choosy.

**Done when:** a configurable app can be installed or selected, configured, placed, reopened after reconnect and removed as supported by the desktop. Catalog and lifecycle behavior have representative failure coverage. Installed-app changes are not claimed recoverable from a project file alone.

### M8: Complete native widgets, integrations and plugin actions

Weather tiles now have validated latitude/longitude editing and the observed one-slot size; no provider credentials are changed. World Clock offers 284 valid vendor presets plus custom offsets, with an explicit fixed-offset/DST note. Imported Mac actions preserve editor fields, opaque data, icons and identity through local export/reimport/edit tests. Desktop host-action reopen/save/reimport now passes using the recovered startup chooser route; see [exchange evidence](../research/evidence/m8-host-editor-roundtrip.json).

Normal profile deployment now uploads recognized icons into a fresh owned directory, retaining a private manifest/archive and successful receipt. Only transport paths change; exported projects retain flat paths and attachments. Cleanup checks current/applied data and every retained recovery snapshot after verified replacement or rollback. An 86-backup hardware test exposed a reference-scan limit, now corrected and regression-tested. Nested icons rendered at 50% and 60%; retired images were absent and the baseline restored. [Asset evidence](../research/evidence/weather-assets-alternatives.json).

Desktop opened all 16 native widget types. Timer, Weather, World Clock and White Noise edits survived reimport/export; Sense Cube and PC Boot editors selected their saved module bindings. Exact vendor timezone labels, including trailing spaces, now survive Ultra Craft editing. Custom labels remain an explicit desktop-exchange limitation. [Native exchange](../research/evidence/m8-native-desktop-exchange.json).

Mac actions now work in Multi-Action cards, Dot/Sense/Knob gesture sequences and automation rules. Runtime permission derives from applied profiles and enabled rules sent to CoreBAR, with separate file/app, text and command opt-ins. Three consecutive commands produced exactly `ABC` in an isolated hardware test; camera checks verified the profile transition, rule removal and baseline restoration. A first test exposed duplicate execution with UltraWorkspace also connected. Ultra Craft now checks for that competing local connection before starting or executing host work. [Sequence evidence](../research/evidence/m9-host-sequences-hardware.json).

Timer start/end scene hooks were reclassified after inspecting the desktop editor: the reference release exposes name, hours, minutes and seconds only. Imported firmware hook fields remain preserved; adding a new selector is not required for that desktop editor's parity. See [contract correction](../research/native-widget-contracts.md#timer-desktop-scope-correction).

Mac action tiles now support websites, short text, file/folder opening, Mac apps and shell commands. File/app and command execution each require a separate runtime opt-in and exact applied-payload matching. An unattended hardware test displayed all three new tiles, opened a disposable file and Mac Calculator, and wrote a harmless command marker through firmware automation. The temporary profile/rule was removed and restoration verified on camera. Remote taps now pass for file/app/command tiles. Imported host editors pass local import/export/edit roundtrips; actual UltraWorkspace reopen/save/reimport now passes for all five Mac actions. [Evidence](../research/evidence/m8-host-actions-hardware.json).

Online integration acceptance passed: the owner confirmed temperature and humidity readings for a pair reported online by CoreBAR. Both temporary tiles were removed and the original profile/modules restored. The picker now shows online/offline/unknown state and optional readings. See [integration evidence](../research/evidence/m8-integration-retest-hardware.json). App-launch Multi-Action authoring shares automation’s validated action contract. The owner confirmed that a one-second delay followed by Open Calculator launches the app. The temporary profile was removed and the original project/modules restored. See [app-action evidence](../research/evidence/m8-app-action-hardware.json).

Current expansion: standalone USB tiles, grouped USB buttons and editable shortcuts; Multi-Action cards; integration entity placement; capability-based Word, Windows, AI Website, Excel, Photoshop and Emoji packs. Known malformed/ambiguous vendor buttons remain disabled. Mac text entry now passes real TextEdit ASCII/Unicode checks after owner-granted Accessibility and a foreground-app delivery fix. The temporary profile was removed and runtime stopped. [Evidence](../research/evidence/m8-mac-text-hardware.json). The owner verified the grouped shortcut grid and separate Return Home tile (one-second delay then original profile). Integration sensor tiles appeared but showed zero, which firmware also uses for unavailable state. At that check, USB execution was not tested because no data cable was connected. A later USB connection enumerated a keyboard/mouse bridge; two scene-driven keystroke attempts produced no letter in a blank TextEdit document. The camera verified automation execution and baseline recovery. Physical USB tests on 2026-11-10 produced no text from either a standalone Shift+A tile or a grouped Shift+B button, despite macOS recognizing the bridge as a HID keyboard. The group opened correctly. The temporary profile was removed and baseline restored. Reconnect the USB path before the next single-key test. USB execution remains unresolved. See [USB evidence](../research/evidence/m11-usb-input-check.json). The temporary profile was removed and the original project/modules restored. See [group/card acceptance](../research/evidence/m8-groups-scenes-integrations-hardware.json). The owner confirmed all four native Mac metrics tiles appeared with readings. The feed was stopped and the original profile restored. Independent measurement accuracy was not tested. See [metrics acceptance](../research/evidence/m8-metrics-hardware.json).

**Status:** partial. Add/configure supports Clock, World Clock, Timer, six Sense Cube variants and the seven desktop White Noise sounds. App/plugin/native additions share the five-slot limit. Website, Zoom and OBS packs support placement and PNG assets with validated incremental archives. Newer downloaded templates can replace local templates without changing existing placements; referenced templates cannot be removed. Verified download hashes are rechecked on registration/update. The real nonempty-image test exposed an ACK-count bug: firmware returns extracted image count, not always zero. That check is fixed and the retry succeeded. The owner confirmed Zoom/OBS icons fit without clipping and White Noise plays/stops. The original configuration was restored with profile labels verified after reconnect. See [asset/audio acceptance](../research/evidence/m8-assets-hardware.json). Zoom/OBS use native USB HID, not a Mac host listener. Profile deletion checks retained references. Weather device configuration, broader desktop editor checks and physical USB acceptance remain open. Timer scene hooks are firmware-only in this reference editor; they are preserved on import. Recognized imported Mac and USB editors are now supported. Hardware acceptance on 2026-11-09: the owner confirmed World Clock (UTC), Timer, separate temperature/humidity and light-level tiles were visible, and the one-minute Timer started when tapped. The temporary profile was removed and the original project restored with profile labels verified after reconnect. A later remote five-second Timer check reached Done and its alarm was dismissed. Sensor measurement accuracy remains unverified. White Noise playback/stop and Zoom/OBS icon rendering subsequently passed owner observation; USB keystroke execution remains unverified. See [native widget acceptance](../research/evidence/m8-native-hardware.json) and [native widget contracts](../research/native-widget-contracts.md). **Depends on:** M6 and M7 capabilities.

- Implement the inventory's native widget creation and full configuration options, starting with existing clock and Sense Cube families. Include native profile deletion with dependency cleanup, profile presentation, multi-action cards and PC-control groups.
- Include host telemetry and integration entity cards exposed by the desktop; custom telemetry projects remain deferred.
- Support plugin pack configuration, icons and host actions available on macOS. Treat keystrokes, text entry and app launch separately from browser URLs.
- Implement the required integration settings and deployment paths.
- Enforce observed layout capacity so adding a widget cannot silently hide another. The verified baseline uses five spots, with the clock occupying two; audit other sizes before generalizing.

**Done when:** each desktop-exposed widget has an implemented configuration path and evidence of its runtime behavior, or a specific documented external/platform blocker. Unavailable hardware is not counted as hardware-verified.

### M9: Automation

Typed app-capability actions now share one editor and validation path across automation, Multi-Action cards and module gesture sequences. Six field types, static/remote choices, parameter dependencies and fresh deployment checks are implemented. A temporary UltraRadio installation supplied real metadata and passed Play/Pause taps, an enabled ten-second Play→Pause rule, a disabled control and removal control. The app, rule and profile were removed. A cleanup bug involving stale profile copies inside automation snapshots was fixed and verified by real uninstall. [Hardware evidence](../research/evidence/m9-app-capability-hardware.json).

Integration switch on/off and audio-player play/pause triggers now use fresh advertised device/property/value choices, expire after five minutes, recheck at deployment and guard provider-app removal. Live refresh found 62 supported switches. Owner-authorized Study Room Table Light testing passed real off-to-on execution, disabled and removed controls, with ADB screenshots and state readback. The light returned to off, the rule and test profiles were removed, and the original project/modules matched. [Switch hardware evidence](../research/evidence/m9-integration-switch-hardware.json). Live audio discovery returned no devices. Audio-player transition acceptance and remaining light matcher coverage remain. Typed app-capability actions now have a recovered provider contract and live Radio acceptance. [Audio catalog evidence](../research/evidence/m9-audio-trigger-catalog.json). [Catalog evidence](../research/evidence/m9-integration-catalog.json).

Sensor hardware acceptance: the owner confirmed illuminating then covering Sense Cube triggered the Clock-only profile and automatic return to all four widgets. The owner confirmed no switch after restoring the empty rule list. The temporary profile was removed and the original project/modules restored. The test used SOFT→DIM or BRIGHT→DIM triggers, without observing which starting category applied. See [sensor evidence](../research/evidence/m9-sensor-hardware.json).

App-state hardware acceptance: the owner confirmed leaving Calculator showed the Clock-only profile for about five seconds, then returned to the original four widgets. The owner confirmed no switch after restoring the empty rule list. The test profile was removed and the original project/modules restored. See [app-state evidence](../research/evidence/m9-app-state-hardware.json).

Current expansion: one to twenty triggers with OR semantics; profile, Sense Cube and app foreground/background triggers; delay, profile switch, brightness, volume, White Noise and eligible app-launch actions. Dynamic choices expire and are rechecked before deployment. No schedule trigger is registered in the reference firmware. Typed app-capability actions now use advertised parameters and bounded static/remote choices, with fresh validation before deployment.

**Status:** partial. `/automation` supports local rule creation, configuration, rename, enable/disable, ordering and removal for recovered profile-transition/delay/profile-switch contracts. The editor also supports all 14 distinct transitions across Sense Cube occupancy, light and temperature categories, using owned module IDs and the recovered value enums. A light-trigger rule passed physical execution and removal checks. Presence and temperature transitions remain unverified. Unknown imported rules are preserved. Full-list deployment uses independent immutable snapshots; ACKs require explicit physical verification, and interrupted/uncertain writes expose restore. Pending profile changes must be applied first; pending automation verification blocks profile deployment and configuration switching. The owner confirmed there are no automations to preserve, resolving the older desktop test-copy discrepancy. The empty baseline is confirmed in Ultra Craft. On 2026-11-09, the owner observed a Clock-only test profile automatically returning to the original four widgets after five seconds. After restoring the empty rule list, the owner confirmed the Clock-only screen stayed for the full 12-second control check. The temporary rule/profile were removed, the original project summary matched its pre-test backup, and profile names were verified after reconnect. Both recovery phases are ready with no pending edits. See [M9 hardware acceptance](../research/evidence/m9-hardware.json). See [automation contracts](../research/automation-contract.md). **Depends on:** M6 and M8.

- Match desktop rule creation, editing, enable/disable, ordering and removal where exposed.
- Discover triggers, conditions, action sequences, scheduling and dependencies from the desktop rather than inventing a schema.
- Distinguish CoreBAR execution from a host listener that requires Ultra Craft to run.
- Preserve unknown rules and handle deleted profiles/widgets/modules without dangling dependencies.

**Done when:** desktop-equivalent representative rules run, survive reconnect, disable cleanly and restore without losing unrelated rules. No empty automation replacement is sent as a probe.

### M10: CoreBAR and module settings parity

Settings → Module preparation supports wired replacement review and Vivo layer/image editing. Candidates can be previewed, saved locally, exported and discarded. Removing recognized button bindings is opt-in; mismatches and unknown references remain protected. Vivo Apply now requires a matching prior cached archive and explicit confirmation. Uploads retain snapshots and require a separate display verification; interrupted or uncertain writes expose Restore. Image encoding, archive validation and lifecycle have tests. The first real upload remains unconfirmed, so no known installed-resource baseline is claimed for this unit.

Knob Mac-volume authoring and its separately opted-in listener are fixture verified; local Mac volume readback passed without a write. Physical rotation remains unavailable. Integration rotation targets are implemented for Knob Key with explicit live reads, five-minute expiry, deployment revalidation and provider-removal guards. CoreBAR advertises 15 compatible lights; no integration device was operated. Knob is now registered; physical rotation verification remains pending.

Normal restart is now available in Settings with explicit confirmation, clean-state and active-work guards, project identity checks, a persisted cooldown and no automatic retry. Tests cover HTTP, UI, uncertainty and restart persistence. The earlier approved hardware reboot supplies physical evidence; this UI addition did not reboot CoreBAR again.

Current expansion: five Sense Cube tap patterns and bounded Knob Key rotation/button authoring. Removed cached scenes receive a verified-shape cleanup stage before canonical profiles, including rollback and interrupted recovery. The owner confirmed Sense Cube’s first tap binding returns to the original profile after the separate activation gesture. Earlier attempts omitted activation. The owner then confirmed the disabled binding no longer switched profiles. The temporary profile/binding was removed and the original project/modules restored. The owner confirmed the restored four widgets and Dot Key. Sensitivity comparison was inconclusive; the original value 50 was restored with fresh readback. See [tap test evidence](../research/evidence/m10-sense-tap-hardware.json). Knob is now connected and registered. The offline gateway serializer matches the desktop baseline, but general module lifecycle and guarded Vivo Apply/restore acceptance remain incomplete. The owner confirmed the first terminal image is displayed.

**Status:** partial. Dot Key profile-switch bindings can be created, edited, disabled, enabled and cleared for all three buttons and click/double-click/long-press gestures. Unsupported or inconsistent imported actions remain protected; ordered sequences for the seven shared action types and gesture prompts are now implemented for Dot Key, Sense Cube and Knob Key buttons; Dot/Sense delay-and-profile sequence execution and disabling passed camera checks through remote scene invocation; physical gesture handling was not retested. [Evidence](../research/evidence/m10-module-sequences-hardware.json). Fresh Button 2 double-click and Button 1 single-click bindings passed owner observation on 2026-11-09 after switching away from and back to the original profile. Disabling Button 2 then passed a no-switch check. Both temporary bindings and the test profile were removed; original project and public module settings match the pre-test backup. The first attempt failed because same-profile selection skips executor reload. Settings → Home also failed; opening Calculator and returning Home applied the disabled gesture. The UI now retains a reload notice until acknowledged. See [reload acceptance](../research/evidence/m10-reload-hardware.json). Other gestures remain unverified. See [Dot Key acceptance](../research/evidence/m10-dot-hardware.json). Module renaming changes the local configuration label while preserving its identity and deployment. Existing screensaver/sensitivity controls are unchanged. Initial Knob/Vivo gateway registration now has ADB persistence and successful join evidence; general gateway Apply and remaining property schemas need further work. See [module controls](../research/module-controls.md). **Depends on:** relevant M6/M8/M9 contracts.

- Match settings and module controls actually exposed through UltraWorkspace, including module add/replace/remove/rename, additional Dot Key gestures/actions, Sense Cube tap patterns, Knob Key and Vivo Cube. Hardware-specific verification remains explicit.
- Inventory brightness, volume, display, network, power and maintenance controls as candidates, not assumed remote capabilities.
- Keep device-only controls explicitly identified. Reboot, reset and firmware operations, if present, receive their own lifecycle and recovery assessment; inventory does not authorize running them.

**Done when:** every desktop-exposed control has a working equivalent or a precise blocker, and ordinary settings changes preserve unrelated configuration across reconnect.

### M11: Parity acceptance

**Status:** partial. The latest full suite passed 505 tests, including deployment asset journals, interruption/rollback, retained-reference protection, Vivo binding removal and desktop World Clock labels. HTTP/DOM/protocol coverage includes capacity, integrity, dependencies, rollback and interrupted recovery. Remote ADB taps now cover Mac file/app/command tiles, Timer completion, profile-picker appearance and Radio Play/Pause. Radio profile-transition automation passed enabled, disabled and removed controls. All temporary profiles/rules/apps were removed and project/modules match the saved baseline. Hardware labels and screenshots corroborate restoration. Current screenshots establish layout, not sensor measurement accuracy. Desktop exchange now covers all five Mac actions and 16 native types. USB, remaining integration/sensor matchers, integration/grouped-action desktop editors and module onboarding/physical checks remain explicit acceptance gaps. **Depends on:** M7–M10.

Walk the complete desktop inventory against Ultra Craft. Verify project exchange, all supported widget families, app/plugin lifecycle, configuration Web UIs, integrations, automation and settings. Exercise failure and recovery at deployment boundaries. Verify browser configuration import/export, reconnect and host-action runtime behavior. No tray, native project window management or launch-at-login UI is required. Review desktop/mobile UI and keyboard access. Publish the remaining version/platform/hardware limitations; unresolved feature gaps remain open rather than relabeling a subset as full parity.

## Remaining implementation work

Open engineering gaps and the latest resolved items are tracked here. Hardware absence does not make missing implementations complete.

| Item | Evidence and next step |
| --- | --- |
| Weather device Apply | Local project key/unit editing, masked review and export are implemented. [Evidence](../research/evidence/m8-weather-project-settings.json). SET 1010 is recovered, but the shipped firmware has no recovered GET/clear route and rejects empty keys. Implement a verifiable backup/restore path before exposing writes; ADB recovery is currently a diagnostic tool, not a supported product prerequisite. [Audit](../research/native-widget-contracts.md#weather-recovery-audit). |
| Module lifecycle | Settings now runs bounded wired discovery with explicit stop recovery; real Dot/Sense discovery and unchanged-project checks passed. [Evidence](../research/evidence/m10-wired-discovery.json). It can prepare a wired replacement and Vivo archive without applying them. Vivo candidate layers now support add/default/reorder/remove-unbound operations and regenerated archives. [Evidence](../research/evidence/m10-vivo-layer-edit.json). Vivo button-image candidates now support add/edit, scale, previews and guarded removal. [Image evidence](../research/evidence/m10-vivo-button-edit.json). Saved working-project Vivo editing/export/discard and explicit read-only status are implemented. [Persistence](../research/evidence/m10-vivo-local-save.json), [status/recovery](../research/evidence/m10-module-recovery-audit.json). Recognized bound-button cleanup now saves/exports/discards locally. Fresh module removal, general gateway Apply, wireless pairing, display upload acceptance and OTA remain. Initial Knob/Vivo addition has real join/persistence evidence; Vivo Apply/Verify/Restore now has guarded implementation and tests. Action 30300 acknowledges before initialization; online status cannot verify addresses/configuration/removal. Recover completion and rollback before enabling Apply. [Contracts](../research/module-controls.md#offline-module-preparation-2026-11-10). |
| App-capability search | Implemented: provider-side queries, bounded pages, selected-value revalidation and dependency-aware multi-select. Queries are transient, not exported; after expiry/restart some providers require a fresh search. Live large/search-only provider acceptance remains unavailable. [Evidence](../research/evidence/app-capability-search.json). |
| Scoped asset cleanup | Implemented in normal deployment with private manifests/receipts, portable project paths and complete retained-snapshot checks. Hardware rendering, replacement, cleanup and baseline restoration passed. Uncertain outcomes remain recorded for inspection; historical flat images stay intact. [Evidence](../research/evidence/weather-assets-alternatives.json). |

Latest implementation evidence: [Weather](../research/evidence/m8-weather-authoring.json), [World Clock presets](../research/evidence/m8-world-clock-presets.json), [host editor roundtrip](../research/evidence/m8-host-editor-roundtrip.json), [Radio runtime](../research/evidence/m9-app-capability-hardware.json), [remote acceptance](../research/evidence/m11-remote-acceptance.json). Provider-key settings and general gateway Apply remain unavailable. Vivo image delivery is owner-confirmed. Guarded resource Apply/restore and timeout handling still need hardware acceptance.

## Unattended work and owner intervention

Continue without asking the owner to supervise. Use Wi-Fi ADB screenshots/touch control, the Logitech StreamCam when available, and existing authenticated APIs for profile changes. Record external blockers here after alternatives have been tried; do not treat acknowledgements as physical acceptance.

| Item | Alternatives tried / result | Intervention still needed |
| --- | --- | --- |
| CoreBAR touch control | Resolved: owner opened native Settings, unlocked Developer options and enabled Wi-Fi ADB. ADB connected; screenshots and injected taps/swipes passed. scrcpy live video passed with `c2.android.avc.encoder`; the default Allwinner encoder stalled. [Verified route](../research/remote-control.md). | No helper APK or USB configuration change needed. Resolved 2026-11-11: after the owner toggled Wi-Fi ADB, reconnection on5555 and screenshots passed. Immediate retries had failed, so the recovery delay/cause is unproven. Logitech camera remains absent; ADB supplies screen control. |
| Integration switch trigger acceptance | Resolved: owner authorized any light. Study Room Table Light passed real off-to-on execution, disabled and removed controls. State readback confirmed on during each check and off after restoration. Original project/modules restored. [Evidence](../research/evidence/m9-integration-switch-hardware.json). | None for representative SWITCH acceptance. LIGHT subtypes and audio-player matching remain separate. |
| Mac text input | Resolved: Accessibility granted; global HID delivery still failed, but foreground-PID delivery passed exact ASCII and Unicode checks through real tile taps. Baseline restored and runtime stopped. [Evidence](../research/evidence/m8-mac-text-hardware.json). | None for representative TextEdit acceptance; retain explicit runtime opt-in and app-specific Unicode limitations. |
| Knob Key / Vivo Cube / PC Boot | Owner confirmed Knob Key and Vivo Cube are available, unused, unconnected and unconfigured. PC Boot is not owned. Knob/Vivo were subsequently connected, discovered and registered on 2026-12-05 while retaining the old set. | Knob physical rotation acceptance and Vivo image upload remain. PC Boot still needs compatible hardware. |
| Audio-player trigger provider | UltraRadio supplied and validated APP_CAPABILITY Play/Pause actions, but AUDIO_PLAYER discovery still returned no devices. The temporary app was removed. | An eligible provider exposing an audio-player state entity for transition acceptance. |
| Weather forecasts | Location authoring and placeholder rendering passed. No provider key was configured or changed. Key/unit recovery is an implementation gap below. | A user-owned AccuWeather key and suitable entitlement, after a recoverable configuration path exists. |
| USB shortcut output | New evidence: native HID output uses CB01 1F3A:2000, which Android reports not attached. Mac sees a separate WCH bridge. Owner subsequently connected PC-LINK; native interface remained unattached and no letter appeared. Remote single-letter retry failed and baseline was restored. [Evidence](../research/evidence/m11-usb-native-interface.json). | Owner completed the USB-A-to-C/adapter connection on USB-OTG with separate power. Native interface stayed unattached, including after one soft reconnect. Device mode was already correct; baseline and both modules verified intact. Next: vendor procedure for exposing CB01 1F3A:2000, or enumeration on a second host. Retest keys only after attachment. |
| Desktop editor exchange | Resolved for Mac actions: `--restarting` opens the startup chooser. Five editors loaded; Unicode, command, launch mode and icon edits survived save/reimport/export. Desktop quit and its two test recents removed. | Mac actions and all 16 native widget types now pass representative exchange. Integration/grouped-action editor exchange remains to be checked. |

## Cross-cutting follow-ups

Keep incidental bugs, cleanup and reliability work here rather than creating another plan. Review this list before starting each milestone slice and after hardware tests. Resolve items when touching the affected area; record the outcome or evidence before removing them. Feature gaps and acceptance criteria remain in their milestones above.

| Pending item | Next action | When |
| --- | --- | --- |
| Vendor documentation discrepancies | Use the [documentation audit](../research/vendor-sources.md) when implementing Weather, module replacement, app capabilities and Vivo networking. Treat marketing layouts, SDK links and future clock styles as unverified; preserve artifact/runtime contracts. | Alongside M7–M10 |
| USB cable/interface distinction | Support suggests A-to-C plus a direct Mac adapter; another owner still failed through a dock. Compare USB enumeration before another single-key check. Vendor Windows evidence shows CB01 `1F3A:2000`, unlike our WCH `1A86:E229`; do not equate that with ADB or install an unrelated driver. | M8/M11, when the native CB01 interface attaches |
| Duplicate Mac execution with UltraWorkspace | Resolved for the same Mac: hardware retry with UltraWorkspace quit produced exactly one ordered sequence. Runtime preflight and per-action checks reject an active UltraWorkspace TCP listener. Other computers/listeners remain outside local detection. | Retain in M8/M11 acceptance |
| Dot Key runtime reload | Resolved: firmware skips same-profile executor reload. Settings → Home failed; Calculator → Home applied the disabled binding. UI now retains a reload notice until acknowledged. [Hardware evidence](../research/evidence/m10-reload-hardware.json). | Recheck alongside new module types in M10 |
| Sense Cube tap sensitivity | Trials at 75 and 25 did not establish a useful difference; original 50 restored with fresh readback. Nearby Dot Key vibration can activate Sense Cube. Scale direction remains uncalibrated; revisit only with a repeatable physical comparison. Tap execution, disabling and baseline restoration passed. | Deferred until a controlled sensitivity comparison is useful |
| HomeAssistant advertises configuration access but its HTTP service stalls | Resolved HTTP stall: one approved normal API restart restored WebUI HTTP 200 and logged-in provider status. Ultra Craft opened the URL through the default handler. Owner verified the browser form. The original test sensors report offline; an online pair passed owner observation and the baseline was restored. No reset, reinstall or credential change. [Evidence](../research/evidence/m7-homeassistant-webui.json). | Next M7 configuration-Web-UI work, before closing its acceptance |
| Download library persistence | Resolved: private index persists verified downloads; startup and use recheck package bytes. Tests cover corrupt, missing and redirected cache files. | Retain in M7/M11 restart acceptance |
| Unused uploaded images remain on CoreBAR | Resolved for new recognized uploads: normal deployment journals owned directories and cleans unreferenced images after verified replacement or rollback. Unknown mappings stay incremental; historical flat images are retained. Unknown upload/cleanup outcomes remain in private journals and are not retried automatically. | Retain in M8/M11 recovery acceptance |
| Dot Key retained scenes | Resolved: omitting a whole button left its scene registered. Intermediate empty-key cleanup now runs on removal and recovery. Camera retry verified disabling; tests cover interrupted recovery. [Evidence](../research/evidence/m10-module-sequences-hardware.json). | Retain in M10/M11 acceptance |
| Automated test discovery | Resolved: `npm test` now targets only source/frontend test files. Node previously discovered private hardware scripts; guards rejected both before writes. Private manual harnesses were renamed. | A fresh-setup HTTP fixture also now uses a temporary artifacts directory, so a real saved configuration cannot contaminate it. Keep hardware scripts outside automated discovery |
| Module connections after service-only recovery | CoreBridge restart recovered API requests but final checks found Dot/Sense offline and stale/zero readings. Normal API reboot restored both online, sensitivity50 and screensaver Closed. Post-reboot ADB screenshot now confirms all four widgets with populated sensor readings. | Recovery check complete; retain restart behavior in M11 |
| Vivo reconnect after gateway reinitialization | Uppercase joins and a normal module restart restored full display reads. Later full gateway changes showed intermittent offline state and image command timeouts. The intended registration was restored and read back exactly. A read-only MCU uptime probe refreshed the stale offline flag; reconnect logic now probes before retrying status. | Resolve image-command acceptance separately; do not count cached archives or CAN ACKs as rendering proof. |
| App removal after test cleanup | Resolved: automation snapshots held stale copies of profile tiles. Removal now checks only automation rows there; the profile workspace still checks current/applied profile and module dependencies. Regression tests and real Radio uninstall passed. | Retain in M7/M9/M11 acceptance |
| Deployment failure diagnostics | Resolved: review reports connection, cleanup, profile-write, asset-refresh, selection or readback failure stages with separate rollback results and fixed safe reasons. | Retain in M11 failure-path acceptance |

## Execution boundaries

Continue in the local checkout. Preserve the verified four-widget source and private recovery records. Prefer disposable projects and simulator captures for discovery. Warn before each new hardware test or request; pairing still needs physical acceptance. Match desktop-supported capabilities without resetting the real device to discover a protocol.
