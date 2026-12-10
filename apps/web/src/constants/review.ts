/** Configuration review and recovery language. */
export const reviewCopy = {
  save: 'Save', saveAndApply: 'Save and apply',
  noChangesHelp: 'There are no new edits. You can still save this configuration or apply it to CoreBAR.',
  applySelected: (name: string) => `Save and apply sends the configuration and opens “${name}” on CoreBAR. The default profile stays unchanged.`,
  baseline: 'Confirm imported baseline', baselineHelp: 'Confirm that this imported project contains the complete configuration you want to preserve. This records your confirmation locally; it does not send anything to CoreBAR.',
  baselineConfirm: 'The imported project is current and complete.',
  before: 'Last applied', after: 'Draft', removed: 'Removed', added: 'New profile', widgets: 'widgets', modules: 'modules',
  reset: 'Reset draft to imported baseline', resetHelp: 'Replace the draft with the original imported configuration. A local backup is retained; CoreBAR does not change.',
  resetConfirm: 'Replace my draft with the imported baseline.',
  restore: 'Restore last applied configuration', restoreHelp: 'Resend the last applied snapshot to CoreBAR. Use this after an interrupted or uncertain deployment.', restoreConfirm: 'Send the last applied snapshot to CoreBAR.',
  reload: 'Confirm module reload', reloadHelp: 'After applying bindings, open an app on CoreBAR, then return Home and check the module behavior.', reloadConfirm: 'I returned Home and verified the module bindings.',
  recovery: 'Recovery', busy: 'Working…', source: 'The source project has changed. Import a current configuration before applying.',
  manageConnections: 'Manage module connections',
  modulesPending: 'Finish or discard the staged module changes in Configure before applying.', automation: 'Finish automation changes or recovery in Automations before applying profiles.',
} as const;
