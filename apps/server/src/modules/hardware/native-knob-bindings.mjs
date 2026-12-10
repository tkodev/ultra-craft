import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {integrationKnobTypes,validKnobTargetId} from './knob-targets.mjs';

const KNOB_KEY = 268435458;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const events = {click: 'singleClick', doubleClick: 'doubleClick', longPress: 'longPress'};
const directions = {turnLeft: 'counterclockwise', turnRight: 'clockwise'};
export const knobRotationTargets = Object.freeze([
  {id: 'pc:volume', type: 'PC_VOLUME', name: 'Mac Volume (requires Mac actions)'},
  {id: 'local:volume', type: 'LOCAL_VOLUME', name: 'CoreBAR Volume'},
  {id: 'local:bright', type: 'LOCAL_BRIGHT', name: 'CoreBAR Brightness'},
]);
const blocked = reason => ({state: 'unsupported', canCreate: false, canEdit: false, canClear: false,
  canEnable: false, canDisable: false, reason});
function deployment(config) {
  if (config !== undefined && !object(config)) throw Error('Unsupported Knob Key profile');
  const value = config?.deployConfig;
  if (value === undefined || Array.isArray(value) && value.length === 0) return {};
  if (!object(value)) throw Error('Unsupported Knob Key deployment');
  return value;
}
function rotation(config, event) {
  try {
    const wire = deployment(config)[directions[event]], knob = config?.knob, editor = knob?.[event];
    if (knob !== undefined && !object(knob) || editor !== undefined && !object(editor)) return blocked('Unsupported rotation editor');
    if (knob?.enabled !== undefined && knob.enabled !== true || editor?.enabled !== undefined && editor.enabled !== true) {
      return blocked('Imported rotation enable state is preserved; desktop direction toggles do not reliably control deployment');
    }
    for (const field of ['deviceId', 'deviceType', 'deviceName']) if (editor?.[field] !== undefined && typeof editor[field] !== 'string') return blocked('Unsupported rotation target');
    if (!editor?.deviceId && !editor?.deviceType && wire === undefined) return {state: 'empty', target: null,
      canCreate: true, canEdit: false, canClear: false, canEnable: false, canDisable: false, reason: null};
    const target = knobRotationTargets.find(target => target.id === editor?.deviceId && target.type === editor?.deviceType)
      ?? (integrationKnobTypes.includes(editor?.deviceType)&&validKnobTargetId(editor?.deviceId)?{id:editor.deviceId,type:editor.deviceType}:null);
    if (!target || !isDeepStrictEqual(wire, {id: target.id, type: target.type})) return blocked('Unsupported target or editor/deployment mismatch; imported rotation is preserved');
    return {state: 'enabled', target: target.id, canCreate: false, canEdit: true, canClear: true,
      canEnable: false, canDisable: false, reason: null};
  } catch (error) { return blocked(error.message); }
}
function targetAction(editor) {
  const actions = editor?.actionList;
  const action = Array.isArray(actions) && actions.length === 1 ? actions[0]?.deployData : null;
  return action?.type === 'CHANGE_PROFILE' && action.id === 'profile' && Array.isArray(action.values)
    && action.values.length === 1 && action.values[0]?.id === '1' && typeof action.values[0].value === 'string' ? action : null;
}
function scene(editor) {
  return {actions: editor.actionList.map(action => structuredClone(action.deployData)),
    icon: editor.promptDialogBg, name: editor.promptText, show: editor.promptEnabled};
}
function button(config, event, knownProfiles) {
  try {
    const deployed = deployment(config).button, editor = config?.button?.[event];
    if (config?.button !== undefined && !object(config.button) || editor !== undefined && !object(editor)
        || deployed !== undefined && (!object(deployed) || deployed.keyCode !== 0)) return blocked('Unsupported Knob Key button');
    const wire = deployed?.[events[event]];
    if (editor?.actionList !== undefined && !Array.isArray(editor.actionList)
        || editor?.enabled !== undefined && typeof editor.enabled !== 'boolean'
        || editor?.promptText !== undefined && typeof editor.promptText !== 'string'
        || editor?.promptEnabled !== undefined && typeof editor.promptEnabled !== 'boolean'
        || editor?.promptDialogBg !== undefined && typeof editor.promptDialogBg !== 'string') return blocked('Unsupported button editor');
    if (!(editor?.actionList?.length) && wire === undefined) return {state: 'empty', targetProfile: null,
      canCreate: true, canEdit: false, canClear: false, canEnable: false, canDisable: false, reason: null};
    const action = targetAction(editor), enabled = editor?.enabled !== false;
    if (!action || typeof editor.promptText !== 'string' || typeof editor.promptEnabled !== 'boolean'
        || typeof editor.promptDialogBg !== 'string' || (enabled ? !isDeepStrictEqual(wire, scene(editor)) : wire !== undefined)) {
      return blocked('Unsupported button action or editor/deployment mismatch');
    }
    return {state: enabled ? 'enabled' : 'disabled', targetProfile: action.values[0].value,
      canCreate: false, canEdit: true, canClear: true,
      canEnable: !enabled && knownProfiles.has(action.values[0].value), canDisable: enabled, reason: null};
  } catch (error) { return blocked(error.message); }
}
export function knobKeyBindings(config, knownProfiles = new Set()) {
  return [...Object.keys(directions).map(event => ({control: 'rotation', event, ...rotation(config, event)})),
    ...Object.keys(events).map(event => ({control: 'button', event, ...button(config, event, knownProfiles)}))];
}
function newAction(profiles, target) {
  return {configDesc: `[Corebar] Switch Profile -> ${target.name}`,
    deployData: {id: 'profile', type: 'CHANGE_PROFILE', values: [{id: '1', value: `profile_${target.id}`}]},
    rawData: {components: [{id: '1', inputType: 'STR', name: '',
      options: profiles.map(profile => ({label: profile.name, value: `profile_${profile.id}`})), uiType: 'SELECT', unit: ''}],
      id: 'profile', last: true, name: 'Switch Profile', objectName: 'Corebar', type: 'CHANGE_PROFILE', unit: ''}};
}

