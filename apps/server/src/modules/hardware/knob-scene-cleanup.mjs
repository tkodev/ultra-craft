import {isDeepStrictEqual} from 'node:util';

const KNOB_KEY = 268435458;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function button(module) {
  if (!module) return undefined;
  if (!object(module.config)) throw Error('Unsupported Knob Key scene configuration');
  const value = module.config.button;
  if (value !== undefined && (!object(value) || value.keyCode !== 0)) throw Error('Unsupported Knob Key button');
  if (value) for (const event of ['singleClick', 'doubleClick', 'longPress']) {
    if (value[event] !== undefined && (!object(value[event]) || !Array.isArray(value[event].actions))) throw Error('Unsupported Knob Key button scene');
  }
  return value;
}

// An existing button makes the ordinary scene loader remove its omitted gestures.
// If the whole button disappears, retain keyCode 0 once so all three scenes are removed.
export function knobCleanupProfiles(previousProfiles, nextProfiles) {
  const cleanup = structuredClone(nextProfiles);
  let needed = false;
  for (const previous of previousProfiles) {
    let next = cleanup.find(profile => profile.id === previous.id);
    const deleted = !next;
    if (deleted) next = {...structuredClone(previous), default: false, widget: [], module: []};
    let profileNeeded = false;
    for (const module of previous.module.filter(module => module.productId === KNOB_KEY)) {
      let target = next.module.find(candidate => candidate.productId === KNOB_KEY && candidate.serialNo === module.serialNo);
      if (target && isDeepStrictEqual(module.config, target.config)) continue;
      const before = button(module), after = button(target);
      if (!before || after || !['singleClick', 'doubleClick', 'longPress'].some(event => before[event]?.actions.length)) continue;
      if (!target) { target = {...structuredClone(module), config: {}}; next.module.push(target); }
      target.config.button = {keyCode: 0};
      needed = true; profileNeeded = true;
    }
    if (deleted && profileNeeded) cleanup.push(next);
  }
  return needed ? cleanup : null;
}
