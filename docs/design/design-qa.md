# Redesign verification

Recorded 2026-12-09. The acceptance run passed 459 domain tests, 24 package tests
and 40 Playwright scenarios. Two optional PostgreSQL cases require a disposable
database. Workspace type checks, the production web build, frozen dependency
installation, Compose configuration and the cleanup server image build passed.

## Browser coverage

| Area | Checked behavior |
| --- | --- |
| Configuration and Profiles | URL-only profile selection, reviewed import and exact upload/download bytes, revision conflicts, local save, selected-profile apply, baseline and recovery guards. [Workspace](../../tests/workspace.spec.ts), [import/export](../../tests/configuration.spec.ts). |
| Editors | Empty-slot placement, drag reordering, module payloads, confirmed Vivo and wired module preparation, synchronized icon scaling, World Clock presets and private Weather keys. [Workspace](../../tests/workspace.spec.ts), [payloads](../../tests/editor-payload.spec.ts), [editor forms](../../tests/forms-editors.spec.ts), [parity](../../tests/legacy-parity.spec.ts). |
| Devices, automation and marketplace | Confirmed pairing repair, separate automation apply, catalog browsing without writes, install confirmation and uncertain outcomes, provider credential cleanup, theme persistence and runtime permissions. [Secondary screens](../../tests/secondary.spec.ts), [editor forms](../../tests/forms-editors.spec.ts), [parity](../../tests/legacy-parity.spec.ts). |
| Access and responsive UI | Local and Docker login gates, protected cache removal on sign-out, local first-run setup, labeled form validation, 375px layouts across all six destinations, active mobile navigation and dialog focus restoration. [Access](../../tests/access.spec.ts), [forms](../../tests/forms.spec.ts), [workspace](../../tests/workspace.spec.ts), [secondary screens](../../tests/secondary.spec.ts). |

Header pills measured 36px on desktop and 44px on touch. Screenshots and traces
are stored privately under `artifacts/redesign-qa/`. Native project preservation
is covered by [workspace tests](../../apps/server/src/modules/workspace/native-workspace.test.mjs).

The root frontend's active coverage moved to browser and domain tests. Its
experimental browser-only telemetry workspace and `.ultracraft.json` editor
were retired.

## Production and deployment acceptance

- The local migration backed up 299 files and imported 27 records. It retained
  both configurations, all three profiles, four saved modules, pairing and Beszel
  credentials. The migrated server restarted and rejected unsigned private API
  requests. A disposable PGlite browser run verified owner setup, login, reload
  and logout through the real web proxy.
- Linux arm64 web and server images built. Disposable HTTPS Compose verified
  startup failure handling, owner bootstrap, private routes, session revocation,
  preferences across restart and restore into fresh state and database volumes.
- Read-only navigation through all six production routes raised no client errors
  or unexpected writes. Saved Beszel images rendered from owned project assets.
  CoreBAR inventory returned eight apps, including seven eligible launchers.

Hardware writes were exercised through fixtures. Current screen fidelity and
physical deployment remain outside this acceptance. [Tracked follow-ups](../plan.md).

## Module management, 2026-12-10

That run passed 475 backend checks, 24 package checks, 46 browser checks,
type checks and the production build. The final 12 gateway/HTTP checks also
passed after the recovery guards were tightened. Two optional PostgreSQL checks
were skipped.
[Module UI](../../tests/modules.spec.ts) covers ordering, removal
restrictions, multiple Vivo editors, automatic/custom connection labels, physical
confirmation and recovery after source changes. Gateway fixtures cover distinct
Vivo addresses, interrupted writes, restart/recheck/restore, separate automation
dependencies and preserving unrelated drafts. Desktop and 375px inspection found
no horizontal overflow. Fast module switching pauses edits until selection settles.

These are fixture results. No module discovery, pairing or configuration write was
sent to the real CoreBAR. Multiple-Vivo and new gateway recovery hardware acceptance
remain in the plan. Connection registration does not verify Vivo display resources.

## Page ownership, 2026-12-10

In this iteration, Devices owned connection and pairing, Configuration owned
module arrangement, widgets/actions and selected-module settings, and Settings
owned shared services and maintenance. All 47 browser checks, type checks and
the production build passed. The fixture checks covered navigation order, URL-restored editor
tabs, isolated hardware controls and recovery records, explicit reads, no writes
from navigation, and 375px layouts. No physical configuration was changed.

## Backend ownership migration, 2026-12-10

The root backend moved into `apps/server/src/`. Shared CoreBAR protocol/project
primitives and metrics rendering now have workspace packages used by the server
and operator tools. The root `src/` directory is removed.

All 502 server/package tests pass; two optional PostgreSQL tests remain skipped.
Type checks, frozen installation, production build, both Docker image builds and
Compose validation with fixture values pass. A network-isolated server container
loaded the moved modules and pinned certificate, rendered a metrics PNG, and
verified unchanged default state paths. Operator imports and synthetic A2UI export
also pass. The restarted local app returns healthy responses and rejects unsigned
private API requests. No hardware configuration was changed.

Module removal now refreshes its dependency review on open, submits the reviewed
revision, and reports failed reads or blocking state explicitly. Seven module
browser checks, web type checks and the production build pass. Fixture removal
tests made no changes to the connected hardware or the user's configuration.

The browser suite now lives in `tests/`; all 49 checks pass after the move and
the header rename to “Current profile.” The production build also passes.

