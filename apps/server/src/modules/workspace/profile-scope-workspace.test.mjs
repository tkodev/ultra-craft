import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createNativeWorkspace} from './native-workspace.mjs';
import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';
import {editNativeAutomation,previewNativeAutomation} from '../automation/native-automation.mjs';

const dot='000000000000000A',sense='000000000000000B';
const scene={name:'Switch',icon:'',show:false,actions:[{type:'DELAY',id:'sc.delay',values:[{id:'1',value:1}]}]};
async function fixture(t,{sensorRule=false,profileRules=true}={}){
  const directory=await mkdtemp(join(tmpdir(),'ultra-profile-scope-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const source=join(directory,'source.umpf'),workingCopy=join(directory,'working.umpf'),stateDirectory=join(directory,'state');
  const db=new DatabaseSync(source);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER); CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB)');
  const put=(id,type,k1,columns,data,order)=>db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(id,type,k1,JSON.stringify(columns),JSON.stringify(data),order);
  put(1,'profile',null,{name:'Home',preferred:true,showName:false,icon:''},{moduleConfigList:[{serialNo:sense},{serialNo:dot}]},0);
  put(2,'host',null,{sn:'scope-fixture',token:'fixture-token'},{},0);
  put(3,'module',null,{name:'Dot Key',sn:dot,productId:268435457,gatewayType:'can',workMode:0,netId:3},{profiles:{profile_1:{deployConfig:[{keyCode:0,singleClick:scene}]},profile_5:{deployConfig:[{keyCode:0,doubleClick:scene}]}}},0);
  put(4,'module',null,{name:'Sense Cube',sn:sense,productId:268435460,gatewayType:'can',workMode:0,netId:4},{profiles:{profile_1:{deployConfig:[{mode:2,...scene}]},profile_5:{deployConfig:[{mode:2,...scene}]}}},1);
  put(5,'profile',null,{name:'Servers',preferred:false,showName:false,icon:''},{moduleConfigList:[{serialNo:sense},{serialNo:dot}]},1);
  put(6,'profileCbWidget','1',{name:'Home sensor'},{moduleUid:'4',deploymentData:{id:'home-sensor',type:'SENSE_CUBE_ILLUMINANCE',param:{uid:'4'}}},0);
  put(7,'profileCbWidget','5',{name:'Servers sensor'},{moduleUid:'4',deploymentData:{id:'servers-sensor',type:'SENSE_CUBE_ILLUMINANCE',param:{uid:'4'}}},0);
  db.close();
  if(profileRules)for(const [profileId,name] of [[1,'Home rule'],[5,'Servers rule']])editNativeAutomation(source,'add',{profileId,name,trigger:{type:'PROFILE',fromProfileId:profileId,toProfileId:profileId===1?5:1},actions:[{type:'DELAY',seconds:1}]});
  if(sensorRule)editNativeAutomation(source,'add',{name:'Presence rule',trigger:{type:'DEVICE_STATE',moduleId:4,property:'state',from:'UNOCCUPIED',to:'OCCUPIED'},actions:[{type:'DELAY',seconds:1}]});
  const originalProfiles=previewNativeProfiles(source).request.data,originalRules=previewNativeAutomation(source);
  const hardware={profiles:structuredClone(originalProfiles),rules:structuredClone(originalRules),activeProfileId:'profile_1'},calls=[];
  const faults={profilesOnce:false,profiles:false,onlineSense:false,currentUnsupported:false,changeBeforeWrite:false};
  let discoveryListener;
  const device={async withSession(task){return task({subscribe(listener){discoveryListener=listener;return()=>{discoveryListener=undefined;};},async request(act,data){
    calls.push({act,data:structuredClone(data)});
    if([1108,1103,30500].includes(act))assert.equal(JSON.parse(await readFile(join(stateDirectory,'state.json'))).phase,'applying');
    if(act===30100){
      discoveryListener({act:30102,code:200,data:{interfaceType:'can',serialNumber:sense,netId:4,workMode:0,productId:268435460}});
      return {code:200};
    }
    if(act===30101)return {code:200};
    if(act===30710)return {code:200,data:hardware.profiles.map(p=>({value:p.id,label:p.name}))};
    if(act===1003){if(faults.currentUnsupported)throw Error('Unsupported command');return {code:200,data:{id:hardware.activeProfileId,name:hardware.profiles.find(p=>p.id===hardware.activeProfileId)?.name}};}
    if(act===30730&&faults.changeBeforeWrite){faults.changeBeforeWrite=false;hardware.profiles[0].name='Changed during preparation';}
    if(act===30730)return {code:200,data:[{serialNo:dot,online:true},{serialNo:sense,online:faults.onlineSense}]};
    if(act===1108){hardware.profiles=structuredClone(data);if(faults.profilesOnce){faults.profilesOnce=false;throw Error('Lost profile ACK');}if(faults.profiles)throw Error('Lost profile ACK');return {code:200};}
    if(act===1103){hardware.activeProfileId=data;return {code:200};}
    if(act===30500){hardware.rules=structuredClone(data);if(faults.rulesOnce&&data.length){faults.rulesOnce=false;throw Error('Lost rules ACK');}return {code:200,data:'ok'};}
    throw Error(`Unexpected fixture act ${act}`);
  }},{async refreshProfiles(){calls.push({act:'refresh'});}});}};
  const options={source,workingCopy,directory:stateDirectory,device,discoveryWait:async()=>{}};
  const workspace=createNativeWorkspace(options),view=await workspace.review();
  await workspace.confirmBaseline({baselineHash:view.baselineHash,authorityConfirmed:true});
  return {workspace,options,source,workingCopy,hardware,calls,faults,originalProfiles,originalRules};
}
const apply=async(workspace,profileId)=>workspace.deploy({revision:(await workspace.review()).revision,profileId,authorityConfirmed:true});

