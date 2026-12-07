# Automation and module binding contracts

Ordinary local analysis, 2026-11-08. Sources: installed UltraWorkSpace 1.0.1
(release 1.0.1.0), ARM64 symbols/disassembly, and the retained LineOS V1.0.9.9
APK. No device requests or writes were made for this analysis. These are static
contracts, not hardware verification or REA Evidence.

## Important action correction

- **30500 is `BATCH_CREATE_SCENE`, not integration configuration.** Desktop
  `CoreBarApi::deployAutoConfig` loads `0x7724` at ARM64 address `0x100068894`.
- **1010 is `INTEGRATED_CONFIG_SET`.** `CoreBarApi::deployAppConfig` loads
  `0x3f2` at `0x1001d098c`.
- Firmware `BatchCreateSceneMessage` parses a list of `Scene` objects.
  `BaseCreateSceneMessage.create` replaces the stored `AppData.scenes` list.
  An empty list clears scenes. The handler acknowledges before emitting reload.

Earlier simulator notes that called an empty 30500 frame an integration list
misidentified that frame. It was an automation replacement request.

## Native automation records

`ProjectDbAutoBean` uses record type `auto`, columns `uuid`, `icon`, `name`, and
`enabled`, with `data.triggers`, `data.actions`, and `data.deployData`.

`AutoDetailsEditor::buildDeployData` (`0x10007c134`) constructs:

```js
{
  id, name, enabled, show, type: 'AUTO',
  triggers: data.triggers.map(({type, params}) => ({type, params})),
  actions: data.actions.map(action => action.deployData)
}
```

`ProjectAutoUseCase::deployAutos` sends the complete list of `deployData` objects.
Preserve unknown editor fields and opaque action DTOs when editing an import.
The firmware `Scene` also accepts `icon` and `conditions`; the inspected desktop
builder does not emit conditions. Do not invent a condition editor from that fact.

Firmware `ActionConfig` has `id`, `name`, `type`, `values`, and `objectParams`.
A profile action uses `type: 'CHANGE_PROFILE'` with
`values: [{id: '1', value: 'profile_<id>'}]`.

Firmware trigger factories establish these parameter contracts:

- `PROFILE`: `params: {from, to}`, with different source and destination profile
  identifiers. Use identifiers returned by dependency action 30710.
- `DEVICE_STATE`: `params: {id, property, from, to}`. Obtain device, property, and
  value choices from dependency metadata, rather than hardcoding sensor values.

30700 reads trigger/condition metadata; 30701–30703 read device dependencies;
30710 reads profile dependencies; 30720–30721 read app dependencies. 1205 reads the general action tree; 30750 (`THREE_CAPABILITY_ACTION`),
30751 (`THREE_CAPABILITY_PARAM`), and 30752 (`THREE_CAPABILITY_OPTION`) read
app action metadata. These are **not a readback of configured rules**. The enum names 1204 as scene execution, but no 1204 registration was found in the inspected MessageFactory. It is not treated as a usable remote execution endpoint.

No full configured-rule readback was identified in the inspected message enum
or handlers. Therefore local authoring, export, and simulator tests are feasible,
but safe physical replacement needs an authoritative complete rule baseline.
A project without automation rows is not proof that the device has no rules.
The retained `artifacts/m1/desktop-capture/renamed-loopback-export.umpf` contains
a DEVICE_STATE automation that is absent from the M2 baseline, so this is a
baseline discrepancy that required owner clarification. The owner subsequently confirmed that no automations need preservation; Ultra Craft now records the empty baseline as authoritative. This resolves baseline authority, not physical execution acceptance.
Do not send an empty 30500 probe. An ACK does not prove reload or execution.

## Dot Key bindings

Desktop `ModuleDotKeyProfileEditor::getProfileButtonConfig` (`0x100124594`)
proves this mapping:

| Editor button | Deployment keyCode |
| --- | --- |
| `button1` | 2 |
| `button2` | 1 |
| `button3` | 0 |

Inside `module.data.profiles['profile_<id>']`, editor events `click`,
`doubleClick`, and `longPress` map to deployment `singleClick`, `doubleClick`,
and `longPress` on the matching `deployConfig` array entry.

Each editor event contains `enabled` and `actionList`. The desktop copies each
`actionList[].deployData` into the deployed event's `actions` array. It maps
`promptText` to `name`, `promptEnabled` to `show`, and `promptDialogBg` to `icon`.
Firmware `KeyCodeConfig` extends `ModuleClick`, whose three event fields contain
scenes. The firmware's long-press action runs on the initial press callback.

