import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';

const SENSE_CUBE = 268435460;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const senseCubeTapEvents = Object.freeze([
  {event: 'mode1', mode: 0, label: 'Event 1', intervals: [500]},
  {event: 'mode2', mode: 1, label: 'Event 2', intervals: [500, 500]},
  {event: 'mode3', mode: 2, label: 'Event 3', intervals: [800, 500]},
  {event: 'mode4', mode: 3, label: 'Event 4', intervals: [500, 800]},
  {event: 'mode5', mode: 4, label: 'Event 5', intervals: [500, 800, 500]},
]);
const blocked = reason => ({state: 'unsupported', enabled: null, targetProfile: null,
  canCreate: false, canEdit: false, canEnable: false, canDisable: false, canClear: false, reason});

function actionTarget(actions) {
  const action = Array.isArray(actions) && actions.length === 1 ? actions[0] : null;
  return action?.type === 'CHANGE_PROFILE' && Array.isArray(action.values) && action.values.length === 1
    && action.values[0]?.id === '1' && typeof action.values[0].value === 'string' ? action.values[0] : null;
}
function deployedScene(editor, mode) {
  return {mode, actions: editor.actionList.map(action => structuredClone(action.deployData)),
    icon: editor.promptDialogBg, name: editor.promptText, show: editor.promptEnabled};
}
function slot(config, event, mode, knownProfiles) {
  if (config !== undefined && !object(config) || config?.tap !== undefined && !object(config.tap)
      || config?.deployConfig !== undefined && !Array.isArray(config.deployConfig)) return blocked('Unsupported Sense Cube configuration');
  const scenes = config?.deployConfig ?? [];
  if (scenes.some(scene => !object(scene))) return blocked('Unsupported tap deployment');
  const matches = scenes.filter(scene => scene.mode === mode);
  if (matches.length > 1) return blocked('Ambiguous tap event');
  const editor = config?.tap?.[event], scene = matches[0];
  if (editor !== undefined && !object(editor)
      || editor?.enabled !== undefined && typeof editor.enabled !== 'boolean'
      || editor?.promptText !== undefined && typeof editor.promptText !== 'string'
      || editor?.promptEnabled !== undefined && typeof editor.promptEnabled !== 'boolean'
      || editor?.promptDialogBg !== undefined && typeof editor.promptDialogBg !== 'string'
      || editor?.actionList !== undefined && !Array.isArray(editor.actionList)
      || scene?.actions !== undefined && !Array.isArray(scene.actions)) return blocked('Unsupported tap editor or prompt');
  const editedActions = editor?.actionList ?? [], deployedActions = scene?.actions ?? [];
  if (!editedActions.length && !deployedActions.length) {
    if (scene !== undefined) return blocked('Preserve the imported empty tap scene and its metadata');
    return {state: 'empty', enabled: false, targetProfile: null, canCreate: true, canEdit: false,
      canEnable: false, canDisable: false, canClear: false, reason: null};
  }
  const target = actionTarget(editedActions.map(action => action?.deployData));
  const enabled = editor?.enabled !== false;
  if (!target || typeof editor.promptText !== 'string' || typeof editor.promptEnabled !== 'boolean'
      || typeof editor.promptDialogBg !== 'string'
      || scene && Object.keys(scene).some(key => !['mode', 'actions', 'icon', 'name', 'show'].includes(key))
      || (enabled ? !isDeepStrictEqual(scene, deployedScene(editor, mode)) : scene !== undefined)) {
    return blocked('Unsupported actions or editor/deployment mismatch; imported settings are preserved');
  }
  return {state: enabled ? 'enabled' : 'disabled', enabled, targetProfile: target.value, canCreate: false,
    canEdit: true, canEnable: !enabled && knownProfiles.has(target.value), canDisable: enabled, canClear: true, reason: null};
}

