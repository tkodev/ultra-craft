# Android launcher replacement findings

Recorded 2026-12-06; marketplace findings added 2026-12-07; compatible release and native layout proof added 2026-12-09. This is a feasibility record, not a second roadmap.
[The plan](../plan.md) remains the source of delivery priorities.

## Owner intent

Separate hardware support from the homescreen. Use a replaceable Android launcher
for apps and standard Android widgets, with a small configuration app and a local
hardware service for CoreBAR and its modules. Keep both module sets: Dot Key and
Sense Cube, plus Knob Key and Vivo Cube. CoreBAR is the Android bar; Vivo Cube is
the separate display module.

Desired functions include module setup, event mappings, button/knob events mapped
to Android navigation or keyboard input, Vivo images/layers, and independent
Beszel widgets. Routine operation should not require Ultra Craft running on a Mac.

## What we established

- CoreBAR runs Android 10. A read-only device check on 2026-12-06 found `can0`,
  root ADB access, and the stock `com.ultrabar.launch` package running with system
  UID 1000. Root ADB does not grant an ordinary APK equivalent permissions or
  establish a persistent root service after reboot.
- Stock homescreen widgets select built-in launcher renderers through configuration
  records. Their configurations do not contain arbitrary executable widget code.
  This describes the installed LineOS 1.0.9. Newer marketplace apps expose a custom
  card contract absent from that launcher; see the version-specific findings below.
- Website buttons open URLs on the computer. An Android WebView app could display
  a page on CoreBAR, but embedding it in the stock homescreen is unverified.
- Home Assistant uses an installed Android integration app. The launcher binds to
  its explicit `com.ultrabar.homeassistant.common.service.IOTService`, receives
  entity state updates through IPC, and renders supported entity types itself.
  Its WebUI is configuration, not the tile display. Arbitrary layouts and sensor
  classes are not automatically supported.
- Wired modules use CAN with Sanytron's QLink protocol. We recovered gateway/frame
  handling, discovery and property access. Knob bindings select clockwise and
  counterclockwise targets and button gesture actions. These are module events,
  not demonstrated Android keyboard/mouse events. Exact rotation event payloads,
  counts/speed and a usable event subscription on the installed launcher remain
  unverified. UltraPulse's newer SDK supplies a subscription contract, described below.
- Vivo uses CAN for control and Wi-Fi for resource transfers. CoreBAR hosts an
  archive with layout and button images, then tells Vivo to download it. Vivo
  renders resources locally; this is not a continuous video stream. Layer/widget
  commands are known. Arbitrary content scrolling is unverified.
- Vivo has separate main and display controllers. We have not identified its exact
  OS; evidence points to embedded firmware rather than Android. Do not assume it
  can install APKs or run WebView.
- CoreBAR's hotspot was running outside a transfer when inspected, with one client.
  Its LAN interface was `192.168.1.173`; the hotspot interface was `192.168.43.34`.
  Earlier observations placed Vivo on that hotspot. This single check does not
  establish the hotspot's entire lifecycle or identify the connected client.
- Vivo's terminal image is owner-confirmed. Its 3,101-byte cached archive matches
  the retained project. The completing upload attempt and missing acknowledgement
  are unresolved; guarded physical Apply/Restore remains pending.

## Current Beszel implementation

Ultra Craft on the Mac fetches Beszel readings, renders SVG to PNG, uploads unique
image filenames and refreshes stock no-op `PC_CONTROL` tiles every 30 seconds.
Three tiles show Arcturus, Regulus and Sirius. Each shows CPU, memory, storage and
CPU package temperature. Storage prefers the `corehdd` ZFS pool when reported;
Arcturus retains its default disk reading. Matching native background and inset
spacing prevent visible image edges and clipping.

This is an image bridge, not an independent Android widget provider. Stopping
normally publishes PAUSED; an unexpected exit can leave the last timestamped
image visible. A local Android provider would remove the Mac dependency but still
require connectivity to the Beszel hub.

## Proposed architecture

Before replacing the launcher solely for custom widgets, investigate the newer
vendor card contract below. A compatible LineOS release could avoid that work.
The replacement architecture remains useful if that contract is unavailable or
too restrictive for the desired UI and module control.

1. **Hardware service:** own module discovery, QLink communication, event delivery,
   Vivo resources/layers and any required hotspot management. Expose a narrow local
   interface so the launcher and configuration UI do not depend on driver details.
2. **Configuration app:** module inventory, setup, input mappings, display settings,
   backups and recovery. Ultra Craft could remain an optional remote configuration UI.
