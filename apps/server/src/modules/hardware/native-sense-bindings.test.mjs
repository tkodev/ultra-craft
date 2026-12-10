import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {senseCubeBindings, setSenseCubeProfile} from './native-sense-bindings.mjs';

async function fixture(t, initial = {foreign: {keep: true}}) {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-sense-bindings-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const path = join(dir, 'project.umpf'), db = new DatabaseSync(path);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');
  const put = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  put.run(1, 'profile', null, '{"name":"Home","preferred":true}', '{}', 0);
  put.run(2, 'profile', null, '{"name":"Other"}', '{}', 1);
  put.run(3, 'module', null, '{"name":"Sense Cube","productId":268435460}', JSON.stringify(initial), 0);
  put.run(4, 'module', null, '{"name":"Dot Key","productId":268435457}', '{"keep":true}', 0);
  db.close();
  const read = () => {const db = new DatabaseSync(path); try {return JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=3').get().data);} finally {db.close();}};
  const write = value => {const db = new DatabaseSync(path); try {db.prepare('UPDATE json_store SET data=? WHERE id=3').run(JSON.stringify(value));} finally {db.close();}};
  const binding = event => senseCubeBindings(read().profiles?.profile_1, new Set(['profile_1', 'profile_2'])).find(binding => binding.event === event);
  return {path, read, write, binding};
}

test('all five tap events create, edit, disable, enable and clear with native modes', async t => {
  const {path, read, binding} = await fixture(t);
  for (let mode = 0; mode < 5; mode++) {
    const event = `mode${mode + 1}`, input = {moduleId: 3, profileId: 1, event};
    assert.equal(binding(event).canCreate, true);
    setSenseCubeProfile(path, {...input, operation: 'create', targetProfileId: 2});
    const editor = read().profiles.profile_1.tap[event];
    assert.equal(editor.promptText, `Tap-Event ${mode + 1}`);
    assert.deepEqual(editor.actionList[0].deployData, {id: 'profile', type: 'CHANGE_PROFILE', values: [{id: '1', value: 'profile_2'}]});
    assert.deepEqual(editor.actionList[0].rawData.components[0].options, [{label: 'Home', value: 'profile_1'}, {label: 'Other', value: 'profile_2'}]);
    assert.deepEqual(read().profiles.profile_1.deployConfig, [{mode, actions: [editor.actionList[0].deployData], icon: '', name: `Tap-Event ${mode + 1}`, show: true}]);
    assert.equal(binding(event).canDisable, true);
    setSenseCubeProfile(path, {...input, operation: 'disable'});
    assert.deepEqual(read().profiles.profile_1.deployConfig, []);
    assert.equal(binding(event).state, 'disabled');
    setSenseCubeProfile(path, {...input, operation: 'set', targetProfileId: 1});
    assert.equal(binding(event).targetProfile, 'profile_1');
    assert.deepEqual(read().profiles.profile_1.deployConfig, []);
    setSenseCubeProfile(path, {...input, operation: 'enable'});
    assert.equal(read().profiles.profile_1.deployConfig[0].actions[0].values[0].value, 'profile_1');
    setSenseCubeProfile(path, {...input, operation: 'clear'});
    assert.deepEqual(read().profiles.profile_1.deployConfig, []);
    assert.equal(binding(event).canCreate, true);
  }
  assert.deepEqual(read().foreign, {keep: true});
});

test('tap edits retain sibling scenes, prompts and unknown editor fields', async t => {
  const initial = {profiles: {profile_1: {tap: {mode1: {promptText: 'Custom', promptDialogBg: 'asset.png', promptEnabled: false, foreign: 42}, mode2: {foreign: true}}, deployConfig: [{mode: 77, unknown: true}], foreign: true}}, foreign: true};
  const {path, read} = await fixture(t, initial), input = {moduleId: 3, profileId: 1, event: 'mode1'};
  setSenseCubeProfile(path, {...input, operation: 'create', targetProfileId: 2});
  assert.equal(read().profiles.profile_1.deployConfig[1].show, false);
  assert.equal(read().profiles.profile_1.deployConfig[1].icon, 'asset.png');
  setSenseCubeProfile(path, {...input, operation: 'set', targetProfileId: 1});
  setSenseCubeProfile(path, {...input, operation: 'clear'});
  const result = read();
  assert.deepEqual(result.profiles.profile_1.deployConfig, initial.profiles.profile_1.deployConfig);
  assert.deepEqual(result.profiles.profile_1.tap.mode2, initial.profiles.profile_1.tap.mode2);
  assert.equal(result.profiles.profile_1.tap.mode1.foreign, 42);
  assert.equal(result.profiles.profile_1.tap.mode1.promptText, 'Custom');
});

test('unknown, multiple and mismatched tap actions cannot be overwritten or toggled', async t => {
  for (const variant of ['multiple', 'unknown', 'mismatch', 'extra-scene', 'duplicate-mode']) {
    const {path, read, write, binding} = await fixture(t), input = {moduleId: 3, profileId: 1, event: 'mode2'};
    setSenseCubeProfile(path, {...input, operation: 'create', targetProfileId: 2});
    const changed = read(), config = changed.profiles.profile_1, editor = config.tap.mode2, scene = config.deployConfig[0];
    if (variant === 'multiple') {editor.actionList.push({deployData: {type: 'OTHER'}}); scene.actions.push({type: 'OTHER'});}
    if (variant === 'unknown') {editor.actionList[0].deployData.type = 'OTHER'; scene.actions[0].type = 'OTHER';}
    if (variant === 'mismatch') scene.actions[0].values[0].value = 'profile_1';
    if (variant === 'extra-scene') scene.foreign = true;
    if (variant === 'duplicate-mode') config.deployConfig.push(structuredClone(scene));
    write(changed);
    assert.equal(binding('mode2').state, 'unsupported');
    for (const operation of ['create', 'set', 'enable', 'disable', 'clear']) assert.throws(() => setSenseCubeProfile(path, {...input, operation, targetProfileId: 1}));
    assert.deepEqual(read(), changed);
  }
});

test('tap authoring validates module/profile identity and preserves malformed imports', async t => {
  const {path, read, write} = await fixture(t), initial = read();
  for (const input of [{moduleId: 4, profileId: 1, targetProfileId: 2}, {moduleId: 3, profileId: 99, targetProfileId: 2}, {moduleId: 3, profileId: 1, targetProfileId: 99}, {moduleId: 3, profileId: 1, targetProfileId: 2, event: 'mode6'}]) {
    assert.throws(() => setSenseCubeProfile(path, {...input, operation: 'create'}));
    assert.deepEqual(read(), initial);
  }
  for (const value of [{profiles: []}, {profiles: {profile_1: []}}, {profiles: {profile_1: {tap: []}}}, {profiles: {profile_1: {tap: {mode1: {promptEnabled: 'yes'}}}}}, {profiles: {profile_1: {deployConfig: [{mode: 0, actions: [], name: 'Keep'}]}}}]) {
    write(value);
    assert.throws(() => setSenseCubeProfile(path, {moduleId: 3, profileId: 1, targetProfileId: 2, operation: 'create'}));
    assert.deepEqual(read(), value);
  }
});

test('disabled missing targets remain clearable; failed option edits roll back atomically', async t => {
  const {path, read, write, binding} = await fixture(t), input = {moduleId: 3, profileId: 1, event: 'mode1'};
  setSenseCubeProfile(path, {...input, operation: 'create', targetProfileId: 2});
  const malformed = read(); malformed.profiles.profile_1.tap.mode1.actionList[0].rawData.components[0].options = null; write(malformed);
  assert.throws(() => setSenseCubeProfile(path, {...input, operation: 'set', targetProfileId: 1}));
  assert.deepEqual(read(), malformed);
  setSenseCubeProfile(path, {...input, operation: 'disable'});
  const dangling = read(); dangling.profiles.profile_1.tap.mode1.actionList[0].deployData.values[0].value = 'profile_99'; write(dangling);
  assert.equal(binding('mode1').canEnable, false);
  assert.throws(() => setSenseCubeProfile(path, {...input, operation: 'enable'}));
  setSenseCubeProfile(path, {...input, operation: 'clear'});
  assert.equal(binding('mode1').canCreate, true);
});
