# Ultra Craft plan

Updated 2026-12-09. This is the only active roadmap. M1 and M2 below describe the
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

## Scope decisions

- The web app is the primary configuration interface; native tray behavior is out
  of scope. Configuration switching uses import/export and retained local copies.
- One owner workspace, closed registration and sign-in in both web modes. Multi-tenant
  hosting is out of scope. Device pairing and provider login are separate identities.
- Desktop can reuse the web UI and local backend. Native mobile starts as a hosted
  client; standalone hardware control/offline sync need a separate design.
- Beszel widget updates should eventually run on CoreBAR, with hub configuration
  on the device. Hosted Ultra Craft is not intended as a required telemetry relay.

## Tracked follow-up work

| Work | When to resolve |
| --- | --- |
| On-device Beszel service and editable hub configuration | Next provider work; independent Android service |
| App install/update acceptance on LineOS 1.0.10 | Inventory read now succeeds (8 apps, 7 eligible launchers); physical lifecycle recheck remains |
| Vivo V2 readback, resource reconciliation and guarded restore | Before Vivo hardware apply acceptance |
| New module connection/removal recovery and simultaneous multiple-Vivo hardware checks | Next hardware session; first reconcile any retained Vivo gateway/display configuration mismatch; fixture coverage does not establish physical acceptance |
| Knob rotation, disconnected module swaps, USB shortcut limitations | Next hardware acceptance session |
| Remaining automation sensor/audio transitions and Weather checks | Relevant flow acceptance; preserve prior evidence |
| Desktop packaging and native mobile UI | Future client packaging work |

Current firmware and device evidence live in [hardware versions](operations/hardware-versions.md).
Existing parity evidence and unresolved details remain in the historical record.
