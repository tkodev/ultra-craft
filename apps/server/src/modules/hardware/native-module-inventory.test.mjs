import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nativeAutomationModuleReferences,nativeModuleRemovalReviews,removeNativeModule,reorderNativeModules,reviewNativeModuleRemoval} from './native-module-lifecycle.mjs';
import {nativeModuleSettings} from './native-module-settings.mjs';
import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';

const serial = '0000000000A00021';
const siblingSerial = '0000000000B00022';
const targetId = 21;
const siblingId = 22;

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(),'ultra-module-inventory-'));
  const path = join(directory,'project.umpf');
  const db = new DatabaseSync(path);
  t.after(async () => {
    db.close();
    await rm(directory,{recursive:true,force:true});
  });
  db.exec(`
    CREATE TABLE json_store(id INTEGER PRIMARY KEY, type TEXT, k1 TEXT, k2 TEXT, columns TEXT, data TEXT, sort_id INTEGER);
    CREATE TABLE file_store(owner_id INTEGER, file_name TEXT, data BLOB, FOREIGN KEY(owner_id) REFERENCES json_store(id) ON DELETE CASCADE);
    CREATE TABLE property_store(property_name TEXT, property_value TEXT);
  `);
  const write = db.prepare('INSERT INTO json_store(id,type,k1,k2,columns,data,sort_id) VALUES(?,?,?,?,?,?,?)');
  function put(id, type, {k1=null,k2=null,columns={},data={},order=0} = {}) {
    write.run(id,type,k1,k2,JSON.stringify(columns),JSON.stringify(data),order);
  }
  put(7,'profile',{columns:{name:'Home',preferred:true,icon:'',showName:true},data:{
    moduleConfigList:[{serialNo:serial.toLowerCase(),config:[]},{serialNo:siblingSerial,extra:{retained:true}}],
    widgetConfigList:[{unrelated:true}],
  }});
  put(8,'profile',{columns:{name:'Work',preferred:false,icon:'',showName:false},order:1});
  put(targetId,'module',{columns:{name:'First Vivo',sn:serial,productId:268435459},data:{
    profiles:{profile_8:{deployConfig:{target:true}}},
    layers:{opaque:true},
  },order:5});
  put(siblingId,'module',{columns:{name:'Second Vivo',sn:siblingSerial,productId:268435459},data:{
    profiles:{profile_8:{deployConfig:{sibling:true}}},
  },order:5});
  put(30,'futureRecord',{data:{retained:'untouched'},order:5});
  const asset = db.prepare('INSERT INTO file_store VALUES(?,?,?)');
  asset.run(targetId,'widget/101/pressedIcon',Buffer.from('first'));
  asset.run(siblingId,'widget/101/pressedIcon',Buffer.from('second'));
  const state = () => ({
    rows:db.prepare('SELECT * FROM json_store ORDER BY id').all(),
    files:db.prepare('SELECT * FROM file_store ORDER BY owner_id').all(),
    properties:db.prepare('SELECT * FROM property_store ORDER BY property_name').all(),
  });
  return {path,db,put,state};
}

test('project-wide reorder requires every module once and changes only module positions', async t => {
  const {path,state} = await fixture(t);
  const before = state();
  assert.deepEqual(nativeModuleSettings(path).modules.map(module => module.id),[targetId,siblingId]);
  for (const ids of [[targetId],[targetId,targetId],[siblingId,30],[String(targetId),siblingId],[,siblingId]]) {
    assert.throws(() => reorderNativeModules(path,{ids}));
    assert.deepEqual(state(),before);
  }
  const ids = [siblingId,targetId];
  assert.deepEqual(reorderNativeModules(path,{ids}),{ids,scope:'project'});
  assert.deepEqual(nativeModuleSettings(path).modules.map(module => module.id),ids);
  assert.deepEqual(previewNativeProfiles(path).request.data[1].module.map(item => item.serialNo),[siblingSerial,serial]);
  for (const row of before.rows.filter(row => ids.includes(row.id))) row.sort_id = ids.indexOf(row.id);
  assert.deepEqual(state(),before);
});

test('confirmed removal clears only that module and its project-owned associations', async t => {
  const {path,state} = await fixture(t);
  const before = state();
  const review = {moduleId:targetId,allowed:true,reason:null,scope:'project',profileIds:[7,8],ownedAttachmentCount:1};
  assert.deepEqual(reviewNativeModuleRemoval(path,targetId),review);
  assert.deepEqual(nativeModuleRemovalReviews(path)[0],review);
  assert.throws(() => removeNativeModule(path,{moduleId:targetId}),/Confirm/);
  assert.deepEqual(state(),before);
  assert.deepEqual(removeNativeModule(path,{moduleId:targetId,confirm:true}),{...review,removed:true});
  const profile = before.rows.find(row => row.id === 7);
  const data = JSON.parse(profile.data);
  data.moduleConfigList.shift();
  profile.data = JSON.stringify(data);
  before.rows = before.rows.filter(row => row.id !== targetId);
  before.files = before.files.filter(file => file.owner_id !== targetId);
  assert.deepEqual(state(),before);
  assert.deepEqual(previewNativeProfiles(path).request.data[1].module.map(item => item.serialNo),[siblingSerial]);
  assert.equal(reviewNativeModuleRemoval(path,targetId).allowed,false);
});

