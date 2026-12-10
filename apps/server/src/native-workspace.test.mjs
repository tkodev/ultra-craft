import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNativeWorkspace } from './native-workspace.mjs';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-workspace-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = join(directory, 'source.umpf');
  const db = new DatabaseSync(source);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,"columns" TEXT,data TEXT,sort_id INTEGER)');
  const put = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  put.run(1,'profile','true',JSON.stringify({name:'Original',preferred:true,showName:false,icon:''}),'{}',0);
  put.run(2,'host',null,JSON.stringify({sn:'fixture-device',token:'private-token'}),'{}',0);
  put.run(3,'profileCbWidget','1',JSON.stringify({name:'Clock'}),JSON.stringify({deploymentData:{id:'clock',type:'TIME',unknown:{preserve:true}}}),0);
  db.close();
  const hardware = { profiles:[{id:'profile_1',name:'Original'}], writes:[], failWrites:0, failRefresh:0, sessions:0, visible:[],
    apps:[{application:'com.ultrabar.calculator',appName:'Calculator',icon:'http://192.0.2.1:8080/widget/icon?id=com.ultrabar.calculator',allowProfile:true,sessionToken:'must-not-leak'}] };
  const device = { async withSession(task, identity) {
    assert.equal(identity.serialNo,'fixture-device'); hardware.sessions++;
    return task({ async request(act,data) {
      if(act===30710)return {data:hardware.profiles.map(p=>({value:p.id,label:p.name}))};
      if(act===1000)return {data:hardware.apps};
      if(act===30730)return {data:data.map(serialNo=>({serialNo,online:hardware.moduleOnline!==false}))};
      if(act===1002)return {act,code:200,data:hardware.integrationCatalog?.[data]??[]};
      if(act===1300){if(hardware.failIntegrationStatus)throw Error('Status unavailable');return {act,code:200,data:hardware.integrationStates??[]};}
      if(act===30750)return {code:200,data:hardware.capabilityActions??[]};
      if(act===30751)return {code:200,data:hardware.capabilityParameters??[]};
      if(act===1205)return {act,code:200,data:hardware.sceneActions??[]};
      if(act===1617)return {act,code:200,data:hardware.knobTargets?.[data]??[]};
      hardware.writes.push({act,data:structuredClone(data)});
      if(act===1108){hardware.profiles=structuredClone(data);if(hardware.failWrites-->0)throw new Error('Lost acknowledgement');}
      if(act===1103&&data===hardware.failSelection)throw new Error('Lost profile switch acknowledgement');
      return {code:200};
    }}, { host:'192.0.2.1', async refreshProfiles() {
      hardware.writes.push({act:'refresh'});
      if(hardware.failRefresh-->0)throw new Error('Refresh failed');
      hardware.visible=structuredClone(hardware.profiles);
    }});
  }};
  hardware.assets=[];
  const receipt=manifest=>({status:'accepted',namespace:manifest.namespace,archiveSha256:manifest.archiveSha256,extractedFiles:manifest.assets.length});
  const ownedAssetsTransport={
    async replaceFrames(manifest,archive){hardware.assets.push({operation:'frames',manifest,archive});if(hardware.failAssetUpload)throw Error('Lost frame acknowledgement');return receipt(manifest);},
    async upload(manifest,archive){hardware.assets.push({operation:'upload',manifest,archive});if(hardware.failAssetUpload)throw Error('Lost asset acknowledgement');return receipt(manifest);},
    async restore(manifest,archive){hardware.assets.push({operation:'restore',manifest,archive});if(hardware.failAssetRestore)throw Error('Lost asset restore');return receipt(manifest);},
    async cleanup(manifest,archive){hardware.assets.push({operation:'cleanup',manifest,archive});if(hardware.failAssetCleanup)throw Error('Lost cleanup acknowledgement');return {...receipt(manifest),extractedFiles:0};},
  };
  const options = {source,workingCopy:join(directory,'working.umpf'),directory:join(directory,'state'),device,ownedAssetsTransport};
  return {workspace:createNativeWorkspace(options),hardware,options,source};
}
async function confirm(workspace){const r=await workspace.review();return workspace.confirmBaseline({baselineHash:r.baselineHash,authorityConfirmed:true});}

test('Mac-volume capability follows applied Knob bindings rather than local edits',async t=>{
 const {workspace,hardware,source}=await fixture(t),db=new DatabaseSync(source);db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(4,'module',null,JSON.stringify({name:'Knob',productId:268435458,sn:'test-knob'}),JSON.stringify({profiles:{}}),0);db.close();
 let view=await confirm(workspace);assert.equal(await workspace.allowedMacVolume(),false);
 const input={moduleId:4,profileId:1,control:'rotation',event:'turnRight',operation:'create',target:'pc:volume'};view=await workspace.edit('knob-binding',{revision:view.revision,...input});assert.equal(await workspace.allowedMacVolume(),false);assert.equal(hardware.writes.length,0);
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(await workspace.allowedMacVolume(),true);assert.deepEqual(hardware.visible[0].module[0].config.clockwise,{id:'pc:volume',type:'PC_VOLUME'});
 view=await workspace.edit('knob-binding',{revision:view.revision,...input,operation:'clear',target:undefined});assert.equal(await workspace.allowedMacVolume(),true);view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(await workspace.allowedMacVolume(),false);assert.equal(view.dirty,false);
});

test('standalone USB shortcut edits remain local until reviewed deployment',async t=>{
 const {workspace,hardware}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('add-shortcut-widget',{revision:view.revision,profileId:1,name:'Spotlight',keys:[227,44]});const id=view.pluginShortcuts.widgets[0].id;
 assert.equal(hardware.writes.length,0);assert.equal(view.appliedPluginShortcuts.widgets.length,0);assert.deepEqual(await workspace.allowedPluginActions(),[]);
 await assert.rejects(workspace.edit('plugin-shortcut',{revision:'old',id,keys:[225,4]}),/changed/);
 view=await workspace.edit('plugin-shortcut',{revision:view.revision,id,keys:[225,4]});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
 assert.deepEqual(hardware.visible[0].widget[1].param,{output:5,keys:[225,4]});assert.equal(view.dirty,false);
 view=await workspace.edit('remove-widget',{revision:view.revision,id,profileId:1});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(hardware.visible[0].widget.length,1);
});

