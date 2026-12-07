# Native widget and integration contracts

Static investigation of UltraWorkspace 1.0.1.0 and shipped LineOS 1.0.9.9. These are ordinary disassembly/JADX findings, not REA Evidence records. Newly added cards have unit tests; their hardware behavior is not yet verified. The four-widget clock/Sense Cube baseline was previously verified by the user.

## Sources

- Desktop: `/Applications/UltraWorkSpace.app/Contents/MacOS/UltraWorkSpace`, SHA-256 `ea6b297b39b3c627e3a6aa8100b60a0f657eb5bed65d1d2bd54812541bc6babd`.
- Device APK: `vendor/sanytron/v1.0.1.0/LineOS.V1.0.9.9.apk`.
- Desktop symbol inventory: `artifacts/parity/desktop-symbols.txt`.
- Working disassembly: `/tmp/ultra-craft-research/m8-widget-arm64.txt`. Addresses below are arm64 virtual addresses.
- Decoded layout XML: `/tmp/ultra-craft-research/m8-layouts.txt`.
- Selected device classes: `/tmp/ultra-craft-research/{decompiled-lineos,m8-layout-decompiled,m8-integration-decompiled}`.

Temporary analysis files are reproducible working artifacts, not required runtime dependencies.

## Widget records

`json_store.type=profileCbWidget`, `k1=String(profileDatabaseId)`. Columns contain `icon`, `name`, `uid`, and `widgetType` (`basic` or `module`). Data contains desktop editor fields and `deploymentData`. Preserve editor/deployment IDs independently, unknown fields, and existing parameter fields when editing.

| Deployment type | Editor `typeId` | Deployment parameters | Other editor data | Slots |
|---|---|---|---|---|
| `TIME` | `clock` | None | None | 2 |
| `WORLD_TIME` | `worldClock` | `{offset:"GMT-5:00"}` | `timeZone`, `offset` | 1 |
| `TIMER` | `timer` | `{time:"0:5:0"}` | `name`, integer `hour`, `min`, `sec` | 1 |
| `SOUNDSCAPE` | `whiteNoise` | `{id:"sys.app.soundscape.1"}` | `soundId`, `soundName` | 1 |
| `SENSE_CUBE` | `senseCubeTempAndHu` | `{uid:"8"}` | See below | 1 |
| `SENSE_CUBE_TEMP` | `senseCubeTemp` | `{uid:"8"}` | See below | 1 |
| `SENSE_CUBE_HUM` | `senseCubeHum` | `{uid:"8"}` | See below | 1 |
| `SENSE_CUBE_ALS` | `senseCubeAls` | `{uid:"8"}` | See below | 1 |
| `SENSE_CUBE_AUDIO` | `senseCubeSound` | `{uid:"8"}` | See below | 1 |
| `SENSE_CUBE_RADAR` | `senseCubeRadar` | `{uid:"8"}` | See below | 1 |
| `WEATHER` | `accuWeather` | `{lat:"…",lon:"…"}` | `latitude`, `longitude` | 1 |

Every deployment has `id` and `type`. World Clock and Timer also use deployment `name`. Sense Cube uses deployment `name:""`. Clock and White Noise do not need deployment `name`.

Sense Cube `uid` is the module database row ID, not serial number. Require an existing module with `columns.productId=268435460`. Editor fields are `moduleUid`, `extra` (deployment type), `name`, and `icon`. Icon paths are `:/profile/image/icon_md_sense_cube_<suffix>.png`; suffixes in table order are `temp_hu`, `temp`, `hum`, `als`, `sound_level`, `radar`.

World Clock is a fixed GMT offset, not an IANA zone or automatic DST implementation. Timer retains imported `startSceneId`/`endSceneId`, but new scene bindings are not exposed by the widget editor.

The World Clock city picker uses the desktop's embedded `:/file/time_zone.json`.
`CoreBarCardBasicWorldClockEditor::loadTimeZoneList` (`0x100160d10`) combines
the English city and country labels. Both retained binary copies contain the
same 286 records. Ultra Craft offers the 284 records with valid GMT offsets;
the vendor's `GMT+7:0O` for Ho Chi Minh and `MT-5:00` for Quito are excluded
without guessing corrections. Custom offset and label fields remain editable.
Preset selection only fills those fields; saving remains explicit. Imported
custom values stay intact. Presets retain the shipped fixed offsets, so the
editor warns that seasonal changes require adjustment. See
[catalog evidence](evidence/m8-world-clock-presets.json).

Layout roots prove Clock is 542dp; the other admitted cards, app launchers, and PC control cards are 261dp. Five slots matches the user's observed hardware capacity. Unknown widget widths block additions instead of assuming one slot.

Desktop serializers: Clock `0x10015f228`, World Clock update `0x10016008c`, Timer update `0x100168a6c`, White Noise update `0x10016b3a4`, Sense Cube update `0x100177198`, module catalog `0x10014870c`.

## White Noise catalog

Desktop `CoreBarCardBasicWhiteNoiseEditor::loadSoundList` at `0x10016bd0c` loads `:/file/white_noise_sound_list.json`. It does not obtain this editor list from a network request. The embedded resource contains exactly:

