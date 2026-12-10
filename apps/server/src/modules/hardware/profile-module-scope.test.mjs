import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';
import {nativeProfileLayout} from '@ultra-craft/corebar/native-widget-catalog';
import {filterProfileBindings,nativeProfileModuleIncluded,nativeProfileModuleMembership,nativeProfileModuleOrders,nativeProfileModuleRemovalReviews,
  reorderNativeProfileModules,reviewNativeProfileModuleRemoval,setNativeProfileModuleIncluded} from './profile-module-scope.mjs';

const home = 7, servers = 8, cube = 21, other = 22;
const serialNo = '0000000000A00021';
const otherSerial = '0000000000A00022';
const removeCube = {profileId:servers,moduleId:cube,included:false,confirm:true};
const scene = profile => ({id:'local.scene',type:'SCENE',values:[{id:'sid',value:`profile_${profile}:${cube}:sense_cube:0`}]});

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(),'ultra-profile-modules-'));
  const path = join(directory,'project.umpf'), db = new DatabaseSync(path);
  t.after(async () => { db.close(); await rm(directory,{recursive:true,force:true}); });
  db.exec(`
    CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);
    CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);
    CREATE TABLE future_settings(key TEXT,value TEXT);
    INSERT INTO future_settings VALUES('device','module_21');
  `);
  const insert = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  function put(id,type,{profileId=null,columns={},data={},order=id} = {}) {
    insert.run(id,type,profileId == null ? null : String(profileId),JSON.stringify(columns),JSON.stringify(data),order);
  }
  for (const [id,name] of [[home,'Home'],[servers,'Servers']]) {
    put(id,'profile',{columns:{name,icon:'',preferred:id===home,showName:false},data:{
      moduleConfigList:[{serialNo:serialNo.toLowerCase()},{serialNo:otherSerial,retain:true}],
      widgetConfigList:[{moduleUid:String(cube)},{widgetId:31},{widgetUid:'local-scene'},{widgetId:34},{opaque:true}],
      profileSettings:{retain:true},
    },order:id});
  }
  put(cube,'module',{columns:{name:'Sense Cube',sn:serialNo,productId:268435460},data:{
    profiles:{profile_7:{deployConfig:[{mode:0}],unknown:'Home'},profile_8:{deployConfig:[{mode:1}]}},opaque:true,
  }});
  put(other,'module',{columns:{name:'Other Sense Cube',sn:otherSerial,productId:268435460},data:{
    profiles:{profile_7:{deployConfig:[{mode:2}]},profile_8:{deployConfig:[{mode:3}]}},
  }});
  put(30,'profileCbWidget',{profileId:home,data:{moduleUid:String(cube),deploymentData:{id:'home',type:'SENSE_CUBE',param:{uid:String(cube)}}}});
  put(31,'profileCbWidget',{profileId:servers,data:{moduleUid:String(cube),deploymentData:{id:'temperature',type:'SENSE_CUBE_TEMP',param:{uid:String(cube)}}}});
  put(32,'profileCbWidget',{profileId:servers,data:{deploymentData:{id:'presence',type:'SENSE_CUBE_RADAR',param:{uid:cube}}}});
  put(33,'profileCbWidget',{profileId:servers,data:{deploymentData:{id:String(cube),type:'TIME',param:{uid:String(cube)}}}});
  put(34,'profileCbWidget',{profileId:servers,data:{deploymentData:{id:'other-cube',type:'SENSE_CUBE',param:{uid:String(other)}}}});
  put(35,'profileCbWidget',{profileId:servers,data:{deploymentData:{id:'local-scene',type:'SCENE',param:{actions:[scene(servers)]}}}});
  put(36,'profileCbWidget',{profileId:servers,data:{deploymentData:{id:'home-scene',type:'SCENE',param:{actions:[scene(home)]}}}});
  const trigger = id => ({deployData:{triggers:[{type:'DEVICE_STATE',params:{id:String(id)}}]}});
  put(40,'auto',{columns:{profileId:home},data:trigger(cube)});
  put(41,'auto',{columns:{profileId:servers},data:trigger(cube)});
  put(42,'auto',{columns:{profileId:servers},data:trigger(other)});
  put(50,'futureRecord',{data:{moduleUid:String(cube),unknown:true}});
  for (const id of [cube,30,31,34,40,41]) db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(id,'asset',Buffer.from(String(id)));
  const rows = () => db.prepare('SELECT * FROM json_store ORDER BY id').all();
  const files = () => db.prepare('SELECT * FROM file_store ORDER BY owner_id').all();
  return {path,db,rows,files};
}

