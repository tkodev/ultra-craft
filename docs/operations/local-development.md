# Local operation

## Start and verify

Run these commands from the checkout you are working in. Each checkout has its own private `artifacts/` directory; pairing and settings do not automatically transfer between worktrees.

```sh
npm ci
cp -n .env.example .env
npm start
```

Requires Node.js 24+. Open http://127.0.0.1:3140. SQLite may emit Node's experimental warning. Port conflicts usually indicate another server instance.

```sh
npm run check
npm test
git diff --check
```

Tests cover source protocols with fixtures, normalized metrics, age/missing states, DOM interactions, local HTTP boundaries, discovery, pairing/session behavior, private persistence, and native SQLite preservation. They do not prove visual layout, actual service access, official .umpf reopening, deployment, or native card rendering.

## Configure

| Variable | Meaning |
| --- | --- |
| PORT | Local HTTP port, default 3140 |
| COREBAR_HOST | Initial IPv4 target; the saved in-app address takes precedence |
| NATIVE_PROJECT_FILE | Optional initial .umpf source; browser-selected configuration takes precedence |
| TRUENAS_URL / TRUENAS_API_KEY | WSS JSON-RPC endpoint and reporting credential |
| TRUENAS_NAME / TRUENAS_SENSOR | Display name and optional exact CPU core |
| BESZEL_URL / BESZEL_TOKEN / BESZEL_SYSTEM_ID | PocketBase base URL, user token, system |
| BESZEL_NAME / BESZEL_SENSOR | Display name and exact temperature key |
| NODE_EXTRA_CA_CERTS | Private CA PEM path, set before Node starts |

Manage connections in the app to update source settings without restart. Saved settings override environment values after restart. Beszel sign-in lists systems; select a system and an exact sensor after readings arrive. Expired Beszel tokens require another sign-in. Clearing or changing credentials should happen through the local form, not a chat message.

## Private state and recovery