| Sound ID | English label |
|---|---|
| `sys.app.soundscape.1` | Moonlit Serenade |
| `sys.app.soundscape.2` | The Leviathan's Whisper |
| `sys.app.soundscape.3` | Hearth’s Lullaby |
| `sys.app.soundscape.4` | Dusktide |
| `sys.app.soundscape.5` | HissBubble |
| `sys.app.soundscape.6` | Sonata of Sunrise |
| `sys.app.soundscape.7` | Serenade of Droplets |

The authoring API uses `params:{id:<soundId>}` and only accepts these IDs. Device execution requires `com.ultrabar.whitenoise` and the referenced sound to be present; catalog membership is not proof of installation.

A separate live network catalog is available through action `1205`, data `"sc.other"`. `GetSceneActionMessage.getOtherAction()` includes a leaf `id:"sound"`, `type:"SOUND_SCAPE"`, with component `id:"1"` and `{label:<soundName>,value:<soundId>}` options. It is absent when no sounds are available. `WhiteNoiseSoundReader` accesses the Android content provider locally on CoreBAR; that URI is not a host HTTP API.

## Weather integration

Weather requires the user's AccuWeather API key. No vendor credential is necessary or supplied by the recovered flow.

Desktop integration row:

```json
{
  "type": "integration",
  "columns": {"integType": "accuWeather"},
  "data": {
    "needToDeploy": true,
    "apiKey": "<user-provided key>",
    "isUnitFahrenheit": false,
    "deployData": {
      "packageName": "com.ultrabar.weather",
      "config": {"apiKey": "<user-provided key>", "metric": true}
    }
  }
}
```

`needToDeploy` is based on a nonempty API key; `metric` is the inverse of `isUnitFahrenheit`. Desktop `onBtn2Click` at `0x100165e88` creates these fields; `populateColumns` at `0x100167864` writes `integType`; `insertOrUpdateAccuWeather` at `0x100167198` finds/replaces the existing integration. `ProjectIntegrationUseCase::deployAppConfig` at `0x1001d0484` forwards `deployData` when required. `CoreBarApi::deployAppConfig` sets action `1010` at `0x1001d098c`.

Wire request:

```json
{"act":1010,"data":{"packageName":"com.ultrabar.weather","config":{"apiKey":"<user-provided key>","metric":true}}}
```

`IntegratedConfigSetMessage`, `AppConfig`, `AppConfigFactory`, and `WeatherConfigSaver` corroborate this contract. The virtual weather package bypasses installed-app validation. The saver requires a nonempty key, updates persisted weather configuration, selects language from device settings, and refreshes WeatherManager. Its success only establishes configuration acceptance, not successful provider access.

Device `WeatherManager` calls AccuWeather geoposition/IP location endpoints, then `CityStation` requests seven-day forecasts and current conditions. API entitlement, credentials, network availability, and rate limits can affect runtime results.

Weather tile location authoring is implemented. Latitude and longitude use decimal strings and geographic bounds; the native editor and deployment values update together. It consumes one slot, confirmed by `weather_widget` (`res/-s.xml`) using `dimen/dp_261`. New records omit deployment `name`, matching the desktop serializer. Existing unknown parameters, IDs and integration rows are preserved. The UI states that the device needs an already-configured AccuWeather key.

Provider-key and temperature-unit hardware writes remain unavailable: a verified application-protocol readback/clear/restore contract for device-only Weather configuration has not been established. Profile edits never send action 1010. The owner’s unconfigured device cannot supply live forecasts without credentials and entitlement. Do not send a dummy key to hardware. See [Weather authoring evidence](evidence/m8-weather-authoring.json).

## PC control and remaining device controls

`ParentControlParameter` defines HID output `5` and TCP output `10`. Original Zoom widgets use `PC_CONTROL.param={output:5,keys:[...]}`. `HomeDeviceHolderListener` routes output 5 to keyboard events; output 10 pushes host PC_CONTROL events. Zoom video `[226,25]` and mute `[226,4]` encode Alt+V and Alt+A. Preserving original packs does not prove those shortcuts match macOS application bindings. Local icon attachment/upload support is a separate requirement.

Ultra Craft edits shortcuts on supported native USB placements it created. The editor offers
ordinary keyboard usages and left/right modifiers, including Command and Option,
with one to six distinct keys and at least one non-modifier. It changes only that
placement's `deploymentData.param.keys`; pack templates, other placements, names,
icons and IDs remain intact. Review shows the old and new combinations. Imported
editor representations and mixed actions remain protected until their complete
synchronization contract is recovered. Saving is local; applying and pressing a
tile are separate steps. Actual USB execution still needs physical acceptance.

The catalog is backed by `HidKeyboardDef`'s ARM64 initializer starting at
`0x100058e44`: alphabet/digit keys, F1–F12, punctuation, navigation, and modifiers
224–231 are explicit keyboard definitions. Left Shift is 225 at `0x10005a750`,
left Ctrl is 224 at `0x10005ac90`, left GUI is 227 at `0x10005ad00`, and left Alt
is 226 at `0x10005ad70`. macOS maps GUI to Command and Alt to Option. Media/system
definitions use separate encodings and are excluded. This is ordinary saved
disassembly evidence, not a new REA Evidence record. `KeyboardParamter` and
`HomeDeviceHolderListener` corroborate that the array travels through native USB
keyboard events, independent of Ultra Craft's Website host listener.

### Plugin groups

