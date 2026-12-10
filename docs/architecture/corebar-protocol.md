# CoreBAR protocol

Investigated against LineOS 1.0.9(9) and release CoreBridge 1.0.4.4. This is a recovered contract for these artifacts, not a version-independent SDK.

## Discovery: live verified

Send the exact UTF-8 text `discovery.ultrabar` to UDP port 5319 at the explicitly configured IPv4 address. The reply is JSON containing `serialNo`, `ver`, `ip`, `name`, and `tcpPort`. The observed announcement advertises TCP 7431. A separate static constant says 7438; it does not override the active announcement and verified transport.

The application sends directed requests only when requested. It validates reply shape and omits serial numbers from browser output. The discover response's `paired: false` is not an authoritative saved-session check; use `/api/device/status` for saved pairing state and `/api/device/check` for a fresh identity/authentication check.

## Native session: live verified

Connect with TLS 1.3 to TCP 7431. Frames are UTF-8 JSON separated by newline; maximum frame size is 1 MiB. Requests have `{id, act, data}`. Responses correlate by `id`; the implemented success code is 200. Split frames and multiple frames per read are handled. Install progress (30601) and host actions (1000000) have explicit listeners; other unmatched messages are ignored.

The bridge trusts the public certificate shipped with the release and checks its exact SHA-256 fingerprint:

```text
4A:A8:30:D5:FE:23:6A:41:E5:B8:50:2C:EC:D3:AA:5F:8D:A7:42:AC:75:7B:F6:E3:19:65:4F:31:D6:79:0B:93
```

`allowPartialTrustChain` is enabled; `rejectUnauthorized` remains true. The certificate is shared release identity, not unique device identity. Physical pairing and matching the saved serial to discovery remain part of authorization.

| Action | Data | Finding |
| --- | --- | --- |
| 20 | Heartbeat payload | Live code-200 acknowledgement observed |
| 100 | Token string | Saved-token authentication verified |
| 101 | `{id: clientId, name: clientName}` | Physical pairing verified |
| 1002 | Parent ID string or null | Live native catalog traversal verified |
| 1108 | Complete profile DTO array | Replaces the entire profile list; M1–M4 deployment and recovery verified |
| 30600 | App request with type/appType/packageName | Static marketplace app management; not an arbitrary APK URL installer |
| 30740 | Configuration type | Static BASE_SET/GATEWAY_CONFIG/APP_LIST paths; complete profile backup not established |

Pairing action 101 first reports `data.state=0`, then approval reports `data.state=1` with a token. The physical prompt expires in ten seconds. The bridge persists the token locally with mode 0600 and never returns it to the browser. The user completed this flow. A token imported from an old export had previously been rejected.

The root catalog includes `sys.widget.apps` and `sys.widget.iot`. Browser responses retain only ID, name, type, and leaf status. This proves catalog reading, not deployment or custom rendering.

## Upload and replacement paths

`BatchProfileMessage` calls `ProfileManager.batchSave`, whose implementation calls `appData.setProfiles(list)`. Action 1108 therefore cannot be used as an assumed single-profile patch. A complete backup, preserved full payload, and recovery procedure are prerequisites for its use.

`http://%1:8080/upload?serialNo=%2` leads to a module .tgz update path. `/upload/zip` extracts application files, can clear its destination, and reloads profiles. The module update path is not implemented. M2 recovered and verified POST `/upload/zip?isFull=false` with an empty multipart ZIP to reload homescreen profiles while preserving existing assets.

A separate CoreBridge WebSocket handshake includes clientId/serverTime/needAuth/RSA public key and a different authentication acknowledgement convention. Do not mix it with the verified native TLS action protocol.

## Profile deployment limits on LineOS 1.0.10

Static inspection of the LineOS 1.0.10 APK (build 10010500) found these contracts. A read-only check on 2026-12-10 returned four profile entries and an active-profile ID on two consecutive authenticated reads; no configuration was written. [DEX evidence](../research/evidence/lineos-1.0.10-profile-limits.json)

| Action | Contract |
| --- | --- |
| 1002 | Reads the available widget catalog by parent ID. |
| 1003 | Returns the current profile's `{id, name}`. The handler ignores request data. |
| 1103 | Selects an existing profile by ID. |
| 1108 | Converts a complete profile DTO array and replaces `AppData.profiles`. Profiles omitted from the array are removed. |
| 30710 | Lists profile IDs and names as `value` and `label`. |
| 30770 / 30771 | Read and write the allowed application properties `fahrenheit`, `dateFormat`, and `screensaver`. |

The inspected command registry contains no incremental profile save or delete and no read of full installed profile bodies. The inspected LineOS HTTP routes serve uploads and assets. This finding is limited to the inspected firmware registry and HTTP routes. [DEX evidence](../research/evidence/lineos-1.0.10-profile-limits.json)