| Location | Contents / handling |
| --- | --- |
| .env | Optional initial credentials/config; ignored |
| artifacts/connections.json | Saved source credentials/settings; atomic mode-0600 writes |
| artifacts/corebar-auth.json | Host/serial/client identity/token; mode 0600 |
| artifacts/corebar-device.json | In-app IPv4 address; mode 0600; overrides COREBAR_HOST |
| artifacts/configurations/ | Uploaded sources, import backups and atomic active-selection record; private |
| artifacts/native-editor-*.umpf | Editable native working copies; may contain private data |
| artifacts/native-workspace-*/ | Verified baseline, deployment snapshots, and persistent recovery state |
| artifacts/native-profile.umpf | Private source export retained for investigation |
| artifacts/*catalog*.json and discovery traces | Raw device metadata; private |
| Browser localStorage | Internal profiles; browser/site-specific |

Do not delete pairing state merely to troubleshoot telemetry. Back up private files securely before any reset. Browser profile exports do not back up native files, pairing, or source credentials.

Native cleaned export removes known host tokens, but unknown app configuration can still be sensitive. Do not add complete project exports or raw session captures to Git. Release APKs and vendor pack ZIPs in vendor/ are public research inputs and contain no user project database.

### Native project backup and recovery

Close the project in UltraWorkspace and stop Ultra Craft before copying an active project. Use new destination paths:

```sh
npm run native:backup -- create /path/to/project.umpf artifacts/my-baseline
npm run native:backup -- verify artifacts/my-baseline
npm run native:backup -- restore artifacts/my-baseline artifacts/recovered.umpf
```

The backup contains the exact project database and a checksum/inventory manifest. It preserves attachments, unknown records, and existing project credentials. Keep the directory private. Files use mode 0600 and the new directory uses 0700. Creation and restoration refuse existing destinations; invalid SQLite, checksum mismatches, and nonempty WAL/journal files fail before recovery.

Restore creates a separate file. To recover web edits, stop the bridge, point `NATIVE_PROJECT_FILE` to that new file, and restart. Its new path creates a separate working copy; previous edits remain available. The command does not contact CoreBAR, reinstall apps, restore external files, or recover device-only settings. Checksum verification detects accidental changes, not malicious replacement of both database and manifest.

The real project's disposable rename/restore check reproduced the original database byte for byte. A newer baseline at `artifacts/m1/current-project-baseline` also retains the two downloaded plugins and four attachments. A hardware test restored the original profile name and confirmed it after reconnecting. The owner confirmed the clock, Sense Cube widgets, and Dot Key still behave as before. This bounded proof does not establish restoration of every device setting.

The owner welcomes simulator and CoreBAR testing. Warn them before each new device test so they can be ready for Accept/Cancel prompts. Explain when a write applies immediately without a prompt. The recovery test announced both its temporary change and automatic restoration in advance.

## Local integration observations

The supplied CoreBAR was 192.168.1.173 and reported LineOS 1.0.9(9). Pairing and saved authentication succeeded. Recheck addresses if the LAN changes.

Authorized read-only inspection of ~/ops identified Beszel deployment image henrygd/beszel:0.21.1 at https://stats.htko.ca; health succeeded, authenticated records remain unverified. TrueNAS candidates were regulus (.122) and sirius (.123) on the same LAN; HTTP/HTTPS probes refused connections at that time. Installed TrueNAS versions remain unknown. No authenticated service readings were obtained and no source credential was saved at the last check.

The ~/ops instructions restrict SSH/docker/deployment against real machines without explicit go-ahead. Research has not required those operations. These historical connection observations are not a request to change infrastructure.

## Read-only device inspection

```sh
npm run device:inspect
# Or supply an existing pairing file and a new output path:
npm run device:inspect -- /path/to/corebar-auth.json artifacts/inspections/manual.json
```

This authenticates the saved pairing against the matching discovered device, reads profile names, module online states, and installed apps, then closes the session. It never pairs, installs, or deploys. Reports exclude hardware serials, profile IDs, tokens, and app configuration URLs. Reports use owner-only permissions and refuse to overwrite an existing file. A failed section is unavailable, not an empty inventory; the command exits nonzero on partial failure.

The report explicitly marks `restorableBackup: false` and `deploymentReady: false`. It is an inventory snapshot, not a backup or deployment readiness check. The browser separately offers a recent authentication check.

## Offline native profile preview

```sh
npm run native:preview -- /path/to/export.umpf artifacts/m1/new-preview.json
```

Use a closed export and a new output file in an existing private directory. The command refuses a nonempty WAL or journal, writes with owner-only permissions, and never overwrites a report. It does not contact CoreBAR. The preview includes private module identifiers and possibly app configuration; it is not a cleaned export. See the [desktop contract](../architecture/desktop-deployment.md) for excluded deployment stages and verification limits.

## Device page

Open Device (`/device`) and save the IPv4 address, then use Check connection. The address survives restart without editing `.env`. If no address or environment override exists, the manager uses the host from its saved pairing. Startup checks once; later status refreshes do not repeatedly probe the device. Use Check connection to retry after a disconnect.

Pairing saved means only that local credentials exist. A successful check shows its time and expires after 30 seconds. Authentication failure offers Pair again; confirm on the device. Changing the address preserves the token, but discovery must match the saved device serial before that token is sent. A failed re-pair does not replace the old saved credentials.

The existing pairing was copied from the prior workspace into this local checkout with owner-only permissions. The original remains unchanged. No new pairing or device configuration write was needed.

## Native workspace operation

Profiles (`/`) shows widget order with a wider clock tile. The preview contains labels, not live readings or an exact device rendering. Open Create profile or Edit label to reveal their forms. Compare project versions expands automatically when local changes are pending.

The main page uses the configured closed export as an immutable baseline. Confirm it matches the device, edit locally, review both versions, and confirm no external changes before applying. Deployment also selects the default profile. Label readback cannot detect external widget/module changes: import a current export under a new path after such changes.

Reset local edits restores the imported baseline only in the editor; Apply sends it to the device. Restore last applied profiles reapplies the latest successful snapshot, not the original import. Failed deployments attempt rollback; interrupted or failed recovery blocks editing until restored. Keep the entire private workspace directory.

M2 exposed an incomplete original export: it omitted the visible decibel tile. The repaired four-widget profile was verified on hardware and is now configured as `artifacts/m2/verified-four-widget-source.umpf`. The old source and snapshots remain untouched. Do not return to the older three-widget baseline for routine recovery.

The owner confirmed Calculator launch/reordering/removal and final restoration of clock, temperature/humidity, decibels, presence, and Dot Key. Automated fixtures cover recovery failures; they do not replace physical checks.

## Store operation

Open Marketplace (`/marketplace`; `/store` remains an alias). Explore automatically loads the vendor APP catalog. Switch to Desktop plugins or search the vendor catalog; paging follows the active search. Download the chosen entry, then open Your library for verified downloads, plugin templates and runtime controls. Read installed apps explicitly queries CoreBAR; a downloaded badge only means a verified local package. Calculator is the supported install target; its install checkbox authorizes an immediate device operation. Refresh status while it runs. On failure or uncertainty, check the installed version before retrying. Bridge restart does not retry an interrupted install.

Download Website, register it, select a profile, and add a supported button locally. Review/apply from Profiles. Then enable Website actions on the store page and keep the bridge running. The Mac uses its default browser handler. On this Mac that is Choosy, so Google opens the Choosy selection dialog. The widget title remains Google. Runtime status reports a disconnected/stopped session; enable again after reconnect. No hotkey automation or plugin executable is run.

`artifacts/store/packages` holds hash-named verified downloads; `artifacts/store/install.json` retains the current install outcome. Native plugin packs live in the working project and deployment snapshots. Package downloads do not install anything until explicitly requested. Other catalog entries remain reference/download-only.

M3 acceptance is complete for Calculator and supported Website buttons. The owner confirmed Google opens Choosy, approved 60% icon size, and verified all four original widgets and Dot Key after restoration. Website remains registered; its temporary placement was removed and its listener stopped.


## Everyday setup and recovery

1. Close the current project in UltraWorkspace and use its current .umpf export. Open Configuration in Ultra Craft, choose the file, review its profiles/module count and pairing match, then confirm Use configuration. No restart or environment edit is required. Importing never deploys or changes pairing.
2. Enter the CoreBAR address in Device. Pair and accept on the physical device. Check connection after a network change. A denied or timed-out pairing preserves existing local credentials; do not delete them to retry.
3. Confirm the imported baseline is current. Edit a profile, review Local versus Last applied, then explicitly authorize Apply. Saving an edit is not deployment.
4. Use Apps and plugins for downloads/install/template registration. Verified downloads remain in the library after restart; missing or altered cached packages are excluded. Mac actions deliberately remain off after restart.
5. Use Hardware settings for direct settings. These writes can apply immediately. Dot Key targets are local profile edits and still require profile deployment.

For this installation, keep `artifacts/m2/verified-four-widget-source.umpf` as the source. It contains the recovered decibel widget. Keep all `artifacts/native-workspace-*`, `native-editor-*`, and `hardware-settings-*` directories, plus pairing and store state, in private backups. Stop Ultra Craft before copying these files. A cleaned `.umpf` export does not include live module-property or screensaver backups.

If a deployment fails, read its result before retrying. Successful automatic rollback retains local edits. Recovery-required blocks further edits until the last applied snapshot is restored. Reset local edits returns to the imported baseline, not the last successful deployment. Restore last applied reapplies the latest successful snapshot; it does not undo a successful change. To recover a separate archived project, follow Native project backup and recovery above.

For sensitivity, refresh its actual value and use the saved recovery record. Drift or a corrupt backup blocks automatic restoration. For screensaver, preserve the whole stored object. An absent baseline blocks writes; Settings → Display → Screensaver creates one. Downloading a screensaver from the device picker automatically selects it. Leave Settings before an idle test. Changes to stored screensaver settings need switching to a different profile to reload the controller. The firmware's enum labels do not reliably match elapsed time; Never does not disable it. Use the enable switch to turn it off.

The verified normal state is four widgets (clock, temperature/humidity, decibels, presence), Dot Key targeting Default Profile, Sense Cube sensitivity 50, and Whale selected but Closed. The owner observed five visible homescreen spots, with the clock consuming two; this is not a proven universal firmware capacity limit.

## Release verification scope

M1–M4 establish real-device download/install/use, settings, and restoration. M5 adds browser pairing, create/select/add/default/deploy, restart checks, fresh-setup guidance, keyboard navigation, and 390px/1280px layout checks. Failure injection uses fixtures for disconnect, rejected authentication, corrupt downloads, failed deployment/rollback, and interrupted settings writes. The hardware was not factory-reset or deliberately disconnected during M5. No screen-reader certification or universal firmware compatibility is claimed.


## Configuration import/export

`/configuration` accepts a closed `.umpf` file up to 20 MB. Review validates SQLite integrity, supported native schema, profile deployment shape, one default profile and a host identity. It stores a private source and exact backup before offering activation. The review compares identity with locally saved pairing only; it does not contact CoreBAR. A different or unpaired device can be imported locally, but the existing identity checks still guard device operations.

Activation retains the previous working copy, deployment snapshots and hardware-setting backups, and checkpoints its current edits. The editor, Marketplace and hardware-settings services switch together through an atomic selection file. Installation, active Mac actions or metrics, and unfinished profile recovery block switching. Edits or selection changes invalidate a pending review. Import previews expire after 15 minutes; abandoned upload folders are removed on the next upload or service initialization.

Previous configurations lets you return to retained local edits and recovery state. It does not restore the device. Newly imported configurations require the normal baseline/deployment confirmations. Export downloads the selected local edits, strips known host tokens and preserves other native records. Unknown app configuration may still contain secrets; exports do not include installed apps or separate hardware-setting backups.

`artifacts/configurations/selection.json` persists the selection across restart and takes precedence over `NATIVE_PROJECT_FILE`. The environment path remains a fallback for an installation that has never selected a configuration in the browser. Back up the entire private artifacts directory with Ultra Craft stopped; uploaded sources alone are insufficient. Do not hand-edit selection records or delete prior recovery directories.

## Mac text entry

Build the optional helper once on macOS with Command Line Tools installed:

```sh
node scripts/build-host-text.mjs
```

The executable stays in ignored `artifacts/runtime/`. In Marketplace, separately enable text entry after applying a supported text button. macOS Accessibility permission is required for the helper or the app launching Ultra Craft. Permission failures are reported; enabling does not silently grant access. Text is sent as Unicode keyboard events to the focused app, without touching the clipboard. Some apps ignore those events, so a successful post is not proof of insertion. Stop Mac actions before changing configuration; restart requires fresh opt-in.

## Binding reload and cleanup

After changing module bindings, open Calculator or another app on CoreBAR and return Home, then acknowledge the reload in Profiles. The owner verified this with a disabled Dot Key gesture. Opening Settings alone did not reload it. Selecting a different profile also worked, but may fire profile-change automations.

Sense Cube omitted tap scenes remain cached by firmware. Deployment sends a bounded intermediate payload to clear removed scenes before the canonical profiles, and repeats the necessary cleanup during rollback or interrupted recovery. Snapshot files retain the attempted configuration until recovery completes. Do not bypass that pipeline with direct profile writes.

## Native Mac metrics

Build the optional helper with `node scripts/build-host-metrics.mjs`. Add CPU, memory, storage or network widgets, apply the profile, then enable Mac metrics in Marketplace. The server shares aggregate readings only with the paired CoreBAR and only for applied widget types. It sends no process list, file paths or network addresses. Memory includes active, wired and compressed pages; storage uses macOS capacity available for important usage; network uses active non-loopback interfaces excluding utun.

Keep Ultra Craft running. Stop metrics before switching configurations; restarting the server leaves sharing off until enabled again. Missing samples return an error rather than a fabricated zero.

Quit UltraWorkspace before enabling Ultra Craft's Mac actions. CoreBAR broadcasts
host commands to every connected desktop listener; running both can execute the
same action twice. Ultra Craft checks local UltraWorkspace connections, but cannot
detect desktop listeners on another computer. Host actions remain stopped after
Ultra Craft restarts.