// Local authoring only. No Knob Key hardware was available for acceptance.
export function editKnobKey(path, {moduleId, profileId, control, event, operation = 'set', target, targetProfileId},integrationTargets=[]) {
  if (![moduleId, profileId].every(id => Number.isSafeInteger(id) && id > 0)
      || !['rotation', 'button'].includes(control) || !Object.hasOwn(control === 'rotation' ? directions : events, event)
      || !(control === 'button' ? ['create', 'set', 'clear', 'enable', 'disable'] : ['create', 'set', 'clear']).includes(operation)) throw Error('Unsupported Knob Key operation');
  const rotationTarget = knobRotationTargets.find(item => item.id === target)??integrationTargets.find(item=>item.id===target&&validKnobTargetId(item.id)&&integrationKnobTypes.includes(item.type));
  if (control === 'rotation' && operation !== 'clear' && !rotationTarget) throw Error('Unsupported rotation target');
  if (control === 'button' && ['create', 'set'].includes(operation) && (!Number.isSafeInteger(targetProfileId) || targetProfileId <= 0)) throw Error('Invalid target profile');
  summarizeNativeProject(path);
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
    try {
      const row = db.prepare("SELECT columns,data FROM json_store WHERE type='module' AND id=?").get(moduleId);
      if (!row || JSON.parse(row.columns).productId !== KNOB_KEY) throw Error('Unsupported module');
      const profiles = db.prepare("SELECT id,columns FROM json_store WHERE type='profile' ORDER BY sort_id,id").all()
        .map(row => ({id: row.id, name: JSON.parse(row.columns).name}));
      if (!profiles.some(profile => profile.id === profileId)) throw Error('Unknown source profile');
      const selected = profiles.find(profile => profile.id === targetProfileId);
      if (control === 'button' && ['create', 'set'].includes(operation) && !selected) throw Error('Unknown target profile');
      const data = JSON.parse(row.data);
      if (!object(data) || data.profiles !== undefined && !object(data.profiles)) throw Error('Unsupported module profile mapping');
      const original = data.profiles?.[`profile_${profileId}`];
      const status = control === 'rotation' ? rotation(original, event) : button(original, event, new Set(profiles.map(profile => `profile_${profile.id}`)));
      if (!status[{create: 'canCreate', set: 'canEdit', clear: 'canClear', enable: 'canEnable', disable: 'canDisable'}[operation]]) throw Error(status.reason || 'Unsupported binding operation');
      data.profiles ??= {};
      const config = data.profiles[`profile_${profileId}`] ??= {};
      config.deployConfig = deployment(config);
      if (control === 'rotation') {
        config.knob ??= {};
        const editor = config.knob[event] ??= {};
        if (operation === 'clear') {
          editor.deviceId = ''; editor.deviceType = ''; editor.deviceName = '';
          delete config.deployConfig[directions[event]];
        } else {
          Object.assign(editor, {enabled: true, deviceId: rotationTarget.id, deviceType: rotationTarget.type, deviceName: rotationTarget.name});
          config.deployConfig[directions[event]] = {id: rotationTarget.id, type: rotationTarget.type};
        }
      } else {
        config.button ??= {};
        const editor = config.button[event] ??= {};
        if (operation === 'create') {
          const labels = {click: 'Click', doubleClick: 'Double Click', longPress: 'Long Press'};
          editor.promptText ??= `Button-${labels[event]}`; editor.promptEnabled ??= true; editor.promptDialogBg ??= '';
          editor.enabled = true; editor.actionList = [newAction(profiles, selected)];
        } else if (operation === 'set') {
          const value = `profile_${selected.id}`, action = editor.actionList[0];
          action.deployData.values[0].value = value;
          action.configDesc = `[Corebar] Switch Profile -> ${selected.name}`;
          const component = action.rawData?.components?.find(component => component.id === '1');
          if (component) {
            if (!Array.isArray(component.options)) throw Error('Unsupported profile options');
            if (!component.options.some(option => option.value === value)) component.options.push({label: selected.name, value});
          }
        }
        if (operation === 'clear') editor.actionList = [];
        if (operation === 'enable' || operation === 'disable') editor.enabled = operation === 'enable';
        if (editor.enabled !== false && editor.actionList.length) {
          config.deployConfig.button ??= {keyCode: 0};
          config.deployConfig.button[events[event]] = scene(editor);
        } else if (config.deployConfig.button) {
          delete config.deployConfig.button[events[event]];
          if (Object.keys(config.deployConfig.button).every(key => key === 'keyCode')) delete config.deployConfig.button;
        }
      }
      // Desktop emits [] when neither buttons nor rotations remain.
      if (Object.keys(config.deployConfig).length === 0) config.deployConfig = [];
      db.prepare("UPDATE json_store SET data=? WHERE type='module' AND id=?").run(JSON.stringify(data), moduleId);
      db.exec('COMMIT');
      return {moduleId, profileId, control, event, operation};
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
}
