# Local operation

## Start

Requires Node.js 24+ and the pnpm version pinned in `package.json`.

```sh
pnpm install
cp -n .env.example .env
pnpm dev
```

Open http://127.0.0.1:3140. Turbo starts Next.js on 3140 and the shared server
on 3141, both loopback-only. Create an owner account on first run, then sign in.
Existing profiles, settings and credentials stay in place. For production assets, run
`pnpm build` then `pnpm start`. Docker has separate [deployment instructions](docker.md).

An existing installation must run the explicit import below first. The server
refuses to replace private JSON state with an empty database. Never run the new
server and an old writer against the same files simultaneously.

## Existing installation import

Stop Ultra Craft and close any UltraWorkspace project that shares the source file.
Use the server's [import procedure](../../apps/server/README.md).
Set `ULTRA_CRAFT_MODE=local`, the existing absolute `ULTRA_CRAFT_DATA_DIR`, and a
private `ULTRA_CRAFT_STATE_KEY`. The key is 32 random bytes encoded as base64; do
not paste it into chat or commit it. Retain it as `application-state.key` in the
private data directory for subsequent local startup, or consistently inject it
through the environment.

```sh
pnpm --filter @ultra-craft/server import:legacy --backup /absolute/private/backup
```

The CLI loads `.env` and backs up its `NATIVE_PROJECT_FILE` plus saved configuration
sources. Extra external sources can be supplied with `--source-file`. It prints
counts and the backup destination, not credentials. Verify those counts, then
start the app and check profiles, providers and recovery status before applying
anything. Original state files remain intact; database mode becomes authoritative.
Do not use old standalone writers after import.

## Configuration

| Variable | Meaning |
| --- | --- |
| `ULTRA_CRAFT_MODE` | `local` by default; both `local` and `docker` require browser sign-in |
| `ULTRA_CRAFT_PUBLIC_ORIGIN` | Fixed browser origin, defaults locally to `http://127.0.0.1:3140`; set for both processes when changing the web port |
| `ULTRA_CRAFT_BRIDGE_PORT` | Server port, default 3141; export for both Turbo processes |
| `ULTRA_CRAFT_DATA_DIR` | Private state/native files, defaults to checkout `artifacts/` |
| `ULTRA_CRAFT_STATE_KEY` | Optional local injected encryption key; otherwise private `application-state.key` |
| `COREBAR_HOST` | Initial IPv4 address; saved settings take precedence |
| `NATIVE_PROJECT_FILE` | Initial `.umpf` source; browser selection takes precedence |
| `TRUENAS_URL`, `TRUENAS_API_KEY` | Optional initial TrueNAS WSS connection |
| `TRUENAS_NAME`, `TRUENAS_SENSOR` | Initial display name and CPU core |
| `NODE_EXTRA_CA_CERTS` | Private CA PEM path, set before Node starts |

Manage the TrueNAS connection in Marketplace or Settings. The app stores
submitted credentials encrypted in the database.

## Private state and backup

`artifacts/application-db/` contains PGlite. `application-state.key` decrypts
credentials; `application-auth.key` signs browser sessions. Native `.umpf` sources, working copies, snapshots, package caches and
asset archives remain private files under `artifacts/` or referenced source paths.
Legacy JSON files are retained import sources, not live database-mode settings.

Stop the server before backing up the complete data directory and referenced
external configuration sources. Preserve the key separately. Restore the set into
a fresh destination; follow the [database backup procedure](../../packages/database/README.md).
A cleaned `.umpf` export is not a backup of pairing, providers or device settings.
Unknown app configuration inside native exports may still be sensitive.

A separate native-project backup preserves unknown records and attachments:

```sh
pnpm native:backup -- create /path/to/closed-project.umpf artifacts/my-baseline
pnpm native:backup -- verify artifacts/my-baseline
pnpm native:backup -- restore artifacts/my-baseline artifacts/recovered.umpf
```

Destinations must be new. Import the restored copy through Settings; it retains
previous configurations and does not contact CoreBAR. Do not delete pairing state
as a telemetry troubleshooting step.

## Main flows

Import a closed `.umpf` (up to 20 MB) under Settings and review it before selecting
it locally. Previous configurations keep their working copies and recovery snapshots.
See [experience design](../design/experience.md) for the screen-by-screen contract.

In Profiles, select a profile and module, edit the local draft and press **Save**.
It checkpoints the draft locally. It does not contact CoreBAR. Use **Sync to
device** to review and send the full library. **Sync all profiles** preserves the
active profile; **Sync all and apply** selects the editing profile and activates
its bindings. A device sync that removes the active profile requires activation.

Deploy devicewide rules from Automations. If the device sync review reports a rule conflict,
follow its link, edit or remove the rule and deploy the updated rule list before
retrying device sync.

Reset draft returns to the imported baseline, not the last successful apply.
Restore sends the last saved snapshot to CoreBAR. If a module reload remains
pending, open an app on CoreBAR, return Home and check the controls before
confirming the reload. Profile activation skips the extra profile transition when devicewide
rules exist. Opening Settings alone was insufficient on the tested firmware.

Screensaver downloads can select a screensaver automatically. Leave the device's
Settings screen before idle tests. Firmware timing labels are not reliable wall
clock intervals; use its enable switch to turn screensaver off. Preserve readable
settings before testing and use the guarded restore controls.

## Optional local tools

Build Mac helpers with `node scripts/build-host-text.mjs` and
`node scripts/build-host-metrics.mjs`. Text input requires macOS Accessibility
permission and a focused target. A posted event does not prove insertion.
Enable Mac actions/metrics explicitly in Settings; they stop on restart.
Quit UltraWorkspace first to avoid executing the same broadcast action twice.

Devices captures the CoreBAR screen through an existing authenticated ADB
connection to the saved IPv4 address on port 5555. Capture preserves the
device’s debugging settings. Profiles still shows saved Vivo images and draft
diagrams when ADB is unavailable.
See [remote control](../research/remote-control.md) for device-specific findings.

`pnpm device:inspect` and `pnpm native:preview` are read-only investigation tools.
They use explicit legacy input files and do not write the application database.
Keep resulting reports private. They are not restoration or deployment guarantees.

## Verification

```sh
pnpm check
pnpm test
pnpm build
pnpm --filter @ultra-craft/web exec next start --hostname 127.0.0.1 --port 16140
# Another terminal:
pnpm test:e2e
```

`pnpm test` runs the server and package suites through Turbo. For a focused run,
`pnpm test:backend` selects the server, CoreBAR, and metrics workspaces.

Browser checks intercept API traffic with synthetic data, including login,
marketplace, automation and recovery. Stop the isolated server afterward. The
runner uses installed Chrome on macOS, or Playwright Chromium. Set
`REDESIGN_TEST_DATABASE_URL` to a disposable PostgreSQL database for the database
suite. Tests never authorize writes to real hardware.

Current firmware and outstanding physical checks are recorded in
[hardware versions](hardware-versions.md) and the [plan](../plan.md).

## Browser authentication

Local owner setup appears only before the first owner exists. It preserves the
workspace. To reset a password, stop the server and follow the
[owner CLI procedure](../../apps/server/README.md#owner-authentication); resetting
revokes existing sessions. Docker uses [operator bootstrap](docker.md#configure-and-start).
See [authentication boundaries](../architecture/monorepo.md#deployment-modes) for
cookie, origin and private-route policy.
