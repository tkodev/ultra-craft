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
| Devices | Find, connect and pair CoreBAR, manage shared hardware and module identities, and capture the device screen |
| Profiles | Manage profiles, arrange modules and edit widgets, actions and Vivo layouts |
| Automations | Device rules, dependencies, drafts and deployment |
| Marketplace | Catalog, installed packages, placement and provider configuration |
| Settings | Workspace import/export and switching, appearance, shared services and runtime permissions |

Devices establishes the target for setup. Profiles brings configuration management
and module setup into one workspace. Profile drafts remain editable offline.

Each destination has a page-specific header. Shared `Heading` components own
section top borders, spacing, typography and action wrapping. Page titles and
card headers omit the top border. The shared card heading separates the header
from the card content with a bottom border.
Subtitles appear below the title. Dialog titles use the plain variant by default.
Profiles, Modules and Customize share a two-column layout on wide screens.
Each inline options card and its sibling fill the same row height.
Profiles keeps configuration actions in its header. Use separate headings for the profile
library, modules and widgets. Connection status reflects a recent check.
A saved pairing identifies the device across address changes.

## Profile library and editors

### Profile library

Use profile tiles under **Profiles**, with a **New profile** tile at the end.
Keep the selected profile in the URL and show the startup default and the
profile observed on CoreBAR as separate states. Create, rename, delete and set the default in the
local library. Keep profile deletions and default changes local until device sync.

