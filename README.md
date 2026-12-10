# Ultra Craft

A responsive web replacement for UltraWorkspace. Pair CoreBAR, configure its
homescreen and modules, install apps/plugins, and manage automations. Local storage
uses PGlite; Docker uses PostgreSQL. Both web modes require owner sign-in.

## Supported workflow

- Import and export native `.umpf` workspaces in Settings. Edit widgets, module
  controls and Vivo images while retaining unsupported records.
- Use Save to checkpoint the local draft. Use Sync to device to send the library
  to CoreBAR and optionally activate the editing profile.
- Browse the vendor marketplace, install apps/plugins and open app configuration.
- Edit and deploy devicewide automation rules in Automations.
- Share aggregate Mac metrics with supported native widgets.
- Pair CoreBAR, manage hardware settings and capture its screen from Devices.

Start native editing from a current UltraWorkspace export. Hardware parity remains
incomplete. See [open work](docs/plan.md#tracked-follow-up-work) and
[installed hardware](docs/operations/hardware-versions.md).

## Repository structure

| Folder | What belongs here |
| --- | --- |
| `apps/` | Next.js web app, Node backend for local and Docker, and compatibility launcher |
| `packages/` | Shared API, query, UI, auth, storage, CoreBAR, metrics, and TypeScript configuration |
| `tests/` | Browser integration tests. Unit tests live in their owning workspaces. |
| `scripts/` | Developer commands for inspection, backups and macOS helper builds |
| `helpers/` | Standalone Android diagnostics |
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
device address under Devices and import a `.umpf` under Settings. For production
assets, use `pnpm build` followed by `pnpm start`.

Existing installations must [import private state](docs/operations/local-development.md#existing-installation-import)
before startup. See [local operation](docs/operations/local-development.md) for
configuration, testing and recovery, or [Docker deployment](docs/operations/docker.md)
for hosting. Native exports are project files, not complete device backups.
