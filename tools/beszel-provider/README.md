# Beszel on the stock CoreBAR homescreen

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

`src/providers/beszel-tile.mjs` renders an opaque PNG in a stock `PC_CONTROL`
card with `output:0`, so tapping it performs no action. Live images refresh every
30 seconds using unique filenames to bypass Glide's memory cache. The dedicated
owned directory retains current/previous frames. Updates preserve every profile
and module field, change only combined tile icon paths, then reload Home.
They do not select a profile. The private workspace journal records intent before
uploading; an unconfirmed write stops sharing and requires normal Restore.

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
`src/providers/beszel-native-sampler.mjs` checks identity and observation age.
The native request contains only a metric type, so same-type legacy tiles share
one source. The combined image renderer is independent of that limitation.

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

Sign in to Beszel at `/experiments` and choose a system. Add native CPU, memory
and storage widgets to a profile and apply it. In Marketplace → Your library,
choose Beszel, load its systems, select the system and explicitly enable sharing.
The Mac metrics helper is not needed for this source.

Temperature uses the existing CoreBAR Home Assistant integration. The private
`artifacts/beszel-temperature.json` file contains its URL/token, Beszel system ID,
sensor key, an entity ID in `sensor.ultra_craft_*`, and a unique ownership marker.
Keep it mode 600 and out of exports/git. The running Arcturus setup uses the CPU
package sensor. No household device services are called.

When configured, Marketplace offers a separate temperature checkbox. The publisher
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
