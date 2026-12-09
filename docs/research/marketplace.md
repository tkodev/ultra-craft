# Marketplace and network observations

Latest custom-card investigation (2026-12-07): downloaded UltraPulse 1.0.346 and
UltraRadio 1.7.1 with verified hashes. UltraPulse publishes A2UI layouts and live
data, but the installed LineOS 1.0.9 lacks that protocol. See
[custom-card findings](android-launcher-replacement.md#marketplace-custom-cards-2026-12-07)
before treating the historical inventories below as current capabilities.

Follow-up 2026-12-09: official LineOS 1.0.10 includes the native card renderer.
Our original Beszel layout passed local Android rendering and data-update checks;
CoreBAR is not updated. See [native prototype](../../tools/beszel-provider/README.md#native-a2ui-prototype-2026-12-09).

Observed in native UltraWorkSpace v1.0.1.0 on 2026-11-05. The store separates Installed/Cloud and APP/Plugin. Do not use Plugin as a synonym for every installable integration.

## Initial plugin inventory (2026-11-05)

| Cloud pack | State | Observed action types |
| --- | --- | --- |
| ZOOM Hotkey Plugin v1.0.0 | Downloaded; retained in vendor/ | PC_CONTROL |
| OBS Hotkey Plugin v1.0.0 | Downloaded; retained in vendor/ | PC_CONTROL |
| AI Website | Listed; not downloaded | Unknown |
| Photoshop | Listed; not downloaded | Unknown |
| Windows | Listed; not downloaded | Unknown |
| Emoji | Listed; not downloaded | Unknown |
| Excel | Listed; not downloaded | Unknown |
| Word | Listed; not downloaded | Unknown |
| Website | Listed; not downloaded | Unknown |

The desktop Install action for the first two downloaded ZIPs and registered their templates in the open project. It did not install an Android APK. Both packs have config.json and PNG icons. Configuration has identifier/name/versionCode/versionName/author/button; buttons have id/icon/type/name/spanSize/param. Zoom buttons use `type: PC_CONTROL` and params such as output/keys. These two examples support the user's distinction between desktop action packs and standalone APPs; the remaining packs had not yet been inspected at that point.

The actual downloaded bytes were recovered read-only from native json_store plugin rows and file_store pack attachments. Only the public pack blobs/configs were retained, not the enclosing user project. Compare [original configs](../../vendor/sanytron/plugin-packs/) before inferring key meanings.

## Expanded pack support (2026-11-09)

Registration and placement now inspect each button's actions and PNG assets rather than using a pack allowlist. Retained vendor ZIPs cover Word (36/36 supported), Windows (25/25), AI Website (9/9), Excel (38/39), Photoshop (19/23) and Emoji (64/64). Excel has one malformed key value; Photoshop has four ambiguous entries with duplicated IDs. These buttons remain disabled with specific reasons. Registration verifies catalog identity/version and cached package hashes.

USB shortcuts use editable HID keys; macOS modifiers are selectable. A fully supported USB pack can become a one-slot group. The owner verified Zoom's group grid, but USB execution remains unverified because no data cable was connected. Emoji uses bounded Unicode text events through a separately enabled Mac helper; Accessibility preflight currently fails and insertion has not been tested. Pack support does not imply every shortcut is meaningful on macOS or in the focused app.

## APP inventory

Installed list observed: Calculator 1.0.2, Alarmclock 1.0.2, SpaceDodger 1.13, AuroraSniper 1.3, WhiteNoise 1.0.5, StellarRing 1.0.1, and HomeAssistant 1.0.4. HomeAssistant exposes a Web UI button.

Cloud list observed: Sonos 1.0.1, HomeAssistant 1.0.4, WhiteNoise 1.0.5, Calculator 1.0.2, Alarmclock 1.0.2, UltraBar Files 1.2 (code 2), UltraNotes 1.4.14 (code 19), UltraRadio 1.7.1 (code 33), UltraAgent 1.0 (code 18), and MAMate 1.0.2 (code 3). These APP APKs have not been collected. This is the initial inventory, not the current device state; later lifecycle acceptance is recorded below and in the active plan.

HomeAssistant is a useful APP example for package download and configuration. Entity registration and home-card data delivery belong to native integration parity in M8. A Web UI button proves an administration surface, not arbitrary page embedding in LineOS home.

## URL capture

Static marketplace lead: `https://gatewayssl.dev.aiks360.com/api/v1/base-service/pub/plugin/page`. A naive GET returned an error; method/body/authentication must be recovered rather than guessed.

Live passive capture observed a POST operation, the gateway origin, and this Zoom ZIP GET:

```text
https://sslcdn.lifex360.com/plugin/2026/08/8mcrt364xc84gxwdqxmj.zip
```

The captured POST operation and gateway URL are not sufficient to reconstruct a complete POST path or request body. HTTP/2 also limits a hook that recognizes only HTTP/1 request lines. The stored Zoom bytes came from the resulting native project attachment.

The trace hooks QNetworkAccessManager.createRequest, QUrl.toEncoded, and libssl.3.dylib SSL_write/SSL_write_ex. It emits method/URL metadata only, redacts non-paging query values and obvious secret paths, and does not dump headers or bodies. This redaction is best effort; review traces before adding them to Git. The ARM64 Qt QByteArray/x8 layout is version/architecture-specific.

REA instrumentation duration is capped at 60,000 ms. The 90,000 ms attempt failed validation. Resolve the current PID and exports before any new attachment; do not reuse historical PID 34439. A completed bounded capture detaches. No proxy interception certificate was installed.

## M3 recovered contracts (2026-11-07)

The earlier naive-GET result was incomplete. Desktop ARM64 assembly establishes two distinct public catalogs, both verified live:

- Plugins: GET `/api/v1/base-service/pub/plugin/page?pi=1&ps=20&keyword=`.
- APPs: POST `/api/v1/base-service/pub/apps/100/fetchListV2`, JSON `{"pi":1,"ps":20,"keyword":""}`.

Both use `https://gatewayssl.dev.aiks360.com`, return `state:200` and `data.records/total`. Plugin records identify `identifier`, `file`, `sha256`, `versionCode`, `versionName`; APP records use `application`, `fileUrl`, and the same version/hash fields. Static addresses: plugin request 0x100094ba0–0x100094ec8; APP request 0x100090724–0x100090bb0. Captured URLs alone had not established these bodies.

Downloads accept reviewed catalog entries only, restrict vendor CDN hosts, reject redirects, bound responses, verify SHA-256, and publish cached files atomically. A private download index survives restart; cached bytes are rechecked before the library loads and before installation or registration. Invalid or missing cache entries are excluded. Paths and vendor download URLs are not returned to the browser. Catalog/download failure leaves no successful package result. Public metadata remains separate from private projects and credentials.

### APP lifecycle

Action 30600 with `{type:1,appType:100,packageName}` requests installation. Type 0 queries status/version; type 2 uninstalls. Ultra Craft exposes removal only for non-system, non-screensaver apps after dependency and baseline checks. The device fetches latest metadata at `/pub/apps/100/<package>/fetchLastVerV2` and downloads independently. Local APK verification does not attest the bytes installed on CoreBAR, and the protocol cannot pin the requested version.

Action 30601 delivers `data:{type,packageName,result}` using the install request ID. STATUS values include DOWNLOADING, INSTALLING, INSTALLED, FAIL; DOWNLOAD/INSTALL carry percent. Events can arrive before the immediate ACK. Route them before matching request replies. Require terminal INSTALLED and an exact version match over a fresh authenticated session. Lost events, disconnects, timeouts, and mismatched versions remain uncertain, not successful. No automatic retry or uninstall occurs. Durable job state marks interrupted work uncertain after restart, and the user must check status before retrying.

Calculator 1.0.2 was the first lifecycle proof. General vendor install/update and guarded removal are now implemented. Configurable apps use fresh action-1000 host/port/token metadata, a bounded HTTP availability check and the Mac default browser handler. HomeAssistant advertises configuration access without a launcher. Its HTTP stall was resolved by one owner-approved normal API restart; the owner then verified its configuration form and an online sensor pair. Existing credentials were preserved.

Sources: LineOS AppManagerMessage, AppManager, RxOkHttpAppDownloader, BusinessMessageProcessor, and FetchVersion in the selected decompilation. Desktop CoreBarApi install construction starts at 0x10008ace0; appType 100 at 0x10008fd78.

### Website plugin

The hash-verified Website pack identifier is `jY9xS9aV4tK8fM9jT8zG0oA5wY7zC1lB`. Each supported button has `type:PC_CONTROL`, `param.output:10`, and `param.payload:{action:openBrowser,params:{url}}`. HTTPS destinations and validated local PNG assets are supported. Zoom/OBS USB hotkeys and grouped buttons are supported separately, with local shortcut editing for macOS modifiers.

Registration retains the complete original ZIP in `file_store` as `pack` and config in a native plugin row. Placement uses `columns.widgetType:pcCtrl`, `data.pluginUuid`, `data.typeId:openBrowser`, and a PC_CONTROL deployment record with separate placement ID, name/icon and original parameters. Existing records and bindings are preserved. Bounded ZIP parsing verifies paths, sizes and CRCs without filesystem extraction.

A tap emits unsolicited `{act:1000000,id,data:{type:PC_CONTROL,payload:{action:openBrowser,params:{url}}}}`. It may omit code. CoreBridge broadcasts to active host connections. Ultra Craft listens on a persistent authenticated connection after explicit enablement, checks the current applied URL allowlist for each event, deduplicates/rate-limits taps, and opens the URL using macOS `open` with an argument array. It accepts no shell command or keyboard action. Runtime enablement is not persisted; restart requires explicit enablement again. Stop closes the listener. Avoid a second desktop client handling the same button.

Sources: LineOS HomeDeviceHolderListener:120, GatewayHub:124, PushMessage:32; CoreBridge BusinessProcessor:173; native CBPluginWidgetItem around 0x1001546d8. Selected decompilations remain under `/tmp/ultra-craft-research/m3-plugin-decompiled`; original APKs and the reproducible DumpSelected helper are retained in the repo.

CoreBridge NettyServer configures ALL_IDLE at 60 seconds and HeartbeatHandler closes idle connections. The Website listener sends action 20 with null every 20 seconds; LineOS HeartbeatMessage acknowledges it without configuration changes. Failed heartbeats close the listener and expose a reconnect message.

M3 hardware acceptance: Calculator reinstalled and its exact version was verified after reconnect. The owner confirmed Calculator opens and the Google Website button invokes Choosy, their macOS default browser handler. Choosy shows its chooser rather than opening a browser directly. Keep the widget title Google. This is expected default-handler behavior, not a requirement for Chrome.

The vendor Chrome-like icon clipped at `iconScale:100`. LineOS PcControlHolder scales its bitmap using `iconScale / 100`; Ultra Craft now defaults Website placements to 60% and exposes a 25–100% icon-size control. The owner requested 60% after the 70% trial and confirmed that it looks right. This changes display size only, not the installed plugin archive or action URL.

### HomeAssistant WebUI comparison (2026-11-09)

UltraWorkspace’s Web UI button opened the same host, port and root path supplied by fresh action-1000 metadata to Ultra Craft. The owner confirmed that page kept loading or timed out. Ultra Craft’s authenticated root check and the app’s read-only `/status` endpoint also timed out. This establishes a shared access failure, not an incorrect Ultra Craft route or a known Home Assistant login state. A normal CoreBAR restart was requested as the next recovery check; no credentials, app installation or device reset were changed. Session tokens are excluded from the evidence. See [WebUI comparison](evidence/m7-homeassistant-webui.json).

The owner subsequently approved one authenticated `SYS_REBOOT` (20100) request. CoreBAR acknowledged, went offline, then reauthenticated on LineOS 1.0.9(9). Fresh HomeAssistant metadata led to HTTP 200 for both the configuration root and `/status`, with logged-in state true. Ultra Craft’s open-app route then returned `opened:true`. The owner confirmed the browser form loads. The first two sensor entities reported offline; a second temperature/humidity pair reported online and the owner confirmed both tiles show readings. The temporary profiles were removed and the original configuration restored. No reset, reinstall or credential change occurred.

## Package details and images, 2026-11-09

The current vendor list records supply app `changeLog` and `icon`, plus plugin `author`, `official`, `icon` and `preview`. Ultra Craft now displays these alongside names, versions and descriptions. Details are plain text. Previews load only when expanded; unavailable icons fall back to a monogram.

The same-origin image endpoint accepts only a kind, package ID, reviewed SHA-256 and image index. Its server-side catalog supplies the CDN URL. It accepts no arbitrary URL, rejects redirects, and validates PNG structure, checksums, dimensions and a 512 KiB bound. Concurrent requests share downloads; memory holds at most 32 images. Media reads do not acquire the configuration mutation lock.

Live checks validated all 15 app icons, 9 plugin icons and 9 plugin previews. Non-PNG or oversized future media uses the unavailable-image fallback. Catalog hashes attest package bytes, not vendor image content. See [evidence](evidence/m7-marketplace-details.json).
