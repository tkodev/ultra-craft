# Telemetry contract

TrueNAS snapshots include source identity, status, observation time, freshness
limits, CPU and RAM readings, temperature and available sensor keys. Missing or
invalid readings use null. CoreBAR's aggregate Mac metrics use a separate,
explicitly enabled runtime. [HTTP API](http-api.md#apps-and-plugins).

## TrueNAS

Implemented for SCALE 25.10 JSON-RPC over WSS, normally `/api/current`. Authenticate with `auth.login_with_api_key`, then `core.subscribe` to `reporting.realtime:{"interval":2}`. Accept `collection_update` notifications for that collection or reporting.realtime. Legacy `/websocket` and TrueNAS 26 SCRAM are unimplemented. The user's installed version and authenticated telemetry have not been verified.

- CPU: `fields.cpu.cpu.usage`, validated in 0–100.
- RAM: `100 * (1 - physical_memory_available / physical_memory_total)` using fields.memory. Do not subtract ARC separately.
- Temperature: finite `fields.cpu.<core>.temp` values; configured exact core or hottest available value.
- Observation time: receipt of the realtime event; no upstream event timestamp is currently extracted.
- Reconnect delay: five seconds; initial connection/first-reading timeout: twelve seconds.

References: [25.10 realtime schema](https://api.truenas.com/v25.10/api_events_reporting.realtime.html), [JSON-RPC](https://api.truenas.com/v25.10/jsonrpc.html), [subscribe](https://api.truenas.com/v25.10/api_methods_core.subscribe.html), [official client](https://github.com/truenas/api_client).

## Freshness and errors

TrueNAS reports unconfigured, error, waiting, stale or live. A reading is stale
after 15 seconds or when timestamped more than five seconds into the future. A
source error retains the previous reading and its observation time. Consumers
distinguish retained readings from live samples.

TrueNAS requires WSS. For a private CA, set `NODE_EXTRA_CA_CERTS` before Node
starts. Certificate verification remains enabled. The browser receives
sanitized responses, with credentials and upstream URLs kept server-side.

## Archived Beszel connector

The Beszel integration was retired. These details document the former connector
and renderer. [Archived provider and rendering notes](../research/beszel-provider.md).

The former connector used PocketBase user authentication. The form sent credentials
to `/api/collections/users/auth-with-password` and persisted the returned token.
It listed systems through `/api/collections/systems/records`.

The connector polled `/api/collections/system_stats/records` with filter
`system="<id>" && type="1m"`, sort `-created`, perPage 1 and fields created/stats.
Concurrent reads shared a pending poll. Reads triggered polls at least five
seconds apart, with a ten-second timeout and a three-minute stale threshold.

- CPU: stats.cpu; RAM: stats.mp; disk usage: stats.dp, each validated in 0–100. Missing percentages remain unavailable rather than inferred from totals.
- Temperatures: finite values in stats.t. An exact sensor is required. Do not assume a disk sensor is CPU temperature.
- Observation time: record created, requiring UTC or an explicit offset. Successful refetch of an old record does not refresh it.

References pinned to source revision 826b52b655f4c7651f97d01b778f656dd7c1503a: [system schema](https://github.com/henrygd/beszel/blob/826b52b655f4c7651f97d01b778f656dd7c1503a/internal/entities/system/system.go), [record writer](https://github.com/henrygd/beszel/blob/826b52b655f4c7651f97d01b778f656dd7c1503a/internal/hub/systems/system.go).

The former per-widget endpoint, `GET /api/connections/beszel/metrics?systemId=<id>&sensor=<key>`,
shared samples and polling limits by system ID, with up to 32 cached systems per
hub. Temperature selection was per request. The renderer combined CPU, memory,
disk usage and temperature in device images. Disk field evidence was recorded on
2026-12-05. [Beszel’s system schema](https://github.com/henrygd/beszel/blob/main/internal/entities/system/system.go).
