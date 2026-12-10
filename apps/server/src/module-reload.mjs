import {isDeepStrictEqual} from 'node:util';

function bindings(profiles) {
  if (!Array.isArray(profiles)) throw new Error('Profile module inventory unavailable');
  const result = new Map();
  for (const profile of profiles) {
    if (typeof profile?.id !== 'string' || !Array.isArray(profile.module) || result.has(profile.id)) {
      throw new Error('Invalid profile module inventory');
    }
    const modules = new Map();
    for (const module of profile.module) {
      if (typeof module?.serialNo !== 'string' || !module.serialNo || modules.has(module.serialNo)) {
        throw new Error('Invalid module identity');
      }
      modules.set(module.serialNo, module);
    }
    result.set(profile.id, modules);
  }
  // Empty profiles have no module runtime to refresh.
  return new Map([...result].filter(([, modules]) => modules.size));
}

// LineOS refreshes module executors on Home resume or a real profile transition.
// Re-uploading profiles and selecting the already-active ID does not do so.
export function moduleBindingsChanged(previousProfiles, nextProfiles) {
  return !isDeepStrictEqual(bindings(previousProfiles), bindings(nextProfiles));
}