`CBPluginWidgetGroup::createTitleExtWidget` (`0x10015277c` onward) creates
`columns.widgetType:"pcCtrlGroup"`, `data.pluginUuid`, name/icon/iconScale and
`deploymentData:{id,type:"HOT_KEY_GROUP",name,icon,iconScale,param:{button:[...]}}`.
Its `button` array comes from the installed plugin pack. `spanSize` describes a
child button within the panel, not homescreen capacity. The group's layout root
in `res/layout/hot_key_group_layout.xml` is 261dp, so it occupies one homescreen
slot. The PC-control and scene layouts are also 261dp.

`HotKeyGroupParamConverter` parses `HotKeyGroupParamter.button` as
`RemoteChildren`; `HomeDeviceHolderListener` emits `OpenHotKeyGroupEvent`.
`EventSourceInitializationTask` opens `RemoteActivity` with that exact object.
`RemoteActivity` displays the ordered array in a two-row horizontal grid and
dispatches output 5 through `KeyboardEvent`, including press/release gestures.
`RemoteAdapter` accepts `spanSize` 1/2 and uses a default icon scale of 40 when
none is supplied. All icons use `GlideExtend`, including `file://image/...`.
Selected ordinary JADX output and decoded XML are retained under
`/tmp/ultra-craft-research/m8-group-decompiled` and `m8-group-layouts.txt`.

Ultra Craft can add complete packs whose buttons all have unique IDs, supported
native USB shortcuts and usable icons, and edit each child shortcut. This includes
the retained Zoom, OBS, Word and Windows packs. Existing label, ordering, removal and icon-size controls apply to the
group tile. Child names, order and span sizes come from the pack; template updates
leave placed groups unchanged. Local PNGs are copied into per-group attachments
with exact path/hash manifests; remote icon URLs remain as supplied. The group
cover uses the first retained PNG, or the first remote icon when none is local. Incremental deployment includes its cover and
every retained child icon. Missing or altered attachments block deployment.
Automated tests cover the native payload, assets, capacity, child edits and UI;
group opening, layout and USB execution still need physical acceptance. Imported
groups remain preserved but are not editable; local imported child images need a
recovered attachment mapping before deployment.

Action `1205` exposes CoreBAR brightness and volume metadata below `sc.corebar`: types `BRIGHT`/`VOLUME`, target `id:"corebar"`, integer component IDs `corebar.bright`/`corebar.volume`, range 1–100. These are scene-action schemas, not direct device-settings writes. The inspected `getModuleAction()` currently returns an empty list; it does not supply generic Dot Key/Sense Cube configuration.

Module transport inventory from `MessageAction` and handlers:

- Discovery actions `30100`/`30101`, discovery events `30102`.
- Mesh pairing `30103` accepts `{sn,address}`; pairing result event `30104`. Address allocation and desktop database reconciliation still need a complete onboarding contract.
- Property read `30200` accepts `{serialNo,deviceId,propertyId,extra?}`; write `30201` accepts the same identity with `value`. The transport exists, but per-product property IDs, types, units, and reversible settings must be proved before exposing generic controls.
- Gateway configuration `30300`, module state query `30730`, CoreBAR settings read/write `30740`/`30741`, screensaver preview `30742`.

Transport enumeration does not establish complete feature parity or authorize guessed property writes. Existing verified module/profile settings remain the supported baseline.


## Hardware acceptance, 2026-11-09

The owner confirmed that World Clock (UTC), Timer, separate Sense Cube temperature,
humidity and light-level widgets appeared together in a five-slot test profile.
The one-minute Timer started when tapped. The temporary profile was then removed,
the original four-widget project restored, and profile labels verified after
reconnect. Timer completion/alarm, sensor accuracy and changing-condition response
were not separately checked. See [acceptance evidence](evidence/m8-native-hardware.json).

The owner subsequently confirmed the selected White Noise sound plays and stops,
and Zoom/OBS plugin icons render without clipping. Nonempty PNG uploads passed
after correcting the firmware acknowledgement check to use extracted image count.
The temporary profile was removed and the original configuration restored. USB
hotkeys were not exercised. See [asset/audio acceptance](evidence/m8-assets-hardware.json).

## Multi-action cards (2026-11-09)

Ordinary desktop disassembly establishes `widgetType:"multiAction"` and
`typeId:"multiAction"` (`CBMultiActionItem`, `0x10014d17c`; card selection at
`0x10015a410`/`0x10015a808`). `CoreBarCardMAMultiAction::updateConfigParam`
(`0x100174778`) stores the native editor `actionList`, then copies each action's
`deployData` into this widget payload:

```js
{
  id: '<widget uid>', type: 'SCENE', name: 'Multi-Action', iconScale: 50,
  icon: 'resId://scene_widget_icon',
  param: {type: 'ACTION', actions: [/* ActionConfig DTOs in order */]}
}
```

The desktop normally supplies a file icon. Ultra Craft instead uses LineOS's
existing `scene_widget_icon` drawable. JADX resource inventory resolves
`res/drawable-nodpi/scene_widget_icon.png` to APK entry `res/wh.png`;
`GlideExtend.loadSmartCore()` explicitly resolves the `resId://` scheme through
Android's drawable resource table. No new PNG upload is required. The default
icon size is 50%; Ultra Craft accepts 25–100% as its authoring range. The decoded
`scene_widget.xml` root is 261dp, proving one homescreen slot.

