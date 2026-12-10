/** Authentication protects every browser workspace. */
export const accessCopy = {
  emailRequired: 'Enter your email address.', emailInvalid: 'Enter a valid email address.', passwordRequired: 'Enter your password.', setupPasswordLength: 'Use 12–128 characters.', passwordLength: 'Use no more than 1024 characters.',
  brand: 'Ultra Craft', showPassword: 'Show password', hidePassword: 'Hide password',
  title: 'Sign in to Ultra Craft', description: 'Use the owner account for this server.', email: 'Email address', password: 'Password', signIn: 'Sign in', signingIn: 'Signing in…', signOut: 'Sign out',
  bootstrap: 'Use your owner account. Public registration is disabled.',
  setupTitle: 'Set up your owner account', setupDescription: 'Protect this web interface with a sign-in. Your profiles, devices and settings stay in place.',
  create: 'Create owner account', creating: 'Creating account…', setupHelp: 'Choose a password of 12–128 characters. After creating the account, sign in to continue.',
  setupFailed: 'Could not create the account. Use a valid email and a password of 12–128 characters. If setup is already complete, refresh to sign in.',
  loading: 'Connecting to Ultra Craft…', unavailable: 'The application server is unavailable.', retry: 'Try again', failed: 'Sign-in failed. Check your credentials and try again.', preferencesFailed: 'Preferences could not be loaded.',
} as const;
