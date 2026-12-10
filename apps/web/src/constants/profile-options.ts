/** Profile presentation and deletion controls. */
export const profileOptionsCopy = {
  options: 'Profile options', showName: 'Show profile name', image: 'Profile image (PNG)', clear: 'Remove saved image', save: 'Update presentation draft', saved: 'Presentation draft updated.',
  removeTitle: (name: string) => `Delete profile ${name}`,
  remove: 'Delete', removeHelp: 'Remove this profile and its widgets from the draft. Review to save or apply the updated configuration.', removeConfirm: 'Delete this profile from the draft.',
  failed: 'Could not read the PNG image.',
} as const;
