import {isDeepStrictEqual} from 'node:util';

const SENSE_CUBE = 268435460;
function scenes(module) {
  if (!module) return new Map();
  if (!Array.isArray(module.config)) throw new Error('Unsupported Sense Cube scene configuration');
  const result = new Map();
  for (const scene of module.config) {
    if (!Number.isInteger(scene?.mode) || scene.mode < 0 || scene.mode > 4
        || result.has(scene.mode) || !Array.isArray(scene.actions)) throw new Error('Unsupported Sense Cube tap scene');
    result.set(scene.mode, scene);
  }
  return result;
}

// LineOS registers Sense Cube scenes but does not remove omitted modes. Apply
// this intermediate payload before the canonical next payload when non-null.
export function senseCubeCleanupProfiles(previousProfiles, nextProfiles) {
  const cleanup = structuredClone(nextProfiles);
  let needed = false;
  for (const previous of previousProfiles) {
    let next = cleanup.find(profile => profile.id === previous.id);
    const deleted = !next;
    if (deleted) {
      next = {...structuredClone(previous), default: false, widget: [], module: []};
    }
    let profileNeeded = false;
    for (const module of previous.module.filter(module => module.productId === SENSE_CUBE)) {
      let target = next.module.find(candidate => candidate.productId === SENSE_CUBE && candidate.serialNo === module.serialNo);
      if (target && isDeepStrictEqual(module.config, target.config)) continue;
      const before = scenes(module), after = scenes(target);
      for (const [mode, scene] of before) {
        if (after.has(mode) || !scene.actions.length) continue;
        if (!target) {
          target = {...structuredClone(module), config: []};
          next.module.push(target);
        }
        target.config.push({mode, actions: [], name: '', icon: '', show: false});
        needed = true;
        profileNeeded = true;
      }
    }
    if (deleted && profileNeeded) cleanup.push(next);
  }
  return needed ? cleanup : null;
}
