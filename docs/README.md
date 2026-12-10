# Ultra Craft documentation

## Start here

| Need | Document |
| --- | --- |
| Install and understand the project | [Root README](../README.md) |
| Priorities, milestone status and open work | [Plan](plan.md), the only active roadmap |
| Coding-agent conventions and safeguards | [AGENTS.md](../AGENTS.md) |
| Folder/package ownership and backend boundaries | [Monorepo](architecture/monorepo.md), [domain services](architecture/workspace.md) |
| Run, configure, back up or recover | [Local operation](operations/local-development.md), [Docker](operations/docker.md) |
| Current UX contract and acceptance evidence | [Experience design](design/experience.md), [verification](design/design-qa.md) |
| Installed firmware and device evidence | [Hardware versions](operations/hardware-versions.md) |
| Completed delivery records | [MVP acceptance](history/mvp-acceptance.md), [parity history](history/parity-plan.md) |

## Protocol and research references

Research records dated observations, not current completion status; use the plan
for remaining work. Original evidence and historical logs remain with their sources.

- [CoreBAR protocol](architecture/corebar-protocol.md): discovery, pairing, transport and firmware profile-sync limits.
- [Desktop deployment](architecture/desktop-deployment.md): serialization, module IDs and assets.
- [Profile formats](architecture/profile-formats.md): native SQLite, preservation and export limits.
- [HTTP API](architecture/http-api.md): domain routes behind the authenticated backend.
- [Telemetry](architecture/telemetry.md): connector data and freshness rules.
- [Remote control](research/remote-control.md): Android debugging and USB findings.
- [Launcher replacement](research/android-launcher-replacement.md): replacement feasibility and historical on-device widget research.
- [Archived Beszel experiments](research/beszel-provider.md): former integration and renderer evidence.
- [Desktop gap audit](research/desktop-parity-gaps.md): dated inventory and feature leads.
- [Native widgets](research/native-widget-contracts.md), [automation](research/automation-contract.md),
  [module controls](research/module-controls.md) and [marketplace](research/marketplace.md): recovered contracts.
- [Initial investigation](research/ultraworkspace.md), [analysis helpers](research/tools/README.md),
  [vendor sources](research/vendor-sources.md) and [retained downloads](../vendor/sanytron/README.md): methods and provenance.
