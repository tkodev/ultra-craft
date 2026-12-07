# MVP acceptance history

Historical record for prototype 0.1.0. M1–M5 and visual refinement are complete for the bounded support list. Requirements and milestone instructions below describe that completed phase; current priorities live only in [the plan](../plan.md).

## Outcome

Manage one CoreBAR and its connected modules from Ultra Craft without opening UltraWorkspace for routine use: pair, configure supported hardware, download apps/plugins, and add existing app widgets to the LineOS homescreen.

The MVP targets the user's current hardware and firmware. It does not promise compatibility with every module, package, or vendor release. Establish the exact supported inventory in M1 and keep unsupported capabilities visible rather than silently ignoring them.

A one-time UltraWorkspace export is acceptable for onboarding if device readback is unavailable. Routine edits and deployment must then work independently, with a clear way to detect or reconcile external changes.

## Scope

Included:

- Pairing, saved authentication, reconnect, and useful connection/error states.
- Native profiles: create, rename, choose a default, and add/remove/reorder/configure supported existing widgets.
- CoreBAR settings and connected-module settings selected from the actual hardware inventory.
- Browse and download supported APP packages and desktop Plugin packs, with configuration/install handling appropriate to each type.
- Preview pending changes, preserve unrelated configuration, deploy, and recover from a failed change.
- A local browser interface with Device, Apps and plugins, and Profiles sections.

Deferred: custom apps/widgets, TrueNAS/Beszel home cards, firmware updates, replacing LineOS, multiple CoreBARs, remote hosting, exhaustive marketplace compatibility, and a general plugin SDK. A downloadable hotkey pack does not count as working unless its required host-side actions are supported; incompatible packs must be identified.

## Keep from the prototype

Reuse the Node bridge, pairing transport, native SQLite adapter, tests, and research evidence. Keep `.umpf` compatibility and preserve unknown fields and module bindings. No stack rewrite is needed to establish the device workflow.

The telemetry editor uses a separate browser-only format. Retain its data and connectors as experiments, but remove it from the main management flow as the native editor becomes usable. Its eight-widget limit and preview dimensions are not native layout requirements.

## Milestones

### M1: Reliable connection and recoverable configuration

**Kind:** system. **Depends on:** nothing. **Status:** complete, 2026-11-06. Connection, local backup/recovery, official-app reopening, desktop payload comparison, and hardware rename/restore passed. The owner confirmed the project is current and the clock, Sense Cube widgets, and Dot Key still work as before.

- Implemented address persistence, startup/manual checks, saved-pairing status, re-pair controls, and staged errors. Live reconnect checks passed. Fresh re-pair through the new UI and its visual usability remain M5 acceptance checks.
- Recorded the current firmware, modules, widgets, apps/plugins, and target controls below.
- Verified unchanged and renamed native exports reopen in UltraWorkspace, preserving bindings and attachments.
- Established the imported project as authority and demonstrated bounded profile restoration. Device-only album/player state and restoration of gateway settings, installed apps, external assets, integrations, and automation are outside this proof.

**Done when:** restarting Ultra Craft reconnects to the intended device; a complete baseline can be inspected and backed up; native file round-trips preserve bindings and attachments; and a restoration procedure has been demonstrated on a disposable configuration. Record any state the backup cannot restore.

**Review artifact:** connected-device view, supported inventory, and before/after recovery evidence. Existing pairing code is a head start, not completion of this milestone.

### M2: Edit and deploy a native homescreen

**Kind:** surface, the first end-to-end proof. **Depends on:** M1. **Status:** complete, 2026-11-07, for Calculator and the current hardware.

- Build native profile selection, creation, naming, and default selection.
- Add an existing installed app's widget from the device library; edit its supported parameters, reorder it, and remove it.
- Show pending changes and deploy the complete preserved profile configuration. Retain unknown widget data and module settings unless a widget is explicitly removed.
- Handle deployment failure and external configuration changes without silently overwriting them.

**Done when:** a widget added in Ultra Craft appears and works on LineOS home, survives reconnect, and can be edited and removed. Other profiles/widgets/modules remain intact, and the baseline can be restored. Routine use requires no UltraWorkspace step.

**Review artifact:** a live create/edit/deploy/reconnect/restore walkthrough. This proves the shared native model before expanding management surfaces.

### M3: Download and use apps and plugins

**Kind:** surface. **Depends on:** M2. **Status:** complete, 2026-11-07, for Calculator and Website buttons with remote icons. Verified downloads, Calculator reinstall/version readback/launch, Website registration, Google action through Choosy, and four-widget restoration passed. The owner confirmed the widgets and Dot Key work normally.