Sources are retained in `/tmp/ultra-craft-research/m8-widget-arm64.txt`,
`m8-group-layouts.txt`, `m8-scene-resources.txt`, and `m8-scene-decompiled/`.
The new helper `native-scene-card.mjs` supports ordered Delay, Switch Profile,
CoreBAR Brightness, CoreBAR Volume, Play White Noise and Open CoreBAR App actions
through the shared action builder. White Noise uses the seven recovered native sounds and
requires a fresh provider availability check before deployment. It starts
playback; stop it in the White Noise app.
App choices come from authenticated action 1205 (`sc.other`), using the same
validated `ACTIVITY` contract as automation. The editor caches choices for five
minutes in memory; refresh failure and server restart clear them. Deployment
rechecks eligibility before writes. Existing app actions remain preserved when
choices are unavailable. The owner confirmed a one-second Delay followed by
Open Calculator launches Calculator. The temporary profile was removed and the
original project/modules restored. See [app-action acceptance](evidence/m8-app-action-hardware.json).

Create/update validates profile dependencies and shared capacity. Updates use
original action indices to preserve opaque metadata even when actions of the
same type are reordered or removed. Unknown or inconsistent imported cards
remain preserved and unavailable for action editing. Export/deployment retains
the complete editor and wire representations.

`HomeDeviceHolderListener` handles `SceneHolder` with parameter type `ACTION`
by calling `SceneExecute.execute(actions,...)` directly. `SceneExecute` visits
the list in order and continues after a failed action. This path does not
register a `SceneManager` entry or modify the separate automation list. Removing
the widget and reloading profiles therefore removes its future tap target
without a separate scene-delete request. It does not cancel a sequence already
started or undo a brightness/volume change that sequence made. These cards do
not supply registered scene IDs for Timer start/end selectors; those need a
separate recovered scene lifecycle.

Tests cover exact DTOs, creation/edit/export/removal, action metadata,
unsupported imports, no new assets or automation records, dependency checks,
and five-slot capacity. Physical tap execution and built-in icon appearance
remain unverified until separately observed.

## Native Mac metrics cards

The Mac desktop includes CPU Usage, Memory Usage, Storage Usage, and Network
Speed in `CBPCCtrlWidgetGroup::getContentItemList` (`0x100146340`). All four
use `widgetType: "pcCtrl"` and `typeId: "cpuUsage"`; `extCmd` distinguishes
`CPU`, `MEMORY`, `STORAGE`, and `NETWORK`. This shared type ID is intentional
in the shipped binary. Their editor also stores `name`, the matching
`:/profile/image/icon_pc_*.png` resource, and `iconScale: 50`.
`CoreBarCardPCCtrl::initConfig` (`0x10016e4c4`) serializes the widget UID as
`id`, the `extCmd` as `type`, and `name`, `icon`, and `iconScale`. These gauge
holders do not use a PC_CONTROL command or plugin action. The four decoded
layout roots (`cpu_layout`, `mem_layout`, `storage_layout`, `net_layout`)
are all 261dp, so each takes one slot.

LineOS `CpuHolder`, `MemHolder`, `StorageHolder`, and `NetworkHolder`
subscribe through `MetricsBus` and `ScheduledQueryRegistry`. They send
`1000000` push requests with `data: {type: "CPU", payload: null}` (or the
other metric type). The correlated host reply keeps `id` and `act`, adds
`code: 200`, and returns `data: {type, payload}`. CPU, memory, and storage
payloads are integer percentages. Network uses cumulative byte counters:
`{totalReceived, totalSent}`; CoreBAR computes the rate between samples.
`OSCtrlUseCase::sendExtCmdReply` (`0x1001b1474`) confirms that envelope.

The Mac implementation uses CPU tick differences, memory active + wired +
compressor pages divided by physical memory, and the root volume's total
capacity minus available capacity for important usage. Network totals
include UP link interfaces, excluding loopback and `utun`. Ultra Craft's
local helper preserves those meanings, using modern 64-bit network counters
instead of the desktop's older 32-bit `if_data` loads to avoid overflow.
The sampler emits only aggregate numbers, caches them for at most one
second, and never substitutes zero for an unavailable reading.

Build with `node scripts/build-host-metrics.mjs` using the existing macOS
compiler. Building and locally sampling send no data to CoreBAR. Runtime
sharing is a separate explicit opt-in. It opens an authenticated event
session for the selected device and only answers metric types present in
the applied configuration, rechecking device identity and widget presence
after sampling. Other event types are ignored. Stop, reconnect failure, or
a device change ends sharing. This path is separate from the `/experiments`
Beszel/TrueNAS dashboard.

Evidence: the arm64 desktop disassembly, LineOS metric classes in
`m8-metrics-decompiled/`, and decoded `m8-metric-layouts.txt`. Automated
tests cover editor/wire serialization, slot accounting, reply correlation,
bounded sampling, unavailable values, opt-in, removed widgets, identity
changes, and stop during an outstanding sample. The native helper compiled
with warnings treated as errors and returned all four real metrics in a
local smoke test. On 2026-11-09 the owner confirmed all four tiles appeared with readings on CoreBAR. The runtime answered device requests; it was then stopped and the original profile restored. Independent measurement accuracy was not tested. See [hardware evidence](evidence/m8-metrics-hardware.json).

## Integration entity cards