Fastify now owns routing, ingress/auth hooks and shutdown. Controllers and domain
services live under feature modules; CoreBAR and metrics are strict TypeScript.
Verification passed: 464 server tests, 42 package/web unit tests, 49 browser tests,
workspace type checks, production build and both Docker image builds. Two optional
PostgreSQL tests remain skipped. Slow-upload, parser-failure and disconnect tests
verify configuration admission before buffering and retention during deployments.
Isolated server/bridge startup preserves login across restart; container imports,
PNG rendering, private-route rejection and shutdown pass. The restarted local app
is healthy. No hardware configuration was changed.

## Earlier module and gateway flow

The earlier flow used local-only Save and cleared a removed module’s bindings
across profiles. Its verification included 469 server tests, 25 focused browser
checks, workspace typechecks and a Next production build. Fifteen gateway
fixtures covered cleanup ordering, lost acknowledgments, restart recovery and
restoration. That work used fixtures for device writes. See the current
[Review workflow](experience.md#saving-deployment-and-recovery).

## Merged Profiles workspace and scoped saves

Profiles now owns profile management, module selection and widget/action editing,
with a page-specific Review action. Save sends reviewed content to CoreBAR without
selecting it; Save and apply selects it. Reviewed list deletions and startup-default
changes are included while other profiles' content drafts remain local. Module
membership, bindings, order and Vivo layouts belong to the editing profile.
Devicewide automation rules remain independent, and conflicts link to Automations.
The active Beszel integration is removed; its research remains available.

Verification passed: 470 server tests, 42 package/web tests, workspace typechecks
and the Next production build. Two optional PostgreSQL tests remain skipped.
The full 50-test browser suite passed, followed by 28 focused workspace/module
checks covering three added lifecycle cases. Fixtures verify scoped removals,
inactive Save, reviewed deletions/default changes, global rule preservation,
unsaved automation references, uncertain writes, restart recovery and composed
Vivo gateway updates. The restarted app serves Profiles, reports healthy and
rejects unsigned private requests. No hardware configuration was changed;
physical acceptance remains tracked in the plan.

Hardware settings and the shared module inventory now live only on Devices.
The web typecheck, production build and 12 secondary/parity browser fixtures
passed after the move, including mobile layout and read-only navigation checks.
The restarted app is healthy; no physical settings were changed.

## Profile library and device sync, 2026-12-10

Profiles now uses visual cards and a module canvas, with separate headers for
the library, editing profile, modules and selected content. Device observations
are separate from draft changes. Sync from device reads names, IDs and active
status; Sync to device reviews the whole library and any device-only removals.
The [firmware limitation](../architecture/corebar-protocol.md#profile-deployment-limits-on-lineos-1010)
and retained static evidence explain why this cannot import complete layouts.

Verification passed 486 server tests, 10 API/query tests and 58 browser scenarios.
The final production build, workspace checks and 33 focused browser scenarios
also passed after card sizing and Vivo connection-label adjustments.
Coverage includes reviewed device revisions, unrelated profile drift, inactive
saves, global automation conflicts, interrupted recovery, and preserving untouched
device-only profiles when a gateway write fails. Desktop and 375px screenshots
were inspected. Browser and device-write tests use fixtures; no hardware
configuration was changed. Physical sync acceptance remains in the plan.

## Local drafts and workspace settings, 2026-12-10

Editing-profile Review now saves only a local checkpoint. It leaves the device
snapshot and unsynced status intact; only Sync to device sends profiles. The
library shows names, counts and status without widget previews, and New profile
shares its header with sync controls. Workspace import, export and switching
moved to Settings. Vivo uses the same selected-module header as the other editors.

Twenty focused domain/HTTP checks verify local-save revisions, durable backups,
restart persistence, no device calls, and sanitized connection errors. Workspace
type checks, the production web build and all 59 browser scenarios pass. The
browser run covers Settings import/export bytes, workspace switching, local Save,
device sync activation, the Vivo header, and desktop/mobile layouts. Two authenticated read-only checks
of the paired CoreBAR each returned four profiles and active-profile status.
The reported intermittent sync error was not reproduced; known transport errors
now reach the UI instead of its generic fallback. No device configuration was written.

## Direct draft save and separate Options, 2026-12-10

Rename remains a separate dialog. Options sits beside it and edits name visibility
and the profile image. Cancel discards option edits; failed writes retain inputs
and the opening revision across refetches. The editing-profile Save checkpoints
the local draft directly. Device sync and explicit recovery remain separate.

Web build, workspace type checks and all 59 browser checks passed. Three checks
needed their alert selectors scoped to main content and passed on rerun. Fixtures
verified local-only requests, revision conflicts, focus return, pending-save
locks, recovery and desktop/mobile layouts. No hardware configuration was written.

## Workspace rename, 2026-12-10

Settings offers Rename workspace beside import/export. The dialog validates the
name and retains input on stale-revision errors. Only the local label changes;
profile contents, native files and device state remain intact. Persistence after
restart, invalid input and foreign-origin rejection passed five configuration
backend tests. Three browser checks, workspace type checks and the web build
passed. No hardware writes were performed.

## Shared headings, 2026-12-10

All application titles use the shared Heading component, including Radix dialog
titles. Profile library and Editing profile own matching top borders through
that component; the editing section no longer supplies a duplicate border.
Page, section and plain variants share typography and support focused titles,
actions, badges and descriptions. Profile action buttons stay grouped on mobile.

Workspace type checks and the production web build passed. All 60 browser checks
passed across the full run and the focused rerun after fixing mobile action
wrapping. Border ownership, matching title sizes, mobile overflow, focus return,
revision conflicts and dialog naming were checked with fixtures. The 375px
Profiles capture was inspected. No hardware writes were performed.