test('Knob integration targets refresh explicitly, block stale deployment and retain applied provider dependencies',async t=>{
 const realNow=Date.now;let clock=realNow();Date.now=()=>clock;t.after(()=>Date.now=realNow);
 const {workspace,hardware,source,options}=await fixture(t),db=new DatabaseSync(source);db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(4,'module',null,JSON.stringify({name:'Knob',productId:268435458,sn:'test-knob'}),JSON.stringify({profiles:{}}),0);db.close();
 let view=await confirm(workspace),automation=await workspace.automation();await workspace.automation('confirm-baseline',{revision:automation.revision,confirm:true,completeBaselineConfirmed:true});
 const input={moduleId:4,profileId:1,control:'rotation',event:'turnLeft',operation:'create',target:'lamp'};await assert.rejects(workspace.edit('knob-binding',{revision:view.revision,...input}),/Unsupported rotation target/);assert.equal(hardware.writes.length,0);
 hardware.knobTargets={light:[{id:'lamp',name:'Lamp',type:'LIGHT_HS_TEMP',last:true,token:'private'}]};view=await workspace.refreshKnobTargets({revision:view.revision});assert.equal(view.knobTargets.loaded,true);assert.equal(JSON.stringify(view.knobTargets).includes('private'),false);view=await workspace.edit('knob-binding',{revision:view.revision,...input});assert.equal((await workspace.appRemovalReview('com.example.provider')).allowed,false);
 const restarted=createNativeWorkspace(options);assert.equal((await restarted.review()).knobTargets.loaded,false);clock+=300001;assert.equal((await workspace.review()).knobTargets.loaded,false);await assert.rejects(workspace.edit('knob-binding',{revision:view.revision,...input,operation:'set'}),/Unsupported rotation target/);
 hardware.knobTargets={};await assert.rejects(workspace.deploy({revision:view.revision,authorityConfirmed:true}),/rotation target is no longer available/);assert.equal(hardware.writes.some(w=>w.act===1108),false);
 hardware.knobTargets={light:[{id:'lamp',name:'Lamp',type:'LIGHT_HS_TEMP',last:true}]};view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.dirty,false);assert.deepEqual(hardware.profiles[0].module[0].config.counterclockwise,{id:'lamp',type:'LIGHT_HS_TEMP'});
 view=await workspace.edit('knob-binding',{revision:view.revision,...input,operation:'clear',target:undefined});assert.equal((await workspace.appRemovalReview('com.example.provider')).allowed,false);view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(hardware.profiles[0].module.length,0);
});

test('host tile actions become eligible only after deployment and are revoked by applied edits and removal',async t=>{
 const {workspace,hardware}=await fixture(t);let view=await confirm(workspace);const payload={action:'execCmd',params:{cmd:'printf safe'}};
 view=await workspace.edit('add-host-widget',{revision:view.revision,profileId:1,name:'Test command',payload});const id=view.hostWidgets.widgets[0].id;
 assert.deepEqual(await workspace.allowedPluginActions(),[]);assert.equal(hardware.writes.length,0);
 await assert.rejects(workspace.edit('configure-host-widget',{revision:'stale',id,name:'Wrong'}),/changed/);
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.deepEqual(await workspace.allowedPluginActions(),[payload]);
 const next={action:'openFile',params:{path:'/tmp/local.txt'}};view=await workspace.edit('configure-host-widget',{revision:view.revision,id,payload:next});assert.deepEqual(await workspace.allowedPluginActions(),[payload]);
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.deepEqual(await workspace.allowedPluginActions(),[next]);
 view=await workspace.edit('remove-widget',{revision:view.revision,id,profileId:1});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.deepEqual(await workspace.allowedPluginActions(),[]);assert.equal(view.dirty,false);
});

test('native workspace reviews edits, preserves unknown widgets, and verifies deployment over a new session',async t=>{
  const {workspace,hardware,source}=await fixture(t);const original=await readFile(source);
  let view=await confirm(workspace);
  view=await workspace.edit('rename',{revision:view.revision,id:1,name:'Edited'});
  assert.equal(view.dirty,true);assert.equal(view.appliedProject.profiles[0].name,'Original');
  const done=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
  assert.equal(done.dirty,false);assert.equal(done.phase,'ready');
  assert.deepEqual(hardware.writes.map(w=>w.act),[1108,'refresh',1103]);
  assert.equal(hardware.visible[0].name,'Edited');
  assert.deepEqual(hardware.writes[0].data[0].widget[0].unknown,{preserve:true});
  assert.equal(hardware.sessions,3);
  assert.deepEqual(await readFile(source),original);
});

test('local save checkpoints the reviewed draft without confirming or accessing CoreBAR', async t => {
  const { workspace, hardware, options } = await fixture(t);
  const original = await workspace.review();
  const draft = await workspace.edit('rename', { revision: original.revision, id: 1, name: 'Saved locally' });
  const before = await readdir(options.directory);
  await assert.rejects(workspace.saveProfile({ revision: original.revision }), /Project changed/);
  assert.deepEqual(await readdir(options.directory), before);

  const saved = await workspace.saveProfile({ revision: draft.revision });
  assert.equal(saved.lastResult, 'Profile saved locally. CoreBAR has not changed.');
  assert.equal(saved.revision, draft.revision);
  assert.equal(saved.dirty, true);
  assert.equal(saved.authorityConfirmed, false);
  assert.equal(saved.appliedProject.profiles[0].name, 'Original');
  assert.equal(hardware.sessions, 0);
  const snapshots = (await readdir(options.directory)).filter(name => name.startsWith('snapshot-'));
  assert.equal(snapshots.length, 1);
  assert.deepEqual(await readFile(join(options.directory, snapshots[0], 'baseline.umpf')), await readFile(options.workingCopy));
  assert.equal((await createNativeWorkspace(options).review()).lastResult, saved.lastResult);
});

test('full deployment displays the selected profile without changing the default, including a clean reapply', async t => {
  const { workspace, hardware } = await fixture(t);
  const initial = await confirm(workspace);
  const draft = await workspace.edit('create', { revision: initial.revision, name: 'Other' });
  const target = draft.project.profiles.find(profile => profile.name === 'Other').id;
  const deploy = { revision: draft.revision, authorityConfirmed: true };
  for (const profileId of [999, String(target), null]) {
    await assert.rejects(workspace.deploy({ ...deploy, profileId }), /Unknown profile to display/);
  }
  assert.equal(hardware.sessions, 0);

  const applied = await workspace.deploy({ ...deploy, profileId: target });
  assert.deepEqual(hardware.writes.map(write => write.act), [1108, 'refresh', 1103]);
  assert.deepEqual(hardware.writes[0].data.map(profile => [profile.id, profile.default]), [
    ['profile_1', true], [`profile_${target}`, false],
  ]);
  assert.equal(hardware.writes.at(-1).data, `profile_${target}`);
  assert.equal(applied.dirty, false);
  assert.equal(applied.project.profiles.find(profile => profile.preferred).id, 1);

  hardware.writes = [];
  await workspace.deploy({ ...deploy, revision: applied.revision, profileId: target });
  assert.deepEqual(hardware.writes.map(write => write.act), [1108, 'refresh', 1103]);
  assert.equal(hardware.writes.at(-1).data, `profile_${target}`);
});