- Recover catalog/download requests and show available packages with identity, version, and compatibility.
- Download desktop Plugin packs and register their supported templates.
- Download/install a device APP through the recovered lifecycle and expose its supported configuration.
- Report actual download/install state and recover cleanly from interrupted or rejected operations.

**Done when:** one supported APP and one supported Plugin complete their respective workflows through Ultra Craft. The APP's widget can be added through M2, and the Plugin's representative action works on the target host. Unrelated installed apps remain intact. Record the tested support list rather than claiming the whole marketplace works.

**Review artifact:** catalog-to-use walkthrough for both package types, including a failed download/install case.

### M4: Configure CoreBAR and connected modules

**Kind:** surface. **Depends on:** M2. **Status:** complete, 2026-11-07, for the current hardware. Sense Cube sensitivity, Dot Key Button 1 profile switching, CoreBAR default-profile switching, and Whale screensaver enable/delay/restore passed. The owner confirmed all four widgets, Dot Key, and the restored Closed screensaver state.

- Display the connected-module inventory and current supported settings.
- Implement the CoreBAR and module controls agreed in M1, using recovered schemas rather than guessed fields.
- Preserve bindings, unrelated settings, and unsupported records. Handle disconnected modules clearly.

**Done when:** the selected CoreBAR settings and settings for each module on the MVP support list can be changed, confirmed on hardware, and retained after reconnect. Existing module widgets still work. If a required module cannot be supported, record the blocker rather than declaring this milestone complete.

**Review artifact:** hardware settings walkthrough for the bar and each supported module.

### M5: Everyday-use release

**Kind:** sweep. **Depends on:** M3 and M4. **Status:** complete, 2026-11-07, for the bounded local MVP. Browser pairing, catalog/download, create/add/default/deploy, reconnect, and owner-confirmed recovery passed. Fresh-setup and failure cases use isolated previews/fixtures; the hardware was not factory-reset. The requested T3 Code/Codex-inspired redesign is a separate follow-up.

- Make Device, Apps and plugins, and Profiles one coherent interface. Keep telemetry experiments outside the default flow.
- Verify keyboard access, narrow-window usability, empty/loading/error states, and clear saved-versus-applied status.
- Exercise fresh setup, restart, device disconnect, rejected credentials, download failure, deployment failure, and restoration.
- Document supported hardware/packages, setup, backup, and remaining limitations. Run automated checks and live acceptance separately.

**Done when:** from a fresh local setup, the user can pair, restore/import their baseline if needed, download the supported APP/Plugin examples, configure the supported hardware, and add/configure/deploy an app widget without opening UltraWorkspace after onboarding. Existing setup survives the workflow and recovery works.

**Review artifact:** the complete everyday-use walkthrough on the target hardware. Passing fixtures alone does not release the MVP.

## Dependencies and delivery

M1 → M2 → M3 and M4 → M5. M3 and M4 share M2's proven native model but do not depend on each other. Default implementation order is M3, then M4; no parallel agent work is implied.

Review each milestone against its completion criteria before calling it done. Keep scope changes and status here; recovered contracts belong in the technical references. Work stays in the local repo, as requested.

## M1 evidence and limits

- Connection controls now save the address without restarting, keep existing credentials, verify device identity before authentication, and expire old checks. Two fresh manager instances authenticated to LineOS 1.0.9(9) using the existing pairing. DOM/API tests cover editing, re-pair controls, origin checks, failure states, and concurrent operations. No new physical pairing was performed.