The local library owns editable profile contents. Use a complete
UltraWorkspace desktop `.umpf` export to bring in widgets, assets, actions
and module bindings. [CoreBAR profile readback limits](../architecture/corebar-protocol.md#profile-deployment-limits-on-lineos-1010).

### Modules

Use a module canvas with the same visual selection pattern as widgets. Open
gesture and action editors for the selected Knob Key, Dot Key or Sense Cube.
For Vivo Cube, show the selected display layer and supported normal and pressed
assets with their configured scaling. Removing a Vivo button or layer clears
matching bindings in the selected profile. Keep module and editor selection in the URL.
Keep saved configurations available for disconnected modules.
Use **Customize** for the module editor heading. Module tiles show live status and
use the same compact pills as profile tiles for their connection method. The selected
module’s settings card uses its name and puts reorder and remove controls in the
header. The **CoreBAR** card links to hardware
settings. Widget cards use the widget name and a single
**Update draft** button for changes across tabs. Vivo buttons use Content and
Appearance tabs in a side card or mobile dialog. The layer picker sits below the
buttons. New Vivo layers get numbered names.

Use the same responsive tile height for profiles, modules, CoreBAR widgets and
Vivo buttons. The CoreBAR module tile spans two columns. Attached modules and
**Connect module** are square when space allows. Show only modules in the
selected profile, including offline modules.
The editor reads module status from CoreBAR every three seconds. Status reads
defer to hardware operations already in progress.
**Connect module** scans wired hardware. Select devices from the scan to add
them to the profile draft with fresh settings. New profiles start with CoreBAR
and no modules. Imported projects retain their existing module membership.

Modules use one project-wide order. Moving a module changes the order across
profiles, with modules outside the current profile staying in their positions.
Removing a module clears its actions, display settings and dependent widgets
from the selected profile. Widget setup offers only modules in that profile.
Other profiles retain their configuration. Devicewide rules remain in
Automations. Scan again to add the module back.

For Vivo, show automatic CoreBAR-hotspot setup or preserved imported custom Wi-Fi.
Multiple cubes have separate identities and editors. Review handles required
connection changes as part of saving the selected profile. Connection readback
and Vivo display verification have separate recovery requirements. An
acknowledgment or online status alone cannot verify the display.

### Widgets

CoreBAR has five slots. A clock uses two slots and ordinary supported widgets
use one. Select a widget to edit its supported content, appearance and actions.
Select an empty slot to see compatible widgets. Explain capacity limits and
preserve unknown placements. Support drag reordering and keyboard-operated move
controls. Removing a placement leaves its provider installed. Show the target
runtime for actions and keep shared provider settings outside the placement.

Keep previews flat and label each source. Show device output at its original aspect
ratio, including CoreBAR’s 1424 × 280 captures. The editable placement diagram uses
the shared tile height.

- **Placement diagram** shows the draft arrangement. Selection markers belong to the editor.
- **Saved image** shows the stored asset with its deployment scaling and fit.
- **Renderer reference** shows Android-rendered output labeled with sample data.
- **Device capture** in Devices shows a requested ADB snapshot with its capture
  time. Show unavailable capture and unverified Vivo V2 output explicitly.

## Saving, deployment and recovery

Confirmed edits persist directly in the local draft. **Rename** opens a dialog.
**Options - [profile name]** sits beside the profile selector on wider screens. Its
header holds the default, rename and delete controls. On smaller screens,
**Profile options** opens the card in a dialog from the profile selector. Save updates
the image in the local draft, and Cancel discards unsaved edits. CoreBAR shows
profile names after the next device sync.
Draft changes remain marked as unapplied until a device sync. Sync controls stay
in the library header, wrapping on smaller
screens. Workspace rename, import, export and previous configurations live in Settings.
Rename changes only the local workspace label, preserving profiles and device state.

**Sync from device** refreshes observed profile names, IDs and active status when
available. It updates the comparison with the local library. A device-only
entry leads to the desktop import guide.

**Sync to device** reviews the complete local library. Show every profile that
sync will remove from CoreBAR, and put additions, renames and local edits under
**Change details**. Import a complete desktop export first to keep device-only
profiles. Confirm the local revision and current device inventory before syncing.

**Sync profiles** preserves the active profile. Opt in to **Sync and switch** to
activate the editing profile, including its bindings and display resources.
Replacement requires a switch if the active profile will be removed or cannot be
identified. Profile drafts remain editable offline.

Automations edits and deploys the devicewide rule list separately. An applied
rule can block activation when it depends on a removed module, or block deletion
of a profile it references. Review links to Automations to edit or remove the rule
and deploy the new list. Rule acknowledgment, behavior verification and recovery
stay in Automations.

Imported baseline confirmation, draft reset and device restoration have separate
controls. Show revision conflicts and unresolved dependencies before deployment.
Report failures and uncertain results explicitly, then offer a state check or the
applicable recovery action. Surface any required CoreBAR Home reload. With
devicewide rules present, CoreBAR selects the requested profile directly,
skipping the extra transition used for module reload. Return Home on CoreBAR
and check the physical controls when Review reports a pending reload.

## Library, devices and services

- **Workspace in Settings.** Preview a `.umpf` before import and explain that it replaces
  the active local configuration
  while retaining the previous one. Export covers the complete configuration,
  including module bindings and portable assets. Call out pending edits and omitted
  credentials. Offer import when a baseline is needed.
- **Devices.** Show the observed device identity, pairing and connection state.
  Offer a manual address for discovery and name CoreBAR when pairing requires
  confirmation there. Show inventory, hardware settings and screen capture for
  the paired device. Screensaver and sensitivity writes affect all profiles and
  require their own confirmation and readback. Continue to Profiles to edit a layout.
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
  metrics and has its own controls. Devices contains guarded CoreBAR restart and
  shared hardware controls.

## Responsive behavior and accessibility

- Use labeled sidebar navigation on desktop and a horizontal strip on smaller
  screens. Keep the active destination in view. Header pills are 36px with a mouse
  and 44px with coarse pointers. Keep the profile picker and add button usable on phones.
- Use a side inspector when there is room. On smaller screens, open a focused
  dialog and keep tile labels and forms readable without page-wide overflow.
  Use 360px and 200% zoom as design constraints.
- Label inputs, show focus, support keyboard selection and reordering, and restore
  focus when dialogs close. Announce errors and operation results. Use text with
  status colors, maintain contrast and respect reduced motion.

[Verification](design-qa.md) records the tested behavior. [The plan](../plan.md)
tracks open work.