3. **Replaceable launcher:** host installed apps and standard Android widgets.
   Test Android 10 compatibility, wide-screen sizing, touch, keyboard focus and
   widget refresh behaviour before choosing one.
4. **Widget providers:** independent apps fetch their own data, including Beszel.
   Android widgets use a provider/host contract; arbitrary app views or WebViews
   cannot simply be inserted into every launcher widget slot.

Android input has two candidate paths. Accessibility services can perform global
navigation, accessible actions and touch gestures; they are not universal key
injectors. A privileged bridge or supported virtual input device may provide
keyboard/mouse events. Device support, SELinux restrictions, permissions and
startup persistence must be tested. Avoid depending on ADB from the Mac at runtime.

## Feasibility boundaries and first proof

Replacing the visible Home screen and replacing the stock package are different
steps. The package also contains module and integration services. Keeping those
running under another launcher may enable incremental migration; disabling them
could remove CAN handling, hotspot/resource hosting or installed integrations.
Do not run two independent provisioning/control implementations against the same
modules without establishing ownership.

The first reversible proof should:

- Run a replacement Home screen while preserving the stock software as fallback.
- Receive a physical Knob event in our helper and map it to navigation.
- Run a Beszel widget directly on CoreBAR with the Mac disconnected.
- Reboot and verify service startup, permissions, networking and recovery.
- Determine which stock services remain necessary before replacing their functions.

The helper UI can be small; a dependable replacement hardware backend is a larger
project. Firmware updates, wireless provisioning/reversal, USB HID behaviour and
full vendor integration parity remain separate work. No replacement launcher,
privileged helper or firmware modification was installed for this investigation.

## Marketplace custom cards (2026-12-07)

Downloaded UltraPulse 1.0.346 and UltraRadio 1.7.1 from the actual marketplace and
verified their SHA-256 checksums. Inspection used local JADX; these are static
findings, not runtime acceptance or REA Evidence records. APKs and extracted code
remain under ignored `artifacts/widget-provider-20261207/`.

**UltraPulse supplies a custom card implementation.** Its foreground service
registers with `supportsA2UI=true` through the local plugin client on port 39001.
Its listener returns an `A2UIItem` with layout ID `ultrapulse-now-playing`, card ID
`spotify-now-playing` and default width 261. The layout composes Card, Row, Text,
Image and Button components using A2UI-style JSON, identifies protocol version
`v0.9.1`, and supplies data bindings and action callbacks. It sends subsequent
`A2UI_UPDATE_DATA_MODEL` messages rather than uploading an entire rendered tile
image. Its SDK also exposes card refresh, render and configuration-schema messages.
This is an app supplying a layout and live data to a host renderer, not evidence
that arbitrary Android Views or WebViews can be embedded in a homescreen slot.

The same app subscribes to `DOT_KEY` and `KNOB_KEY`. Its event handler recognizes
button `action`, `keyCode` and `repeatCount`, and knob `rotate` events with a signed
`value` (positive mapped to clockwise). The SDK carries module identity, app state
and timestamps and supports handled/ignored responses. Actual delivery, rotation
units and routing behaviour still require a compatible host and hardware testing.

**The installed launcher does not implement this contract.** A read-only ADB pull
found `com.ultrabar.launch` versionName 1.0.9, versionCode 9. Its APK is byte-for-byte
identical to the retained `LineOS.V1.0.9.9.apk`. Its plugin message enum and dispatch
contain the older actions/report/event protocol, with no A2UI or module-event
registration handlers; unknown wire message types return null. Its registration
model also lacks `supportsA2UI`. The marketplace app therefore demonstrates a newer
client contract, not compatibility with the currently installed launcher. The
minimum compatible vendor release and whether it is available remain unknown.

UltraRadio's inspected version exposes `radio.play` and `radio.pause` actions. Its
own Activity displays a WebView backed by local `terminal.html` assets. We found
no custom homescreen layout publication in its app-specific code. A standalone
WebView app is distinct from UltraPulse's A2UI card interface.

For Beszel, the promising next proof is an Android app that fetches hub readings
on CoreBAR and publishes three A2UI cards, each with CPU, memory, disk and
temperature. First identify and inspect a compatible vendor launcher release;
then verify rendering, refresh, taps and restart behaviour. This is not implemented
or proven yet. No APK installation, firmware update or device configuration change
was performed during this package investigation.

Package identities and exact source entry points are recorded in
[marketplace card evidence](evidence/marketplace-widget-contract.json).

## Compatible release and native layout proof (2026-12-09)

