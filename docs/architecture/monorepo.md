# Monorepo and backend

Ultra Craft uses pnpm and Turborepo. Next.js presents the web UI. One Fastify
server owns hardware operations and persistence in both deployment modes.

## Repository layout

Application code lives in `apps/` and reusable libraries live in `packages/`.

| Root path | Responsibility |
| --- | --- |
| `apps/` | Processes and client entry points; see package map below |
| `packages/` | Reusable workspace libraries; see package map below |
| `tests/` | Current Playwright browser fixtures, including retained legacy coverage |
| `scripts/` | Operator/developer commands and macOS helper source; may access real hardware |
| `helpers/` | Standalone Android diagnostics |
| `docker/` | Container entrypoint; root Dockerfile/Compose build and connect services |
| `docs/` | [Documentation map](../README.md), including the sole active roadmap |
| `vendor/sanytron/` | Immutable research inputs with [provenance](../../vendor/sanytron/README.md); not installed firmware or web assets |
| `artifacts/` | Ignored private state, working copies, downloads, captures and test reports |

Unit and integration tests live in their owning workspaces as `*.test.mjs` or
`*.test.ts`. Dependencies and build output (`node_modules/`, `.next/`, `.turbo/`,
`*.tsbuildinfo`) are generated and ignored. `pnpm-workspace.yaml` declares
workspace membership, `turbo.json` coordinates tasks, and `pnpm-lock.yaml` pins
dependency resolution.

### Workspace packages

| Location | Responsibility |
| --- | --- |
| `apps/web` | Next.js App Router, application screens, fonts and same-origin API proxy |
| `apps/server` | Fastify API, owner authentication, deployment and recovery workflows, provider runtimes, and operator CLI |
| `apps/bridge` | Compatibility entry point that delegates to the local server startup |
| `packages/api` | Zod response contracts and fetch client without Next or Node dependencies |
| `packages/query` | React Query keys, queries and mutation invalidation |
| `packages/ui` | Radix components, CVA variants and Tailwind v4 tokens |
| `packages/database` | Drizzle schema/migrations, PostgreSQL and PGlite drivers, repositories and importer |
| `packages/auth` | Better Auth adapter, owner provisioning and session policy |
| `packages/corebar` | CoreBAR discovery, pinned TLS, read-only inspection, and native project and backup primitives |
| `packages/metrics` | Metrics normalization and freshness |
| `packages/typescript-config` | Shared strict TypeScript defaults |
| `apps/web/public` | Intentionally public static assets, currently a labeled renderer sample |

### Backend dependencies

`apps/web` proxies requests to `apps/server`. Server startup connects the database
and installs owner and ingress policy before listening. TypeScript controllers
register routes by feature and call domain services in `apps/server/src/modules/`.

The server imports hardware and metrics code from the strict TypeScript packages
`@ultra-craft/corebar` and `@ultra-craft/metrics`. Operator scripts use public
workspace exports. Packages remain independent of app internals.

See the [domain code map](workspace.md#domain-code-map) for individual modules.

Future desktop can reuse the web UI in a webview and launch the local server as a
sidecar. Native mobile can reuse API/query code, with native controls and hosted
login. DOM/Radix components are not React Native components. Standalone mobile
hardware access and offline synchronization are separate work.

## UI ownership

URL parameters select the profile/module/widget; React Query holds server state,
React Hook Form holds editable fields, and React state handles transient controls.
API mutations carry server revisions. Save checkpoints the local draft directly.
Sync to device reviews and sends the full profile library; Sync all and apply
also activates the editing profile on CoreBAR.

See [AGENTS.md](../../AGENTS.md#ui-and-state) for implementation conventions and
[experience design](../design/experience.md) for the user-facing behavior.

## Deployment modes

| Mode | Persistence | Identity | Network |
| --- | --- | --- | --- |
| Local web | Private persistent PGlite | Owner account and revocable session | Fixed loopback origin |
| Docker | PostgreSQL | Provisioned owner and revocable session | Explicit HTTPS origin through web proxy |


Startup chooses the mode. Docker's entrypoint rejects local mode and requires
PostgreSQL, a public HTTPS origin and independent state, auth and ingress secrets.
The server has no public port. Next forwards to a fixed server address and
attaches the private ingress secret. Both layers validate Host, Origin and Fetch
Metadata; the backend authenticates every private route, including PNGs, exports,
provider operations and hardware jobs. Public health reveals only readiness.

Better Auth protects both local and Docker web deployments with hashed passwords,
HttpOnly SameSite cookies, database sessions and a database-backed login throttle.
HTTPS cookies are Secure; HTTP is permitted only at the fixed loopback origin.
The first local owner can be created through the web interface without replacing
the existing workspace. Setup closes after provisioning. Docker requires operator
bootstrap. Password reset revokes existing sessions; operator commands are in
[local operation](../operations/local-development.md#browser-authentication) and
[Docker deployment](../operations/docker.md). Login-free native clients would need
a separate trusted transport.

Docker reports Mac action runtimes unavailable and rejects their activation.
App configuration requests return a fresh checked link for the user's browser.
Local mode retains OS browser launching, including Choosy. A device WebUI must
be reachable from the browser's network. Docker broadcast discovery may not work
on every LAN; a saved explicit address remains supported.

## Storage

Drizzle migrations create auth users/accounts/sessions/verifications and throttles;
workspace ownership; device identities and encrypted pairing credentials;
provider settings and encrypted credentials; configuration references;
preferences; preserved bridge state; operation receipts/leases; and import receipts.

Existing recovery JSON is stored as its original bytes in `bridge_state`, preserving
revision and checksum inputs. Native `.umpf` working copies, snapshots, asset
archives and package caches stay in the private data volume. Unknown native
records remain intact. PostgreSQL does not replace the vendor exchange format.

AES-256-GCM binds encrypted state to workspace and record identity. Local startup
creates an owner-only state key if absent. Docker requires an external key. Back
it up separately: the database alone cannot recover credentials. Browser bundles
and normal API responses never receive those stored credentials.

The database grants one server process ownership of a workspace. PGlite also
holds an OS-visible directory lock. Hardware writes acquire durable per-workflow
leases before dispatch. Interrupted writes and uncertain HTTP 200 outcomes retain
recovery state; a failed recovery attempt does not erase it. Successful database
writes alone never establish physical device success.

## Migration and recovery

The explicit importer requires a backup path outside the data directory. It copies
recognized state and native files, verifies hashes, imports in a transaction and
records a stable receipt. Repeating the same import is harmless; changed input
under an existing import ID fails. Source files stay intact. The server refuses to
silently initialize over existing JSON that has not been imported.

Use a coordinated backup of the stopped database, private files and external
sources, plus the separate credential key. Restore into a fresh destination and
verify configuration/recovery state before hardware writes. Detailed commands:
[local operation](../operations/local-development.md),
[Docker deployment](../operations/docker.md), and
[database procedures](../../packages/database/README.md).
