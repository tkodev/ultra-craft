/** Copy for Configure operations with separate review and confirmation steps. */
export const editorPayloadCopy = {
  macVolume: 'Mac volume (requires Mac actions)',
  resetModules: 'Discard all local changes',
  resetModulesScope: 'Return the workspace to its imported baseline. This discards all local edits, including edits to profiles and widgets. CoreBAR stays as it is.',
  preparingVivo: 'Preparing the Vivo display…',
  savePreparedVivo: 'Save the prepared Vivo display in the exportable project.',
  discardVivoScope: 'Discard the saved Vivo display edits and their matching local button binding edits.',
  restoreVivoScope: 'Upload the saved previous display. Afterward, verify the result on the Vivo Cube.',
  applyVivoUnavailable: 'Applying requires a confirmed baseline and saved changes for one existing Vivo display.',
  discardVivoCandidate: 'Discard prepared candidate',
  archiveDownload: 'Download prepared configuration archive',
  vivoDraftStale: 'The workspace changed after this candidate was prepared. Discard the candidate and prepare it again against the current revision.',
  vivoBodyTooLarge: 'The prepared changes exceed the bridge request limit. Save the current changes before adding another image.',
  vivoStatusIncomplete: 'Some device status fields were unavailable.',
  vivoStatusUnavailable: 'Device status is unavailable.',
  metricsSharing: 'Metrics Source',
} as const;