The implemented extension edits only an existing, matching `CHANGE_PROFILE`
action in both editor and deployment data. It preserves sibling actions,
gestures, buttons, unknown fields, and prompt settings. Missing, disabled,
ambiguous, or inconsistent bindings remain unavailable. Creating fresh action
editor records and physical testing of the newly exposed gestures remain open.

## Sense Cube follow-up

The desktop stores tap editor settings beneath `tap`, with `mode1`–`mode5`
entries. Its `TapDetailConfigPanel::getProfileConfig` builds scene entries plus
an integer `mode`. Firmware `SenseCubeConfig.Detail` extends `Scene`; shock
callbacks execute the matching mode scene. The exact mode integer lookup and
human meanings were not fully recovered here. Retain the existing sensitivity
control and preserve imported tap bindings until those are verified.

## Reproduction

Temporary ordinary-analysis outputs are in
`/tmp/ultra-craft-research/parity-auto-arm64.asm`,
`parity-auto-arm64.symbols`, and `parity-auto-decompiled/`. Use `otool -arch arm64
-tvV` and `nm -arch arm64 -C`; universal output mixes architectures. Selected
Java sources were produced with the retained `DumpSelected.java` helper and
JADX jar. They are not checked into the repository.


## Hardware acceptance, 2026-11-09

The owner confirmed no automations needed preservation. A temporary Clock-only
profile and enabled PROFILE transition rule ran on the real CoreBAR: delay five
seconds, then CHANGE_PROFILE back to the four-widget baseline. The owner observed
the automatic return on retry. After an empty-list restore, the owner confirmed
the Clock-only profile stayed for the 12-second control check before the host
selected the original profile. The temporary rule/profile were removed, the
original project summary matched the pre-test backup, and profile names were
verified after reconnect. Both services report ready with no pending edits.
This verifies the bounded profile/delay action flow, not other rule families.

## Sense Cube sensor triggers (2026-11-09)

The local editor now supports `DEVICE_STATE` transitions for owned Sense Cube
module rows (`productId: 268435460`). This is separate from the tap bindings
above. Ordinary static analysis recovered the exact property metadata from
`SenseCubePropertySchema.getProperties()`:

| Property | Choices |
| --- | --- |
| `state` | `OCCUPIED`, `UNOCCUPIED` |
| `alsAlarm` | `DIM`, `SOFT`, `BRIGHT` |
| `tempAlarm` | `COOL`, `MILD`, `WARM` |

`SensecubeMather.matchTrigger()` explicitly accepts those three properties,
compares old/new enum states, and subscribes through `DeviceStateTrigger` using
`params.id`. `SenseCubeModule.addEntities()` uses its module ID as the device ID;
`GetDependsDeviceMessage` returns that ID as the dependency value. The retained
desktop light rule uses `id: "8"`, matching its native Sense Cube row 8.
Neither numeric thresholds nor humidity/decibel triggers are established by
this schema. `UNKNOWN` exists as a runtime initial state but is not offered in
the trigger metadata and is not an authoring choice.

The new local API accepts:

```js
{
  name: 'Presence rule',
  trigger: {
    type: 'DEVICE_STATE', moduleId: 8, property: 'state',
    from: 'UNOCCUPIED', to: 'OCCUPIED'
  },
  actions: [{type: 'CHANGE_PROFILE', profileId: 2}]
}
```

It serializes `params: {id: "8", property: "state", from: "UNOCCUPIED",
to: "OCCUPIED"}` in both native editor and deployment data. Unknown fields in
existing rules are preserved when changing supported trigger settings. The
module must exist and be a Sense Cube; transitions require distinct choices
from the property's exact enum. Unsupported imported triggers remain opaque.

`nativeAutomations()` now includes `triggerCatalog` with trigger types, owned
module IDs/names, and property labels/options. Known sensor summaries expose
only the numeric module ID, property, and enum values. Serial numbers, raw
module columns, and unknown trigger parameters are excluded.

Tests cover all 14 distinct enum transitions, update/export consistency,
unknown metadata preservation, invalid and nonexistent module references,
unsupported sensor values, and omission of private fields. No hardware requests
were made for this extension. Current-device metadata can be corroborated with
read-only 30701 (`"SENSE_CUBE"`), 30702 (`{id:"8"}`), and 30703
(`{id:"8",property:"state"}`) before a separate physical validation.

## CoreBAR actions and app-state triggers (2026-11-09)

