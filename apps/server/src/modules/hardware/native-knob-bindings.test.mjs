import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {editKnobKey, knobKeyBindings} from './native-knob-bindings.mjs';
import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';

async function fixture(t, initial = {foreign: {keep: true}}) {
  const dir = await mkdtemp(join(tmpdir(), 'ultra-knob-bindings-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const path = join(dir, 'project.umpf'), db = new DatabaseSync(path);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');
  const put = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  put.run(1, 'profile', null, '{"name":"Home","preferred":true,"icon":"","showName":false}', '{}', 0);
  put.run(2, 'profile', null, '{"name":"Other","preferred":false,"icon":"","showName":false}', '{}', 1);
  put.run(3, 'module', null, '{"name":"Knob Key","sn":"fixture-knob","productId":268435458}', JSON.stringify(initial), 0);
  put.run(4, 'module', null, '{"name":"Dot Key","productId":268435457}', '{"keep":true}', 1);
  db.close();
  const read = () => {const db = new DatabaseSync(path); try {return JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=3').get().data);} finally {db.close();}};
  const write = value => {const db = new DatabaseSync(path); try {db.prepare('UPDATE json_store SET data=? WHERE id=3').run(JSON.stringify(value));} finally {db.close();}};
  return {path, read, write};
}
test('left/right rotations create, retarget and clear exact native targets while retaining sibling configuration', async t => {
  const {path, read} = await fixture(t);
  const left = {moduleId: 3, profileId: 1, control: 'rotation', event: 'turnLeft'};
  editKnobKey(path, {...left, operation: 'create', target: 'local:volume'});
  editKnobKey(path, {...left, event: 'turnRight', operation: 'create', target: 'local:bright'});
  assert.deepEqual(read().profiles.profile_1, {
    knob: {turnLeft: {enabled: true, deviceId: 'local:volume', deviceType: 'LOCAL_VOLUME', deviceName: 'CoreBAR Volume'},
      turnRight: {enabled: true, deviceId: 'local:bright', deviceType: 'LOCAL_BRIGHT', deviceName: 'CoreBAR Brightness'}},
    deployConfig: {counterclockwise: {id: 'local:volume', type: 'LOCAL_VOLUME'}, clockwise: {id: 'local:bright', type: 'LOCAL_BRIGHT'}},
  });
  assert.deepEqual(previewNativeProfiles(path).request.data[0].module[0].config, read().profiles.profile_1.deployConfig);
  editKnobKey(path, {...left, operation: 'set', target: 'local:bright'});
  editKnobKey(path, {...left, operation: 'clear'});
  assert.deepEqual(read().profiles.profile_1.deployConfig, {clockwise: {id: 'local:bright', type: 'LOCAL_BRIGHT'}});
  editKnobKey(path, {...left, event: 'turnRight', operation: 'clear'});
  assert.deepEqual(read().profiles.profile_1.deployConfig, []);
  assert.deepEqual(previewNativeProfiles(path).request.data[0].module, []);
  assert.equal(knobKeyBindings(read().profiles.profile_1)[0].canCreate, true);
  assert.deepEqual(read().foreign, {keep: true});
});

test('integration rotations require a fresh target catalog for assignment and can be cleared after the target disappears',async t=>{
 const {path,read}=await fixture(t),input={moduleId:3,profileId:1,control:'rotation',event:'turnLeft',operation:'create',target:'light-a'},targets=[{id:'light-a',type:'LIGHT_HS_TEMP',name:'Lamp'}];
 await assert.rejects(async()=>editKnobKey(path,input),/Unsupported rotation target/);editKnobKey(path,input,targets);let config=read().profiles.profile_1;assert.deepEqual(config.deployConfig.counterclockwise,{id:'light-a',type:'LIGHT_HS_TEMP'});assert.equal(config.knob.turnLeft.deviceName,'Lamp');assert.equal(knobKeyBindings(config)[0].canEdit,true);
 assert.throws(()=>editKnobKey(path,{...input,operation:'set'}),/Unsupported rotation target/);editKnobKey(path,{...input,operation:'clear',target:undefined});assert.deepEqual(read().profiles.profile_1.deployConfig,[]);assert.deepEqual(read().foreign,{keep:true});
});
test('all three button gestures create, retarget, disable, enable and clear with keyCode zero', async t => {
  const {path, read} = await fixture(t);
  for (const [event, wire] of [['click', 'singleClick'], ['doubleClick', 'doubleClick'], ['longPress', 'longPress']]) {
    const input = {moduleId: 3, profileId: 1, control: 'button', event};
    editKnobKey(path, {...input, operation: 'create', targetProfileId: 2});
    const editor = read().profiles.profile_1.button[event], deployed = read().profiles.profile_1.deployConfig.button;
    assert.equal(deployed.keyCode, 0);
    assert.deepEqual(deployed[wire].actions, [editor.actionList[0].deployData]);
    assert.equal(editor.actionList[0].rawData.components[0].options.length, 2);
    assert.equal(editor.actionList[0].deployData.values[0].value, 'profile_2');
    editKnobKey(path, {...input, targetProfileId: 1});
    assert.equal(read().profiles.profile_1.deployConfig.button[wire].actions[0].values[0].value, 'profile_1');
    editKnobKey(path, {...input, operation: 'disable'});
    assert.deepEqual(read().profiles.profile_1.deployConfig, []);
    assert.equal(knobKeyBindings(read().profiles.profile_1, new Set(['profile_1'])) .find(binding => binding.event === event).canEnable, true);
    editKnobKey(path, {...input, operation: 'set', targetProfileId: 2});
    assert.deepEqual(read().profiles.profile_1.deployConfig, []);
    editKnobKey(path, {...input, operation: 'enable'});
    assert.equal(read().profiles.profile_1.deployConfig.button[wire].actions[0].values[0].value, 'profile_2');
    editKnobKey(path, {...input, operation: 'clear'});
    assert.deepEqual(read().profiles.profile_1.deployConfig, []);
  }
  assert.equal(Object.keys(read().profiles.profile_1.button).length, 3);
});
test('unsupported imported controls, disabled rotation flags and mismatched payloads remain unchanged', async t => {
  const {path, read, write} = await fixture(t);
  const cases = [
    {knob: {turnLeft: {deviceId: 'pc:bright', deviceType: 'PC_BRIGHT'}}, deployConfig: {counterclockwise: {id: 'pc:bright', type: 'PC_BRIGHT'}}},
    {knob: {enabled: false}}, {knob: {turnLeft: {enabled: false}}},
    {knob: {turnLeft: {deviceId: 'local:volume', deviceType: 'LOCAL_VOLUME'}}, deployConfig: {counterclockwise: {id: 'local:bright', type: 'LOCAL_BRIGHT'}}},
    {deployConfig: [{unknown: true}]},
  ];
  for (const config of cases) {
    const before = {profiles: {profile_1: config}, foreign: 'keep'}; write(before);
    assert.equal(knobKeyBindings(config)[0].state, 'unsupported');
    assert.throws(() => editKnobKey(path, {moduleId: 3, profileId: 1, control: 'rotation', event: 'turnLeft', operation: 'create', target: 'local:volume'}));
    assert.deepEqual(read(), before);
  }
});
test('selected local edits preserve foreign fields, sibling actions and other profiles; invalid identities roll back', async t => {
  const initial = {profiles: {profile_1: {foreign: true, knob: {turnLeft: {foreign: 42}},
    deployConfig: {future: {retain: true}, clockwise: {id: 'custom', type: 'FAN'}}}, profile_2: {unknown: true}}};
  const {path, read} = await fixture(t, initial);
  const input = {moduleId: 3, profileId: 1, control: 'rotation', event: 'turnLeft', operation: 'create', target: 'local:volume'};
  editKnobKey(path, input); editKnobKey(path, {...input, operation: 'clear'});
  assert.deepEqual(read().profiles.profile_1.deployConfig, initial.profiles.profile_1.deployConfig);
  assert.equal(read().profiles.profile_1.knob.turnLeft.foreign, 42);
  assert.deepEqual(read().profiles.profile_2, initial.profiles.profile_2);
  const before = read();
  for (const overrides of [{moduleId: 4}, {profileId: 99}, {target: 'pc:bright'}, {event: 'future'}, {moduleId: '3'}]) assert.throws(() => editKnobKey(path, {...input, ...overrides}));
  assert.deepEqual(read(), before);
});
