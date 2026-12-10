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
is covered by [workspace tests](../../apps/server/src/native-workspace.test.mjs).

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

The current gates pass: 475 backend checks, 24 package checks, 46 browser checks,
type checks and production build. The final 12 gateway/HTTP checks also pass after
the recovery guards were tightened. Two optional PostgreSQL checks remain skipped.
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

Devices now owns connection and pairing; Configuration owns module arrangement,
widgets/actions and selected-module hardware settings. Settings owns shared
services and maintenance. All 47 browser checks, type checks and the production
build pass. The new fixture checks cover navigation order, URL-restored editor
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
