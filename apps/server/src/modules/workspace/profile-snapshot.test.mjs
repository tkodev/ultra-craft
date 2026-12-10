import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { previewNativeProfiles,setNativeDefaultProfile } from '@ultra-craft/corebar/native-project';
import { profileChanges, stageSelectedProfile } from './profile-snapshot.mjs';
import { nativeProfileModuleMembership } from '../hardware/profile-module-scope.mjs';
import { removeNativeProfile } from './native-profile-lifecycle.mjs';

const prefix = profileId => `ultra-craft/vivo/profile_${profileId}/widget/101/rawIcon`;
const binding = label => ({ deployConfig:[{label}] });
const overlay = label => ({ dataConfig:{label} });

function withDatabase(path,task) {
  const db = new DatabaseSync(path);
  try { return task(db); } finally { db.close(); }
}

function put(db,id,type,k1,columns,data,sortId=0) {
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?,?)').run(id,type,k1,JSON.stringify(columns),JSON.stringify(data),sortId,'preserved');
}

function asset(db,id,name,data) {
  db.prepare('INSERT INTO file_store VALUES(?,?,?,?)').run(id,name,Buffer.from(data),'retained');
}

function get(path,id) {
  return withDatabase(path,db => db.prepare('SELECT * FROM json_store WHERE id=?').get(id));
}

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'ultra-profile-snapshot-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const applied = join(dir,'applied.umpf'), local = join(dir,'local.umpf'), output = join(dir,'staged.umpf');
  withDatabase(applied,db => {
    db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER,opaque TEXT); CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,opaque TEXT,PRIMARY KEY(owner_id,file_name))');
    put(db,1,'profile','true',{name:'Home',preferred:true,showName:false,icon:''},{future:true});
    put(db,2,'profile','false',{name:'Servers',preferred:false,showName:false,icon:''},{future:true},1);
    put(db,3,'host',null,{sn:'profile-fixture'},{});
    put(db,4,'module',null,{sn:'vivo-fixture',productId:268435459,name:'Vivo'},
      {profiles:{profile_1:binding('Home'),profile_2:binding('Servers')},ultraCraftProfileDisplays:{profile_1:overlay('Home'),profile_2:overlay('Servers')},global:'baseline'});
    put(db,5,'profileCbWidget','1',{name:'Home widget'},{deploymentData:{id:'home',type:'TIME'}});
    put(db,6,'profileCbWidget','2',{name:'Servers widget'},{deploymentData:{id:'servers',type:'TIME'}});
    put(db,7,'auto',null,{name:'Device rule'},{opaque:'original'});
    put(db,8,'future',null,{name:'Unknown record'},{keep:true});
    asset(db,4,prefix(1),'home');
    asset(db,4,prefix(2),'servers');
    asset(db,4,'unknown','opaque');
    asset(db,5,'widget_icon','home original');
    asset(db,6,'widget_icon','servers original');
    asset(db,8,'unknown','future');
  });
  await copyFile(applied,local);
  return {applied,local,output};
}

