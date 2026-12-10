/** Navigation destinations for the shared application shell. */
export const navigation = [
  { href: '/devices', label: 'Devices', icon: 'devices' },
  { href: '/profiles', label: 'Profiles', icon: 'profiles' },
  { href: '/', label: 'Configuration', icon: 'configure' },
  { href: '/automations', label: 'Automations', icon: 'automations' },
  { href: '/marketplace', label: 'Marketplace', icon: 'marketplace' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
] as const;

/** Shared copy for the initial redesign surfaces. */
export const copy = {
  brand: 'Ultra Craft', unchecked: 'Unchecked', local: 'Local workspace', hosted: 'Hosted workspace', skip: 'Skip to workspace', navigation: 'Main navigation',
  profile: 'Current profile', device: 'Selected device', noProfile: 'No profile', noDevice: 'No device configured',
  saved: 'No pending changes', draft: 'Changes not applied', review: 'Review',
  configure: 'Configure', configureHelp: 'Select a module, then the item you want to change.',
  corebar: 'CoreBAR', moduleNavigation: 'Module selection', moduleSaved: 'Saved configuration',
  loading: 'Loading workspace…', failed: 'Workspace unavailable', retry: 'Try again',
  empty: 'Start with your current configuration', emptyHelp: 'Import a .umpf configuration to preserve your profiles, widgets and module bindings.',
  manageProfiles: 'Manage profiles', screen: 'CoreBAR layout', dimensions: '1424 × 280',
  diagram: 'Placement diagram · not a rendered screen', renderer: 'View renderer reference',
  rendererTitle: 'Native Beszel renderer', rendererHelp: 'Actual Android renderer output with sample readings. This reference is not your current profile or a live device capture.',
  slots: 'slots', add: 'Add widget', emptySlot: 'Empty slot', selectWidget: 'Select a widget to edit its content.',
  content: 'Content', appearance: 'Appearance', action: 'Action', displayName: 'Display name',
  save: 'Update draft', saving: 'Updating draft…', savedDraft: 'Draft updated. Review to save or apply.',
  type: 'Widget type', remove: 'Remove widget', removeTitle: 'Remove this widget?',
  removeHelp: 'This removes the widget from the draft. Review to save or apply the change. The app stays installed.',
  cancel: 'Cancel', moveLeft: 'Move earlier', moveRight: 'Move later',
  advanced: 'Open existing editor', advancedHelp: 'The full editor remains available while this flow is being migrated.',
  provider: 'Provider', beszel: 'Beszel', currentRuntime: 'Current runtime', macRuntime: 'This computer',
  providerHelp: 'The on-CoreBAR provider is planned. Current telemetry updates still require the local runtime.',
  configureProvider: 'Connection settings', noAppearance: 'The existing editor has the available icon and appearance controls for this widget.',
  noAction: 'Action configuration remains available in the existing editor. Selecting a widget here never runs its action.',
  nativeOptions: 'Native widget settings', addTitle: 'Add a native widget', addHelp: 'Choose a widget that fits the remaining screen capacity. Installation and plugin widgets are available in Marketplace.',
  locked: 'Editing is paused while the workspace requires recovery or another operation finishes.',
  reviewTitle: 'Review configuration', reviewHelp: 'Save keeps the profile configuration locally. Save and apply also sends all profiles and module bindings to CoreBAR.',
  reviewUnconfirmed: 'The baseline must be confirmed in the existing editor before deployment.',
  reviewBlocked: 'Resolve recovery, module changes or automation operations in the existing editor before applying.',
  apply: 'Apply to CoreBAR', applying: 'Applying…', applied: 'Deployment finished. Check the device before making further changes.',
  noChanges: 'There are no pending configuration changes.',
  moduleHelp: 'Bindings are saved for this profile. Connection state is separate from saved configuration; disconnected modules remain available for swapping.',
  binding: 'Input', bindingState: 'State', target: 'Target', noBindings: 'No input bindings in this profile.',
  none: 'Not assigned', moduleEditor: 'Edit module settings',
  profiles: 'Profiles', profilesHelp: 'Select a profile to edit. Import and export include the entire configuration.',
  newProfile: 'New profile', profileName: 'Profile name', create: 'Create profile',
  export: 'Export configuration', defaultProfile: 'Default', openProfile: 'Edit profile',
  import: 'Import configuration', profileScope: 'Profile selection only changes the editor. It does not switch the screen on CoreBAR.',
  bridgeOffline: 'Start the local bridge to load your configuration. Existing files are unchanged.',
  migration: 'Redesign in progress', legacy: 'Existing application',
  styleguide: 'Component specimen',
} as const;

/** Remaining destinations keep verified operations available during migration. */
export const legacySurfaces = {
  devices: { title: 'Devices', description: 'Find and pair your CoreBAR.', path: '/devices', secondary: '/profiles', secondaryLabel: 'Choose a profile' },
  automations: { title: 'Automations', description: 'Create rules from device events and apply them with independent recovery.', path: '/automation' },
  marketplace: { title: 'Marketplace', description: 'Browse the vendor catalog, install apps and plugins, and configure providers.', path: '/marketplace', secondary: '/experiments', secondaryLabel: 'Provider connections' },
  settings: { title: 'Application settings', description: 'Manage shared services, application preferences and device maintenance.', path: '/settings', secondary: '/experiments', secondaryLabel: 'Provider connections' },
} as const;