The shipped desktop `CBHAWidgetItem` constructor (arm64 `0x100151cd0`)
uses `widgetType: "homeAssistant"` and editor fields `id`, `type`, `name`,
and `iconUrl`. `CoreBarCardHA::initConfig` (`0x10017edac`) copies the entity
ID and type into deployment data. For `SCENE`, it also writes
`param: {type: "HA_SCENE"}`. This is distinct from a Multi-Action card.
Ultra Craft creates that minimal native contract. It does not create a new
entity or send an entity action while adding a card.

LineOS `GetComponentMessage` handles action `1002` with a parent-ID string.
`ProfileManager.getComponentV3` and `NodeFetcher` return immediate children.
`sys.widget.iot` contains only populated categories. Its finite mapping is:

| Category | Admitted widget types |
| --- | --- |
| light | LIGHT, LIGHT_TEMP, LIGHT_HS, LIGHT_HS_TEMP |
| switch | SWITCH |
| scene | SCENE |
| ac | AC |
| curtain | CURTAIN, CURTAIN_SWITCH |
| fan | FAN |
| temp | TEMPERATURE_SENSOR |
| humid | HUMIDITY_SENSOR |

`HomeAdapter` routes temperature, humidity, and scene cards to their own
holders; these other device types use `DeviceV2Holder`. All four shipped
layout roots are 261dp, so each consumes one homescreen slot. `SceneHolder`
looks up an HA scene's friendly name from its entity state and uses the
native fallback image if no custom icon is provided. Its tap sends an
`ExecuteSceneEvent` for the existing entity ID. Sensors are the suitable
read-only acceptance test; scene, switch, and light taps can affect devices.

### Entity availability is separate from catalog eligibility

An entity listed by `1002` is not proof of a live provider or current reading.
For ordinary `sensor.*` entities, `BaseHolder.getIOTState` reads the Home
Assistant app through Android Binder `IPC_GET_DEVICE`, falling back to
LineOS's `IOTDevice` cache on failure. The app's Binder implementation itself
returns a cached `DeviceIns` state. `IotBaseV2.isAvailable` additionally
requires `HA_WEBSOCKET_CONNECT_STATE` and rejects an `UNAVAILABLE` state.

Both `TemperatureSensorHolder` and `HumiditySensorHolder` explicitly display
the literal `"0"` when this availability check fails. The decompiler writes
this as `MVEL.VERSION_SUB`, whose value is `"0"`. Their layouts also expose
the `not_available` overlay. A zero on these cards can therefore be a
firmware unavailable placeholder rather than a measurement. The state path
uses the entity ID and widget type; these holders do not read a missing
deployment `param` or require a different entity ID.