test('selected profile staging carries the new default and preserves other profiles’ content',async t => {
  const {applied,local,output} = await fixture(t);
  withDatabase(local,db => {
    const profiles = db.prepare('UPDATE json_store SET columns=? WHERE id=?');
    profiles.run(JSON.stringify({name:'Home draft',preferred:false,showName:false,icon:''}),1);
    profiles.run(JSON.stringify({name:'Servers reviewed',preferred:true,showName:true,icon:''}),2);
    db.prepare("UPDATE json_store SET data=? WHERE id=4").run(JSON.stringify({
      profiles:{profile_1:binding('Home draft'),profile_2:binding('Servers reviewed')},
      ultraCraftProfileDisplays:{profile_1:overlay('Home draft'),profile_2:overlay('Servers reviewed')},global:'unreviewed',
    }));
    db.prepare('UPDATE file_store SET data=? WHERE owner_id=4 AND file_name=?').run(Buffer.from('updated home'),prefix(1));
    db.prepare('UPDATE file_store SET data=? WHERE owner_id=4 AND file_name=?').run(Buffer.from('updated servers'),prefix(2));
    db.prepare("UPDATE json_store SET columns=json_set(columns,'$.name','Home widget draft') WHERE id=5").run();
    db.prepare('DELETE FROM json_store WHERE id=6').run();
    put(db,9,'profileCbWidget','2',{name:'Servers reviewed widget'},{deploymentData:{id:'updated',type:'TIME'}});
    asset(db,9,'widget_icon','new widget');
    put(db,10,'module',null,{sn:'dot-new',productId:268435457,name:'New Dot'},
      {profiles:{profile_1:binding('Home new draft'),profile_2:binding('Servers new')},global:'new global identity'},1);
    put(db,11,'auto',null,{name:'Local rule draft'},{opaque:true});
    db.prepare("UPDATE json_store SET columns=json_set(columns,'$.name','Local rule rename') WHERE id=7").run();
  });
  assert.deepEqual(profileChanges(local,applied),[
    {profileId:1,widgetsChanged:true,modulesChanged:true,bindingsChanged:true},
    {profileId:2,widgetsChanged:true,modulesChanged:true,bindingsChanged:true},
  ]);
  const localBefore = await readFile(local), appliedBefore = await readFile(applied);
  const result = await stageSelectedProfile(local,applied,2,output);
  assert.match(result.sourceRevision,/^[0-9a-f]{64}$/);
  assert.deepEqual(await readFile(local),localBefore);
  assert.deepEqual(await readFile(applied),appliedBefore);
  for (const id of [3,5,7,8]) assert.deepEqual(get(output,id),get(applied,id));
  const previousHome = get(applied,1);
  assert.deepEqual({...get(output,1)},{...previousHome,k1:'false',
    columns:JSON.stringify({...JSON.parse(previousHome.columns),preferred:false}),data:'{"future":true,"ultraCraftExcludedModuleIds":[10]}'});
  assert.deepEqual(nativeProfileModuleMembership(output),[{profileId:1,moduleIds:[4]},{profileId:2,moduleIds:[4,10]}]);
  assert.equal(get(output,6),undefined);
  assert.deepEqual(get(output,9),get(local,9));
  assert.equal(get(output,11),undefined);
  assert.deepEqual(JSON.parse(get(output,4).data),{
    profiles:{profile_1:binding('Home'),profile_2:binding('Servers reviewed')},
    ultraCraftProfileDisplays:{profile_1:overlay('Home'),profile_2:overlay('Servers reviewed')},global:'baseline',
  });
  assert.deepEqual(JSON.parse(get(output,10).data),{profiles:{profile_2:binding('Servers new')},global:'new global identity'});
  const profiles = previewNativeProfiles(output).request.data;
  assert.deepEqual(profiles.map(profile => [profile.name,profile.default]),[['Home',false],['Servers reviewed',true]]);
  const assets = withDatabase(output,db => db.prepare('SELECT * FROM file_store ORDER BY owner_id,file_name').all());
  assert.deepEqual(assets.map(row => [row.owner_id,row.file_name,Buffer.from(row.data).toString(),row.opaque]),[
    [4,prefix(1),'home','retained'],
    [4,prefix(2),'updated servers','retained'],
    [4,'unknown','opaque','retained'],
    [5,'widget_icon','home original','retained'],
    [8,'unknown','future','retained'],
    [9,'widget_icon','new widget','retained'],
  ]);
  assert.deepEqual(profileChanges(local,output).find(item => item.profileId === 2),
    {profileId:2,widgetsChanged:false,modulesChanged:false,bindingsChanged:false});
  await assert.rejects(stageSelectedProfile(local,applied,2,output),{code:'EEXIST'});
  assert.deepEqual(get(output,7),get(applied,7));
});

test('detachment stages only selected bindings and profile Vivo resources',async t => {
  const {applied,local,output} = await fixture(t);
  withDatabase(local,db => {
    db.prepare("UPDATE json_store SET data=? WHERE id=2").run('{"ultraCraftExcludedModuleIds":[4]}');
    db.prepare('DELETE FROM file_store WHERE owner_id=4 AND file_name=?').run(prefix(2));
  });
  await stageSelectedProfile(local,applied,2,output);
  const data = JSON.parse(get(output,4).data);
  assert.deepEqual(data.profiles,{profile_1:binding('Home')});
  assert.deepEqual(data.ultraCraftProfileDisplays,{profile_1:overlay('Home')});
  assert.deepEqual(withDatabase(output,db => db.prepare('SELECT file_name FROM file_store WHERE owner_id=4 ORDER BY file_name').all().map(row => row.file_name)),[prefix(1),'unknown']);
});

test('a newly selected profile can carry its first attachment into the applied schema',async t => {
  const {applied,local,output} = await fixture(t);
  withDatabase(applied,db => db.exec('DROP TABLE file_store'));
  withDatabase(local,db => {
    db.exec('DROP TABLE file_store; CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,PRIMARY KEY(owner_id,file_name))');
    put(db,9,'profile','false',{name:'New profile',preferred:false,showName:false,icon:''},{},2);
    db.prepare("INSERT INTO file_store VALUES(9,'profile_icon',?)").run(Buffer.from('new icon'));
  });
  await stageSelectedProfile(local,applied,9,output);
  const data = previewNativeProfiles(output).request.data;
  assert.deepEqual(data.map(profile => [profile.name,profile.default]),[['Home',true],['Servers',false],['New profile',false]]);
  const files = withDatabase(output,db => db.prepare('SELECT owner_id,file_name,data FROM file_store').all());
  assert.deepEqual(files.map(row => [row.owner_id,row.file_name,Buffer.from(row.data).toString()]),[[9,'profile_icon','new icon']]);
});

