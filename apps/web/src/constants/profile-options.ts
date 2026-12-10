/** Profile presentation and deletion controls. */
export const profileOptionsCopy = {
  options: 'Options', title: 'Profile options', help: (name: string) => `Change how ${name} appears. Changes stay in the local draft.`, cancel: 'Cancel', saving: 'Saving…', showName: 'Show profile name', image: 'Profile image (PNG)', clear: 'Remove saved image', save: 'Save', saved: 'Presentation draft updated.',
  removeTitle: (name: string) => `Delete profile ${name}`,
  remove: 'Delete', removeHelp: 'Remove this profile and its widgets from the draft. Save to keep the updated configuration locally.', removeConfirm: 'Delete this profile from the draft.',
  failed: 'Could not read the PNG image.',
} as const;