test('removes Sense Cube and dependent placements only from Servers and preserves global rules without automation deployment',async t=>{
  const f=await fixture(t),before=await f.workspace.review();
  const removed=await f.workspace.edit('remove-module',{revision:before.revision,profileId:5,moduleId:4,confirm:true});
  assert.equal(f.calls.length,0);
  assert.equal(removed.gatewayLocal.pending,false);
  assert.deepEqual(removed.profileModules.find(p=>p.profileId===5).moduleIds,[3]);
  assert.deepEqual(removed.profileModules.find(p=>p.profileId===1).moduleIds,[3,4]);
  assert.equal(removed.project.profiles.find(p=>p.id===1).widgets.length,1);
  assert.equal(removed.project.profiles.find(p=>p.id===5).widgets.length,0);
  await assert.rejects(f.workspace.edit('add-native',{
    revision:removed.revision,profileId:5,type:'SENSE_CUBE',params:{uid:'4'},
  }),/Add this module to the current profile/);
  const local=previewNativeProfiles(f.workingCopy).request.data;
  assert.equal(local.find(p=>p.id==='profile_1').module.length,2);
  const result=await apply(f.workspace,5);
  assert.equal(result.phase,'ready');
  assert.equal(result.appliedProfileId,5);
  assert.deepEqual(f.hardware.profiles.find(p=>p.id==='profile_1').module,[]);
  assert.deepEqual(f.hardware.profiles.find(p=>p.id==='profile_5').module.map(m=>m.serialNo),[dot]);
  assert.deepEqual(f.hardware.rules,f.originalRules);
  assert.equal(f.calls.some(call=>call.act===30500),false);
  assert.equal(previewNativeProfiles(f.workingCopy).request.data.find(p=>p.id==='profile_1').module.length,2);
  assert.equal(result.automation.phase,'ready');
  assert.deepEqual(f.calls.filter(call=>call.act===1103).map(call=>call.data),['profile_5']);
  assert.equal((await apply(f.workspace,5)).phase,'ready');
});