CoreBAR receives a complete list even for a selected-profile save. **Sync from
device** refreshes names, IDs and the active profile when available. Full profile
bodies, including widgets, actions and module bindings, come from an
UltraWorkspace desktop `.umpf` export. Import a complete export to preserve
device-only profiles. **Sync to device** can remove them through an explicit
full-library review. Recovery uses locally retained profile bodies.
[Desktop deployment contract](desktop-deployment.md) · [Profile sync API](http-api.md#profile-sync).

## Evidence

See [retained REA records](../research/evidence/), especially lineos-announcer*, lineos-port-constants, lineos-batch*, lineos-profile-save-lambda, lineos-upload-config, and lineos-uploadzip-impl. Native TLS and pairing class dumps were ordinary JADX output. Automated session tests cover framing, request IDs, denial, timeout, certificate pinning, and private persistence; live checks separately established pairing/auth/catalog success.

## M1 read and recovery findings

Verified on 2026-11-06 against the paired LineOS 1.0.9(9) device:

- `30710` with `null` returns profile labels and IDs only. One profile was returned. This is a scene-dependency selector, not a full configuration read.
- `30730` with `[]` returns module serial/online/timestamp records. Two modules were online. It does not return their settings.
- `30740` with `{type: "APP_LIST", value: "ALL"}` returned seven installed apps. Its response can contain app configuration session tokens; the inspection command uses an explicit public-field allowlist.
- `30740` with `{type: "BASE_SET", value: null}` was rejected. Static code reads screensaver configuration only; this is not a general CoreBAR backup endpoint.

Fresh [static excerpts](../research/evidence/m1-profile-contract.json) establish:

1. The inspected message registry has no full-profile read handler. `ReadWriteManager` registers only BASE_SET, GATEWAY_CONFIG, and APP_LIST. This is a bounded finding, not proof that every transport lacks readback.
2. `1108` consumes a complete `ProfileDTO` array. Profile properties include id/name/icon/bgColor/iconScale, isDefault, showName, widget, and module. `toProfile` requires a nonempty profile ID and non-null widget list, then converts widget parameters and module configuration.
3. `batchSave` replaces `AppData.profiles`. `SharedPreferencesUtils` serializes application state using Android SharedPreferences `apply()` and returns true without a durable-storage result.
4. `BatchProfileMessage` replies success before calling module reload. A successful response therefore does not establish durable persistence, completed module updates, or correct rendering.
5. Module/widget conversion is not lossless replay: SenseCube configuration IDs are regenerated, and `Profile` initializes fields such as album/player outside the DTO. A saved desktop project is not a byte-for-byte backup of all runtime state.

**Deployment is bounded to the imported-project authority model.** The [desktop serializer and identifier mapping](desktop-deployment.md) matched actual desktop profile/gateway payloads in a loopback capture. An authorized hardware test then sent the single preserved profile with a temporary name, reconnected to confirm it, restored the baseline after 30 seconds, and reconnected to confirm the original name. Actions 1108 and 1103 succeeded. [Recovery evidence](../research/evidence/m1-hardware-recovery.json) separates protocol checks from owner observation of widget/module behavior.

The test did not restore gateway configuration, apps, assets, integrations, or automation. Full device readback and automatic external-change detection remain unavailable; the imported-project authority policy applies. Raw native SQLite widget rows are not deployment payloads.


## M4 settings contracts

- Module presence: 30730 with an array of serials. Missing or false online state blocks changed-module deployment. This is not configuration readback.
- Sense Cube: 30200 `{serialNo,deviceId:15,propertyId:1}` reads integer sensitivity 0–100. 30201 adds `value`. `QLinkProduct.writeDeviceProperty` incorrectly calls `onSuccess(propertyId,propertyId)`, so write responses contain deviceId 1/propertyId 1. Accept only this known alias or the exact address, then require exact-address readback after reconnect. No general response-address relaxation is allowed.
- Dot Key: product 268435457, keyCode 2, `singleClick.actions` CHANGE_PROFILE, values entry id `1`. Update both native editor data and deployConfig; preserve other actions. This is a profile deployment, not a direct module-property write.
- Screensaver: 30740/30741 `{type:'BASE_SET',value:...}`. Preserve the full object, including uri/packageName/ver and unknown fields. A null/unreadable baseline blocks writes because the setter cannot restore null. An actual ProfileChangeEvent reloads the controller; selecting the current profile or the asset reload does not. 30742 only previews media.
- Shipped screensaver timing clamps `(seconds / 60) * 20` to 20–100 seconds using integer division. Enum labels are not reliable elapsed-time labels; NEVER is also clamped to 100 seconds. This is static evidence, not a physical timing guarantee.

Hardware evidence: sensitivity 50 → 51 → 50 and camera-confirmed default-profile switching/restoration passed. The owner confirmed Dot Key physical activation and Whale appearing after the short idle delay. The owner also confirmed Closed restoration, with no Whale returning after idle. Separate module-property backups live outside the native project.


The device Display → Screensaver toggle can create `{featureEnabled:false,lockTime:"NEVER",ver:0}` without media. This is a valid restorable baseline; version zero is supported. Screensaver picker downloads automatically apply the downloaded package through PACKAGE_ADDED, even before a separate Apply press. The owner downloaded Whale, producing `packageName:com.whale.screensaver`, `uri:whale`, `ver:1` while retaining Closed. M4 then enabled TIME_30S, switched profiles to reload, and the owner confirmed Whale appeared. Restoration preserved the complete Whale configuration with featureEnabled false and lockTime NEVER. Exit Settings before testing: its picker temporarily suppresses screensavers.