test('a failed selected-profile switch rolls back using the previous default', async t => {
  const { workspace, hardware } = await fixture(t);
  const initial = await confirm(workspace);
  const draft = await workspace.edit('create', { revision: initial.revision, name: 'Other' });
  const target = draft.project.profiles.find(profile => profile.name === 'Other').id;
  hardware.failSelection = `profile_${target}`;
  const failed = await workspace.deploy({ revision: draft.revision, authorityConfirmed: true, profileId: target });
  assert.equal(failed.phase, 'ready');
  assert.equal(failed.dirty, true);
  assert.equal(failed.lastFailure.deployment.stage, 'profile-selection');
  assert.deepEqual(hardware.writes.filter(write => write.act === 1103).map(write => write.data), [`profile_${target}`, 'profile_1']);
  assert.deepEqual(hardware.visible.map(profile => profile.id), ['profile_1']);
});

test('an offline changed Dot Key blocks deployment without losing the pending edit',async t=>{
 const {workspace,hardware,source,options}=await fixture(t);
 const db=new DatabaseSync(source);
 const action={id:'profile',type:'CHANGE_PROFILE',values:[{id:'1',value:'profile_1'}]};
 const data={profiles:{profile_1:{button1:{click:{actionList:[{deployData:structuredClone(action)}]}},deployConfig:[{keyCode:2,singleClick:{actions:[action]}}]}}};
 db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(4,'module',null,JSON.stringify({name:'Dot Key',sn:'private-dot',productId:268435457}),JSON.stringify(data),0);db.close();
 let view=await confirm(workspace);view=await workspace.edit('create',{revision:view.revision,name:'Test'});
 const target=view.project.profiles.find(p=>p.name==='Test').id;
 view=await workspace.edit('dot-profile',{revision:view.revision,moduleId:4,profileId:1,targetProfileId:target});
 hardware.moduleOnline=false;
 const inventory=await workspace.modules();assert.equal(inventory.modules[0].online,false);assert.equal(JSON.stringify(inventory).includes('private-dot'),false);
 await assert.rejects(workspace.deploy({revision:view.revision,authorityConfirmed:true}),/changed module is offline/);assert.equal(hardware.writes.length,0);assert.equal((await workspace.review()).dirty,true);
 hardware.moduleOnline=true;view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.dirty,false);
 assert.equal(hardware.profiles[0].module[0].config[0].singleClick.actions[0].values[0].value,`profile_${target}`);
 assert.equal(view.moduleReloadRequired,true);
 const resumed=createNativeWorkspace(options);view=await resumed.review();assert.equal(view.moduleReloadRequired,true);
 view=await resumed.edit('rename',{revision:view.revision,id:1,name:'Renamed'});
 await assert.rejects(resumed.confirmModuleReload({revision:view.revision,confirm:true}),/pending changes/);
 view=await resumed.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.moduleReloadRequired,true);
 await assert.rejects(resumed.confirmModuleReload({revision:'old',confirm:true}),/Project changed/);
 const writes=hardware.writes.length;view=await resumed.confirmModuleReload({revision:view.revision,confirm:true});assert.equal(view.moduleReloadRequired,false);assert.equal(hardware.writes.length,writes);
});

test('installed Calculator uses the captured APPS contract, supports ordering/removal, and preserves original widgets',async t=>{
  const {workspace,hardware,options}=await fixture(t);
  let view=await confirm(workspace);
  assert.equal(JSON.stringify(await workspace.apps()).includes('must-not-leak'),false);
  view=await workspace.edit('add-app',{revision:view.revision,profileId:1,application:'com.ultrabar.calculator'});
  const calculator=view.project.profiles[0].widgets.find(w=>w.nativeType==='APPS');
  assert.equal(calculator.name,'Calculator');assert.equal(calculator.editableName,false);
  await assert.rejects(workspace.edit('add-app',{revision:view.revision,profileId:1,application:'com.ultrabar.calculator'}),/already/);
  await assert.rejects(workspace.edit('remove-widget',{revision:view.revision,profileId:99,id:3}),/Unknown widget/);
  view=await workspace.edit('reorder',{revision:view.revision,profileId:1,ids:[calculator.id,3]});
  view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
  assert.deepEqual(hardware.profiles[0].widget[0],{id:'com.ultrabar.calculator',type:'APPS'});
  assert.deepEqual(hardware.profiles[0].widget[1].unknown,{preserve:true});
  const reopened=createNativeWorkspace(options);assert.equal((await reopened.review()).dirty,false);
  view=await workspace.edit('remove-widget',{revision:view.revision,profileId:1,id:calculator.id});
  view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
  assert.equal(hardware.profiles[0].widget.length,1);assert.equal(view.dirty,false);
});

test('imported widgets can be removed and recovered from the unchanged baseline',async t=>{
  const {workspace,hardware,source}=await fixture(t);
  const baseline=await readFile(source);
  let view=await confirm(workspace);
  assert.equal(view.project.profiles[0].widgets[0].removable,true);
  view=await workspace.edit('remove-widget',{revision:view.revision,profileId:1,id:3});
  assert.equal(view.project.profiles[0].widgets.length,0);
  assert.equal(view.appliedProject.profiles[0].widgets.length,1);
  view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
  assert.deepEqual(hardware.profiles[0].widget,[]);
  view=await workspace.edit('reset',{revision:view.revision});
  assert.equal(view.dirty,true);
  view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
  assert.equal(hardware.profiles[0].widget[0].id,'clock');
  assert.deepEqual(hardware.profiles[0].widget[0].unknown,{preserve:true});
  assert.deepEqual(await readFile(source),baseline);
  assert.equal(view.dirty,false);
});

test('an app removed from CoreBAR between editing and applying blocks writes',async t=>{
  const {workspace,hardware}=await fixture(t);
  let view=await confirm(workspace);
  view=await workspace.edit('add-app',{revision:view.revision,profileId:1,application:'com.ultrabar.calculator'});
  hardware.apps=[];
  await assert.rejects(workspace.deploy({revision:view.revision,authorityConfirmed:true}),/no longer available/);
  assert.equal(hardware.writes.length,0);
});

