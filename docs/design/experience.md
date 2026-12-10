# Ultra Craft experience design

The selected design is the flat Focus Workspace. Start with the device, editing
profile and module, then open one editor for the selected item. Put the layout
before its controls and reveal advanced settings in context. Use neutral charcoal
surfaces, ivory actions, thin dividers and Geist typography. Dark, light and
system themes share the same layout. [Selected visual concept](concepts/04-focus-workspace-flat.png).
[Shared UI tokens](../../packages/ui/src/themes/theme.css).

## Navigation and scope

| Destination | Purpose |
| --- | --- |
| Devices | Find, connect and pair CoreBAR |
| Profiles | Select, create and manage profiles; import/export configurations |
| Configuration | Arrange modules, then edit the selected module’s widgets, actions and hardware settings |
| Automations | Device rules, dependencies, drafts and deployment |
| Marketplace | Catalog, installed packages, placement and provider configuration |
| Settings | Appearance, shared services, runtime permissions and advanced device maintenance |

Devices comes first because connecting hardware establishes the target for setup.
Profiles then selects the configuration to work on. Configuration is the single
home for module setup; there is no separate Modules page. Profiles can still be
edited while the device is offline.

The shared header shows device context, the labeled **Editing profile** selector,
draft status and **Review**. Profile selection changes what the editor shows.
Keep the selected profile, default profile and profile observed on CoreBAR distinct.
Connection status reflects a recent check. A saved pairing identifies the device
across address changes.

## Configuration and preview

Select CoreBAR or a module visually. Keep saved configurations available for
disconnected modules. Open gesture and action editors for the selected Knob Key,
Dot Key or Sense Cube control. For Vivo Cube, show the selected display layer and
supported normal and pressed assets with their configured scaling. Switch between
the selected module’s widgets/actions and **Hardware settings** without leaving
Configuration. Keep module selection and the editor tab in the URL.

Hardware settings show only the selected module: CoreBAR screensaver controls or
Sense Cube sensitivity and its recovery history. Read current settings explicitly
before changing them. Hardware writes use separate confirmation and readback,
affect all profiles, and do not wait for Review. Show connection information in
the module area, including when no other hardware controls are available.

Keep one fixed CoreBAR tile. **Connect module** opens wired discovery; add selected
modules locally, then explicitly apply their connections. Allow moving and removing
modules from the module row. Inventory and order are shared by all profiles;
actions remain profile-specific. Block removal while widgets, rules or applied
bindings still depend on the module. Keep disconnected modules until removed.

For Vivo, show automatic CoreBAR-hotspot setup or preserved imported custom Wi-Fi.
Multiple cubes have separate identities and editors. Connection registration is
separate from display-resource deployment. Gateway changes require a complete
inventory review, a recovery snapshot and physical confirmation; an acknowledgment
or online status alone is insufficient.

CoreBAR has five slots. A clock uses two slots and ordinary supported widgets
use one. Select a widget to edit its supported content, appearance and actions.
Select an empty slot to see compatible widgets. Explain capacity limits and
preserve unknown placements. Support drag reordering and keyboard-operated move
controls. Removing a placement leaves its provider installed. Show the target
runtime for actions and keep shared provider settings outside the placement.

Keep previews flat, with device output at its original aspect ratio. Use the
1424 × 280 proportions for CoreBAR at readable widths. Label each source.

- **Placement diagram** shows the draft arrangement. Selection markers belong to the editor.
- **Saved image** shows the stored asset with its deployment scaling and fit.
- **Renderer reference** shows Android-rendered output labeled with sample data.
- **Device capture** shows a requested ADB snapshot with its capture time. Show
  unavailable capture and unverified Vivo V2 output explicitly.

## Saving, deployment and recovery

**Review** names the device, summarizes changes and offers two actions. **Save**
keeps the configuration locally. **Save and apply** deploys the full configuration
and opens the editing profile, including when the draft is unchanged. Applying
preserves the default profile.

Imported baseline confirmation, draft reset and device restoration have separate
controls. Show revision conflicts and unresolved dependencies before deployment.
Report failures and uncertain results explicitly, then offer a state check or the
applicable recovery action. Surface any required CoreBAR Home reload.

## Library, devices and services

- **Profiles.** Use layout thumbnails and show the default marker. Keep Delete beside
  Rename, with confirmation and dependency restrictions. Preview a
  `.umpf` before import and explain that it replaces the active local configuration
  while retaining the previous one. Export covers the complete configuration,
  including module bindings and portable assets. Call out pending edits and omitted
  credentials. Offer import when a baseline is needed.
- **Devices.** Show the observed device identity, pairing and connection state.
  Offer a manual address for discovery and name CoreBAR when pairing requires
  confirmation there. Continue to Profiles to choose what to configure. Module
  inventory and hardware controls belong in Configuration.
- **Automations.** Summarize each trigger and its ordered actions with device scope,
  enabled state and dependencies. Keep advanced fields in a disclosure. Save changes
  to an independent draft and require explicit confirmation to send them.
- **Marketplace.** Separate browsing from installed packages. Name the target
  runtime and show download, install and setup as distinct states. Check uncertain
  installs before retrying. Send users to setup or profile placement as appropriate.
  Keep bindings and automation dependencies visible when removing packages.
- **Provider configuration.** Keep shared connection settings on the provider page
  and host or sensor selection in each placement. Use the supported setup path,
  including a fresh WebUI link where applicable. Report connection and authentication
  failures and clear secret inputs after use. Show unavailable metrics explicitly.
- **Settings.** Persist theme choices and show which runtime capabilities are
  available. Mac companion permissions are opt-in. Metrics Source covers aggregate
  metrics and has its own controls. Advanced device settings contain guarded
  CoreBAR restart and shared Weather export settings.

## Responsive behavior and accessibility

- Use labeled sidebar navigation on desktop and a horizontal strip on smaller
  screens. Keep the active destination in view. Header pills are 36px with a mouse
  and 44px with coarse pointers. Give the profile selector room on phones.
- Use a side inspector when there is room. On smaller screens, open a focused
  dialog and keep tile labels and forms readable without page-wide overflow.
  Use 360px and 200% zoom as design constraints.
- Label inputs, show focus, support keyboard selection and reordering, and restore
  focus when dialogs close. Announce errors and operation results. Use text with
  status colors, maintain contrast and respect reduced motion.

[Verification](design-qa.md) records the tested behavior. [The plan](../plan.md)
tracks open work.