The vendor's December 8 release supplies LineOS 1.0.10 and CoreBridge 1.0.5 through
CoreBAR Settings → About. Inspection of the official 1.0.10 APK confirms A2UI
widget type 130, a native v0.9.1 renderer, and plugin card/event handlers. Its
checksum matches the release asset and its signing certificate matches installed
1.0.9. This resolves the earlier question about an available compatible release;
it does not establish the earliest supporting version or successful device migration.

Ultra Craft now generates an original three-host Beszel layout using that contract.
The actual vendor renderer executed it in an isolated Android emulator: initial
display, data-only updates and unavailable states passed, with all 33 text views
visible on one line. Fixtures contained synthetic readings and no credentials.
The existing image renderer and prototype share formatting and freshness checks.

This is a native layout proof, not a deployed Android provider. Beszel polling,
secure configuration, plugin registration, authoring/deployment and hardware
reconnect/reboot acceptance remain. No update or installation was made on CoreBAR.
The next direction is this native provider before a launcher replacement solely
for custom telemetry. See [prototype/update instructions](../../tools/beszel-provider/README.md#native-a2ui-prototype-2026-12-09)
and [release/validation evidence](evidence/lineos-a2ui-prototype.json).

## Docker Beszel bridge direction (2026-12-09)

Historical alternative, superseded by the on-device decision below.

The owner prefers configuring a widget URL in UltraWorkspace, backed by a Docker
container that bridges Beszel. Desired outcome: no running Mac and no additional
service installed on CoreBAR. Keep three host tiles, each showing CPU, memory,
disk or available `corehdd` pool usage, and temperature.

No generic URL-plus-refresh widget setting has been established in the inspected
LineOS/UltraWorkspace paths. A2UI layouts alone do not fetch data from an arbitrary
URL. UltraPulse supplies layouts, updates and actions through an Android plugin.
Its plugin client's local connection refers to CoreBAR, not the Mac.

An alternative may meet the deployment constraints: Docker fetches Beszel and
pushes native A2UI updates through CoreBAR's existing authenticated network API.
LineOS 1.0.10 contains `A2UIUpdateDataModelMessage`, accepting an instance ID,
layout ID and data model. This is static evidence of an update handler, not proof
that cards can be created or kept working without an Android plugin session.
The inspected plugin server defaults to loopback port 39001; direct LAN plugin
registration is not established.

Next proof: create a temporary native card through the existing network protocol,
update its values without installing a provider, then check Home reload,
disconnect/reconnect, reboot and restoration. Resolve initial card registration,
persisted layout, instance addressing and missing-provider behavior. Keep this as
work in the existing plan, not a new milestone plan.

Fallback: move the existing image-tile publisher into Docker. Image publication
already works from the Mac, but container packaging and deployment are not done.
Both push approaches differ from the owner's preferred URL-polling configuration;
do not describe them as an existing UltraWorkspace URL feature. Defer an Android
Beszel service while investigating the external bridge.

Current checkpoint: LineOS 1.0.10 and CoreBridge 1.0.5 are installed and verified.
Wireless ADB now survives reboot after correcting the underlying debugging flag.
The native three-host layout passed emulator renderer checks only. No Docker
bridge or native Beszel provider has been deployed. See the
[active plan](../plan.md) and [hardware record](../operations/hardware-versions.md).

## On-device Beszel provider decision (2026-12-09)

The owner chose an Android service running on CoreBAR, with configuration stored
on the device. Do not build a Docker bridge. The service should fetch Beszel and
publish the three native A2UI cards without a running Mac.

Provide an editable Beszel hub address, secure authentication and host/sensor
selection. Implement a configuration interface and verify how Ultra Craft and
UltraWorkspace can open or edit it; a URL field in either app is not yet proven
for this provider. Verify saved settings and card updates across service restart,
network loss and device reboot. Existing layout tests are not acceptance of the
provider or configuration flow. The active plan tracks this work.

## Evidence and references

- [Module protocol and controls](module-controls.md)
- [Remote control research](remote-control.md)
- [Vivo and module hardware evidence](evidence/new-modules-20261205.json)
- [Beszel hardware evidence](evidence/beszel-homescreen.json)
- [Beszel renderer implementation](../../tools/beszel-provider/README.md)
- [Android widget hosting](https://developer.android.com/develop/ui/views/appwidgets/host)
- [Android accessibility services](https://developer.android.com/reference/android/accessibilityservice/AccessibilityService)

Private projects, credentials, device captures and recovery archives stay under
ignored `artifacts/`. Public notes distinguish observed behaviour from proposed work.