test('stale review, absent authority, external label changes, and changed source prevent device writes',async t=>{
  const {workspace,hardware,source}=await fixture(t);
  const initial=await workspace.review();
  await assert.rejects(workspace.deploy({revision:initial.revision,authorityConfirmed:true}),/Confirm/);
  await confirm(workspace);
  const edited=await workspace.edit('rename',{revision:initial.revision,id:1,name:'Edited'});
  await assert.rejects(workspace.deploy({revision:initial.revision,authorityConfirmed:true}),/Project changed/);
  hardware.profiles[0].name='External';
  await assert.rejects(workspace.deploy({revision:edited.revision,authorityConfirmed:true}),/differ/);
  const db=new DatabaseSync(source);db.exec("UPDATE json_store SET sort_id=5 WHERE id=1");db.close();
  await assert.rejects(workspace.deploy({revision:edited.revision,authorityConfirmed:true}),/Source project changed/);
  assert.equal(hardware.writes.length,0);
});

test('uncertain writes roll back preserved state and retain edits; failed rollback requires explicit recovery',async t=>{
  const {workspace,hardware}=await fixture(t);
  let view=await confirm(workspace);
  view=await workspace.edit('rename',{revision:view.revision,id:1,name:'Edited'});
  hardware.failWrites=1;
  const failed=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
  assert.equal(failed.phase,'ready');assert.equal(failed.dirty,true);
  assert.equal(failed.lastFailure.deployment.stage,'profile-write');assert.equal(JSON.stringify(failed.lastFailure).includes('Lost acknowledgement'),false);
  assert.equal(hardware.profiles[0].name,'Original');assert.match(failed.lastResult,/Previous profiles restored/);
  hardware.failWrites=2;
  const broken=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
  assert.equal(broken.phase,'recovery-required');
  assert.equal(broken.lastFailure.recovery.stage,'profile-write');
  await assert.rejects(workspace.edit('rename',{revision:view.revision,id:1,name:'Other'}),/Restore/);
  hardware.failWrites=0;
  const recovered=await workspace.restore({revision:broken.revision,authorityConfirmed:true});
  assert.equal(recovered.phase,'ready');assert.equal(hardware.profiles[0].name,'Original');
  assert.equal(recovered.lastFailure,null);
});

test('a failed homescreen refresh rolls back and reloads the previous profile',async t=>{
  const {workspace,hardware}=await fixture(t);
  let view=await confirm(workspace);
  view=await workspace.edit('remove-widget',{revision:view.revision,profileId:1,id:3});
  hardware.failRefresh=1;
  view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
  assert.equal(view.phase,'ready');assert.equal(view.dirty,true);
  assert.match(view.lastResult,/Previous profiles restored/);
  assert.equal(view.lastFailure.deployment.stage,'asset-refresh');
  assert.equal(hardware.visible[0].widget[0].id,'clock');
  assert.deepEqual(hardware.writes.map(w=>w.act),[1108,'refresh',1108,'refresh',1103]);
});

test('interrupted deployment survives restart as recovery-required and corrupt backups block writes',async t=>{
  const {workspace,hardware,options}=await fixture(t);
  await confirm(workspace);
  const statePath=join(options.directory,'state.json');
  const state=JSON.parse(await readFile(statePath,'utf8'));state.phase='applying';
  await writeFile(statePath,JSON.stringify(state));
  const resumed=createNativeWorkspace(options);
  const view=await resumed.review();assert.equal(view.phase,'recovery-required');
  await writeFile(join(options.directory,'baseline','baseline.umpf'),'corrupt');
  await assert.rejects(resumed.restore({revision:view.revision,authorityConfirmed:true}),/checksum/);
  assert.equal(hardware.writes.length,0);
});

test('native authoring is local, bounded to five slots, and deploys recovered timer parameters',async t=>{
 const {workspace,hardware}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('add-native',{revision:view.revision,profileId:1,type:'TIMER',params:{time:'0:5:0'}});
 const timer=view.project.profiles[0].widgets.find(w=>w.nativeType==='TIMER');assert.deepEqual(timer.params,{time:'0:5:0'});
 view=await workspace.edit('configure-native',{revision:view.revision,id:timer.id,params:{time:'0:2:30'}});
 view=await workspace.edit('add-native',{revision:view.revision,profileId:1,type:'TIME'});
 assert.equal(view.layout[0].usedSlots,5);assert.equal(hardware.writes.length,0);
 await assert.rejects(workspace.edit('add-app',{revision:view.revision,profileId:1,application:'com.ultrabar.calculator'}),/five widget slots/);
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.dirty,false);
 assert.deepEqual(hardware.profiles[0].widget.find(w=>w.type==='TIMER').param,{time:'0:2:30'});
});

test('automation verification blocks profile deployment and configuration checkpoints',async t=>{
 const {workspace,hardware}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('create',{revision:view.revision,name:'Second'});const second=view.project.profiles.find(p=>p.name==='Second').id;
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});hardware.writes=[];
 let auto=await workspace.automation();auto=await workspace.automation('confirm-baseline',{revision:auto.revision,confirm:true,completeBaselineConfirmed:true});
 auto=await workspace.automation('add',{revision:auto.revision,name:'Transition',fromProfileId:1,toProfileId:second,actions:[{type:'DELAY',seconds:1}]});
 // Fixture rejects automation ACK, so both uncertain send and rollback need recovery.
 auto=await workspace.automation('deploy',{revision:auto.revision,confirm:true,authorityConfirmed:true});assert.equal(auto.phase,'recovery-required');
 view=await workspace.review();assert.equal(view.automation.phase,'recovery-required');
 await assert.rejects(workspace.checkpoint(),/automation recovery/);
 await assert.rejects(workspace.deploy({revision:view.revision,authorityConfirmed:true}),/automation recovery/);
 assert.equal(hardware.writes.some(w=>w.act===1108),false);
});

async function senseFixture(t){
 const f=await fixture(t),db=new DatabaseSync(f.source);
 db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(4,'module',null,JSON.stringify({name:'Sense Cube',sn:'fixture-sense',productId:268435460}),'{}',0);db.close();
 let view=await confirm(f.workspace);view=await f.workspace.edit('create',{revision:view.revision,name:'Tap target'});
 const target=view.project.profiles.find(p=>p.name==='Tap target').id;
 view=await f.workspace.edit('sense-profile',{revision:view.revision,moduleId:4,profileId:1,targetProfileId:target,event:'mode1',operation:'create'});
 return {...f,view,target};
}

