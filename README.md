# Ultra Craft

A responsive web replacement for UltraWorkspace. Pair CoreBAR, configure its
homescreen and modules, install apps/plugins, and manage automations. Local storage
uses PGlite; Docker uses PostgreSQL. Both web modes require owner sign-in.

## Supported workflow

- Import/export native `.umpf` configurations and edit profiles with review/recovery.
- Configure widgets, module controls and Vivo images, retaining unsupported records.
- Browse the vendor marketplace, install apps/plugins and open app configuration.
- Edit automation triggers and ordered actions independently from profiles.
- Display Mac metrics or multi-host Beszel tiles with CPU, memory, disk and temperature.
- Manage supported connection, screensaver and sensitivity settings.

Start native editing from a current UltraWorkspace export. Hardware parity remains
incomplete; see [open work](docs/plan.md#tracked-follow-up-work) and
[installed hardware](docs/operations/hardware-versions.md). Beszel still needs its
existing update runtime; the on-CoreBAR service is follow-up work.
[Metrics setup](tools/beszel-provider/README.md).

## Repository structure

| Folder | What belongs here |
| --- | --- |
| `apps/` | Next.js web app, Node backend for local and Docker, and compatibility launcher |
| `packages/` | Shared API, query, UI, auth, storage, CoreBAR, metrics, and TypeScript configuration |
| `tests/` | Browser integration tests. Unit tests live in their owning workspaces. |
| `scripts/` | Developer commands for inspection, backups and macOS helper builds |
| `tools/` | Separate Android helper and Beszel renderer/provider experiments |
| `docker/` | Container startup support; Dockerfile and Compose live at the root |
| `docs/` | One active plan, architecture, design, operations and research evidence |
| `vendor/` | Retained third-party firmware, installers and plugin packs for research |
| `artifacts/` | Ignored private runtime state, backups, captures and test output |

The [detailed package map](docs/architecture/monorepo.md#repository-layout) explains
code ownership, public assets and generated folders. [AGENTS.md](AGENTS.md) contains
coding-agent instructions; [the docs index](docs/README.md) links technical references.

## Run locally

Requires Node.js 24 or later.

```sh
pnpm install
cp -n .env.example .env
pnpm dev
```

Open http://127.0.0.1:3140, create the first owner account, then sign in. Set the
device address under Devices and import a `.umpf` under Profiles. For production
assets, use `pnpm build` followed by `pnpm start`.

Existing installations must [import private state](docs/operations/local-development.md#existing-installation-import)
before startup. See [local operation](docs/operations/local-development.md) for
configuration, testing and recovery, or [Docker deployment](docs/operations/docker.md)
for hosting. Native exports are project files, not complete device backups.