- Verified live: saved authentication, one profile label/ID, two online modules, seven installed apps. The read-only inspection command can repeat this check.
- Verified offline: unchanged and renamed native exports survive adapter reimport/reexport; original bytes and module bindings remain intact. A disposable rename followed by local restoration reproduced the baseline byte for byte. The newer closed original project is backed up with both plugins and four attachments; attachment records survive a cleaned renamed export unchanged.
- Verified in UltraWorkspace: the unchanged export opens with all three widgets, and its temperature/humidity editor resolves the Sense Cube binding. The owner accepted the desktop pairing prompt; Ultra Craft's original credentials still authenticate. The renamed export also reopened with both plugins, using a host-only override to the local simulator; all non-host records and attachments matched the adapter output.
- Verified at runtime: the reconstructed profile and gateway payloads exactly match desktop requests for this baseline. The isolated capture also recorded integration configuration, an empty asset ZIP upload, and profile selection. Simulator responses do not prove hardware behavior.
- Decision: use the imported project as the editable authority, with a private verified baseline. Device reads cannot reconcile arbitrary external edits. Require a refreshed authoritative project after external configuration changes; M2 must enforce this workflow before enabling deployment. See [authority and recovery](../architecture/profile-formats.md#authority-and-recovery-policy).
- Hardware recovery passed: the authorized 30-second rename/restore test confirmed both names after separate reconnects and exited successfully. The owner confirmed the project is current and the clock, Sense Cube widgets, and Dot Key still behave as before. The test used the preserved profile payload and did not change gateway configuration, apps, integrations, assets, or automation. Device-only album/player state is outside this recovery scope.
- The inspected profile-read action returns labels/IDs only. Deployment replaces all profiles and acknowledges before module reload, so inventory success is insufficient for deployment readiness.

See [protocol findings](../architecture/corebar-protocol.md#m1-read-and-recovery-findings), [native verification](../architecture/profile-formats.md#m1-local-verification), [desktop capture](../research/evidence/m1-desktop-capture.json), and [hardware recovery](../research/evidence/m1-hardware-recovery.json). M1 is complete within the documented baseline and recovery limits.

### Target inventory and controls

These are the concrete MVP targets, not a claim that hardware writes already work.

| Target | Observed baseline | Selected scope and remaining proof |
| --- | --- | --- |
| CoreBAR | LineOS 1.0.9(9), one profile | Pair/check/reconnect verified. Profile names/default and screensaver enable/idle delay are targets; Whale screensaver enable/delay/restore verified. |
| Dot Key | Product 268435457; preserved profile binding | Button 1 single-click target editing and deployment/restoration implemented; other actions preserved. The owner confirmed physical Button 1 switches to the test profile. |
| Sense Cube | Product 268435460; temperature/humidity and presence widgets | Preserve module binding and configure its profile widgets. Tap/shock sensitivity (device 15, property 1) supports verified read/write/restore. Profile mode/visibility fields are tap-rhythm rules, not presence controls. |
| Installed APPs | Calculator 1.0.2, Alarmclock 1.0.2, Space Dodger 1.13, AuroraSniper 1.3, WhiteNoise 1.0.5, StellarRing 1.0.1, HomeAssistant 1.0.4 | Use Calculator as the first M2 existing-app candidate. Installation and app-widget behavior remain unproven. |
| Desktop Plugins | ZOOM Hotkey Plugin and OBS Hotkey Plugin in the current project | Preserve their packs/icons now. M3 must prove one host action before claiming usable Plugin support. |

The verified widget set is TIME, SENSE_CUBE, SENSE_CUBE_AUDIO, and SENSE_CUBE_RADAR. The original export omitted the sound tile; M2 reconstructed it from the recovered format and existing module binding, and the owner verified restoration. The app catalog's `allowProfile` flag alone is not a complete widget-compatibility contract.

## M2 evidence and limits

- The main UI now edits native profiles, reviews changes, reads installed apps, and deploys through revision checks and private recovery snapshots. Telemetry moved to `/experiments`.
- Calculator-only appeared and launched on hardware. Calculator was then moved first alongside the imported widgets; the owner confirmed its order and operation.
- The owner caught a missing decibel tile. The imported baseline had only three widget records. Reconstructed SENSE_CUBE_AUDIO from the vendor format and existing Sense Cube binding, removed Calculator, and restored clock, temperature/humidity, decibels, and presence. The owner confirmed all four and Dot Key work.
- The verified four-widget project is now the local recovery source. The original export remains unchanged. This corrects the earlier assumption that the export contained every visible tile.
- Saving profiles and selecting the active profile did not refresh the screen. Deployment now uploads an empty ZIP with `isFull=false`, which triggers LineOS reload without deleting assets. Recovery uses the same sequence.
- Calculator supplies its own label/icon and has no per-widget settings. General app support and module-widget creation remain outside M2.
- Profile-label readback cannot verify rendering or detect arbitrary external edits. Physical acceptance is recorded separately. Failure/rollback and interrupted deployment are covered by fixtures; hardware fault injection was not performed.
- The owner observes five visible spots, with the clock using two. LineOS uses a horizontal list; a hard total widget limit is not established. Do not equate record count with visible capacity.
- 58 automated tests, syntax checks, and whitespace checks passed. Browser visual usability remains M5 work.

See [M2 evidence](../research/evidence/m2-hardware.json) and [deployment contract](../architecture/desktop-deployment.md).

## M3 evidence and limits

- Live APP and Plugin catalogs, SHA-256 checked downloads, durable installation progress, and native Website template registration are implemented.
- Calculator 1.0.2 reinstallation completed with a terminal event and matching version after reconnect. The owner confirmed it opens. All seven installed package identities remained present.
- The Google Website button opened Choosy, the Mac default browser handler. Its title remains Google. The owner selected and approved 60% icon size; this is the default for new Website placements.
- The four-widget baseline was reapplied, the Website listener stopped, and the plugin pack retained. The owner confirmed clock, temperature/humidity, decibels, presence, and Dot Key all work normally. Restart preserved this state.
- 75 automated tests pass. Fixtures cover corrupt downloads, interrupted/failed installs, mismatched versions, plugin validation, URL restrictions, and heartbeat failure. Hardware faults were not injected.
- Support remains bounded: Calculator has no configuration UI; other APP installs, hotkey packs, local plugin icon uploads, and arbitrary host commands are not supported. The device downloads its own latest vendor APK; local hash checks do not attest device bytes. Browser visual usability remains M5 work.

See [M3 evidence](../research/evidence/m3-progress.json) and [marketplace contracts](../research/marketplace.md).

## Visual refinement after M5

Implemented the T3 Code/Codex-inspired dark interface: persistent sidebar, dedicated Device page, compact profile controls, widget order preview, catalog cards, and grouped plugin templates. Mobile styles move navigation above the content. Editing and comparison details use native keyboard-accessible disclosures.

The profile preview contains no live readings. Hardware operations retain their existing confirmations and recovery behavior. No device configuration was written during this redesign. The four-widget recovery source and separate settings backups are unchanged.

All 104 tests pass, including management-route assets and profile navigation checks. The desktop Profiles layout was visually inspected; this does not establish a full accessibility audit. Custom app/widget support remains future work.


## M4 evidence and limits

- `/settings` shows module online state, existing Dot Key Button 1 profile targets, Sense Cube tap/shock sensitivity, and screensaver availability. Dot Key edits stay local until reviewed and deployed. Direct settings writes require confirmation and keep separate private recovery records.
- Sense Cube completed 50 → 51 → 50 with exact-address readback over fresh authenticated sessions. Its firmware write acknowledgement incorrectly puts property ID 1 in both device/property fields. Static `QLinkProduct.writeDeviceProperty` and captured replies agree; only this bounded write-acknowledgement quirk is accepted. Reads still require device 15/property 1. Physical tap sensitivity has not been calibrated.
- The first two attempts rejected this malformed acknowledgement and restored 50. They were not counted as successful applies. The corrected implementation passed and restored 50.
- Dot Key's existing single-click action was redirected to a temporary Calculator profile, deployed, then restored. Other gestures and bindings were preserved. On the follow-up test, the owner pressed Button 1 and confirmed the Calculator-only profile appeared.
- CoreBAR's default profile was changed to the Calculator test profile. Logitech camera images confirmed Calculator, then the four-widget homescreen after restoration. Both modules remained online. The original project, default profile, and Dot Key target were restored; the temporary profile was removed and the Website pack retained.
- Screensaver passed after the owner created its baseline through Settings → Display and downloaded Whale through Settings → Screensaver. Download automatically applies the package. Version-zero configurations without media are now supported. Ultra Craft enabled Whale with TIME_30S and reloaded through a profile change; the owner confirmed visible activation. Full readback matched the saved baseline after restoration to Closed/NEVER, retaining Whale. The owner confirmed all four widgets, Dot Key, and that Whale stayed off after idle. Exact elapsed timing was not measured.
- 101 automated tests pass. Private captures and recovery records are under `artifacts/m4/` and `artifacts/hardware-settings-*/`. Camera capture used only Logitech video, no audio. See [M4 evidence](../research/evidence/m4-progress.json).


## M5 release evidence

- Shared navigation and skip links across Profiles, Apps and plugins, and Settings; telemetry stays outside the main navigation. Pending/applied state is explicit, and keyboard focus returns to results after operations.
- Fixed new-profile selection when native ordering inserts first, concurrent store/project reads competing for the workspace lock, missing fresh-settings guidance, empty sensitivity input, and a catalog button without a handler. Relative and absolute source paths now select the same persisted workspace.
- Browser checks at 390px and 1280px found no horizontal page overflow. Tab focus and skip-to-main worked. Fresh unconfigured Profiles/Settings were checked in an isolated local preview. The existing palette was retained; this is not the requested visual redesign or a full accessibility certification.
- Browser pairing first timed out without replacing local credentials; a second request succeeded. Saved authentication worked over a fresh session and after restarting the server.
- Loaded the live app catalog and downloaded/verified Calculator through the browser; install stayed gated by confirmation. M3's tested Calculator installation and Website/Choosy action remain the package acceptance evidence.
- Used browser controls to create/select a temporary profile, set its default, add Calculator, confirm and deploy. The owner confirmed Calculator appeared and opened. The exact pre-test native file was restored, reapplied, and verified; the owner confirmed four widgets, Dot Key, and Whale still off.
- 104 automated tests pass. Existing fixtures cover disconnect, rejected credentials, download/install failures, deployment rollback, and interrupted recovery. Hardware faults and factory reset were not injected. See [M5 evidence](../research/evidence/m5-progress.json).
