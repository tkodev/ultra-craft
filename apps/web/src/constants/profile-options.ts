/** Profile presentation and deletion controls. */
export const profileOptionsCopy = {
  title: 'Profile options', chooseImage: 'Choose profile image', cancel: 'Cancel', saving: 'Saving…', clear: 'Remove saved image', save: 'Save', saved: 'Profile image updated in the draft.',
  close: 'Close profile options',
  removeTitle: (name: string) => `Delete profile ${name}`,
  remove: 'Delete', removeHelp: 'Remove this profile and its widgets from the local draft.', removeConfirm: 'Delete this profile from the draft.',
  failed: 'Could not read the PNG image.',
} as const;