test('unsaved automation deletions never change global rules during profile apply',async t=>{
  const f=await fixture(t);
  const db=new DatabaseSync(f.workingCopy);
  db.prepare("DELETE FROM json_store WHERE type='auto'").run();db.close();
  const view=await f.workspace.review();
  await f.workspace.edit('remove-module',{revision:view.revision,profileId:5,moduleId:4,confirm:true});
  const applied=await apply(f.workspace,5);
  assert.equal(applied.phase,'ready');
  assert.deepEqual(f.hardware.rules,f.originalRules);
  const count=f.calls.length;
  const scanInput={revision:applied.revision,operation:'discover-wired'};
  const scan=await f.workspace.modulePreparation(scanInput);
  const add={revision:scanInput.revision,operation:'add-discovered-wired',confirmLocal:true,identities:[scan.modules[0].identity]};
  await assert.rejects(f.workspace.modulePreparation({...add,profileId:1}),/already in the profile/);
  const result=await f.workspace.modulePreparation({...add,profileId:5});
  assert.deepEqual(result.added.map(module=>module.id),[4]);
  const included=await f.workspace.review();
  assert.deepEqual(included.profileModules.find(p=>p.profileId===5).moduleIds,[3,4]);
  assert.equal(included.project.profiles.find(p=>p.id===5).widgets.length,0);
  assert.deepEqual(previewNativeProfiles(f.workingCopy).request.data[1].module.map(module=>module.serialNo),[dot]);
  assert.deepEqual(f.calls.slice(count).map(call=>call.act),[30100,30101]);
  assert.equal(included.gatewayLocal.pending,false);
  await assert.rejects(f.workspace.modulePreparation({...add,revision:result.revision,profileId:5}),/Scan connected modules again/);
});

test('a failed profile write restores prior profiles and preserves global rules',async t=>{
  const f=await fixture(t);
  const view=await f.workspace.review();
  await f.workspace.edit('remove-module',{revision:view.revision,profileId:5,moduleId:4,confirm:true});
  f.faults.profilesOnce=true;
  const result=await apply(f.workspace,5);
  assert.equal(result.phase,'ready');
  assert.ok(result.lastFailure);
  assert.deepEqual(f.hardware.profiles,f.originalProfiles);
  assert.deepEqual(f.hardware.rules,f.originalRules);
  assert.equal(result.profileModules.find(p=>p.profileId===5).moduleIds.includes(4),false);
});

test('interrupted profile deployment restores exact previous rules and bindings after restart',async t=>{
  const f=await fixture(t);
  const view=await f.workspace.review();
  await f.workspace.edit('remove-module',{revision:view.revision,profileId:5,moduleId:4,confirm:true});
  f.faults.profiles=true;
  const failed=await apply(f.workspace,5);
  assert.equal(failed.phase,'recovery-required');
  f.faults.profiles=false;
  const restarted=createNativeWorkspace(f.options),pending=await restarted.review();
  const restored=await restarted.restore({revision:pending.revision,authorityConfirmed:true});
  assert.equal(restored.phase,'ready');
  assert.deepEqual(f.hardware.profiles,f.originalProfiles);
  assert.deepEqual(f.hardware.rules,f.originalRules);
});


test('switching a scoped profile replaces its bindings and leaves global rules untouched',async t=>{
  const f=await fixture(t);
  const view=await f.workspace.review();
  await f.workspace.edit('remove-module',{revision:view.revision,profileId:5,moduleId:4,confirm:true});
  const applied=await apply(f.workspace,5);
  f.faults.onlineSense=true;
  f.calls.length=0;
  const home=await f.workspace.selectProfile({revision:applied.revision,id:1,confirm:true});
  assert.equal(home.phase,'ready');
  assert.equal(home.appliedProfileId,1);
  assert.deepEqual(f.hardware.profiles.find(p=>p.id==='profile_5').module,[]);
  assert.equal(f.hardware.profiles.find(p=>p.id==='profile_1').module.length,2);
  assert.deepEqual(f.hardware.rules,f.originalRules);
  assert.equal(f.calls.some(call=>call.act===30500),false);
  assert.ok(f.calls.some(call=>call.act===1108));
});