test('project-wide removal discards saved profile exclusions for the removed module ID', async t => {
  const {path,db} = await fixture(t);
  const read = db.prepare('SELECT data FROM json_store WHERE id=?');
  const write = db.prepare('UPDATE json_store SET data=? WHERE id=?');
  write.run(JSON.stringify({...JSON.parse(read.get(7).data),ultraCraftExcludedModuleIds:[targetId,siblingId]}),7);
  write.run(JSON.stringify({ultraCraftExcludedModuleIds:[targetId]}),8);
  removeNativeModule(path,{moduleId:targetId,confirm:true});
  assert.deepEqual(JSON.parse(read.get(7).data).ultraCraftExcludedModuleIds,[siblingId]);
  assert.deepEqual(JSON.parse(read.get(8).data),{});
});

test('removal blocks retained widgets, automations and unknown references and rechecks at commit', async t => {
  const changes = [
    ['profileCbWidget',{k1:'7',data:{deploymentData:{type:'PC_BOOT',param:{uid:targetId}}}},/widget references/],
    ['auto',{data:{deployData:{triggers:[{type:'DEVICE_STATE',params:{id:String(targetId)}}]}}},/automation references/],
    ['auto',{data:{deployData:{actions:[{id:'local.scene',type:'SCENE',values:[{id:'sid',value:`profile_7:${targetId}:sense_cube:0`}]}]}}},/automation references/],
    ['futureRecord',{data:{nested:{endpointId:targetId}}},/references/],
    ['futureRecord',{data:{path:`/devices/module_${targetId}/settings`}},/references/],
    ['futureRecord',{columns:{serialized:JSON.stringify({moduleId:targetId})}},/references/],
    ['futureRecord',{columns:{link:serial.toLowerCase()}},/references/],
    ['futureRecord',{k2:String(targetId)},/references/],
  ];
  for (const [type,config,reason] of changes) {
    const {path,put,state} = await fixture(t);
    assert.equal(reviewNativeModuleRemoval(path,targetId).allowed,true);
    put(31,type,config);
    const before = state();
    assert.match(reviewNativeModuleRemoval(path,targetId).reason,reason);
    assert.throws(() => removeNativeModule(path,{moduleId:targetId,confirm:true}),reason);
    assert.deepEqual(state(),before);
  }
});

test('removal fails safely for unreadable records, project properties and unknown table ownership', async t => {
  const {path,db,state} = await fixture(t);
  db.prepare("UPDATE json_store SET data='not json' WHERE id=30").run();
  const before = state();
  assert.throws(() => removeNativeModule(path,{moduleId:targetId,confirm:true}),/unsupported configuration/);
  assert.deepEqual(state(),before);
  db.prepare("UPDATE json_store SET data='{}' WHERE id=30").run();
  db.prepare('INSERT INTO property_store VALUES(?,?)').run('selectedModule',`module_${targetId}`);
  assert.throws(() => removeNativeModule(path,{moduleId:targetId,confirm:true}),/project attachment or property/);
  db.exec('DELETE FROM property_store; CREATE TABLE extension(owner_id INTEGER REFERENCES json_store(id) ON DELETE CASCADE)');
  db.prepare('INSERT INTO extension VALUES(?)').run(targetId);
  assert.throws(() => removeNativeModule(path,{moduleId:targetId,confirm:true}),/unsupported native table/);
  assert.equal(db.prepare('SELECT owner_id FROM extension').get().owner_id,targetId);
});

test('automation snapshots can reference a module absent from their inventory', async t => {
  const {path,db,put} = await fixture(t);
  db.prepare('DELETE FROM json_store WHERE id=?').run(targetId);
  const identity = {moduleId:targetId,serialNo:serial};
  assert.equal(nativeAutomationModuleReferences(path,identity),false);
  put(31,'auto',{data:{triggers:[{type:'DEVICE_STATE',params:{id:String(targetId)}}]}});
  assert.equal(nativeAutomationModuleReferences(path,identity),true);
  db.prepare('UPDATE json_store SET data=? WHERE id=31').run('not json');
  assert.equal(nativeAutomationModuleReferences(path,identity),true);
});

test('a sealed profile snapshot can be screened separately from its stale automation rows', async t => {
  const {path,put,state} = await fixture(t);
  const options = {ignoreAutomationReferences:true};
  put(31,'auto',{data:{triggers:[{type:'DEVICE_STATE',params:{id:String(targetId)}}]}});
  const before = state();
  assert.equal(reviewNativeModuleRemoval(path,targetId).allowed,false);
  assert.throws(() => removeNativeModule(path,{moduleId:targetId,confirm:true,...options}),/automation references/);
  assert.equal(reviewNativeModuleRemoval(path,targetId,options).allowed,true);
  put(32,'futureRecord',{data:{endpointId:targetId}});
  assert.equal(reviewNativeModuleRemoval(path,targetId,options).allowed,false);
  const after = state();
  assert.deepEqual(after.rows.filter(row => row.id !== 32),before.rows);
  assert.deepEqual(after.files,before.files);
});

test('module removal cannot cascade into retained tables through an unknown foreign key', async t => {
  const {path,db,state} = await fixture(t);
  db.exec('ALTER TABLE property_store ADD COLUMN owner INTEGER REFERENCES json_store(id) ON DELETE CASCADE');
  db.prepare('INSERT INTO property_store VALUES(?,?,?)').run('notes','retained',targetId);
  const before = state();
  assert.match(reviewNativeModuleRemoval(path,targetId).reason,/unsupported module ownership/);
  assert.throws(() => removeNativeModule(path,{moduleId:targetId,confirm:true}),/unsupported module ownership/);
  assert.deepEqual(state(),before);
});
