# Ultra Craft documentation

Start with [the plan](plan.md). It is the only active roadmap and owns priorities, product decisions, milestone status and completion criteria.

| Location | Purpose |
| --- | --- |
| [plan.md](plan.md) | What is next and what counts as done |
| [operations/](operations/local-development.md) | Running, configuring and recovering Ultra Craft |
| [architecture/](architecture/workspace.md) | Implemented behavior and recovered protocol contracts |
| [research/](research/ultraworkspace.md) | Findings, feature gaps and evidence; no separate priorities |
| [history/](history/mvp-acceptance.md) | Completed MVP scope and acceptance record |

## Technical references

- [Installed hardware versions](operations/hardware-versions.md): verified versions, owner-reported updates and firmware not yet applied.
- [Android launcher replacement](research/android-launcher-replacement.md): owner intent, hardware findings and a reversible migration approach.

- [CoreBAR protocol](architecture/corebar-protocol.md): discovery, pairing and deployment.
- [Remote control](research/remote-control.md): Android debugging, USB paths and remaining access blockers.
- [Desktop deployment](architecture/desktop-deployment.md): serializer, module IDs and assets.
- [Profile formats](architecture/profile-formats.md): native SQLite and experimental browser JSON.
- [HTTP API](architecture/http-api.md): local routes.
- [Telemetry](architecture/telemetry.md): experimental connectors.
- [Desktop gap audit](research/desktop-parity-gaps.md): static evidence and unverified feature leads.
- [Native widgets](research/native-widget-contracts.md): editor shapes, sizes, sounds and integration gaps.
- [Automation](research/automation-contract.md): rule serialization and replacement semantics.
- [Module controls](research/module-controls.md): ordinary controls and provisioning blockers.
- [Marketplace](research/marketplace.md): APP/Plugin contracts.
- [Vendor sources](research/vendor-sources.md) and [retained downloads](../vendor/sanytron/README.md).

Update the existing owning document when scope or behavior changes. Keep new research in research/, completed delivery records in history/, and credentials, user projects and raw device captures in ignored private storage. Historical material is not standing permission to operate devices.
