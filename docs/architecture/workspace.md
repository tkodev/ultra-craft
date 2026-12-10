# Domain services and native workspace

Ultra Craft uses a Next.js frontend and an authenticated Node backend. Start with
[the monorepo map](monorepo.md#repository-layout) for process/package boundaries.
The same hardware and native-project services run in local and Docker deployments.

## Domain code map

| Source path | Responsibility |
| --- | --- |
| [`apps/server/src/index.mjs`](../../apps/server/src/index.mjs) | Domain HTTP routes |
| [`apps/server/src/config.mjs`](../../apps/server/src/config.mjs) | Hardware and provider environment validation |
| [`apps/server/src/configuration.mjs`](../../apps/server/src/configuration.mjs) | Private upload validation, atomic selection, and shared operation guard |
| [`apps/server/src/connections.mjs`](../../apps/server/src/connections.mjs) | Private provider settings and connector lifecycle |
| [`apps/server/src/connectors.mjs`](../../apps/server/src/connectors.mjs) | TrueNAS stream and Beszel polling |
| [`apps/server/src/providers/`](../../apps/server/src/providers/) | Beszel sampling and Home Assistant temperature publication |
| [`apps/server/src/corebar-manager.mjs`](../../apps/server/src/corebar-manager.mjs) | Pairing and address state, authentication checks, and sanitized catalog reads |
| [`apps/server/src/native-workspace.mjs`](../../apps/server/src/native-workspace.mjs) | Revision checks, snapshots, deployment, and rollback |
| [`apps/server/src/corebar-profile-refresh.mjs`](../../apps/server/src/corebar-profile-refresh.mjs) | Incremental PNG upload and homescreen reload |
| [`apps/server/src/workspace-owned-assets.mjs`](../../apps/server/src/workspace-owned-assets.mjs) | Private image journals, transport paths, and reference cleanup |
| [`apps/server/src/corebar-owned-assets.mjs`](../../apps/server/src/corebar-owned-assets.mjs) | Bounded owned-directory upload, cleanup, and restore |
| [`packages/corebar/src/corebar.mjs`](../../packages/corebar/src/corebar.mjs) | Directed UDP discovery |
| [`packages/corebar/src/corebar-session.mjs`](../../packages/corebar/src/corebar-session.mjs) | Pinned TLS transport, frames, pairing, and authentication |
| [`packages/corebar/src/corebar-inspection.mjs`](../../packages/corebar/src/corebar-inspection.mjs) | Read-only authenticated inventory |
| [`packages/corebar/src/native-project.mjs`](../../packages/corebar/src/native-project.mjs) | Native SQLite working copy, widget edits, and cleaned export |
| [`packages/metrics/src/metrics.mjs`](../../packages/metrics/src/metrics.mjs) | Normalization, temperature selection, and freshness |

## State and boundaries

`apps/server` composes these services with authentication, ownership checks and a
Drizzle state adapter. Application state uses local PGlite or hosted PostgreSQL;
native working copies and large assets remain private files. See
[storage and recovery](monorepo.md#storage) and [local operation](../operations/local-development.md).

The browser uses the same-origin Next.js proxy and typed API/query packages. Both
web modes require sign-in. Private preview images and exports pass through the
protected API; they do not belong in `apps/web/public`. The retired root frontend,
static route allowlist and browser-only profile editor are no longer served.

TrueNAS streams into in-memory source state. Beszel metrics reads use deduplicated
polling. Responses contain sanitized settings/readings, never stored credentials.
See [telemetry](telemetry.md) for data and freshness rules.

Native editing preserves the imported `.umpf` schema and unknown records. Saving a
profile is local. Applying sends the reviewed full profile configuration, reloads
the homescreen and selects the requested profile without changing the saved default.
Fresh-session readback and recovery state matter; editor selection alone cannot
establish the physical screen. See [profile formats](profile-formats.md),
[HTTP API](http-api.md) and [device protocol](corebar-protocol.md).

## Package boundary

`marketplace.mjs` validates catalog entries and caches hash-verified downloads. `store.mjs` persists install jobs and coordinates the UI API. `corebar-app-install.mjs` separates ACK/progress/completion and verifies the installed version after reconnect. `native-plugin.mjs` reads bounded Website/Zoom/OBS packs and registers native templates/placements. `plugin-runtime.mjs` handles only applied, explicitly enabled Website URLs over an authenticated event connection.


## Native widgets and automation

`native-widget-catalog.mjs` owns admitted widget parameters and five-slot capacity. `native-assets.mjs` validates bounded ZIP/PNG contents; `native-plugin.mjs` retains widget attachments and assembles candidate/rollback archives. `native-profile-lifecycle.mjs` blocks deletion when retained references remain.

`native-automation.mjs` preserves native rule records and edits recovered profile triggers/actions. `automation-workspace.mjs` has its own applied snapshot and state machine, separate from profile snapshots. Profile deployments do not apply automation edits. Automation ACKs require user verification; interruption/rollback cannot silently become success. Configuration selection and profile deployment reject unresolved automation states. App removal checks working and verified rule dependencies.

Module labels are local metadata. `native-module-lifecycle.mjs` changes a name without changing pairing identity or wire payload. Existing Dot Key actions use the known per-button/per-gesture mapping in `native-module-settings.mjs`; unsupported bindings remain preserved.

Recognized profile/widget/group icons use a per-deployment `ultra-craft/<UUID>` directory. Portable projects retain canonical flat paths and attachments. The workspace saves ownership and receipts privately, restores applied assets on rollback, and cleans only unreferenced accepted directories after verified profile replacement. Unknown mapping shapes retain legacy incremental upload. `assetCleanup.pending` reports journals needing inspection; uncertain operations are not silently retried.