Local authoring now supports CoreBAR brightness and media volume. Ordinary JADX
sources `GetSceneActionMessage.getCoreBarAction()`, `BrightAction.execute()` and
`VolumeAction.execute()` establish these exact action DTOs:

```js
{id: 'corebar', type: 'BRIGHT', values: [{id: 'corebar.bright', value: 50}]}
{id: 'corebar', type: 'VOLUME', values: [{id: 'corebar.volume', value: 50}]}
```

Both values are integers from 1 through 100. The desktop action metadata uses an
`INT`/`SEEKBAR` component with those bounds. These are automation actions, not a
new direct settings API. Imported actions targeting other devices stay opaque.
The API accepts `{type:'BRIGHT',percent:50}` or `{type:'VOLUME',percent:50}`.
Changing a rule does not restore a brightness/volume change already executed by
that rule. Physical testing still needs an independently known setting baseline.

`AppStateTrigger`, `AppStateMatcher`, `AppDependsMessage` and
`AppDependsValueMessage` establish:

```js
{type: 'APP_STATE', params: {package: 'com.ultrabar.calculator', in: 'true'}}
```

`in` is the string `"true"` for foreground or `"false"` for background, not a JSON
boolean. App choices come from action 30720, filtered by the installed app's
`triggerConfig` capability. Action 30721 supplies the two state choices. Both
responses contain `{label,value,last:true}` entries; ordinary action-1000 app
inventory is not a substitute for eligibility metadata. These handlers ignore
request data, so the reader sends `null`.

The Automation page's **Refresh eligible CoreBAR apps** button invokes
`POST /api/automation/refresh-apps` with the current revision. Only this explicit
refresh and an app-trigger deployment preflight read device metadata. The
workspace retains a filtered catalog for five minutes in memory, tied to its
existing CoreBAR identity; failures and restarts clear it. Ordinary reviews and
local edits make no device requests. App-trigger creation/editing requires a
current eligible choice, and deployment checks eligibility again before sending
any replacement rules. Restoration still replays the previous verified list.

Tests cover typed DTOs, percentage bounds, imported metadata preservation,
foreground/background editing, metadata privacy, expiry/restart, invalid device
responses, disappearing apps, restoration and browser/API flow. These additions
have no physical execution acceptance yet. Triggering apps on the Mac is a
separate feature; `APP_STATE` observes apps running on CoreBAR.

### Schedule and numeric trigger boundary

A focused decompilation of `SceneEngineInitializationTask` on 2026-11-09 is
retained at `/tmp/ultra-craft-research/m9-expansion-decompiled/`. Its constructor
registers exactly `DeviceStateTrigger`, `ProfileTrigger` and `AppStateTrigger`.
Desktop trigger choices come from action 30700 and that registry. No schedule
trigger is registered in this initialization path. The shipped `NumericTrigger`
class is not registered and its `createInstance()` returns `null`. A
`TIME_RANGE` condition class exists but is also absent from this registration;
the registered conditions are device state and AND/OR/NOT logic. Class presence
alone therefore does not justify schedule or numeric-trigger authoring.

This is bounded static evidence for the reference LineOS build, not proof about
other releases or an uninspected alternate registration path. Do not treat
scheduling as an established desktop parity requirement without new evidence.
Remaining known authoring gaps include integration entity states, app
capabilities and additional action families. Sensor/app
trigger execution and the new CoreBAR actions still need physical acceptance.

### Multiple triggers

`SceneEngine.activate()` registers each trigger independently. Every callback
calls `onTriggerFired(scene)`, which checks the scene's conditions and executes
the action sequence. This establishes **any-trigger (OR)** behavior, not AND or
an ordered trigger sequence. Existing conditions are retained; the editor does
not invent condition controls.

The authoring API accepts `triggers:[...]` with 1–20 distinct supported triggers;
the previous singular `trigger` and profile fields remain supported. Mixed
profile, Sense Cube and app triggers work together. Editing a trigger list uses
`sourceIndex` to identify each retained original trigger, or `null` for a new
entry. That local editing field is never sent to CoreBAR. This preserves opaque
editor metadata and parameters through edits, removal and reordering. A legacy
single-trigger update cannot silently erase a multi-trigger rule, and rules
containing unsupported trigger types remain protected.

The UI exposes add/remove and type-specific controls, explains any-trigger
behavior, and retains source indices when removing entries. Tests cover mixed
serialization, metadata preservation, duplicates, invalid source indices,
unknown trigger protection, and browser creation/editing. Physical execution of
multiple triggers has not yet been verified.