test('an existing non-selected profile can become default without staging its other drafts', async t => {
  const {applied,local,output} = await fixture(t);
  setNativeDefaultProfile(local,2);
  withDatabase(local,db => {
    db.prepare("UPDATE json_store SET columns=json_set(columns,'$.name','Unreviewed Servers name') WHERE id=2").run();
    db.prepare("UPDATE json_store SET data=json_set(data,'$.deploymentData.id','unreviewed') WHERE id=6").run();
  });
  await stageSelectedProfile(local,applied,1,output);
  const previous = get(applied,2);
  assert.deepEqual({...get(output,2)},{...previous,k1:'true',columns:JSON.stringify({...JSON.parse(previous.columns),preferred:true})});
  assert.deepEqual(get(output,6),get(applied,6));
  assert.deepEqual(previewNativeProfiles(output).request.data.map(profile => profile.default),[false,true]);
});

test('a new default must be selected for its first save', async t => {
  const {applied,local,output} = await fixture(t);
  withDatabase(local,db => put(db,9,'profile','false',{name:'New default',preferred:false,showName:false,icon:''},{},2));
  setNativeDefaultProfile(local,9);
  const before = await readFile(applied);
  await assert.rejects(stageSelectedProfile(local,applied,2,output),/Save the new default profile before changing the startup profile/);
  await assert.rejects(readFile(output),{code:'ENOENT'});
  assert.deepEqual(await readFile(applied),before);
  await stageSelectedProfile(local,applied,9,output);
  assert.deepEqual(previewNativeProfiles(output).request.data.map(profile => [profile.name,profile.default]),[
    ['Home',false],['Servers',false],['New default',true],
  ]);
});

test('staging can delete the previous default after setting its replacement and retains old automation rows', async t => {
  const {applied,local,output} = await fixture(t);
  withDatabase(applied,db => db.prepare('UPDATE json_store SET data=? WHERE id=7').run(JSON.stringify({target:'profile_1',opaque:true})));
  setNativeDefaultProfile(local,2);
  removeNativeProfile(local,{id:1});
  const result = await stageSelectedProfile(local,applied,2,output);
  assert.deepEqual(result.deletedProfileIds,[1]);
  assert.deepEqual(previewNativeProfiles(output).request.data.map(profile => [profile.id,profile.default]),[['profile_2',true]]);
  assert.equal(get(output,5),undefined);
  assert.deepEqual(get(output,7),get(applied,7));
  assert.deepEqual(JSON.parse(get(output,4).data).profiles,{profile_2:binding('Servers')});
  assert.deepEqual(JSON.parse(get(output,4).data).ultraCraftProfileDisplays,{profile_2:overlay('Servers')});
  assert.deepEqual(withDatabase(output,db => db.prepare('SELECT file_name FROM file_store WHERE owner_id=4 ORDER BY file_name').all().map(row => row.file_name)),[prefix(2),'unknown']);
});

test('staging removes mutually referencing owned placements and stops for a retained unknown reference', async t => {
  const {applied,local,output} = await fixture(t);
  withDatabase(applied,db => {
    put(db,9,'profile','false',{name:'Spare',preferred:false,showName:false,icon:''},{},2);
    put(db,10,'profileCbWidget','9',{}, {deploymentData:{id:'spare',type:'TIME',target:'profile_2'}},0);
    db.prepare("UPDATE json_store SET data=json_set(data,'$.deploymentData.target','profile_9') WHERE id=6").run();
    db.prepare("UPDATE json_store SET data=json_set(data,'$.target','profile_9') WHERE id=8").run();
  });
  removeNativeProfile(local,{id:2});
  await assert.rejects(stageSelectedProfile(local,applied,1,output),/Another native record references this profile/);
  await assert.rejects(readFile(output),{code:'ENOENT'});
  withDatabase(applied,db => db.prepare("UPDATE json_store SET data=json_remove(data,'$.target') WHERE id=8").run());
  const result = await stageSelectedProfile(local,applied,1,output);
  assert.deepEqual(result.deletedProfileIds,[2,9]);
  assert.deepEqual(previewNativeProfiles(output).request.data.map(profile => profile.id),['profile_1']);
  assert.equal(get(output,6),undefined);
  assert.equal(get(output,10),undefined);
});

test('staged module membership and order follow the draft across profiles', async t => {
  const {applied,local,output} = await fixture(t);
  withDatabase(local,db => {
    db.prepare('UPDATE json_store SET data=? WHERE id=1').run('{"ultraCraftExcludedModuleIds":[10]}');
    put(db,10,'module',null,{sn:'dot-new',productId:268435457,name:'New Dot'},{},1);
  });
  await stageSelectedProfile(local,applied,2,output);
  assert.deepEqual(nativeProfileModuleMembership(output),[{profileId:1,moduleIds:[4]},{profileId:2,moduleIds:[4,10]}]);
  assert.deepEqual(profileChanges(local,output).map(profile => profile.modulesChanged),[false,false]);
  withDatabase(local,db => {
    db.prepare("UPDATE json_store SET data='{}' WHERE id=1").run();
    db.prepare("UPDATE json_store SET sort_id=0 WHERE id=10").run();
    db.prepare("UPDATE json_store SET sort_id=1 WHERE id=4").run();
  });
  const bothProfiles = `${output}.both`;
  await stageSelectedProfile(local,output,1,bothProfiles);
  assert.deepEqual(nativeProfileModuleMembership(bothProfiles),[{profileId:1,moduleIds:[10,4]},{profileId:2,moduleIds:[10,4]}]);
});
