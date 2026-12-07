# Architecture

Version 0.1.0 uses Node.js 24 ESM, native HTTP/TLS/UDP/WebSocket/SQLite APIs, and buildless browser JavaScript/CSS. `happy-dom` 21.0.4 is the test-only dependency. There is no frontend build step.

## Code map

| Path | Responsibility |
| --- | --- |
| public/configuration.mjs | Browser import review, export and prior configuration selection |
| src/server/configuration.mjs | Private upload validation, atomic selection and shared operation guard |
| public/app.mjs | Routes native workspace and telemetry experiments |
| public/native-workspace.mjs | Native editing, review, deployment, and recovery UI |
| public/store.mjs | Catalog, download, installation, plugin templates and Mac runtime controls |
| public/telemetry.mjs | Retained browser-only telemetry editor |
| public/profiles.mjs | Internal profile validation, storage, import/export |
| public/widgets.mjs | Card rendering |
| public/connections.mjs | Telemetry connection forms |
| public/device.mjs | CoreBAR address, authentication checks, and pairing controls |
| public/constants/copy.mjs | UI text |
| src/server/index.mjs | Local HTTP routes, static allowlist, request boundaries |
| src/server/config.mjs | Environment validation |
| src/server/connections.mjs | Private connection persistence and connector lifecycle |
| src/server/connectors.mjs | TrueNAS stream and Beszel polling |
| src/shared/metrics.mjs | Normalization, temperature selection, freshness |
| src/server/corebar.mjs | Directed UDP discovery |
| src/server/corebar-session.mjs | Pinned TLS transport, frames, pairing/authentication |
| src/server/corebar-inspection.mjs | Read-only authenticated inventory; used by scripts/inspect-corebar.mjs |
| src/server/corebar-manager.mjs | Private pairing/address persistence, recent authentication checks, and sanitized catalog reads |
| src/server/native-project.mjs | Native SQLite working copy, widget edits, and cleaned export |
| src/server/native-workspace.mjs | Revision checks, immutable snapshots, deployment and rollback |
| src/server/corebar-profile-refresh.mjs | Legacy incremental PNG upload and homescreen reload |
| src/server/workspace-owned-assets.mjs | Private deployment image journals, transport path mapping and retained-reference cleanup |
| src/server/corebar-owned-assets.mjs | Bounded authenticated owned-directory upload, cleanup and restore |

## State and boundaries

Browser localStorage stores only internal profiles. The bridge keeps `.env`, saved connection settings, pairing credentials, and native working copies private. See [profile formats](profile-formats.md) and [local operation](../operations/local-development.md).

TrueNAS streams into in-memory source state. Beszel is polled on metrics requests, with deduplication and a five-second minimum attempt interval. The HTTP API exposes normalized readings and public configuration only. All deployed browser assets are explicitly allowlisted.

The local server binds to 127.0.0.1, restricts Host/Origin and cross-site requests, disables caching, and sets a same-origin CSP. This is a local bridge, not a LAN-authenticated hosting service. A future device-facing endpoint requires a deliberate serving/authentication design.

Native SQLite and internal browser profiles are separate editing paths. Native deployment sends full profiles, refreshes the homescreen, selects the default profile, and checks labels on a fresh session. See [HTTP API](http-api.md), [telemetry](telemetry.md), and [device protocol](corebar-protocol.md).

## Package boundary

`marketplace.mjs` validates catalog entries and caches hash-verified downloads. `store.mjs` persists install jobs and coordinates the UI API. `corebar-app-install.mjs` separates ACK/progress/completion and verifies the installed version after reconnect. `native-plugin.mjs` reads bounded Website/Zoom/OBS packs and registers native templates/placements. `plugin-runtime.mjs` handles only applied, explicitly enabled Website URLs over an authenticated event connection.


## Native widgets and automation

`native-widget-catalog.mjs` owns admitted widget parameters and five-slot capacity. `native-assets.mjs` validates bounded ZIP/PNG contents; `native-plugin.mjs` retains widget attachments and assembles candidate/rollback archives. `native-profile-lifecycle.mjs` blocks deletion when retained references remain.

`native-automation.mjs` preserves native rule records and edits recovered profile triggers/actions. `automation-workspace.mjs` has its own applied snapshot and state machine, separate from profile snapshots. Profile deployments do not apply automation edits. Automation ACKs require user verification; interruption/rollback cannot silently become success. Configuration selection and profile deployment reject unresolved automation states. App removal checks working and verified rule dependencies.

Module labels are local metadata. `native-module-lifecycle.mjs` changes a name without changing pairing identity or wire payload. Existing Dot Key actions use the known per-button/per-gesture mapping in `native-module-settings.mjs`; unsupported bindings remain preserved.

Recognized profile/widget/group icons use a per-deployment `ultra-craft/<UUID>` directory. Portable projects retain canonical flat paths and attachments. The workspace saves ownership and receipts privately, restores applied assets on rollback, and cleans only unreferenced accepted directories after verified profile replacement. Unknown mapping shapes retain legacy incremental upload. `assetCleanup.pending` reports journals needing inspection; uncertain operations are not silently retried.