The app's advertised configuration server has a proven read-only `GET
/status` endpoint returning `{"status":"success","data":true|false}` from
its websocket login state. A false response establishes that this provider
connection is not logged in; a timeout establishes only that status could
not be read.

A later targeted inspection found `BusinessMessageProcessor.receive` handles
`GET_DEVICE(1300)` directly, outside `MessageFactory`. It ignores the request
payload and returns `DeviceManager.getDevice()`, excluding internal module
scenes. An authenticated `1300/null` read returned 133 records, including the
two selected sensors with `online:false` and zero-valued attributes. Other
sensors had online readings. This explains why a logged-in provider can still
show unavailable tiles for individual entities.

Ultra Craft now joins that optional status read to catalog IDs and matching
device types. It exposes only online/unknown state and finite temperature or
humidity readings with a bounded unit string. Offline, mismatched, duplicate
and unreported entities have no displayed reading. Unknown status never means
offline. No raw attributes, module identities or unrelated device records reach
the picker. Status is a five-minute session snapshot, refreshed with the
catalog; failure leaves catalog authoring usable. Offline entities remain
selectable because they may reconnect later.
This distinction matters when accepting sensor widgets after deployment:
catalog selection and layout can pass while live readings remain unverified.

The catalog normalizer admits only those direct leaves, strips extra
metadata, bounds records and strings, and checks icon URLs against the
current device origin and exact `/widget/icon` parameters. Local authoring
selects an ID from a validated catalog, never a caller-supplied deployment
object. Forward deployment must refresh the catalog and verify retained
entity IDs and types. Baseline restoration uses its existing recovery path.

Action 1002 does not identify the package that owns an entity. Native
integration references therefore report an unresolved provider dependency;
an integration app cannot be assumed unused just because its package name
does not occur in the entity ID. Imported unsupported records are preserved.

Evidence: ordinary static inspection of the shipped desktop disassembly
and LineOS classes, decoded `device_layout`, `sensor_temperature_item`,
`sensor_humidity_item`, and `scene_widget` XML, plus a read-only device
catalog capture. Tests cover native serialization, capacity, metadata
filtering, selection validation, changed eligibility, and provider guards.
Static evidence and automated tests do not establish physical control of
every integration or entity type.


## Host text entry

The retained Emoji pack has 64 `PC_CONTROL` buttons with
`param:{output:10,payload:{action:"inputText",params:{text:"…"}}}`. Its text values
use at most three UTF-16 units. Desktop ARM64 `OSCtrlUseCase::inputText` at
`0x1001b0bcc` reads the required `text` string. `OSControllerMac::inputText` at
`0x1001e05f4` clears the general pasteboard, writes that string, posts Command+V,
and returns true without preserving prior clipboard contents. This is static
ordinary disassembly evidence, not a runtime insertion observation.

Ultra Craft preserves the action schema and leaves the clipboard untouched. Its
native helper posts a Unicode keyboard down/up pair, after the nonprompting
`CGPreflightPostEventAccess` check. The installed macOS SDK's `CGEvent.h` documents
that check as event-synthesis access and notes that applications may ignore the
Unicode override. A successful helper exit therefore means events were posted,
not that the focused app accepted the text.

Text entry requires a separate opt-in and exact matching payload in the applied
profiles. It accepts 1–20 well-formed UTF-16 units without control characters or
line separators. Unknown payload fields/actions stay blocked. Text goes through
stdin, with fixed executable arguments, no shell, no interpolation, and no text
in errors or status. Existing duplicate and rate limits apply. The helper is built
with `node scripts/build-host-text.mjs` into ignored `artifacts/runtime/`; missing
builds and missing macOS Accessibility access produce actionable errors. Local
compilation and mocked execution tests passed; actual focused-app text entry
still requires a separate physical acceptance test.

### Weather recovery audit

A further static audit of the retained LineOS 1.0.9.9 APK found no weather GET or
clear contract. The `WeatherConfig` use graph reaches only `AppData`,
`WeatherConfigSaver`, and `WeatherInitializationTask`. The saver rejects null or
empty keys; startup reads the persisted configuration. `ReadWriteManager` exposes
only `BASE_SET` (screensaver), `GATEWAY_CONFIG` (its getter returns null), and
`APP_LIST`. The recovered `MessageAction` enum has integration SET 1010, with no
matching GET/clear action. HTTP controllers expose no weather configuration route.
This bounds the finding to the shipped build; it is not proof that future firmware
cannot add one. Restoring a known current nonempty key through 1010 is plausible,
but restoring an unknown key or the original unconfigured state is unproven.
User-supplied AccuWeather credentials and provider entitlement are still required.
No credentials were inspected and no device requests were sent during this audit.

### Device image cleanup audit

The shipped HTTP mappings are `/widget/icon`, `/upload`, and `/upload/zip`.
`WebServerConfig` additionally serves module backups and temporary module update
files; it does not expose a widget-image inventory. No per-image deletion or
inventory action was found in the recovered message enum or HTTP handlers.
`UploadControllerUploadZipHandler` defaults `isFull` to true, so clients must
continue sending false explicitly. Its `subDir` parameter selects the destination;
`UploadServiceIns` recursively deletes that destination when `isFull` is true,
then extracts images and reloads profiles. This is destructive directory
replacement, not a scoped file-deletion API. Existing Ultra Craft and imported
images share a destination, and no complete remote inventory/backup is available.
Remote cleanup remains unavailable; deleting local placements retains remote
assets. No deletion serializer or device probe was added. Audit source is ordinary
JADX output in `/tmp/ultra-craft-research/m8-recovery-audit` and
`m8-weather-uses`, derived from the retained vendor APK.

## Profile presentation, 2026-11-09

Desktop `MainProfilePanel::saveProfileIcon` at ARM64 `0x1000ea9ac` calls `ProjectProfileUseCase::saveIconFile` (`0x1001577e0`); the `profile_icon` attachment type appears at `0x100157864`. Ultra Craft edits profile `showName` and `icon`, stores the PNG in `file_store` under `profile_icon`, and includes referenced files in incremental assets. Content-addressed names preserve old remote assets needed for rollback. Clearing retains the old local attachment for recovery.

LineOS `Profile(ProfileDTO)` copies `showName`; the inspected `ProfileAdapter` displays the name and loads the icon. That adapter alone does not prove visibility behavior throughout the device UI. Upload, profile selection and four-widget restoration passed camera/protocol checks. Profile-picker icon/name appearance remains unverified without touch access. See [evidence](evidence/m8-profile-presentation-hardware.json).

## Mac file, application and command actions

Retained desktop ARM64 disassembly recovers these `OSCtrlUseCase` handlers:
`openFile` at `0x1001b09c8` reads `params.path`; `startApp` at `0x1001b0b00`
reads `path` and `launchMode`; `execCmd` at `0x1001b0c68` reads `cmd`.
`SceneOSCtrlStartApp::getConfig` writes launchMode 0 or 2 at `0x1000c2f10`
(the checkbox selects 2). `StartAppMac::Start` at `0x1001e1124` opens an app
for mode 0 and activates an existing instance or opens it for mode 2.
`OSControllerMac::openFile` at `0x1001e0138` invokes macOS `open`.
These are ordinary retained disassembly findings, not REA runtime evidence.

Ultra Craft authors one-slot `PC_CONTROL` tiles with
`param:{output:10,payload:{action,params}}`. It supports HTTPS browser links,
short text, absolute file/folder paths, absolute `.app` paths with launchMode
0 or 2, and bounded single-line commands. Unknown fields are rejected.
File/app execution uses literal arguments to `/usr/bin/open`, without shell
interpolation. macOS open activates an existing app in either supported mode.
Commands use `/bin/zsh -f -c`, with a 10-second timeout and 64 KB output limit.
Output is discarded; errors and runtime status do not include command text,
file paths or process output. Stopping the listener prevents new actions; it
does not undo already-started work or promise termination of child processes.

File/app actions and commands have separate, unchecked runtime opt-ins.
Marketplace lists exact applied payloads for review. Every event is compared
against the applied profile allowlist; local edits are inactive until deployed.
Duplicate and rate limits remain in effect. Imports remain preserved; editing
arbitrary imported host-editor structures is not yet supported. Newly authored
tiles support local add/edit, review, export, capacity checks and recovery.
Host actions in module bindings and automation authoring remain separate work.

The real CoreBAR test displayed all three new tiles and emitted their matching
host actions through a temporary PROFILE automation. TextEdit displayed the
expected disposable document, Mac Calculator appeared, and a harmless command
created its expected marker. The baseline was restored and checked on camera.
This verifies firmware-to-host execution, not physical tapping of the tiles.
See [host action acceptance](evidence/m8-host-actions-hardware.json).

## Timer desktop scope correction

The reference desktop Timer editor exposes name, hour, minute and second. ARM64
`CoreBarCardBasicTimerEditor::initUI` at `0x100169ea4` reads `hour`, `min` and `sec`
and fills three combo boxes plus the name field. `onSaveEdit` at `0x10016a388`
reads precisely those four controls and passes them to the update callback.
`CoreBarCardBasicTimer::updateConfig(QString,int,int,int)` has the same inputs.
No start/end scene selector appears in these complete editor routines.

`TimerParamter.startSceneId/endSceneId` are firmware fields. Their existence alone
previously caused the plan to overstate desktop scope. Ultra Craft preserves
imported values but does not add unsupported selectors. Likewise, the recovered
`getOtherTimer` action builder is not called by `getOtherAction` in this firmware;
its existence does not prove a desktop-visible timer-control action.

## Standalone USB and imported Mac tiles, 2026-11-09

The desktop PC group includes `hotKey`, `openFile`, `startApp`, `openBrowser`,
`inputText` and `execCmd`. `CBPCCtrlWidgetGroup::getContentItemList` at
`0x100146340` creates these entries. `CoreBarCardPCCtrlEditor::initUI` at
`0x1001710b8` hydrates shortcuts from `deploymentData.param`; other host editors
read `deploymentData.param.payload.params`. The saved file tile type is
`openFile`; `openFileOrFolder` is the internal editor name, not the persisted type.

Ultra Craft now adds standalone `hotKey` tiles without a plugin pack. They use
`PC_CONTROL` with `{output:5,keys:[...]}`, one slot and an explicit module-independent
widget identity. Name and icon size are editable. The shared HID catalog allows
one to six distinct supported keys, including a non-modifier key. CoreBAR sends
these through USB; the Mac action listener is not involved. Authoring stays local
until reviewed deployment.

Recognized unmarked desktop shortcut and Mac-action records are editable when
identity, name, type, scale and deployment fields agree with the recovered
contract. A private Ultra Craft creation marker is no longer required. Plugin
imports with opaque action representations remain protected. Unknown sibling
metadata is retained. Tests cover hydration, editing, capacity, stale revisions,
serialization and removal. Physical shortcut taps and an actual UltraWorkspace
GUI export/reopen of newly edited host records remain separate acceptance checks.

Local roundtrip acceptance on 2026-11-10 covers all five Mac action types using
unmarked desktop-shaped SQLite records. It imports, exports, reimports, edits
app/command settings and exports again. Payloads, editor types, IDs, order, icon
references and opaque metadata survive; only host pairing tokens are stripped
from portable exports. Cases include launch modes 0 and 2, spaces, Unicode and
quoted command text. No action is executed by the test.

DOM tests hydrate and submit each host form without editing, and reopen an app
action inside the shared sequence editor. Numeric launch-mode values are now
converted to strings before setting select values. The harness previously
selected mode 0 for an imported mode 2; a real-browser failure was not established.
See [roundtrip evidence](evidence/m8-host-editor-roundtrip.json).

To complete actual desktop acceptance, open a disposable exported configuration
in UltraWorkspace 1.0.1.0, inspect the website, text, file, app and command editors
without executing them, verify app mode 2 remains selected, save/export and
reimport that file into Ultra Craft. Compare the five payloads and retained
module bindings. This checks Qt editor compatibility beyond the local serializer
and DOM fixtures.

## PC Boot tile, 2026-11-09

`CBModuleWidgetGroup::getContentItemList` creates `pcBootCard`, label `PC Boot`,
with `:/profile/image/icon_md_pc_boot_card.png` and empty `extra`.
`CoreBarCardMDPCBootCard::initConfig` (`0x1001791fc`) and `newConfigEditor`
(`0x100178e2c`) filter modules by product ID `0x10000005` (268435461).
`updateConfig(QString const&)` at `0x100179a34` writes `moduleUid` and
`deploymentData:{id:<widget uid>,type:"PC_BOOT",name:"",param:{uid:<module row id>}}`.
The parameter UID is a string. The module editor chooses a retained module row;
it does not author a power command.

LineOS `PcBootParameter`, `PcBootParamConverter` and `PcBootHolder` consume that
UID and subscribe to module status/power state. The holder's tap opens the
separate PC Boot detail screen. `res/layout/pc_boot_layout.xml` has root width
`dp_261`, matching one homescreen slot.

Ultra Craft now supports add and retarget through the native widget catalog.
Only PC Boot modules in the current project are eligible. The owned project has
none, so its selector is empty and creation is disabled. Fixtures cover module
kind checks, native fields, retargeting, identity/unknown-field preservation and
slot count. No PC Boot module was operated; physical acceptance needs hardware.


### Weather project settings, 2026-11-11

Settings now edits the Weather integration in the working `.umpf`: API key,
Celsius/Fahrenheit, or explicit removal of the local key. Blank key input preserves
an existing key. Reviews report only whether a key exists; the password field is
never populated from storage. The form warns that exported project files contain
the key and that saving or applying profiles leaves device Weather unchanged.

The native editor writes both desktop key copies, the inverse metric flag and
`needToDeploy`, preserving row identity and unknown sibling fields. Conflicting,
malformed or duplicate Weather records remain read-only. Existing workspace
revision, source-change and recovery guards protect edits. Export/reimport retains
the integration; profile deployment does not send action1010.

This finishes local configuration authoring, not device deployment. A source project
or user-supplied old key could describe an intended baseline, but cannot establish
that it matches an independently changed device. Restoring the unconfigured state
also remains unsupported by the recovered API. Device Apply therefore stays
unavailable. No Weather key was requested, inspected or sent to hardware in this
implementation. [Evidence](evidence/m8-weather-project-settings.json).

## Mac text delivery acceptance, 2026-11-11

Owner-granted Accessibility passed both permission checks, but global HID event posting did not insert text. The helper now uses `NSWorkspace.frontmostApplication` and `CGEventPostToPid` to post Unicode keyboard events to the current foreground app. It does not hardcode TextEdit or alter the clipboard. `--diagnose` reports permission and foreground PID without reading field contents.

With TextEdit explicitly activated by a CoreBAR Mac-app tile, the original helper left a blank field; the corrected helper inserted the exact ASCII phrase and Unicode sample. Both temporary profiles were removed, the original project/modules matched and host runtime was stopped. Other apps remain subject to their Unicode event handling. A successful helper exit still means posted, not universally verified insertion. [Hardware evidence](evidence/m8-mac-text-hardware.json).

### Recovery alternatives and isolated image ownership, 2026-11-11

The Weather follow-up checked HTTP storage, plugin WebUI registration, the native Weather detail screen and Home Assistant's response bridge. None exposes the previous Weather key or a clear operation in this build. Settings persist in private `my_preferences/app_data`; normal HTTP storage roots cover cache and module backups. In `StorageWebsite`, the second constructor argument is an index filename, not a URL mount prefix. Its file lookup does not implement directory listing. Forecast/provider-key acceptance remains blocked.

A useful asset alternative was recovered: `GlideExtend` preserves nested relative image paths, and ZIP upload with `isFull=true` clears the selected `subDir`. Future images can therefore use a random `ultra-craft/<UUID>` directory with a private ownership record. This does not establish ownership of historical flat images.

`native-owned-assets.mjs` prepares a validated archive, path mapping and hashed manifest. Its cleanup planner requires the same device/archive, a matching successful upload receipt, and current/applied/all retained recovery snapshots without namespace references. It returns an empty ZIP scoped to that directory and the exact restore archive. Four tests cover path bounds, provenance, rollback bytes and opaque references. The helper performs no I/O and is not yet connected to deployment or hardware-verified. Callers must use trusted private journals and serialize cleanup against edits/imports; hashes alone do not establish ownership. [Sources and limits](evidence/weather-assets-alternatives.json).

## Desktop host-widget exchange accepted, 2026-11-11

Launching UltraWorkspace with its own `--restarting` argument opens the startup chooser and avoids the unresponsive project menu. The official desktop opened a disconnected disposable export containing all five Mac actions. Text, website, path, app and command fields hydrated correctly. Desktop edits to Unicode text, command, launch mode and icon scale survived save, Ultra Craft reimport and another export.

This exposed and fixed two gaps. New host widgets now retain a PNG in `file_store.widget_icon` with matching editor/deployment paths. An explicit edit can repair only recognized Ultra Craft legacy placeholders with missing/null images; opaque imports remain protected. The repaired icons rendered in desktop and stayed valid after a 60% scale edit. Desktop maps New Instance to mode0 and Single Instance to mode2. Ultra Craft now uses macOS `open -n` for mode0 and ordinary `open` for mode2. No action was executed during this file-exchange test. [Evidence](evidence/m8-host-editor-roundtrip.json).

## Integrated owned images and native desktop exchange, 2026-11-11

Normal deployment now uses `workspace-owned-assets.mjs` to save a private archive,
manifest and upload receipt. It rewrites only recognized icon fields in the wire
request. Working/exported projects retain portable paths and image attachments.
After verified replacement or rollback, cleanup checks the source, working file,
active transport request and every retained backup. Unknown references protect
images. Unknown upload/cleanup outcomes remain journaled without an automatic
retry; historical flat images are never broadly cleared. Unsupported embedded
asset references use the complete legacy incremental upload.

Hardware checks verified nested image rendering, replacement and absence of old
images, then restored the four-widget profile. Both modules were online,
screensaver remained off and sensitivity remained 50. A long-history regression
checks the final backup's references and the bounded scan limit. This supersedes
the earlier planner-only status. [Evidence](evidence/weather-assets-alternatives.json).

The desktop also opened all 16 native widget types from a disconnected copy.
Timer, Weather, World Clock and White Noise edits survived reimport/export.
Sense Cube variants and PC Boot selected their saved module binding; Clock and
metrics exposed no parameter fields. World Clock's editor uses exact combo-box
matching, including trailing spaces in vendor labels. Ultra Craft now preserves
those labels. Custom labels are still outside the desktop catalog and can fall
back to its first entry there. [Exchange evidence](evidence/m8-native-desktop-exchange.json).
