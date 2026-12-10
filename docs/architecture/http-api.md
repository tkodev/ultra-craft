# HTTP API

Domain handlers live in [index.mjs](../../apps/server/src/index.mjs). The server
wraps them with owner authentication, workspace policy, and hardware-operation
leases. The browser uses the same-origin Next.js proxy. Both local web and Docker
require sign-in and enforce Host, Origin, and Fetch Metadata checks. See
[deployment boundaries](monorepo.md#deployment-modes).

This is a domain-route reference, not an exhaustive schema. Current request/response
contracts live in `packages/api`; auth, runtime and preference routes are composed
in `apps/server/src/http.ts`.

| Method | Path | Purpose / input |
| --- | --- | --- |
| GET | /api/metrics | Normalized `{sources}`; may trigger Beszel poll |
| GET | /api/connections | Public settings and hasCredential flags |
| POST | /api/connections/truenas | url/name/sensor/key update |
| POST | /api/connections/beszel | url/name/sensor/systemId/token update |
| POST | /api/connections/beszel/login | url/name/identity/password; saves returned token |
| GET | /api/connections/beszel/systems | Accessible `{systems: [{id,name}]}` |
| GET | /api/device/status | Saved pairing, active address, and last connection-check result; no network probe |
| POST | /api/device/address | `{host}` IPv4 address; saves locally without discarding pairing |
| POST | /api/device/check | Discover, check device identity, authenticate saved token, then close |
| POST | /api/device/discover | Directed request to the saved address, or initial COREBAR_HOST |
| POST | /api/device/pair | Physical-confirmation flow; public result only |
| GET | /api/device/catalog?parent=... | Authenticated sanitized `{items}`; omit parent for root |
| GET | /api/native-project | Native working-copy summary or configured:false |
| GET | /api/native-project/export | Legacy cleaned export alias |
| GET | /api/workspace | Local and last-applied summaries, revision, baseline hash, dirty/recovery state |
| GET | /api/workspace/apps | Fresh installed apps, placement/configuration flags and version/system metadata; no session tokens |
| GET | /api/workspace/export | Cleaned native project download |
| POST | /api/workspace/confirm-baseline | `{baselineHash,authorityConfirmed:true}` |
| POST | /api/workspace/create | `{revision,name}` |
| POST | /api/workspace/rename | `{revision,id,name}` |
| POST | /api/workspace/delete-profile | `{revision,id}`; blocks default, last and referenced profiles |
| POST | /api/workspace/add-native | `{revision,profileId,type,params,name?}`; supported catalog type and five-slot check |
| POST | /api/workspace/configure-native | `{revision,id,params,name?}`; preserves native identities and unknown fields |
| POST | /api/workspace/open-app | `{application}`; fresh token/port lookup and bounded HTTP check, opens app Web UI through Mac default handler |
| POST | /api/workspace/rename-module | `{revision,moduleId,name}`; local configuration label |
| POST | /api/workspace/default | `{revision,id}`; change the default locally |
| POST | /api/workspace/select-profile | `{revision,id,confirm:true}`; switch an applied profile now without changing the default |
| POST | /api/workspace/confirm-module-reload | `{revision,confirm:true}`; acknowledge the app-to-Home reload after a clean deployment |
| POST | /api/workspace/plugin-shortcut | `{revision,id,keys,buttonId?}`; local USB shortcut edit, optional group child ID |
| POST | /api/workspace/add-plugin-group | `{revision,profileId,identifier,name?}`; one-slot group from a fully supported USB pack |
| POST | /api/workspace/refresh-scene-actions | `{revision}`; load eligible CoreBAR app actions for Multi-Action cards; five-minute session cache |
| POST | /api/workspace/add-scene-card | `{revision,profileId,name,actions,iconScale?}`; local Multi-Action tile |
| POST | /api/workspace/configure-scene-card | `{revision,id,name?,actions?,iconScale?}`; action edits retain `sourceIndex`, new actions use null |
| POST | /api/workspace/refresh-integrations | `{revision}`; read the paired device's entity catalog and optional online/temperature/humidity snapshot, cached for five minutes |
| POST | /api/workspace/add-integration-widget | `{revision,profileId,entityId}`; choose a current catalog entity; deployment rechecks availability |
| POST | /api/workspace/sense-profile | `{revision,moduleId,profileId,event,operation,targetProfileId?}`; five tap patterns |
| POST | /api/workspace/refresh-knob-targets | `{revision}`; read compatible integration rotation targets; five-minute cache |
| POST | /api/workspace/knob-binding | `{revision,moduleId,profileId,control,event,operation,target?,targetProfileId?}`; bounded Knob Key controls |
| POST | /api/workspace/reorder | `{revision,profileId,ids}` |
| POST | /api/workspace/widget-name | `{revision,id,name}`; app labels are not editable |
| POST | /api/workspace/add-app | `{revision,profileId,application}` |
| POST | /api/workspace/remove-widget | `{revision,profileId,id}`; removes placement, preserves module configuration |
| POST | /api/workspace/reset | `{revision}`; reset local copy to imported baseline, no device write |
| POST | /api/workspace/deploy | `{revision,authorityConfirmed:true,profileId?}`; reviewed full profile update and selected-profile activation |
| POST | /api/workspace/restore | `{revision,authorityConfirmed:true}`; reapply last successful snapshot |

Legacy native mutation routes return 405. Operations serialize; stale revisions and changed source files block writes. Deployment failure attempts rollback. Inspect `phase`, `dirty`, `lastResult`, `lastFailure`, and `moduleReloadRequired` even after HTTP 200: a recovered failed deployment retains local edits. Interrupted or failed recovery requires explicit restoration.

Connection request bodies are capped at 32,000 bytes; native edit bodies at 10,000. Errors return sanitized JSON. Exact validation and response shape remain in the owning modules and their tests. Bridge API requests must not include secrets in query strings. The vendor app configuration protocol itself requires a sessionToken query. The backend constructs a fresh checked URL; local mode uses the OS opener and hosted mode returns it to the authenticated browser. Do not log or persist these URLs.

The web routes belong to Next.js: `/` configures the selected profile/module,
`/profiles` manages native configurations, `/devices` manages connections and
hardware, `/marketplace` manages packages, `/automations` manages rules, and
`/settings` manages the application. Provider configuration lives at
`/providers/[provider]`. Older paths redirect where supported. The domain server
serves no HTML, JavaScript or CSS; private files and vendor binaries remain private.

There is no firmware-update API. Hosted access uses the authenticated Docker
composition rather than exposing the local hardware service directly.

Device address bodies are capped at 1,000 bytes. Address/check mutations reject foreign origins. Address changes wait until pairing, checking, and catalog work finish. Concurrent checks share one probe.

`paired` means credentials exist, not that the device is online. `state` reports unconfigured, unchecked, discovered, unpaired, authenticated, unreachable, identity-changed, connection-failed, or authentication-failed. `checkedAt` and `version` describe the last observation. Checks close their TLS session; authenticated observations expire after 30 seconds. No persistent connection is claimed.

## Apps and plugins

The Next.js marketplace uses these store routes. Store writes have the same origin/body limits as native edits.

| Method | Path | Input / result |
| --- | --- | --- |
| GET | /api/store/catalog?kind=app\|plugin&page=1 | Live paginated public catalog |
| GET | /api/store/status | Persisted install job, runtime state, downloaded packages, native plugin templates |
| POST | /api/store/download | `{kind,id,sha256}` from reviewed catalog; local verified download |
| POST | /api/store/install | `{id,sha256,confirm:true}`; starts a reviewed vendor app install/update, returns active job |
| POST | /api/store/uninstall | `{id,confirm:true}`; explicit non-system/non-screensaver metadata and resolved dependencies required |
| POST | /api/store/inspect | Read the prior job's current installed status/version |
| POST | /api/store/register | `{id,sha256,revision}`; register a verified pack with supported buttons locally; ID and version must match the reviewed catalog; `{replace:true,confirm:true}` updates to a newer template version without changing placements |
| POST | /api/workspace/remove-plugin | `{revision,identifier,confirm:true}`; removes an unreferenced local template |
| POST | /api/workspace/plugin-scale | `{revision,id,scale}`; Supported plugin icon percentage, integer 25–100 |
| POST | /api/workspace/add-plugin | `{revision,profileId,identifier,buttonId}`; local placement only |
| POST | /api/store/enable | `{enabled:true,confirm:true,textEntry?:boolean}` enables applied Mac website actions and separately opted-in text entry; false stops |
| POST | /api/store/enable-metrics | `{enabled:true,confirm:true}` shares aggregate Mac metrics for applied native metrics widgets; `{enabled:false}` stops; restart requires fresh opt-in |

Poll or refresh status for completion. HTTP success starting a job is not installation success. `uncertain` requires status inspection before an explicit retry. The private download index survives restart. Cached bytes are reverified before reuse; public status omits file paths and includes per-pack support counts. Runtime actions require an applied placement and explicit enablement. They remain stopped after restart.


## CoreBAR and module settings

Configuration uses these routes for selected-module hardware controls; Settings uses them for maintenance and shared Weather settings. Same-origin checks and the 10,000-byte body limit apply. Sanitized results omit hardware serials.

| Method | Path | Input / result |
| --- | --- | --- |
| GET | /api/settings | Project review, module online state, screensaver availability, sensitivity and recovery records |
| GET | /api/workspace/modules | Module inventory and supported native bindings |
| POST | /api/workspace/dot-profile | `{revision,moduleId,profileId,targetProfileId,button?,event?}`; `operation` is set/create/clear/enable/disable; target required for set/create; defaults button1/click/set |
| POST | /api/settings/sensitivity | `{moduleId,value,expectedRevision,confirm:true}`; immediate hardware write |
| POST | /api/settings/restore-sensitivity | `{backupId,confirm:true}` |
| POST | /api/settings/screensaver | `{revision,featureEnabled,lockTime,confirm:true}` |
| POST | /api/settings/restore-screensaver | `{revision,confirm:true}` |

Check returned state, not HTTP status alone: a sensitivity result can be `applied`, `rolled-back`, or `uncertain`. Refresh after failure and use recovery before another edit. Screensaver success verifies stored settings only; physical behavior requires an actual profile change. Missing screensaver baseline disables writes. Project exports do not include live sensitivity or screensaver recovery records.

Marketplace catalog reads accept `kind=app|plugin`, `page`, and an optional `keyword` of at most 100 characters. Keywords are passed to the vendor catalog with JSON/URL encoding. Browsing and searching never install packages or deploy profiles.


## Configuration selection

- `GET /api/configuration`: selected label, retained configuration IDs, selection/workspace revisions and pending-edit state; no paths, hardware serials or credentials.
- `POST /api/configuration/preview`: raw SQLite file bytes, maximum 20 MB. Returns a short-lived token, profile/widget counts, module/attachment counts and saved-pairing association (`matched`, `different`, `unpaired`). No device requests.
- `POST /api/configuration/activate`: `{token,name,revision,workspaceRevision,confirm:true}` to select a reviewed upload, or `{id,revision,workspaceRevision,confirm:true}` to return to a retained configuration. JSON is limited to 10,000 bytes. Stale reviews, active installations/listeners and unresolved profile/automation recovery or verification block selection.
- `GET /api/workspace/export`: exports the selected working configuration with known host tokens removed.

Configuration, workspace, automation, settings and store requests share an operation guard so a selection cannot split an in-flight operation across contexts. Concurrent requests receive 409 and may be retried after completion. Static assets and connection endpoints do not hold this guard. Device writes retain their own identity checks and confirmations. Selection metadata is atomically replaced only after candidate validation and checkpointing of previous edits.


## Automation

`/automation` is separate from Profiles. `GET /api/automation` reads local rules, last-applied rules, revisions and recovery state without contacting the device. POST bodies are limited to 32,000 bytes and require the current automation `revision`:

- `/api/automation/add`: `{name,trigger,actions}` or `{name,triggers,actions}`. One to twenty distinct triggers use OR semantics. New rules default to disabled. Legacy `fromProfileId`/`toProfileId` remain supported.
- `/update`: `{id,triggers,actions}`; retained triggers carry their original `sourceIndex`, new triggers use null. `/rename`, `/toggle`, `/reorder`, `/remove` take `{id,name}`, `{id,enabled}`, `{ids}` and `{id}` respectively.
- `/confirm-baseline`: `{confirm:true,completeBaselineConfirmed:true}` confirms the imported full rule list, including rules created outside Ultra Craft.
- `/deploy` and `/restore`: `{confirm:true,authorityConfirmed:true,confirmEmpty?}`. Empty replacements require `confirmEmpty:true`. Deployment requires current applied profiles.
- `/verify`: `{confirm:true}` after checking actual rule behavior on CoreBAR.

Action 30500 replaces the entire automation list. ACK means `awaiting-verification`, never proof of execution. A failed write attempts rollback and still requires physical restore verification; interruption requires recovery. Local edits survive restore. Pending automation verification blocks profile deployment and configuration switching. Unknown rules remain opaque; malformed baselines need repair or reimport before this service can deploy.

Sensor automation add/update also accepts `trigger:{type:'DEVICE_STATE',moduleId,property,from,to}`. `GET /api/automation` supplies a sanitized `triggerCatalog` for owned Sense Cubes: occupancy, light and temperature categories. IDs are native module row IDs, not hardware serials. Unknown properties, enum values and identical transitions are rejected.


App-state triggers use `{type:'APP_STATE',package,in:'true'|'false'}` after explicit `/api/automation/refresh-apps` with the current revision. `/refresh-actions` separately reads eligible app-launch choices. Both caches expire after five minutes and clear on restart or failed refresh.

Supported automation actions are `DELAY` (`seconds`), `CHANGE_PROFILE` (`profileId`), `BRIGHT`/`VOLUME` (`percent`), `SOUND_SCAPE` (`soundId`) and `ACTIVITY` (`package`). Sound and app launch choices are checked again before deployment. Multi-Action cards share all six types, with a separate explicit app-choice refresh and fresh deployment eligibility check. Sound is play-only. Removing a rule or tile cannot undo volume/brightness changes or cancel an already-running sequence.

### Profile appearance and module sequences

`POST /api/workspace/profile-presentation` accepts the reviewed revision, profile `id`, optional boolean `showName`, a PNG encoded as `iconPng` (up to 512 KiB decoded), or `clearIcon:true`. Changes stay local. PNGs use the desktop `profile_icon` attachment and content-addressed incremental uploads. Clearing retains the attachment for recovery.

`POST /api/workspace/module-actions` accepts revision, `moduleId`, `profileId`, gesture `event`, Dot Key `button`, and `operation:save|enable|disable|clear`. Save takes 1–20 shared actions, original `sourceIndex` values when editing (null for new actions), and optional `promptText`/`promptEnabled`. Unknown or inconsistent imported scenes are preserved. App actions use the existing eligible-app refresh and deployment preflight. Module changes retain offline and reload checks.

`GET /api/marketplace/media?kind=app|plugin&id=…&sha256=…&index=0..6` serves a validated PNG from the current vendor catalog. Index 0 is the package icon; later indexes are previews. Arbitrary URLs are rejected. This read is independent of configuration writes. Catalog responses provide only local image links, bounded author/release-note text and the vendor official marker.

`POST /api/workspace/module-actions` also supports Knob Key button click/doubleClick/longPress, with `event` and no `button` field. Rotations retain their separate bounded target editor.

### Mac action tiles

- `POST /api/workspace/add-host-widget`: `{revision,profileId,name,iconScale?,payload}`.
- `POST /api/workspace/configure-host-widget`: `{revision,id,name?,iconScale?,payload?}`.
- Workspace reviews include `hostWidgets` and `appliedHostWidgets` for local/applied comparisons.
- `POST /api/store/enable` accepts separate boolean `textEntry`, `localFiles` and `commands` options, all false by default, with `enabled:true,confirm:true`.
- `GET /api/store/status` includes normalized applied `hostActions` for review. Runtime state is session-only; restart and stop clear permissions.

Payloads use the desktop `{action,params}` contract. File/app paths must be
absolute Mac paths; startApp requires a `.app` path and launchMode 0 or 2.
Commands are 1–4096 characters without control characters. See the native
widget contracts for execution limits and acceptance evidence. Saving a tile
never executes its action. Exact applied payload matching occurs on each event.

### Integration automation triggers

`POST /api/automation/refresh-devices` with `{revision}` reads advertised switch and audio-player
trigger devices and their properties. It changes no device state. The returned
`triggerCatalog.devices` expires after five minutes; `devicesLoaded` reports
freshness. Add/update uses a trigger
`{type:"INTEGRATION_STATE",deviceId,from,to}`. Switch values are `off`/`on`;
audio-player values are string `false`/`true` (paused/playing). The backend derives
property `switch` or `playState` from the selected live device, serializes native
DEVICE_STATE, rechecks
selected devices before deployment and protects provider-app removal.

### Normal CoreBAR restart

`POST /api/settings/restart` accepts `{revision,confirm:true}`. It requires an
idle, confirmed, clean configuration and sends authenticated action 20100 once.
The result is `acknowledged` or `uncertain`, with a persisted one-minute cooldown.
`GET /api/settings` includes `maintenance` status. No automatic retry, reset or
firmware-update endpoint is provided. Reconnection must be checked afterward.

### Mac actions in rules and sequences

Existing scene-card, module-actions and automation add/update endpoints accept
`{type:"PC_CONTROL",payload:{action,params}}`. The payload uses the same strict
contract as Mac action tiles. No runtime starts during authoring or deployment.
`GET /api/store/status` reviews all eligible applied profile actions and enabled
sent rules, including a candidate awaiting behavior verification. Disabled/local
rules and uncertain writes do not authorize host execution. Runtime startup and
each event check for a competing local UltraWorkspace listener.

### Standalone USB shortcuts

`POST /api/workspace/add-shortcut-widget` accepts
`{revision,profileId,name,keys,iconScale?}`. It adds one local PC_CONTROL tile with
output 5. Existing `plugin-shortcut`, `plugin-scale` and `widget-name` routes also
edit recognized standalone shortcuts. Keys come from `pluginShortcuts.catalog`;
no download or host runtime is required. Apply remains a separate operation.

The existing `add-native`/`configure-native` routes also support `PC_BOOT` with
`params:{uid:<module row id as string>}`. Only project modules with product ID
268435461 appear as choices. This places the native detail-screen launcher;
it does not send a PC power command.

### Knob Mac volume

`POST /api/store/enable` accepts `volume:true` as a separate permission, alongside
`enabled:true,confirm:true`. Startup requires an applied Knob rotation targeting
`pc:volume` / `PC_VOLUME`. `GET /api/store/status` returns `macVolumeAvailable` and
`runtime.volumeEnabled`. The listener handles authenticated GET_VOLUME/SET_VOLUME
pushes and rechecks that permission before each request. Nothing starts on deploy.

### Wired module discovery

`POST /api/workspace/prepare-module` accepts `{revision,operation:"discover-wired"}` for a five-second CAN scan, or `{revision,operation:"stop-discovery"}` to stop discovery explicitly. Both require the selected project identity and clear recovery state. Results include `complete`, `stopped`, `conflicting`, `rejected` and sanitized `modules`. An incomplete scan must not be treated as an authoritative inventory. Discovery does not add, pair or configure modules.

### Beszel native metric runtime

`POST /api/store/enable-metrics` accepts `{enabled:true,confirm:true,source:"beszel",systemId}`. It serves one selected Beszel system to all applied CPU/MEMORY/STORAGE tiles. NETWORK is excluded. Optional `temperature:true` starts the privately configured Home Assistant temperature publisher for the same system. Status reports `temperatureAvailable` and sanitized `temperature` state. Stopping stops both publishers. The default source remains `mac`; stop the runtime before changing sources. Credentials stay in the connection store. Runtime selection is session-only and sharing remains off after restart. Stale/missing readings receive an unavailable response, never a fabricated zero; stock cards may retain their last displayed sample.


Wired discovery also retains a private, revision-bound five-minute cache. The same
`prepare-module` endpoint accepts `{revision,operation:"add-discovered-wired",
identities:[<scan identity>],confirmLocal:true}` for new wired Dot Key, Knob Key, Vivo Cube, Sense Cube and PC Boot records. It
preserves old modules and saves only locally. `gatewayLocal.pending` blocks normal
profile deployment until gateway application is resolved. Serial numbers and
network credentials are never accepted from the browser or returned in review.
Vivo review exposes only the automatic/custom mode and a custom network name.
New CAN serials use the uppercase form required by firmware join comparisons.


### Module lifecycle

`POST /api/workspace/reorder-modules` takes `{revision,ids}` with every module ID
exactly once. `remove-module` takes `{revision,moduleId,confirm:true}`. These edit
the local project, preserve stable IDs, and check current/applied dependencies.
`moduleRemoval` contains eligibility and reasons. CoreBAR is not a removable module.

`prepare-module` supports `apply-gateway` with
`{revision,confirm:true,authorityConfirmed:true}`. It replaces the complete wired
inventory using a sealed snapshot. `recheck-gateway`, `restore-gateway` and
`verify-gateway` require `{revision,confirm:true,verificationId}`; verification also
requires `modulesVerified:true`. The response exposes `gatewayDeployment` and
`gatewayLocal`. Recheck reads status without resending the write. Physical
confirmation is required after apply or restore. The journal survives restart;
profile writes remain blocked until it is resolved. This does not enable mesh
pairing or custom Wi-Fi editing.

### Vivo display deployment

`POST /api/workspace/prepare-module` supports `apply-vivo` with
`{revision,moduleId,confirm:true}`, `restore-vivo` with `{revision,confirm:true}`,
`verify-vivo` with `{revision,confirm:true,displayVerified:true}`, and
`recheck-vivo` with `{revision,confirm:true}`. Recheck is read-only and available
only when the journal proves upload was attempted after gateway acknowledgement
and reconnect. Exact cache equality permits a separate display confirmation; it
does not prove installation or trigger another upload.
Apply allows only one existing module's resource edits. It checks the previous
archive cache, saves immutable snapshots, writes the matching gateway definition,
waits for module reconnection and uploads the archive. Cache equality is not
installed-display verification. The workspace remains blocked until explicit
visual verification or restoration. Interrupted and uncertain writes persist and
are never retried automatically. Initial factory resources without a recoverable
archive do not meet the Apply precondition.
