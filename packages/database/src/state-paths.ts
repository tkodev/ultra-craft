const workspaceDirectory = 'native-workspace-[a-f0-9]{16}';
const hardwareDirectory = 'hardware-settings-[a-f0-9]{16}';
const snapshotDirectory = '(?:baseline|snapshot-[a-f0-9-]{36}|automation-[a-f0-9-]{36})';
const workspaceState = new RegExp(String.raw`^${workspaceDirectory}/(?:state\.json|automation/automation-state\.json|owned-assets/[a-f0-9-]{36}/status\.json)$`);
const hardwareState = new RegExp(String.raw`^${hardwareDirectory}/(?:maintenance/restart\.json|screensaver/screensaver-state\.json|sense/[a-f0-9-]{36}\.json)$`);
const bundleFiles = new RegExp(String.raw`^(?:${workspaceDirectory}/(?:automation/)?${snapshotDirectory}/(?:baseline\.umpf|manifest\.json)|${workspaceDirectory}/(?:beszel-frame(?:-pending)?\.zip|owned-assets/[^/]+/(?:archive\.zip|manifest\.json))|${hardwareDirectory}/(?:screensaver/screensaver-[a-f0-9-]{36}\.json)|configurations/[a-f0-9-]{36}/(?:source\.umpf|backup/(?:baseline\.umpf|manifest\.json))|native-editor-[a-f0-9]{16}\.umpf|store/packages/[a-f0-9]{64}\.(?:apk|zip))$`);

const rootState = new Set([
  'beszel-temperature.json',
  'connections.json',
  'corebar-auth.json',
  'corebar-device.json',
  'configurations/selection.json',
  'store/install.json',
  'store/packages/downloads.json',
]);

/** Recognizes mutable state records owned by the database adapter. */
export function isManagedStatePath(path: string) {
  return rootState.has(path) || workspaceState.test(path) || hardwareState.test(path);
}

/** Recognizes the private native and package files paired with mutable state. */
export function isLegacyBundlePath(path: string) {
  return bundleFiles.test(path);
}