## White Noise and app launch actions

`GetSceneActionMessage.getOtherWhiteNoise` advertises an action with ID
`sound`, type `SOUND_SCAPE`, and one string SELECT component with ID `1`.
`SoundscapAction.execute` passes that component value to
`WhiteNoiseSoundReader.createPlayIntent`. The exact deployment shape is:

```json
{"id":"sound","type":"SOUND_SCAPE","values":[{"id":"1","value":"sys.app.soundscape.1"}]}
```

The read-only `1205` request with data `"sc.other"` returned the same seven
sound IDs and labels as the shipped desktop catalog. Ultra Craft reuses
that catalog in automation and Multi-Action cards. Forward deployment
checks fresh provider choices before writing. The action starts playback;
no stop action was recovered. Stop playback in the White Noise app.
Both the action and the SOUNDSCAPE card depend on `com.ultrabar.whitenoise`,
even though that package is absent from their deployment IDs.

`GetSceneActionMessage.getOtherApply` advertises ID `activity`, type
`ACTIVITY`, with the same single string SELECT component. Its options come
from installed app metadata. `ActivityAction.execute` publishes a
`StartAppEvent` using the package value:

```json
{"id":"activity","type":"ACTIVITY","values":[{"id":"1","value":"com.ultrabar.calculator"}]}
```

Automation app launch authoring requires an explicit **Refresh app
actions** (`refresh-actions`) before choosing a package. This separately
reads `1205/sc.other`; it does not reuse app-state trigger eligibility from
30720. Sanitized choices expire after five minutes, on restart, or after a
failed refresh. Forward deployment refreshes them again. Review, local
edits, and restoration do not discover or launch apps implicitly.

The same source can advertise `APP_CAPABILITY` for connected plugin
sessions that implement CALL. Its execution parses component `1` as JSON
containing `packageName`, `actionId`, and `params`. The current device
returned no such action in `sc.other`. Typed capability authoring was subsequently implemented from the recovered
parameter models below; it does not expose an arbitrary JSON command editor. App launch actions are currently
available in automation; the Multi-Action UI needs a separate eligible-app
catalog before it can expose the same action.

These findings combine ordinary shipped-source inspection and read-only
metadata with tests of serialization, catalog validation, expiry, local
editing, preflight rejection, and baseline restoration. They do not claim
physical acceptance of the newly authored actions.


## App-state hardware acceptance (2026-11-09)

A Calculator background trigger ran CHANGE_PROFILE to a Clock-only profile, DELAY 5 seconds, then CHANGE_PROFILE to the original four-widget profile. The owner confirmed this visible sequence. The rule was then removed and the original empty rule list deployed; the owner confirmed all four widgets stayed visible after leaving Calculator for the control check. The temporary profile was removed and the original project/modules restored. See [hardware evidence](evidence/m9-app-state-hardware.json). This proves the tested background trigger and sequence, not all foreground triggers or app-launch actions.

## Light-trigger hardware acceptance (2026-11-09)

Fresh device metadata confirmed the owned Sense Cube, `alsAlarm`, and DIM/SOFT/BRIGHT choices. A rule with SOFT→DIM and BRIGHT→DIM alternatives switched to a Clock-only profile, delayed five seconds, then selected the original four-widget profile. The owner confirmed this sequence after illuminating and covering the sensor. The starting category was not observed, so this establishes a light-trigger path rather than both alternatives independently. The rule was removed and an empty list deployed. The owner repeated the light transition and confirmed all four widgets stayed visible. The temporary profile was removed, with the original project/modules restored and both recovery states ready. See [hardware evidence](evidence/m9-sensor-hardware.json).

## Integration switch triggers

`GetDependsDeviceMessage` groups SWITCH devices by their exact device type.
`SwitchPropertySchema` advertises property `switch` with `on` and `off` values;
`SwitchStateMatcher` matches transitions against the registered device state.
`DeviceStateTrigger` subscribes to the selected device ID. The native rule is
`{type:"DEVICE_STATE",params:{id,property:"switch",from:"off",to:"on"}}`.
These contracts come from the retained LineOS classes. LIGHT groups several
subtypes; their complete matcher coverage remains unverified.

Ultra Craft reads 30701 `"SWITCH"`, then 30702 `{id}` and 30703
`{id,property:"switch"}`. It bounds and validates each response and advertises
only exact on/off choices. The editor's `INTEGRATION_STATE` selection serializes
to native DEVICE_STATE, retaining unknown editor metadata when a rule is edited.
Choices expire after five minutes and clear on restart. Deployment fetches the
selected dependencies again and rejects a removed device or changed property
before any write. Restoration uses the saved complete rule snapshot.