test('Save sends the selected profile without switching or reviving other bindings',async t=>{
  const f=await fixture(t);
  let view=await f.workspace.review();
  view=await f.workspace.edit('remove-module',{revision:view.revision,profileId:5,moduleId:4,confirm:true});
  await apply(f.workspace,5);
  f.calls.length=0;
  view=await f.workspace.edit('rename',{revision:(await f.workspace.review()).revision,id:1,name:'Home updated'});
  const saved=await f.workspace.saveProfile({revision:view.revision,profileId:1,authorityConfirmed:true});
  assert.equal(saved.appliedProfileId,5);
  assert.equal(f.hardware.profiles.find(p=>p.id==='profile_1').name,'Home updated');
  assert.deepEqual(f.hardware.profiles.find(p=>p.id==='profile_1').module,[]);
  assert.deepEqual(f.hardware.profiles.find(p=>p.id==='profile_5').module.map(m=>m.serialNo),[dot]);
  assert.equal(f.calls.some(call=>call.act===1103||call.act===30500),false);
});

test('applying Servers does not send unrelated Home widget edits',async t=>{
  const f=await fixture(t);
  let view=await f.workspace.review();
  view=await f.workspace.edit('remove-widget',{revision:view.revision,id:6,profileId:1});
  view=await f.workspace.edit('remove-module',{revision:view.revision,profileId:5,moduleId:4,confirm:true});
  await apply(f.workspace,5);
  assert.equal(f.hardware.profiles.find(p=>p.id==='profile_1').widget.length,1);
  assert.equal((await f.workspace.review()).project.profiles.find(p=>p.id===1).widgets.length,0);
});


test('a device rule conflict permits local removal and Save but blocks activation with an actionable review',async t=>{
  const f=await fixture(t,{sensorRule:true});
  let view=await f.workspace.review();
  view=await f.workspace.edit('remove-module',{revision:view.revision,profileId:5,moduleId:4,confirm:true});
  assert.ok(view.profileAutomationConflicts.some(conflict=>conflict.profileId===5&&conflict.name==='Presence rule'));
  assert.equal(previewNativeAutomation(f.workingCopy).length,3);
  await assert.rejects(apply(f.workspace,5),/Open Automations/);
  assert.equal(f.calls.some(call=>call.act===1108||call.act===30500),false);
  const saved=await f.workspace.saveProfile({revision:view.revision,profileId:5,authorityConfirmed:true});
  assert.equal(saved.phase,'ready');
  assert.deepEqual(f.hardware.rules,f.originalRules);
  assert.equal(f.calls.some(call=>call.act===1103||call.act===30500),false);
});


test('reviewed list changes save a new default and delete the old active profile only with activation',async t=>{
  const f=await fixture(t,{profileRules:false});
  f.faults.onlineSense=true;
  await apply(f.workspace,1);
  let view=await f.workspace.review();
  view=await f.workspace.edit('default',{revision:view.revision,id:5});
  view=await f.workspace.edit('delete-profile',{revision:view.revision,id:1});
  f.calls.length=0;
  await assert.rejects(f.workspace.saveProfile({revision:view.revision,profileId:5,authorityConfirmed:true}),/Save and apply/);
  assert.equal(f.calls.some(call=>call.act===1108),false);
  const applied=await apply(f.workspace,5);
  assert.equal(applied.phase,'ready');
  assert.equal(applied.appliedProfileId,5);
  assert.deepEqual(f.hardware.profiles.map(profile=>({id:profile.id,default:profile.default})),[{id:'profile_5',default:true}]);
});