test('disabling Sense Cube taps clears retained firmware scenes before canonical deployment',async t=>{
 const f=await senseFixture(t);let view=await f.workspace.deploy({revision:f.view.revision,authorityConfirmed:true});
 assert.equal(view.modules.modules[0].profiles.find(p=>p.profileId===1).bindings[0].state,'enabled');
 view=await f.workspace.edit('sense-profile',{revision:view.revision,moduleId:4,profileId:1,event:'mode1',operation:'disable'});f.hardware.writes=[];
 view=await f.workspace.deploy({revision:view.revision,authorityConfirmed:true});
 assert.deepEqual(f.hardware.writes.map(w=>w.act),[1108,1108,'refresh',1103]);
 const clear=f.hardware.writes[0].data.find(p=>p.id==='profile_1').module.find(m=>m.productId===268435460);
 assert.deepEqual(clear.config,[{mode:0,actions:[],name:'',icon:'',show:false}]);
 assert.equal(f.hardware.writes[1].data.find(p=>p.id==='profile_1').module.length,0);
 assert.equal(view.dirty,false);assert.equal(view.moduleReloadRequired,true);
});

test('Sense Cube cleanup failures retain the attempted snapshot for recovery after restart',async t=>{
 const f=await senseFixture(t);f.hardware.failWrites=2;
 let view=await f.workspace.deploy({revision:f.view.revision,authorityConfirmed:true});
 assert.equal(view.phase,'recovery-required');assert.equal(view.lastFailure.recovery.stage,'module-cleanup');
 const resumed=createNativeWorkspace(f.options);view=await resumed.review();f.hardware.writes=[];
 view=await resumed.restore({revision:view.revision,authorityConfirmed:true});
 assert.equal(view.phase,'ready');assert.equal(view.dirty,true);
 assert.deepEqual(f.hardware.writes.map(w=>w.act),[1108,1108,'refresh',1103]);
 const cleared=f.hardware.writes[0].data.find(p=>p.id==='profile_1').module.find(m=>m.productId===268435460);
 assert.deepEqual(cleared.config[0].actions,[]);
 assert.equal(f.hardware.profiles.find(p=>p.id==='profile_1').module.length,0);
 assert.equal(view.lastFailure,null);
});

test('live profile selection requires a clean applied configuration and does not change its default',async t=>{
 const {workspace,hardware}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('create',{revision:view.revision,name:'Other'});const target=view.project.profiles.find(p=>p.name==='Other').id;
 await assert.rejects(workspace.selectProfile({revision:view.revision,id:target,confirm:true}),/pending changes/);
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});hardware.writes=[];
 await assert.rejects(workspace.selectProfile({revision:view.revision,id:target,confirm:false}),/pending changes/);
 await assert.rejects(workspace.selectProfile({revision:'stale',id:target,confirm:true}),/Project changed/);
 await assert.rejects(workspace.selectProfile({revision:view.revision,id:999,confirm:true}),/Unknown applied/);
 const after=await workspace.selectProfile({revision:view.revision,id:target,confirm:true});
 assert.deepEqual(hardware.writes,[{act:1103,data:`profile_${target}`}]);assert.equal(after.project.profiles.find(p=>p.preferred).id,1);assert.equal(after.dirty,false);
 hardware.profiles[0].name='External';await assert.rejects(workspace.selectProfile({revision:view.revision,id:target,confirm:true}),/differ/);
});

test('integration choices come from fresh paired-device metadata and disappear safely across restart or provider changes',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);
 const sensor={id:'ha.sensor.room_temperature',name:'Room temperature',last:true,type:'TEMPERATURE_SENSOR',icon:'http://192.0.2.1:8080/widget/icon?id=ha.sensor.room_temperature&type=TEMPERATURE_SENSOR&scheme=20'};
 hardware.integrationCatalog={'sys.widget.iot':[{id:'sys.widget.iot.temp',last:false}], 'sys.widget.iot.temp':[sensor]};
 hardware.integrationStates=[{id:sensor.id,deviceType:sensor.type,online:false,attr:{temperature:{value:0},secret:'private'}}];
 await assert.rejects(workspace.edit('add-integration-widget',{revision:view.revision,profileId:1,entityId:sensor.id}),/Refresh/);
 view=await workspace.refreshIntegrations({revision:view.revision});assert.equal(view.integrationCatalog.entities.length,1);assert.equal(view.integrationCatalog.entities[0].iconUrl,undefined);assert.equal(hardware.writes.length,0);
 assert.equal(view.integrationCatalog.entities[0].online,false);assert.equal(view.integrationCatalog.entities[0].reading,null);assert.equal(JSON.stringify(view.integrationCatalog).includes('private'),false);
 hardware.failIntegrationStatus=true;view=await workspace.refreshIntegrations({revision:view.revision});assert.equal(view.integrationCatalog.available,true);assert.equal(view.integrationCatalog.entities[0].online,null);
 view=await workspace.edit('add-integration-widget',{revision:view.revision,profileId:1,entityId:sensor.id});assert.equal(view.integrationWidgets.length,1);
 hardware.integrationCatalog['sys.widget.iot.temp']=[];
 await assert.rejects(workspace.deploy({revision:view.revision,authorityConfirmed:true}),/integration widget is unavailable/);assert.equal(hardware.writes.length,0);
 hardware.integrationCatalog['sys.widget.iot.temp']=[sensor];view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.dirty,false);
 const dto=hardware.profiles[0].widget.find(w=>w.type==='TEMPERATURE_SENSOR');assert.deepEqual(dto,{id:sensor.id,type:'TEMPERATURE_SENSOR'});
 const restarted=createNativeWorkspace(options);assert.equal((await restarted.review()).integrationCatalog.available,false);
 hardware.integrationCatalog['sys.widget.iot.temp']=[{...sensor,icon:'http://untrusted.example/widget/icon'}];
 await assert.rejects(workspace.refreshIntegrations({revision:view.revision}),/icon/);assert.equal((await workspace.review()).integrationCatalog.available,false);
});