Provider identity is not included in these dependency responses. App removal is
therefore blocked while either local or applied rules contain an integration
device trigger. Disable alone does not remove that dependency. Remove and apply
the rules first. Unknown imported device triggers remain preserved and require
supported fresh metadata before they can be newly deployed.

Live read-only acceptance on 2026-11-09 returned 62 supported switches and their
advertised on/off values. The local HTTP editor refresh returned all 62, kept an
empty rule list, and left the four-widget project unchanged. No switch was
operated and no test rule was deployed. A real integration state transition and
subsequent removal check remain unverified; direct scene invocation would bypass
the switch matcher and cannot establish that result.

## Mac actions in sequences

`PC_CONTROL` actions use `id: "1"` and one value with `id: "1"`, containing
`{output:10,payload:{action,params}}`. `GetSceneActionMessage.getPCControlAction`
and `PcControlAction.execute` establish this shape; hardware automation verified
consecutive command delivery. CoreBAR completes its action after pushing the
message, without waiting for the Mac command to finish.

The shared authoring contract covers website, text, file, app and command actions
in rules, Multi-Action cards and Dot/Sense/Knob gestures. Exact normalized payloads
appear in deployment review. Unknown imported action formats remain preserved.
Runtime permissions come from executable locations in applied profile DTOs and
enabled rules in the sent candidate or verified snapshot. Local edits and disabled
rules do not authorize execution. Uncertain automation or profile writes suspend
the affected permissions. Restoration uses the prior snapshot.

The Mac listener executes a bounded queue in received order, rechecks permissions
before every action, rejects overflow with 429, and clears pending work on stop.
It permits at most 20 starts per 30 seconds. It cannot make CoreBAR wait for host
completion or undo a command that has already started.

CoreBAR broadcasts host actions. A test with UltraWorkspace connected produced
`AABCBC`; with UltraWorkspace quit the same test produced exactly `ABC`. The
production listener now checks for a local UltraWorkspace connection to port 7431
before startup and execution, and stops if one appears. This cannot detect clients
on other computers. [Hardware evidence](evidence/m9-host-sequences-hardware.json).

## Audio-player transitions and app capability discovery, 2026-11-09

`SceneEngineInitializationTask` registers `AudioPlayerMatcher`.
`GetDependsDeviceMessage` groups AUDIO_PLAYER by its exact device type;
`AudioPlayerPropertySchema` supplies `playState` with string `true`/`false` values.
The matcher checks the changed property and compares `MusicAttr.playState()` with
those parsed booleans. Ultra Craft now reads that category alongside SWITCH and
supports paused-to-playing and playing-to-paused transitions. Catalogs reject
duplicate device identities across categories and unexpected state choices.
Changing device in the editor resets its transition values. Expiry, deployment
revalidation and provider-removal guards apply to both families.

Live metadata advertised no AUDIO_PLAYER devices. Fixture, HTTP and DOM coverage
is not a physical playback-transition check. See [catalog evidence](evidence/m9-audio-trigger-catalog.json).
No playback or integration device operation was sent.

LIGHT remains excluded: dependency discovery combines four light subtypes, but
the registered matcher identifies only `LIGHT` and accepts `SwitchAttr`. The
recovered code does not establish brightness/color transition support or matching
for all advertised subtypes. A visible selector alone is not a working contract.

App capability handlers were traced independently: 30750 takes a package string
and requests CALL actions; 30751 takes `{packageName,actionId}` and returns parameter
descriptions; 30752 takes `{packageName,actionId,describeId,searchText,cursor,limit,params}`
for dynamic options. `AppCapabilityAction` decodes component 1 as JSON containing
`packageName`, `actionId` and `params`. The live `sc.other` catalog contained only
ACTIVITY and SOUND_SCAPE, with no APP_CAPABILITY provider. Typed parameter editing, dependencies, bounded pagination and recovery guards
were subsequently implemented below. Provider execution remains unverified.
Do not synthesize capability IDs or call arbitrary installed packages as a probe.

## Typed app capability authoring (2026-11-10)

Ordinary JADX inspection of the retained LineOS 1.0.9 APK recovered the complete
parameter model and read handlers. The [source manifest](evidence/app-capability-contract.json)
records hashes and retained excerpts. This is static evidence, not provider execution.

- The `APP_CAPABILITY` node in `1205/sc.other` lists only connected plugin sessions
  advertising CALL. Packages must come from that selector. CALL is feature bit 1.
