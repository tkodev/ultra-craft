/** Labels and instructions for managing the local CoreBAR connection. */
export const devicesCopy = {
  title: 'Devices',
  intro: 'Find and pair your CoreBAR, then choose a profile to configure.',
  connection: 'CoreBAR connection',
  address: 'IPv4 address',
  addAddress: 'Set address',
  editAddress: 'Edit address',
  noAddress: 'No address saved',
  addressHelp: 'Find the address in CoreBAR’s network settings.',
  addressPlaceholder: '192.168.1.100',
  invalidAddress: 'Enter an IPv4 address with four numbers from 0 to 255, separated by periods.',
  saveAddress: 'Save address',
  savingAddress: 'Saving address…',
  addressSaved: 'Address saved. Check the connection when CoreBAR is ready.',
  loading: 'Reading CoreBAR status…',
  retry: 'Reload status',
  discover: 'Discover at saved address',
  discovering: 'Looking for CoreBAR…',
  discovered: 'Found CoreBAR',
  check: 'Check connection',
  checking: 'Checking connection…',
  pairing: 'Pairing',
  pairingSaved: 'Saved pairing',
  noPairing: 'No saved pairing',
  checkedAt: 'Last checked',
  neverChecked: 'No check recorded',
  version: 'Reported version',
  pair: 'Pair CoreBAR',
  pairAgain: 'Pair again',
  pairTitle: 'Confirm CoreBAR pairing',
  pairWarning: 'Pairing saves credentials on this computer and may replace an existing saved pairing. Approve the prompt on the intended CoreBAR within 10 seconds.',
  pairTarget: 'Target address',
  pairConfirm: 'Start pairing',
  pairWaiting: 'Waiting for approval on CoreBAR…',
  cancel: 'Cancel',
  chooseProfile: 'Choose a profile',
} as const;

/** The bridge’s observed connection states and their display variants. */
export const deviceConnectionStates = new Map<string, {
  label: string;
  variant: 'secondary' | 'success' | 'warning' | 'destructive';
}>([
  ['unconfigured', { label: 'No address saved', variant: 'secondary' }],
  ['unchecked', { label: 'No recent check', variant: 'secondary' }],
  ['discovered', { label: 'Discovered', variant: 'secondary' }],
  ['unpaired', { label: 'Reached CoreBAR', variant: 'warning' }],
  ['authenticated', { label: 'CoreBAR verified', variant: 'success' }],
  ['unreachable', { label: 'Could not reach CoreBAR', variant: 'destructive' }],
  ['identity-changed', { label: 'CoreBAR identity changed', variant: 'warning' }],
  ['connection-failed', { label: 'Connection failed', variant: 'destructive' }],
  ['authentication-failed', { label: 'Authentication failed', variant: 'destructive' }],
]);