test('Save can delete an inactive profile without selecting another profile',async t=>{
  const f=await fixture(t,{profileRules:false});
  f.faults.onlineSense=true;
  await apply(f.workspace,1);
  let view=await f.workspace.review();
  view=await f.workspace.edit('delete-profile',{revision:view.revision,id:5});
  f.calls.length=0;
  const saved=await f.workspace.saveProfile({revision:view.revision,profileId:1,authorityConfirmed:true});
  assert.equal(saved.phase,'ready');
  assert.equal(saved.appliedProfileId,1);
  assert.deepEqual(f.hardware.profiles.map(profile=>profile.id),['profile_1']);
  assert.equal(f.calls.some(call=>call.act===1103||call.act===30500),false);
});


test('selected profile rename or removal on CoreBAR does not block applying that profile',async t=>{
  for(const missing of [false,true]){
    const f=await fixture(t);
    f.faults.onlineSense=true;
    if(missing)f.hardware.profiles=f.hardware.profiles.filter(p=>p.id!=='profile_5');
    else f.hardware.profiles.find(p=>p.id==='profile_5').name='Device rename';
    assert.equal((await apply(f.workspace,5)).phase,'ready');
    assert.equal(f.hardware.profiles.find(p=>p.id==='profile_5').name,'Servers');
  }
});

test('device sync reads bounded metadata without changing drafts or hardware, and supports older firmware',async t=>{
  const f=await fixture(t);
  const before=await f.workspace.review();
  const sync=await f.workspace.profileSync();
  assert.equal(sync.revision,before.revision);
  assert.equal(sync.activeProfileId,'profile_1');
  assert.deepEqual(sync.changes,[]);
  assert.ok(sync.deviceRevision);
  assert.equal((await f.workspace.review()).revision,before.revision);
  assert.equal(f.calls.some(call=>call.act===1108||call.act===1103||call.act===30500),false);
  f.faults.currentUnsupported=true;
  assert.equal((await f.workspace.profileSync()).activeProfileId,null);
});

test('unrelated device differences require an explicit reviewed library sync',async t=>{
  const f=await fixture(t,{profileRules:false});
  f.faults.onlineSense=true;
  f.hardware.profiles[0].name='Device Home';
  f.hardware.profiles.push({...structuredClone(f.hardware.profiles[0]),id:'profile_99',name:'Device only',default:false});
  f.hardware.activeProfileId='profile_99';
  await assert.rejects(apply(f.workspace,5),/Other profiles on CoreBAR changed/);
  assert.equal(f.calls.some(call=>call.act===1108),false);
  let view=await f.workspace.review();
  view=await f.workspace.edit('remove-widget',{revision:view.revision,profileId:1,id:6});
  const sync=await f.workspace.profileSync();
  assert.ok(sync.changes.some(change=>change.id==='profile_99'&&change.kind==='removed'&&change.deviceName==='Device only'));
  assert.ok(sync.changes.some(change=>change.id==='profile_1'&&change.kind==='renamed'));
  const input={revision:sync.revision,deviceRevision:sync.deviceRevision,scope:'library',profileId:5,authorityConfirmed:true};
  await assert.rejects(f.workspace.saveProfile(input),/Use Save and apply/);
  const result=await f.workspace.deploy(input);
  assert.equal(result.phase,'ready');
  assert.equal(result.appliedProfileId,5);
  assert.equal(f.hardware.profiles.some(profile=>profile.id==='profile_99'),false);
  assert.equal(f.hardware.profiles.find(profile=>profile.id==='profile_1').name,'Home');
  assert.equal(f.hardware.profiles.find(profile=>profile.id==='profile_1').widget.length,0);
  assert.equal(f.calls.some(call=>call.act===30500),false);
});