test('removing a module from Servers clears its local bindings and widgets and preserves devicewide automation', async t => {
  const {path,db,rows,files} = await fixture(t);
  const previousRows = rows(), previousFiles = files();
  assert.deepEqual(nativeProfileModuleMembership(path),[
    {profileId:home,moduleIds:[cube,other]}, {profileId:servers,moduleIds:[cube,other]},
  ]);
  assert.deepEqual(reviewNativeProfileModuleRemoval(path,servers,cube),{
    profileId:servers,moduleId:cube,scope:'profile',allowed:true,reason:null,removedWidgetIds:[31,32,35],
    removedAutomationIds:[],ownedAttachmentCount:1,
  });
  assert.deepEqual(nativeProfileModuleRemovalReviews(path).map(({profileId,moduleId,allowed}) => [profileId,moduleId,allowed]),[
    [home,cube,true], [home,other,true], [servers,cube,true], [servers,other,true],
  ]);
  assert.deepEqual(setNativeProfileModuleIncluded(path,removeCube),{
    profileId:servers,moduleId:cube,included:false,serialNo,removedWidgetIds:[31,32,35],removedAutomationIds:[],ownedAttachmentCount:1,
  });
  assert.deepEqual(nativeProfileModuleMembership(path),[
    {profileId:home,moduleIds:[cube,other]}, {profileId:servers,moduleIds:[other]},
  ]);
  assert.equal(nativeProfileModuleIncluded(path,home,cube),true);
  assert.equal(nativeProfileModuleIncluded(path,servers,cube),false);
  assert.equal(reviewNativeProfileModuleRemoval(path,servers,cube).allowed,false);
  const profile = previousRows.find(row => row.id === servers);
  const module = previousRows.find(row => row.id === cube);
  profile.data = JSON.stringify({moduleConfigList:[{serialNo:otherSerial,retain:true}],widgetConfigList:[{widgetId:34},{opaque:true}],
    profileSettings:{retain:true},ultraCraftExcludedModuleIds:[cube]});
  module.data = JSON.stringify({profiles:{profile_7:{deployConfig:[{mode:0}],unknown:'Home'}},opaque:true});
  for (const [index,id] of [33,34,36].entries()) previousRows.find(row => row.id === id).sort_id = index;
  assert.deepEqual(rows(),previousRows.filter(row => ![31,32,35].includes(row.id)));
  assert.deepEqual(files(),previousFiles.filter(row => row.owner_id!==31));
  assert.equal(db.prepare('SELECT value FROM future_settings').get().value,'module_21');
  assert.equal(nativeProfileLayout(path).find(profile => profile.profileId === servers).usedSlots,4);
  assert.deepEqual(previewNativeProfiles(path).request.data.map(profile => profile.module.map(module => module.serialNo)),[
    [serialNo,otherSerial], [otherSerial],
  ]);
});