test('scene app actions refresh choices explicitly, expire and recheck availability before writes',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);
 const app={value:'com.ultrabar.calculator',label:'Calculator',private:'hidden'},action={id:'activity',type:'ACTIVITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[app]}]};
 const input={profileId:1,name:'Calculator action',actions:[{type:'ACTIVITY',package:app.value}]};
 await assert.rejects(workspace.edit('add-scene-card',{...input,revision:view.revision}),/eligible app actions/);
 hardware.sceneActions=[action];view=await workspace.refreshSceneActions({revision:view.revision});assert.equal(view.sceneCards.appsLoaded,true);assert.equal(JSON.stringify(view.sceneCards).includes('hidden'),false);assert.equal(hardware.writes.length,0);
 view=await workspace.edit('add-scene-card',{...input,revision:view.revision});assert.equal(view.sceneCards.widgets[0].editable,true);
 const clock=Date.now;t.mock.method(Date,'now',()=>clock()+300001);assert.equal((await workspace.review()).sceneCards.appsLoaded,false);t.mock.restoreAll();
 hardware.sceneActions=[{...action,components:[{...action.components[0],options:[]}]}];
 await assert.rejects(workspace.deploy({revision:view.revision,authorityConfirmed:true}),/no longer available/);assert.equal(hardware.writes.length,0);
 hardware.sceneActions=[action];view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.dirty,false);
 assert.equal(hardware.profiles[0].widget.find(w=>w.type==='SCENE').param.actions[0].type,'ACTIVITY');
 const restarted=createNativeWorkspace(options);assert.equal((await restarted.review()).sceneCards.appsLoaded,false);assert.equal((await restarted.review()).sceneCards.widgets[0].editable,false);
});

test('profile visibility stays local until deployment and rollback restores its previous value',async t=>{
 const {workspace,hardware}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('profile-presentation',{revision:view.revision,id:1,showName:true});
 assert.equal(view.project.profiles[0].showName,true);assert.equal(view.appliedProject.profiles[0].showName,false);assert.equal(hardware.writes.length,0);
 hardware.failWrites=1;view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.dirty,true);assert.equal(hardware.profiles[0].showName,false);
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.dirty,false);assert.equal(hardware.visible[0].showName,true);
});

test('module sequences require fresh app eligibility and online modules, and preserve recovery notices',async t=>{
 const {workspace,hardware,source}=await fixture(t);const db=new DatabaseSync(source);db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(4,'module',null,JSON.stringify({name:'Dot',sn:'fixture-dot',productId:268435457}),JSON.stringify({profiles:{}}),0);db.close();
 hardware.sceneActions=[{id:'activity',type:'ACTIVITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[{value:'com.ultrabar.calculator',label:'Calculator'}]}]}];
 let view=await confirm(workspace);view=await workspace.refreshSceneActions({revision:view.revision});
 view=await workspace.edit('module-actions',{revision:view.revision,moduleId:4,profileId:1,button:'button2',event:'doubleClick',actions:[{type:'DELAY',seconds:1},{type:'ACTIVITY',package:'com.ultrabar.calculator'}]});
 assert.equal(hardware.writes.length,0);assert.equal(view.moduleActions.find(b=>b.button==='button2'&&b.event==='doubleClick').actions.length,2);
 hardware.moduleOnline=false;await assert.rejects(workspace.deploy({revision:view.revision,authorityConfirmed:true}),/offline/);assert.equal(hardware.writes.length,0);
 hardware.moduleOnline=true;const choices=hardware.sceneActions;hardware.sceneActions=[];await assert.rejects(workspace.deploy({revision:view.revision,authorityConfirmed:true}),/metadata unavailable/);assert.equal(hardware.writes.length,0);
 hardware.sceneActions=choices;view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.moduleReloadRequired,true);assert.equal(view.dirty,false);assert.deepEqual(hardware.profiles[0].module[0].config[0].doubleClick.actions.map(a=>a.type),['DELAY','ACTIVITY']);
 view=await workspace.edit('module-actions',{revision:view.revision,moduleId:4,profileId:1,button:'button2',event:'doubleClick',operation:'disable'});assert.equal(view.moduleActions.find(b=>b.button==='button2'&&b.event==='doubleClick').enabled,false);assert.equal(view.appliedModuleActions.find(b=>b.button==='button2'&&b.event==='doubleClick').enabled,true);
});

test('Dot scene cleanup runs before canonical removal and after interrupted deployment recovery',async t=>{
 const f=await fixture(t);const db=new DatabaseSync(f.source);db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(4,'module',null,JSON.stringify({name:'Dot',sn:'fixture-dot',productId:268435457}),'{}',0);db.close();
 let view=await confirm(f.workspace);view=await f.workspace.edit('module-actions',{revision:view.revision,moduleId:4,profileId:1,button:'button2',event:'doubleClick',actions:[{type:'DELAY',seconds:1},{type:'CHANGE_PROFILE',profileId:1}]});
 f.hardware.failWrites=2;view=await f.workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'recovery-required');assert.equal(view.lastFailure.recovery.stage,'module-cleanup');
 const resumed=createNativeWorkspace(f.options);view=await resumed.review();f.hardware.writes=[];view=await resumed.restore({revision:view.revision,authorityConfirmed:true});
 assert.equal(view.phase,'ready');assert.equal(view.dirty,true);assert.deepEqual(f.hardware.writes.map(w=>w.act),[1108,1108,'refresh',1103]);assert.deepEqual(f.hardware.writes[0].data[0].module[0].config,[{keyCode:1}]);assert.equal(f.hardware.profiles[0].module.length,0);
 view=await resumed.deploy({revision:view.revision,authorityConfirmed:true});view=await resumed.edit('module-actions',{revision:view.revision,moduleId:4,profileId:1,button:'button2',event:'doubleClick',operation:'disable'});f.hardware.writes=[];
 view=await resumed.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'ready');assert.deepEqual(f.hardware.writes.map(w=>w.act),[1108,1108,'refresh',1103]);assert.deepEqual(f.hardware.writes[0].data[0].module[0].config,[{keyCode:1}]);assert.equal(f.hardware.profiles[0].module.length,0);
});

test('Mac scene and module actions enter runtime permissions only after deployment and leave after applied removal',async t=>{
 const f=await fixture(t),db=new DatabaseSync(f.source);db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(4,'module',null,JSON.stringify({name:'Dot',sn:'fixture-dot',productId:268435457}),'{}',0);db.close();let view=await confirm(f.workspace);
 const payload={action:'execCmd',params:{cmd:'printf scene'}},modulePayload={action:'execCmd',params:{cmd:'printf module'}};
 view=await f.workspace.edit('add-scene-card',{revision:view.revision,profileId:1,name:'Mac action',actions:[{type:'PC_CONTROL',payload}]});view=await f.workspace.edit('module-actions',{revision:view.revision,moduleId:4,profileId:1,button:'button2',event:'doubleClick',actions:[{type:'PC_CONTROL',payload:modulePayload}]});assert.deepEqual(await f.workspace.allowedPluginActions(),[]);
 view=await f.workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.deepEqual(await f.workspace.allowedPluginActions(),[payload,modulePayload]);assert.deepEqual(await createNativeWorkspace(f.options).allowedPluginActions(),[payload,modulePayload]);
 view=await f.workspace.edit('module-actions',{revision:view.revision,moduleId:4,profileId:1,button:'button2',event:'doubleClick',operation:'disable'});assert.deepEqual(await f.workspace.allowedPluginActions(),[payload,modulePayload]);view=await f.workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.deepEqual(await f.workspace.allowedPluginActions(),[payload]);
});