export function senseCubeBindings(config, knownProfiles) {
  return senseCubeTapEvents.map(event => ({...event, ...slot(config, event.event, event.mode, knownProfiles)}));
}
function newAction(profiles, target) {
  return {configDesc: `[Corebar] Switch Profile -> ${target.name}`,
    deployData: {id: 'profile', type: 'CHANGE_PROFILE', values: [{id: '1', value: `profile_${target.id}`}]},
    rawData: {components: [{id: '1', inputType: 'STR', name: '',
      options: profiles.map(profile => ({label: profile.name, value: `profile_${profile.id}`})), uiType: 'SELECT', unit: ''}],
      id: 'profile', last: true, name: 'Switch Profile', objectName: 'Corebar', type: 'CHANGE_PROFILE', unit: ''}};
}
export function setSenseCubeProfile(path, {moduleId, profileId, targetProfileId, event = 'mode1', operation = 'set'}) {
  const selected = senseCubeTapEvents.find(item => item.event === event);
  if (!selected || !['create', 'set', 'clear', 'enable', 'disable'].includes(operation)) throw new Error('Unsupported Sense Cube tap operation');
  if (![moduleId, profileId].every(id => Number.isSafeInteger(id) && id > 0)
      || ['create', 'set'].includes(operation) && (!Number.isSafeInteger(targetProfileId) || targetProfileId <= 0)) throw new Error('Invalid module profile');
  summarizeNativeProject(path);
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
    try {
      const row = db.prepare("SELECT columns,data FROM json_store WHERE type='module' AND id=?").get(moduleId);
      if (!row || JSON.parse(row.columns).productId !== SENSE_CUBE) throw new Error('Unsupported module');
      const profiles = db.prepare("SELECT id,columns FROM json_store WHERE type='profile' ORDER BY sort_id,id").all()
        .map(profile => ({id: profile.id, name: JSON.parse(profile.columns).name}));
      if (!profiles.some(profile => profile.id === profileId)) throw new Error('Unknown source profile');
      const target = profiles.find(profile => profile.id === targetProfileId);
      if (['create', 'set'].includes(operation) && !target) throw new Error('Unknown target profile');
      const data = JSON.parse(row.data);
      if (!object(data) || data.profiles !== undefined && !object(data.profiles)) throw new Error('Unsupported module profile mapping');
      const config = data.profiles?.[`profile_${profileId}`];
      const status = slot(config, event, selected.mode, new Set(profiles.map(profile => `profile_${profile.id}`)));
      const capability = {create: 'canCreate', set: 'canEdit', clear: 'canClear', enable: 'canEnable', disable: 'canDisable'}[operation];
      if (!status[capability]) throw new Error(status.reason || 'Unsupported Sense Cube binding operation');
      if (operation === 'create') {
        data.profiles ??= {};
        const current = data.profiles[`profile_${profileId}`] ??= {};
        current.tap ??= {};
        const editor = current.tap[event] ??= {};
        editor.promptText ??= `Tap-${selected.label}`;
        editor.promptEnabled ??= true;
        editor.promptDialogBg ??= '';
        editor.enabled = true;
        editor.actionList = [newAction(profiles, target)];
        current.deployConfig ??= [];
        current.deployConfig.push(deployedScene(editor, selected.mode));
      } else {
        const editor = config.tap[event];
        if (operation === 'set') {
          const action = editor.actionList[0], targetId = `profile_${target.id}`;
          actionTarget([action.deployData]).value = targetId;
          action.configDesc = `[Corebar] Switch Profile -> ${target.name}`;
          const component = action.rawData?.components?.find(component => component.id === '1');
          if (component) {
            if (!Array.isArray(component.options)) throw new Error('Unsupported profile options');
            if (!component.options.some(option => option.value === targetId)) component.options.push({label: target.name, value: targetId});
          }
        } else if (operation === 'clear') editor.actionList = [];
        else editor.enabled = operation === 'enable';
        const scenes = config.deployConfig ?? [];
        const index = scenes.findIndex(scene => scene.mode === selected.mode);
        if (operation === 'clear' || editor.enabled === false) config.deployConfig = scenes.filter(scene => scene.mode !== selected.mode);
        else if (index < 0) {config.deployConfig ??= []; config.deployConfig.push(deployedScene(editor, selected.mode));}
        else scenes[index] = deployedScene(editor, selected.mode);
      }
      db.prepare("UPDATE json_store SET data=? WHERE type='module' AND id=?").run(JSON.stringify(data), moduleId);
      db.exec('COMMIT');
      return {moduleId, profileId, event, operation};
    } catch (error) {db.exec('ROLLBACK'); throw error;}
  } finally {db.close();}
}