test('reinclusion restores membership without recreating the removed bindings', async t => {
  const {path,rows,files} = await fixture(t);
  setNativeProfileModuleIncluded(path,removeCube);
  const removed = {rows:rows(),files:files()};
  setNativeProfileModuleIncluded(path,removeCube);
  assert.deepEqual({rows:rows(),files:files()},removed);
  setNativeProfileModuleIncluded(path,{profileId:servers,moduleId:cube,included:true});
  assert.deepEqual(nativeProfileModuleMembership(path).find(profile => profile.profileId === servers).moduleIds,[cube,other]);
  assert.equal(reviewNativeProfileModuleRemoval(path,servers,cube).allowed,true);
  assert.deepEqual(rows().filter(row => row.id !== servers),removed.rows.filter(row => row.id !== servers));
  assert.deepEqual(files(),removed.files);
  assert.deepEqual(previewNativeProfiles(path).request.data[1].module.map(module => module.serialNo),[otherSerial]);
});

test('module filtering keeps every profile and widget while limiting bindings to the selected profile', async t => {
  const {path} = await fixture(t);
  const request = previewNativeProfiles(path).request;
  const before = structuredClone(request);
  setNativeProfileModuleIncluded(path,removeCube);
  const filtered = filterProfileBindings(request,'profile_8',{path});
  assert.deepEqual(filtered.data.map(({module}) => module.map(binding => binding.serialNo)),[[],[otherSerial]]);
  assert.deepEqual(filtered.data.map(({module,...profile}) => profile),request.data.map(({module,...profile}) => profile));
  assert.deepEqual(filterProfileBindings(request,home,{path}).data.map(({module}) => module.map(binding => binding.serialNo)),[
    [serialNo,otherSerial], [],
  ]);
  assert.throws(() => filterProfileBindings(request,99,{path}),/Unknown profile/);
  assert.deepEqual(request,before);
});

test('module reorder changes only the selected profile and is carried into its deployment', async t => {
  const {path,rows} = await fixture(t);
  const before = rows();
  assert.throws(() => reorderNativeProfileModules(path,{profileId:servers,ids:[other]}),/every module/);
  assert.throws(() => reorderNativeProfileModules(path,{profileId:servers,ids:[other,other]}),/Invalid/);
  assert.deepEqual(rows(),before);
  assert.deepEqual(reorderNativeProfileModules(path,{profileId:servers,ids:[other,cube]}),{profileId:servers,ids:[other,cube],scope:'profile'});
  assert.deepEqual(nativeProfileModuleMembership(path),[
    {profileId:home,moduleIds:[cube,other]}, {profileId:servers,moduleIds:[other,cube]},
  ]);
  assert.deepEqual(nativeProfileModuleOrders(path),[{profileId:servers,moduleIds:[other,cube]}]);
  assert.deepEqual(rows().filter(row => row.id!==servers),before.filter(row => row.id!==servers));
  const request = previewNativeProfiles(path).request;
  assert.deepEqual(filterProfileBindings(request,servers,{path}).data[1].module.map(binding => binding.serialNo),[otherSerial,serialNo]);
  setNativeProfileModuleIncluded(path,{...removeCube,moduleId:other});
  setNativeProfileModuleIncluded(path,{profileId:servers,moduleId:other,included:true});
  assert.deepEqual(nativeProfileModuleMembership(path)[1].moduleIds,[cube,other]);
});

test('invalid removal and unsupported dependent ownership leave the project intact', async t => {
  const {path,db,rows,files} = await fixture(t);
  const before = {rows:rows(),files:files()};
  assert.throws(() => setNativeProfileModuleIncluded(path,{...removeCube,confirm:false}),/Confirm/);
  assert.throws(() => setNativeProfileModuleIncluded(path,{...removeCube,profileId:99}),/Unknown profile/);
  db.exec('CREATE TABLE future_owner(owner_id INTEGER REFERENCES json_store(id) ON DELETE CASCADE); INSERT INTO future_owner VALUES(31)');
  assert.match(reviewNativeProfileModuleRemoval(path,servers,cube).reason,/unsupported record ownership/);
  assert.throws(() => setNativeProfileModuleIncluded(path,removeCube),/unsupported record ownership/);
  assert.deepEqual({rows:rows(),files:files()},before);
  assert.equal(db.prepare('SELECT owner_id FROM future_owner').get().owner_id,31);
});