- `30750` returns ActionSummary records: `actionId`, `name`, `features`.
- `30751` returns the **parameters array**, not the enclosing DescribeResultPayload.
  Types are `text`, `textarea`, `number`, `boolean`, `select`, `multi_select`.
  Each parameter can declare `required`, `maxLength` and `dependsOn`.
  Live UltraRadio metadata uses uppercase `SELECT` and `REMOTE`; known enum
  values are case-normalized before validation.
- Select options use `options.provider` (`static` or `remote`). Static choices are
  `options.items`, with string `value` and `label`. Remote options use 30752 and
  return `success`, `items`, `hasMore`, and `nextCursor`.
- Execution is `id:capability`, `type:APP_CAPABILITY`, with component `1` containing
  a JSON string `{packageName,actionId,params}`. The firmware calls the provider
  through PluginServerManager. A completion callback does not establish a useful
  external effect; this executor does not examine the provider's success flag.

Automation now discovers these descriptions through Refresh app actions. It
supports typed authoring, dependent remote-choice refresh, bounded pagination,
expiry, and fresh deployment validation. Changing a dependency clears its
transitive dependents. Review and local edits do not query or execute providers.
Searchable remote lists stop after 20 pages (100 choices each), mark the result
as partial and offer provider-side search. Nonsearchable incomplete lists still
fail explicitly. Selected values must appear in a fresh provider response; partial
results never authorize unseen values. Unknown parameter types,
dependency cycles, ambiguous identifiers and schema changes fail closed.

The workspace never uses an arbitrary package/action input to discover a provider.
Every lookup is anchored to current advertised metadata. Provider references
block uninstall while a local or applied rule depends on them. Rollback replays
its saved complete snapshot without rediscovery. New rules remain disabled by
default. Module gestures and Multi-Action cards use the same typed editor and
fresh catalog checks. Imported capability actions remain protected until their
provider metadata is available. Profile deployment validates nested scene and
module capability actions before its first write.

Tests cover typed values, metadata sanitization, dependency invalidation,
pagination, malformed responses, catalog expiry/restart, missing providers before
write, uninstall references, deployment, snapshot restoration and shared sequence
editing. No provider was invoked by this implementation work. Hardware execution
and desktop reopening of the new editor record require separate acceptance.


## App-capability search, 2026-11-11

`options.searchable` comes from the recovered parameter model. Search sends the
existing 30752 `searchText`, `cursor`, `limit` and complete typed `params`; it never
executes a capability. Each query is at most 200 characters. Reads allow 20 pages
of 100 items per query and 200 requests per resolution, reject repeated cursors,
and retain at most 100 contexts / 20,000 choices per parameter.

Search works in automation, Multi-Action cards and module gesture sequences.
Multi-select fields retain the queries that found selected values while searching
for another choice. Dependency changes clear dependent selections and query hints.
Choices from another dependency context cannot validate a selection.

Query hints remain in the editor and five-minute catalog cache, outside saved
native payloads. Deployment rediscovers current provider/schema metadata, repeats
the relevant queries and checks each selected ID against those fresh responses.
Disappearing choices prevent the first write. After cache expiry or server restart,
the selected ID is tried as a search term for searchable fields; a provider that
indexes labels only needs a fresh explicit label search before deployment. No
cached option or caller-provided label is accepted as evidence of current availability.

The tests cover search-only providers, catalogs beyond 2,000 entries, multiple
selected queries, stale/deleted choices, changed dependencies, malformed queries,
request bounds, locked controls and automation deployment without query metadata.
This search extension made no hardware writes. Radio's earlier Play/Pause runtime
acceptance remains separate from provider-search acceptance. [Evidence](evidence/app-capability-search.json).

## Integration switch hardware acceptance, 2026-11-11

The owner authorized any light. Study Room Table Light supplied an online SWITCH interface with a readable off baseline; bedroom lamps exposed LIGHT subtypes outside the verified matcher. A real ADB tap on the CoreBAR integration tile changed the provider state to on. The enabled off-to-on rule selected a Clock-only profile, delayed five seconds and returned to the original four widgets. Early and late screenshots verified both screens. With the rule disabled, then removed, repeated off-to-on transitions left the switch profile visible. Each check restored the light to off. The empty rule list and original project/modules were restored, and both workspaces are ready with no edits. This establishes representative SWITCH acceptance, not all light or audio matchers. [Evidence](evidence/m9-integration-switch-hardware.json).