test('nested scene and module capabilities revalidate before writes and restore without a live provider',async t=>{
 const f=await fixture(t),db=new DatabaseSync(f.source);db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(4,'module',null,JSON.stringify({name:'Dot',sn:'fixture-dot',productId:268435457}),'{}',0);db.close();let view=await confirm(f.workspace);
 const activity={id:'activity',type:'ACTIVITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[]}]},capability={id:'capability',type:'APP_CAPABILITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[{value:'com.example.player',label:'Player'}]}]};
 f.hardware.sceneActions=[activity,capability];f.hardware.capabilityActions=[{actionId:'play',name:'Play',features:1}];f.hardware.capabilityParameters=[{id:'volume',name:'Volume',type:'number',required:true}];view=await f.workspace.refreshSceneActions({revision:view.revision});const action={type:'APP_CAPABILITY',packageName:'com.example.player',actionId:'play',params:{volume:1}};
 view=await f.workspace.edit('add-scene-card',{revision:view.revision,profileId:1,name:'Play',actions:[action]});view=await f.workspace.edit('module-actions',{revision:view.revision,moduleId:4,profileId:1,button:'button2',event:'doubleClick',actions:[action]});assert.equal(f.hardware.writes.length,0);
 f.hardware.sceneActions=[activity];await assert.rejects(()=>f.workspace.deploy({revision:view.revision,authorityConfirmed:true}),/capability is no longer available/);assert.equal(f.hardware.writes.length,0);
 f.hardware.sceneActions=[activity,capability];view=await f.workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.dirty,false);assert.equal(f.hardware.profiles[0].widget.find(w=>w.type==='SCENE').param.actions[0].type,'APP_CAPABILITY');
 view=await f.workspace.edit('rename',{revision:view.revision,id:1,name:'Renamed'});f.hardware.failWrites=2;view=await f.workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'recovery-required');f.hardware.sceneActions=[activity];view=await f.workspace.restore({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'ready');assert.equal(f.hardware.profiles[0].name,'Original');assert.equal((await createNativeWorkspace(f.options).review()).sceneCards.widgets[0].editable,false);
});

test('Weather project edits are revision guarded, exportable and never deployed with profiles',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);const revision=view.revision;
 view=await workspace.edit('configure-weather',{revision,apiKey:'weather-fixture-key',isUnitFahrenheit:false,confirmLocal:true});assert.equal(view.weather.configured,true);assert.equal(view.weather.localOnly,true);assert.equal(view.weather.applyAvailable,false);assert.equal(view.dirty,false);assert.equal(JSON.stringify(view).includes('weather-fixture-key'),false);assert.equal(hardware.writes.length,0);assert.equal(hardware.sessions,0);
 await assert.rejects(()=>workspace.edit('configure-weather',{revision,isUnitFahrenheit:true,confirmLocal:true}),/Project changed/);
 const exported=join(options.directory,'weather-export.umpf');await writeFile(exported,await workspace.export());const db=new DatabaseSync(exported,{readOnly:true});const data=JSON.parse(db.prepare("SELECT data FROM json_store WHERE type='integration'").get().data);db.close();assert.equal(data.apiKey,'weather-fixture-key');assert.equal(data.deployData.config.metric,true);
 view=await workspace.edit('rename',{revision:view.revision,id:1,name:'New profile name'});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'ready');assert.equal(view.weather.configured,true);assert.equal(hardware.writes.some(w=>w.act===1010),false);assert.equal((await createNativeWorkspace(options).review()).weather.configured,true);
});

test('owned image deployment scopes only transport paths and cleans retired namespaces after verified replacement',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('add-host-widget',{revision:view.revision,profileId:1,name:'Example',payload:{action:'openBrowser',params:{url:'https://example.com/'}}});
 const id=view.hostWidgets.widgets[0].id;view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
 assert.equal(view.phase,'ready');assert.equal(view.dirty,false);assert.equal(view.assetCleanup.pending,0);
 const first=hardware.assets.find(item=>item.operation==='upload');assert.ok(first);
 assert.match(hardware.visible[0].widget[1].icon,new RegExp('^file://'+first.manifest.namespace+'/image/'));
 const db=new DatabaseSync(options.workingCopy,{readOnly:true});const local=JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=?').get(id).data);db.close();
 assert.match(local.deploymentData.icon,/^file:\/\/image\//);assert.ok(!JSON.stringify(local).includes(first.manifest.namespace));
 view=await workspace.edit('configure-host-widget',{revision:view.revision,id,name:'Changed'});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
 const uploads=hardware.assets.filter(item=>item.operation==='upload');assert.equal(uploads.length,2);assert.notEqual(uploads[0].manifest.namespace,uploads[1].manifest.namespace);
 assert.deepEqual(hardware.assets.filter(item=>item.operation==='cleanup').map(item=>item.manifest.namespace),[first.manifest.namespace]);
 const restarted=createNativeWorkspace(options);view=await restarted.review();assert.equal(view.dirty,false);
 view=await restarted.edit('remove-widget',{revision:view.revision,id,profileId:1});view=await restarted.deploy({revision:view.revision,authorityConfirmed:true});
 assert.equal(hardware.visible[0].widget.length,1);assert.equal(hardware.assets.filter(item=>item.operation==='cleanup').length,2);assert.equal(view.assetCleanup.pending,0);
 const state=JSON.parse(await readFile(join(options.directory,'state.json')));assert.equal(state.assetApplied,null);
});

test('owned asset rollback restores the exact applied namespace before cleaning a failed candidate',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('add-host-widget',{revision:view.revision,profileId:1,name:'First',payload:{action:'openBrowser',params:{url:'https://example.com/'}}});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
 const first=hardware.assets[0],icon=hardware.visible[0].widget[1].icon,id=view.hostWidgets.widgets[0].id;
 view=await workspace.edit('configure-host-widget',{revision:view.revision,id,name:'Second'});hardware.failWrites=1;
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'ready');assert.equal(view.dirty,true);assert.equal(hardware.visible[0].widget[1].icon,icon);
 assert.equal(hardware.assets.at(-2).operation,'restore');assert.deepEqual(hardware.assets.at(-2).archive,first.archive);assert.equal(hardware.assets.at(-2).manifest.namespace,first.manifest.namespace);
 assert.equal(hardware.assets.at(-1).operation,'cleanup');assert.notEqual(hardware.assets.at(-1).manifest.namespace,first.manifest.namespace);
 const state=JSON.parse(await readFile(join(options.directory,'state.json')));assert.equal('ultra-craft/'+state.assetApplied,first.manifest.namespace);assert.equal(state.assetCandidate,null);
});

