# Android launcher replacement findings

Recorded 2026-12-06. This is a feasibility record, not a second roadmap.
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
  We have not found a general third-party widget-provider or WebView tile mechanism.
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
  counts/speed and a usable event subscription for our app remain unverified.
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
