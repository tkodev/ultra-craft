/** Copy for supporting screens while their full editors migrate. */
export const secondaryCopy = {
  remaining: 'The full controls are available in the existing application while this screen is being migrated.',
  open: 'Open full controls', load: 'Load marketplace', search: 'Search catalog', searchLabel: 'Package search',
  apps: 'Apps', plugins: 'Plugins', previous: 'Previous', next: 'Next', official: 'Official',
  catalogHint: 'Load the shared UltraWorkspace catalog. Browsing does not download or install packages.',
  catalogEmpty: 'No packages match this search.', rules: 'Saved rules', noRules: 'No automation rules in this configuration.',
  noRulesHint: 'Create a rule in the existing editor. Rule deployment remains separate from profile deployment.',
  enabled: 'Enabled', disabled: 'Disabled', runtime: 'Local runtime', actions: 'Computer actions', metrics: 'Metrics Source',
  status: 'Runtime status', localOnly: 'Local workspace', localInfo: 'This web interface requires owner sign-in and accepts loopback connections only.',
  providers: 'Provider connections', credentials: 'Credential saved', unconfigured: 'Not configured',
  noProfile: 'Import a configuration before editing automations.', failure: 'Could not load this data. Your saved configuration has not changed.',
  specimenTitle: 'Interface components', specimenHelp: 'The shared tokens and controls used by the redesigned application.',
  primary: 'Primary action', secondary: 'Secondary action', ghost: 'Quiet action', destructive: 'Destructive action',
  field: 'Example field', helper: 'A visible label and keyboard focus are part of every field.',
} as const;
