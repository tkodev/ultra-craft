# Ultra Craft

A local replacement for UltraWorkspace: pair with CoreBAR, download apps and plugins, configure the bar and connected modules, and add app widgets to its homescreen. Work now focuses on UltraWorkspace parity, Knob/Vivo features and Beszel-backed homescreen data.

The local MVP supports the tested CoreBAR on LineOS 1.0.9(9), Dot Key, and Sense Cube. A one-time current UltraWorkspace export supplies the native project baseline. Routine supported edits then work in Ultra Craft.

## Supported workflow

- **Configuration:** import/export `.umpf` files in the browser and return to previous local configurations without restarting.
- **Device:** pair, save the address, and reconnect with identity checks.
- **Profiles:** native widgets, app launchers, integration entities, grouped USB shortcuts and multi-action cards; five-slot capacity, dependency checks, live profile selection and recovery.
- **Marketplace:** the vendor catalog, persistent verified downloads, app install/update/removal and configuration access. Plugin support follows validated actions and assets; unsupported buttons stay visible with a reason. Mac website and optional text actions require explicit enablement; USB shortcuts can be edited for the target app.
- **Metrics:** native Mac CPU, memory, storage and network readings, or one Beszel system feeding CPU, memory and storage. A scoped Home Assistant publisher supplies Beszel CPU temperature. Four Arcturus tiles passed on-device checks. [Setup and limits](tools/beszel-provider/README.md). Build the optional helper as described in [local setup](docs/operations/local-development.md).
- **Automation:** profile, Sense Cube and app-state triggers, including multiple triggers; delay, profile, brightness, volume, sound and app-launch actions. Device choices and deployment use independent verification and recovery.
- **Hardware settings:** screensaver, sensitivity, module names, Dot Key gestures, Sense Cube tap patterns and bounded Knob Key bindings. Binding changes expose the required runtime reload step.

Hardware acceptance is ongoing; this is not full parity. Knob Key and Vivo Cube are registered alongside the retained Dot Key and Sense Cube. Settings supports discovered-module preparation and Vivo layer/image editing. Weather Apply, general gateway deployment, remaining physical checks and Vivo display recovery remain tracked in the [plan](docs/plan.md). Mac text entry and Home Assistant sensor readings have passed hardware checks. Configure Beszel at `/experiments`, then select its metric feed in Marketplace → Your library.

The interface uses a compact dark sidebar, a profile order preview, and collapsible editing controls. Device connection has its own page.

## Run locally

Requires Node.js 24 or later.

```sh
npm ci
cp -n .env.example .env
npm start
```

Open http://127.0.0.1:3140. Set the CoreBAR address in the app for device access. Import an existing `.umpf` export on the Configuration page for native editing. `NATIVE_PROJECT_FILE` is an optional initial source; browser selection takes precedence. `COREBAR_HOST` remains an optional initial address. Telemetry credentials are optional.

The server listens on loopback. Private settings and working copies stay in ignored `artifacts/`; experimental browser profiles stay in localStorage. Neither browser exports nor native exports are complete device backups.

```sh
npm run check
npm test
```

See the [plan](docs/plan.md) for priorities and status, the [MVP acceptance history](docs/history/mvp-acceptance.md) for completed work, [local setup](docs/operations/local-development.md) for configuration and recovery, and [documentation index](docs/README.md) for protocol and research references.
