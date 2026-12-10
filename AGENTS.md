# Ultra Craft agent guide

Ultra Craft replaces UltraWorkspace workflows for CoreBAR and its modules.
Preserve native projects, device identities and recovery state while improving
configuration, marketplace, automation and metrics support.

## Start here

- Work in the local checkout. Do not create a worktree, commit, push or open a PR
  unless the user requests it. Inspect `git status` and preserve unrelated edits.
- Read [the plan](docs/plan.md) for scope and unfinished work. It is the only active
  roadmap. Historical acceptance records are evidence, not standing authorization.
- Read the nearest `AGENTS.md` before changing a subtree. For Next.js work, follow
  [apps/web/AGENTS.md](apps/web/AGENTS.md) and its installed-documentation guidance.
- When available, load the user's git, writing and figma skills first for code
  changes, then the applicable software skills. Use plain, concise prose.
- Keep changes focused. Coordinate file ownership when using agents; do not have
  multiple agents edit the same files or restart the same server. Give parallel
  Playwright runs separate `--output` directories to avoid trace/download collisions.

## Code ownership

Use the [package map](docs/architecture/monorepo.md#repository-layout) to find the
owning layer. Keep API/query code independent of Next.js and Node-only hardware
code. Reuse domain services in `apps/server/src/` and shared code in `packages/`.
Apps and scripts use workspace package exports for shared code. Keep packages
independent of app internals and add desktop/mobile packages when they have code.
Only intentional static assets belong in `apps/web/public`, never source, tests
or private previews.

## UI and state

- Use the existing shadcn components in `@ultra-craft/ui` before adding primitives.
  Follow [shared UI setup](packages/ui/README.md) for registry additions.
- Use shared `Heading` for titles and section headers. Use `variant="card"` for
  section cards and `inset={false}` when the card already provides padding.
  Standalone section headings own the top divider.
- Use CVA, `cn()` and semantic Tailwind v4 tokens. Follow the existing component
  shape: named exports, forwarded refs, local `styles`, atomic directories and
  copy in `constants/`. Avoid parallel component systems and inline color values.
- Prefer visual selection, layout previews and focused inspectors. Keep advanced
  fields in context. Follow [experience design](docs/design/experience.md); previews
  must distinguish drafts, saved images and actual device captures.
- URL parameters own profile/module/widget selection. React Query owns remote
  state. React Hook Form owns editable values, validation and field errors;
  use `register` for inputs and `Controller` for composite controls.
- Preserve unsaved input across ordinary refetches. Reset deliberately when opening
  or switching an editor, or after a successful save. Server validation is final.
- Keep profile edits local. Confirmed edits persist directly in the draft.
  Rename and Options use separate dialogs. Sync to device owns library deployment and
  optional activation of the editing profile. Editor selection describes the
  local draft, not the active device profile.
- Keep devicewide automation deployment in Automations. Show rule conflicts in
  the device sync review and link to Automations to resolve them.
- Retain labels, visible keyboard focus, dialog focus restoration, touch targets
  and responsive layouts. Status must not rely on color alone.

## Backend and hardware invariants

- Both local web and Docker require owner authentication. Protect private APIs,
  exports and preview assets. Do not bypass origin, ownership or ingress checks.
- Use Drizzle migrations compatible with PostgreSQL and local PGlite. Never edit
  an applied migration or silently replace existing user state. Use disposable
  databases for tests; follow [database procedures](packages/database/README.md).
- Keep credentials server-side and out of logs, query/mutation caches, URLs and
  fixtures. Handle vendor-required session URLs through the existing checked flow.
  Private projects, keys, databases and raw captures belong in ignored `artifacts/`.
- Preserve unknown native records, attachments, IDs and bindings. `.umpf` is the
  exchange format; a cleaned export is not a complete device backup.
- Keep revision checks, operation leases, independent automation state and recovery
  journals. Do not retry non-idempotent hardware writes automatically. An ACK or
  HTTP 200 alone does not establish successful application or restoration.
- Prefer fixtures/simulators for development. For authorized hardware work, inspect
  current inventory and recovery state first, preserve a verified baseline, and
  verify restoration. Do not assume historical device addresses or module sets.
- Warn the user before a new pairing/physical acceptance request. Use prompts for
  required human steps. Try available remote controls first when unattended work
  is authorized; record remaining intervention in the plan instead of claiming done.
- Do not reset, flash, uninstall, overwrite configuration or discard recovery state
  outside the authorized task. Never weaken TLS checks to make a test pass.

## Commands and verification

Use Node.js 24+ and the pnpm version pinned in `package.json`. Retain
`pnpm-lock.yaml`. Follow [local setup](docs/operations/local-development.md) for
startup and [verification commands](docs/operations/local-development.md#verification)
for isolated browser tests. The main checks are:

```sh
pnpm check
pnpm test
pnpm build
```

Check listeners before starting services (web 3140, server 3141). Do not start a
second backend against the same state directory. Run checks relevant to the change
first; browser fixtures must intercept API requests.

Use a free port if needed and stop only the test process you started. Test behavior,
including validation, stale revisions, recovery and auth boundaries. Never point
new integration tests at real devices or production databases by default. Report
what passed, what was not tested and any remaining limitation. Documentation-only
changes need link/path and diff checks, not a full application rebuild.

## Documentation and handoff

[The documentation index](docs/README.md) defines each document's role. Update the
owner instead of repeating facts or creating another plan/status file. Keep agent
instructions here, product behavior in design/architecture, commands in operations,
and completion evidence in verification/history. Track pending intervention in
`docs/plan.md`; distinguish current limits from dated research observations.

Keep evidence in the repo, not agent memory, and personal agent state untracked.
Report the result, relevant checks and blockers. Distinguish static analysis,
fixture tests and physical verification; do not claim hardware success from an ACK,
simulator or browser fixture.
