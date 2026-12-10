# Ultra Craft plan

Updated 2026-12-10. This is the only active roadmap. M1 and M2 below describe the
redesign/backend delivery. Earlier M1–M11 numbers belong to
[historical parity delivery](history/parity-plan.md).

## Completed milestones

| Milestone | Delivered outcome | Acceptance |
| --- | --- | --- |
| M1: Responsive redesign | Next.js workspace for profiles, device/module configuration, marketplace, automations and settings; shared shadcn/CVA controls and explicit review/apply | Responsive and keyboard flows, revision/recovery guards and supported editors pass browser/domain checks. [Design contract](design/experience.md) |
| M2: Shared backend, storage and deployment | One authenticated backend, local PGlite/hosted PostgreSQL, Drizzle migrations, encrypted credentials and a backed-up legacy importer | Auth, ownership, restart/restore, migration and Docker deployment verified. [Architecture](architecture/monorepo.md) |

Both milestones are complete. The [verification record](design/design-qa.md)
owns test results and acceptance evidence. These checks do not establish full
hardware parity or complete the follow-ups below.

The Fastify refactor is complete. The shared backend registers TypeScript
controllers by feature, and the CoreBAR and metrics workspace packages use strict
TypeScript. See the [domain code map](architecture/workspace.md#domain-code-map).

## Scope decisions

- The web app is the primary configuration interface; native tray behavior is out
  of scope. Configuration switching uses import/export and retained local copies.
- Profiles combines profile management with widget and module editing. Confirmed
  edits persist in the local draft. Sync from device reads names and active
  status; Sync to device reviews replacement of the full library and offers
  activation of the editing profile. Complete configuration recovery requires
  a `.umpf` export because of the firmware's limited readback.
- Automations manages the devicewide rule list. Applied rules can block a
  conflicting profile activation until the rule is edited or removed and deployed.
- One owner workspace, closed registration and sign-in in both web modes. Multi-tenant
  hosting is out of scope. Device pairing and provider login are separate identities.
- Desktop can reuse the web UI and local backend. Native mobile starts as a hosted
  client; standalone hardware control/offline sync need a separate design.

## Product TODOs

- [x] Audit UI/UX and simplify module inventory with a scan-first add flow.
- [ ] Audit UI/UX and improve Marketplace browsing and app management.
- [ ] Remove Metrics and Metrics Source.
- [ ] Remove the TrueNAS connection.

## Tracked follow-up work

| Work | When to resolve |
| --- | --- |
| Generic error when opening Sync to device after Sync from device | Two consecutive reads succeeded on 2026-12-10; the reported intermittent failure was not reproduced. Known connection errors now remain visible. If it recurs, use the exact error to identify the failing stage |
| Profile sync and active-profile readback on LineOS 1.0.10 | Action 1003 succeeded twice in read-only checks on 2026-12-10. Verify reviewed library writes against a complete exported baseline in the next hardware session. [Firmware limits](architecture/corebar-protocol.md#profile-deployment-limits-on-lineos-1010) |
| App install/update acceptance on LineOS 1.0.10 | Inventory read now succeeds (8 apps, 7 eligible launchers); physical lifecycle recheck remains |
| Vivo V2 readback, resource reconciliation and guarded restore | Before Vivo hardware apply acceptance |
| New module connection/removal recovery and simultaneous multiple-Vivo hardware checks | Next hardware session; first reconcile any retained Vivo gateway/display configuration mismatch; fixture coverage does not establish physical acceptance |
| Knob rotation, disconnected module swaps, USB shortcut limitations | Next hardware acceptance session |
| Module executor reload with devicewide rules | Check binding behavior after Home resumes. Profile activation skips the extra transition when rules exist, and the reload status stays pending until confirmed. |
| Remaining automation sensor/audio transitions and Weather checks | Relevant flow acceptance; preserve prior evidence |
| Desktop packaging and native mobile UI | Future client packaging work |

Current firmware and device evidence live in [hardware versions](operations/hardware-versions.md).
Existing parity evidence and unresolved details remain in the historical record.
