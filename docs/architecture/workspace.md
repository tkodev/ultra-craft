# Domain services and native workspace

Ultra Craft uses a Next.js frontend and an authenticated Fastify backend. Start with
[the monorepo map](monorepo.md#repository-layout) for process/package boundaries.
The same hardware and native-project services run in local and Docker deployments.

## Domain code map

| Source path | Responsibility |
| --- | --- |
| [Server startup](../../apps/server/src/start.ts) and [service composition](../../apps/server/src/services.ts) | Runtime configuration, state adapters, provider connections and configuration-scoped services |
| [Fastify application](../../apps/server/src/app.ts), [HTTP policy](../../apps/server/src/http.ts) and [route helpers](../../apps/server/src/route.ts) | Controller registration, ingress and owner checks, hardware leases and configuration scoping |
| [Feature modules](../../apps/server/src/modules/) | TypeScript controllers and colocated JavaScript domain services for workspace, device, configuration, connections, marketplace, settings and automation. Hardware, host actions, metrics and Vivo have supporting modules. |
| [CoreBAR package](../../packages/corebar/src/) | Directed discovery, pinned TLS transport, native project editing, inspection and backups |
| [Metrics package](../../packages/metrics/src/) | Reading normalization and freshness |

## State and boundaries

`apps/server` composes these services with authentication, ownership checks and a
Drizzle state adapter. Application state uses local PGlite or hosted PostgreSQL;
native working copies and large assets remain private files. See
[storage and recovery](monorepo.md#storage) and [local operation](../operations/local-development.md).

The browser uses the same-origin Next.js proxy and typed API/query packages. Both
web modes require sign-in. Private preview images and exports pass through the
protected API; they do not belong in `apps/web/public`. The retired root frontend,
static route allowlist and browser-only profile editor are no longer served.

TrueNAS streams into in-memory source state. Responses contain sanitized
settings and readings. See [telemetry](telemetry.md) for data and freshness rules.

## Profile library and device sync

The local native library owns editable profile bodies, assets, actions and
bindings. Full profile contents come from an UltraWorkspace desktop `.umpf`
export. Device inventory reads action 30710 for observed IDs and labels and
optionally action 1003 for the active profile. **Sync from device** refreshes
those observations and the comparison. The firmware readback covers metadata.
[Profile formats](profile-formats.md) · [LineOS profile readback limits](corebar-protocol.md#profile-deployment-limits-on-lineos-1010).

Profile edits persist in the local working copy. The `save-draft` API checks the
reviewed revision and retains a backup snapshot.
It preserves the last device-applied state and makes no device calls.

Action 1108 replaces the complete installed list. For legacy selected-profile saves,
`profile-snapshot.mjs` stages the selected draft and reviewed list changes over
the saved snapshot. Other profiles retain their saved content. The preflight
allows name changes or a missing entry for a previously saved selected profile.
Other inventory differences require explicit sync. **Sync to device** handles
library deployment and optional activation. A fresh session checks the device’s IDs
and labels after a write.

**Sync to device** compares the full local library with the observed inventory
and requires confirmation of the local revision and a freshly rechecked device
revision. The review lists added, removed and renamed profiles, including
device-only profiles that replacement will remove. Import a desktop export to
preserve their profile bodies first. Recovery snapshots cover the retained local
configuration. Removing the active profile requires activation of a replacement,
and full-library removals also require activation when the active profile is
unavailable. [HTTP API](http-api.md#profile-sync).

## Package boundary

`marketplace.mjs` validates catalog entries and caches hash-verified downloads. `store.mjs` persists install jobs and coordinates the UI API. `corebar-app-install.mjs` separates ACK/progress/completion and verifies the installed version after reconnect. `native-plugin.mjs` reads bounded Website/Zoom/OBS packs and registers native templates/placements. `plugin-runtime.mjs` handles only applied, explicitly enabled Website URLs over an authenticated event connection.


## Native widgets and automation

`native-widget-catalog.ts` owns admitted widget parameters and five-slot capacity. `native-assets.mjs` validates bounded ZIP/PNG contents; `native-plugin.mjs` retains widget attachments and assembles candidate/rollback archives. `native-profile-lifecycle.mjs` blocks deletion when retained references remain.

`native-automation.mjs` preserves native rule records and edits recovered
triggers and actions. `automation-workspace.mjs` deploys the complete devicewide
rule list through action 30500 and maintains independent snapshots, verification
and recovery. Profile activation checks acknowledged device rules for conflicts.
App removal checks working and applied rule dependencies.

Profile membership is stored in each native profile’s `ultraCraftExcludedModuleIds`.
Missing metadata retains legacy inclusion. Removing a module from a profile clears
its bindings and owned widget placements in that profile. The physical module row,
other profiles and devicewide rules remain intact.

Profile activation projects the selected profile’s module bindings into action 1108.
Review includes applicable connection and Vivo display updates. Profile recovery
journals retain the previous profile and device payloads. When devicewide rules
exist, activation skips the additional transition used to reload executors and
selects the requested profile directly. `moduleReloadRequired` tracks pending
physical confirmation. The full local project remains portable.

Module labels are local metadata. `native-module-lifecycle.mjs` changes a name without changing pairing identity or wire payload. Existing Dot Key actions use the known per-button/per-gesture mapping in `native-module-settings.mjs`; unsupported bindings remain preserved.

Recognized profile/widget/group icons use a per-deployment `ultra-craft/<UUID>` directory. Portable projects retain canonical flat paths and attachments. The workspace saves ownership and receipts privately, restores applied assets on rollback, and cleans only unreferenced accepted directories after verified profile replacement. Unknown mapping shapes retain legacy incremental upload. `assetCleanup.pending` reports journals needing inspection; uncertain operations are not silently retried.