test('library sync rejects changed device lists and changes during preparation before writes',async t=>{
  const f=await fixture(t,{profileRules:false});
  f.faults.onlineSense=true;
  let sync=await f.workspace.profileSync();
  const input=()=>({revision:sync.revision,deviceRevision:sync.deviceRevision,scope:'library',profileId:5,authorityConfirmed:true});
  f.hardware.profiles[0].name='New device label';
  await assert.rejects(f.workspace.deploy(input()),/Device profiles changed/);
  sync=await f.workspace.profileSync();
  f.faults.changeBeforeWrite=true;
  await assert.rejects(f.workspace.deploy(input()),/Device profiles changed/);
  assert.equal(f.calls.some(call=>call.act===1108||call.act===1103||call.act===30300),false);
});

test('library Save preserves current selection, while removal with unknown active profile requires activation',async t=>{
  const f=await fixture(t,{profileRules:false});
  let sync=await f.workspace.profileSync();
  const input=()=>({revision:sync.revision,deviceRevision:sync.deviceRevision,scope:'library',profileId:5,authorityConfirmed:true});
  assert.equal((await f.workspace.saveProfile(input())).phase,'ready');
  assert.deepEqual(f.hardware.profiles.map(profile=>profile.showName),[true,true]);
  assert.equal(f.calls.some(call=>call.act===1103),false);
  f.hardware.profiles.push({...structuredClone(f.hardware.profiles[0]),id:'profile_99',name:'Device only',default:false});
  f.faults.currentUnsupported=true;
  sync=await f.workspace.profileSync();
  await assert.rejects(f.workspace.saveProfile(input()),/Use Save and apply/);
});


test('local draft Save is revision-bound, durable and never contacts CoreBAR', async t => {
  const f = await fixture(t);
  const before = await f.workspace.review();
  const edited = await f.workspace.edit('rename', {revision:before.revision,id:5,name:'Local Servers'});
  await assert.rejects(f.workspace.saveDraft({revision:before.revision,profileId:5}), /Project changed/);
  await assert.rejects(f.workspace.saveDraft({revision:edited.revision,profileId:999}), /Unknown profile/);
  const saved = await f.workspace.saveDraft({revision:edited.revision,profileId:5});
  assert.equal(saved.dirty,true);
  assert.deepEqual(saved.appliedProject,before.appliedProject);
  const state = JSON.parse(await readFile(join(f.options.directory,'state.json')));
  assert.equal(state.draftSavedRevision,edited.revision);
  await f.workspace.saveDraft({revision:edited.revision,profileId:5});
  assert.equal(JSON.parse(await readFile(join(f.options.directory,'state.json'))).draftSnapshot,state.draftSnapshot);
  assert.deepEqual(await readFile(join(f.options.directory,state.draftSnapshot,'baseline.umpf')),await readFile(f.workingCopy));
  const restarted = createNativeWorkspace(f.options);
  assert.equal((await restarted.review()).project.profiles.find(p=>p.id===5).name,'Local Servers');
  assert.deepEqual(f.calls,[]);
  assert.deepEqual(f.hardware.profiles,f.originalProfiles);
});

test('new profiles start empty and reordering affects every profile with those modules',async t=>{
  const {workspace}=await fixture(t);
  const original=await workspace.review();
  const created=await workspace.edit('create',{revision:original.revision,name:'New profile'});
  const profile=created.project.profiles.find(profile=>profile.name==='New profile');
  assert.equal(profile.showName,true);
  const profileId=profile.id;
  assert.deepEqual(created.profileModules.find(profile=>profile.profileId===profileId).moduleIds,[]);
  const reordered=await workspace.edit('reorder-modules',{revision:created.revision,profileId:5,ids:[4,3]});
  assert.deepEqual(reordered.profileModules.map(profile=>profile.moduleIds),[[4,3],[4,3],[]]);
  assert.equal(reordered.gatewayLocal.pending,false);
});