test('uncertain asset upload keeps its journal and restores baseline without guessing a cleanup receipt',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('add-host-widget',{revision:view.revision,profileId:1,name:'Uncertain',payload:{action:'openBrowser',params:{url:'https://example.com/'}}});hardware.failAssetUpload=true;
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'ready');assert.equal(view.dirty,true);assert.equal(view.lastFailure.deployment.stage,'asset-upload');assert.equal(view.assetCleanup.pending,1);
 assert.equal(hardware.visible[0].widget.length,1);assert.equal(hardware.assets.length,1);
 const uuid=hardware.assets[0].manifest.namespace.split('/')[1],journal=JSON.parse(await readFile(join(options.directory,'owned-assets',uuid,'status.json')));assert.equal(journal.phase,'uploading');assert.equal(journal.receipt,undefined);
});

test('uncertain owned cleanup never repeats automatically and cannot affect the applied namespace',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('add-host-widget',{revision:view.revision,profileId:1,name:'Temporary',payload:{action:'openBrowser',params:{url:'https://example.com/'}}});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
 const first=hardware.assets[0],id=view.hostWidgets.widgets[0].id;view=await workspace.edit('remove-widget',{revision:view.revision,id,profileId:1});hardware.failAssetCleanup=true;
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'ready');assert.equal(view.dirty,false);assert.equal(view.assetCleanup.pending,1);
 const restarted=createNativeWorkspace(options);view=await restarted.review();view=await restarted.deploy({revision:view.revision,authorityConfirmed:true});
 assert.equal(view.assetCleanup.pending,1);assert.equal(hardware.assets.filter(item=>item.operation==='cleanup').length,1);
 const uuid=first.manifest.namespace.split('/')[1];assert.equal(JSON.parse(await readFile(join(options.directory,'owned-assets',uuid,'status.json'))).phase,'cleaning');
});

test('owned cleanup keeps assets referenced by opaque working records and every retained recovery checkpoint',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('add-host-widget',{revision:view.revision,profileId:1,name:'Keep asset',payload:{action:'openBrowser',params:{url:'https://example.com/'}}});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
 const first=hardware.assets[0],id=view.hostWidgets.widgets[0].id,db=new DatabaseSync(options.workingCopy);
 const row=JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=3').get().data);row.opaqueReference={asset:`file://${first.manifest.namespace}/image/unknown.png`};db.prepare('UPDATE json_store SET data=? WHERE id=3').run(JSON.stringify(row));db.close();
 await workspace.checkpoint();view=await workspace.review();view=await workspace.edit('remove-widget',{revision:view.revision,id,profileId:1});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
 assert.equal(view.assetCleanup.pending,1);assert.equal(hardware.assets.filter(item=>item.operation==='cleanup').length,0);
 const db2=new DatabaseSync(options.workingCopy);delete row.opaqueReference;db2.prepare('UPDATE json_store SET data=? WHERE id=3').run(JSON.stringify(row));db2.close();
 view=await workspace.review();view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.assetCleanup.pending,1);assert.equal(hardware.assets.filter(item=>item.operation==='cleanup').length,0);
});

test('interrupted owned deployment restores the previous namespace after restart and retires only the candidate',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('add-host-widget',{revision:view.revision,profileId:1,name:'First',payload:{action:'openBrowser',params:{url:'https://example.com/'}}});view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});
 const icon=hardware.visible[0].widget[1].icon,id=view.hostWidgets.widgets[0].id;view=await workspace.edit('configure-host-widget',{revision:view.revision,id,name:'Candidate'});
 hardware.failWrites=2;view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'recovery-required');assert.equal(hardware.assets.filter(item=>item.operation==='cleanup').length,0);
 const restarted=createNativeWorkspace(options);view=await restarted.review();view=await restarted.restore({revision:view.revision,authorityConfirmed:true});
 assert.equal(view.phase,'ready');assert.equal(view.dirty,true);assert.equal(hardware.visible[0].widget[1].icon,icon);assert.equal(hardware.assets.at(-1).operation,'cleanup');assert.notEqual('file://'+hardware.assets.at(-1).manifest.namespace,icon.split('/image/')[0]);
});

 test('combined Beszel refresh preserves complete profiles, keeps bounded images and journals uncertain writes',async t=>{
 const {workspace,hardware,options}=await fixture(t);let view=await confirm(workspace);
 view=await workspace.edit('add-beszel-widget',{revision:view.revision,profileId:1,systemId:'host1',sensor:'cpu',name:'Host'});
 view=await workspace.deploy({revision:view.revision,authorityConfirmed:true});assert.equal(view.phase,'ready');
 const lease=await workspace.appliedBeszelTiles(),before=structuredClone(hardware.visible),frames=lease.widgets.map(w=>({...w,sample:{status:'live',systemId:'host1',sensor:'cpu',observedAt:Date.now(),staleAfterMs:60000,cpu:12,ram:23,disk:34,temperature:45}}));
 const icons=[];hardware.writes=[];
 for(let n=0;n<3;n++){await workspace.publishBeszelTiles({lease:lease.applied,frames});icons.push(hardware.visible[0].widget[1].icon);assert.deepEqual(hardware.visible[0].widget[0],before[0].widget[0]);assert.deepEqual(hardware.visible[0].module,before[0].module);}
 assert.equal(new Set(icons).size,3);assert.deepEqual(hardware.assets.filter(a=>a.operation==='frames').map(a=>a.manifest.assets.length),[1,2,2]);assert.ok(!hardware.writes.some(w=>w.act===1103));assert.equal((await workspace.review()).dirty,false);
 const restarted=createNativeWorkspace(options);await restarted.publishBeszelTiles({lease:lease.applied,frames});assert.equal(hardware.assets.at(-1).manifest.assets.length,2);
 await assert.rejects(restarted.publishBeszelTiles({lease:'old',frames}),/configuration/);
 hardware.failWrites=1;await assert.rejects(restarted.publishBeszelTiles({lease:lease.applied,frames}),/Lost acknowledgement/);assert.equal((await restarted.review()).phase,'recovery-required');
 const calls=hardware.writes.length;await assert.rejects(restarted.publishBeszelTiles({lease:lease.applied,frames}),/configuration/);assert.equal(hardware.writes.length,calls);
 });
