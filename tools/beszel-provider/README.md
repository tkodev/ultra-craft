# Beszel on the stock CoreBAR homescreen

## Native A2UI prototype (2026-12-09)

**Current direction:** run the Android Beszel provider and store its configuration
on CoreBAR. Expose an editable hub URL, authentication and host/sensor selection.
No Docker container or Mac runtime should be needed for ongoing updates. The
provider and configuration interface still need implementation. See the
[decision](../../docs/research/android-launcher-replacement.md#on-device-beszel-provider-decision-2026-12-09).

The A2UI renderer builds native card layouts based on UltraPulse's contract.
Each host gets a 261-pixel card with a two-by-two CPU, memory, storage, and
temperature grid. The renderer sends initial `A2UIItem` definitions and full
data-model updates to each host's render instance. The image tile and A2UI use
the same `corehdd` preference and handling for stale, missing, and paused values.
[A2UI renderer](../../packages/metrics/src/beszel-a2ui.mjs).

The prototype was executed in a local Android emulator using the actual renderer
from the official LineOS 1.0.10 APK. All three cards rendered without errors;
data-only updates, zero readings and unavailable states passed. All 33 text views
remained visible on one line. This validates the layout and bindings, not the full
plugin handshake or hardware deployment. Fixtures are synthetic.

**Still needed:** an Android plugin service, secure Beszel configuration and
on-device polling, registration and card placement in Ultra Craft, and hardware
checks for refresh, reconnect and reboot. The emulator preview APK is a test
harness, not a Beszel integration. The existing image tiles remain the deployed
implementation. No CoreBAR installation or update was performed.

Generate the reusable layout and update examples:

```sh
node tools/beszel-provider/export-a2ui.mjs
```

Output is `artifacts/beszel-a2ui-prototype/cards.json`. For native verification,
use an emulator with a 1424×280 display at density 160. The helper loads the
downloaded vendor APK as a class source without installing its launcher:

```sh
python3 tools/beszel-provider/android-preview/build.py \
  --renderer-apk artifacts/lineos-update-20261209/corebar-1.0.10.10010500.apk \
  --cards artifacts/beszel-a2ui-prototype/cards.json \
  --out artifacts/beszel-a2ui-prototype/android
adb -s emulator-5582 install -r artifacts/beszel-a2ui-prototype/android/preview.apk
python3 tools/beszel-provider/android-preview/verify.py \
  --serial emulator-5582 --out artifacts/beszel-a2ui-prototype
```

Use the serial of your isolated emulator. The verifier rejects physical device
serials. Build options allow a different SDK, JDK, platform or build-tools version.
Vendor APKs, debug signing keys, native screenshots and generated bundles stay in
ignored `artifacts/`. No network permission is requested by the harness.

### Updating LineOS

The official December 8 release provides **LineOS 1.0.10** and **CoreBridge 1.0.5**.
Both update on CoreBAR through **Settings → About**. Keep the two components at
the matching release versions. The new UltraWorkspace desktop release is Windows
only for now; the device update channel is separate. See the
[official release](https://github.com/Qinkunex/UltraWorkspace/releases/tag/v1.0.2.1)
and [current SDK guide](https://open.ultrabarx.sanytron.com/docs/lineos-plugin-sdk).

Before updating this unit, stop sharing and take a fresh project/device backup.
Use its normal update entries, allow each update to finish, and verify both version
numbers afterward. If About is outside the visible settings row, earlier owner
reports describe holding an icon while dragging horizontally. This is separate
from Android Developer options. The exact update offer on this unit is not yet
checked. Preserve the current profile/modules and check them after updating; schema
migration and rollback have not been verified.

The downloaded 1.0.10 APK's checksum matches its GitHub release asset digest and
its verified signing certificate matches installed 1.0.9. Static inspection confirms
native A2UI widget type 130, render/update/action routing and module-event support.
See [release and renderer evidence](../../docs/research/evidence/lineos-a2ui-prototype.json).

## Current image implementation

The combined tile displays CPU, memory, disk usage and CPU temperature in one
homescreen slot. In Profiles, load Beszel systems, choose a system and temperature
sensor, add the tile, then apply the configuration. In Marketplace → Your library,
choose Beszel and enable sharing. The combined tile uses its saved system/sensor;
the Marketplace system choice also supplies any legacy native metric cards.
The combined tile does not need Home Assistant.

Storage prefers the `corehdd` ZFS pool when Beszel reports it, using
`stats.z.corehdd.du / stats.z.corehdd.d × 100` and the label COREHDD.
Hosts without that pool retain their default disk reading and DISK label.
An invalid reported pool value shows unavailable rather than substituting another disk.
Regulus and Sirius report this pool; Arcturus does not. The field contract is
[Beszel’s system types](https://github.com/henrygd/beszel/blob/main/internal/entities/system/system.go).

The tile renderer creates an opaque PNG in a stock `PC_CONTROL` card with
`output:0`, so tapping it performs no action. Live images refresh every 30 seconds
using unique filenames to bypass Glide's memory cache. The dedicated
owned directory retains current/previous frames. Updates preserve every profile
and module field, change only combined tile icon paths, then reload Home.
They do not select a profile. The private workspace journal records intent before
uploading. An unconfirmed write stops sharing and requires normal Restore.
[Tile renderer](../../packages/metrics/src/beszel-tile.mjs).

Each tile has its own system and explicit temperature sensor. Missing or stale
values show dashes. A source failure shows UNAVAILABLE. Stop publishes PAUSED and
clears all four values; sharing is off after restart. A hard process exit can leave
the last bitmap indefinitely, so it includes the source observation time. Stop
sharing before editing profiles, then enable it again after applying changes.

ADB verified the combined Arcturus tile, live temperature updates, a no-op tap,
paused/resumed frames and only two retained runtime PNGs on 2026-12-05. The
previous four-tile Arcturus profile and the original clock/Sense profile remain.
Exports contain the combined tile's source binding and portable waiting image,
not live readings or Beszel credentials.

The earlier native composition remains a fallback: CPU, memory and storage cards,
plus a temperature entity supplied through the existing Home Assistant integration.
The native sampler checks identity and observation age.
The native request contains only a metric type, so same-type legacy tiles share
one source. The combined image renderer is independent of that limitation.
[Native sampler](../../apps/server/src/providers/beszel-native-sampler.mjs).

## Static evidence

Ordinary JADX extraction from `vendor/sanytron/v1.0.1.0/LineOS.V1.0.9.9.apk`,
retained privately under `artifacts/beszel-provider-research/source`:

- `com.ultrabar.launch.common.utils.IPCManager.bind` binds the explicit
  Home Assistant package component
  `com.ultrabar.homeassistant.common.service.IOTService`. It does not discover
  arbitrary third-party integration services.
- `HomeAssistantMessageResponse.onReceived` passes GET_STATES responses to
  `IOTDevice.setDevice`; EVENT handling forwards HA state changes to
  `DeviceManager` and the currently displayed cards.
- `DeviceUtils.getDeviceType` accepts sensor entities only when `device_class`
  is temperature or humidity. CPU, memory and disk sensor classes are not
  supported by this adapter. Relabeling percentages as humidity is not used.
- `HomeAssistantDeviceAdapter` handles actual temperature values and units.
  `TemperatureSensorHolder` subscribes to the entity; its HA path displays
  integer readings and the last-changed time. It does not provide arbitrary
  text/HTML rendering.
- `CpuHolder`, `MemHolder` and `StorageHolder` subscribe to global MetricsBus
  topics. They do not bind a host ID or per-widget source.
- `WidgetType` includes the existing stock types but no generic WebView or
  general numeric sensor card.

The existing generic plugin REPORT_DATA route does not establish a renderer.
A separate APK with an arbitrary package cannot replace the explicit HA IPC
component. Replacing the installed Home Assistant package or patching the launcher
would change a working integration and is not part of this implementation.

## Legacy four-tile setup

Configure Beszel at `/providers/beszel` and choose a system. Add native CPU, memory
and storage widgets to a profile and apply it. In Settings → Metrics Source,
choose Beszel, load its systems, select the system and explicitly enable sharing.
The Mac metrics helper is not needed for this source.

Temperature uses the existing CoreBAR Home Assistant integration. The private
`artifacts/beszel-temperature.json` file contains its URL/token, Beszel system ID,
sensor key, an entity ID in `sensor.ultra_craft_*`, and a unique ownership marker.
Keep it mode 600 and out of exports/git. The running Arcturus setup uses the CPU
package sensor. No household device services are called.

When configured, Metrics Source offers a separate temperature checkbox. The publisher
checks ownership before every write, uses actual °C values, and marks missing or
stale readings unavailable. Stop drains pending work and marks its entity
unavailable. Repeated stop/close calls do not overwrite a new runtime's reading.
Sharing stays off after app restart until explicitly enabled.

On 2026-12-05, all four tiles were verified through ADB screenshots against live
Beszel readings. Stop showed the temperature tile's native “Not available” state;
restart restored its reading. The original four-widget profile remains saved.

Limits: stock percentage tiles retain their last numbers when the feed stops.
The native unavailable temperature tile also shows a dimmed zero. A hard process
crash cannot publish unavailable, so Home Assistant may retain the last state.
One selected system supplies all same-type legacy metric cards. Use the combined
image tile for a separately bound system and all four readings in one slot.
