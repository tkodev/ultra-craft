import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,copyFile,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createAutomationWorkspace} from './automation-workspace.mjs';
import {editNativeAutomation,previewNativeAutomation} from './native-automation.mjs';
const rule={name:'Rule',fromProfileId:1,toProfileId:2,actions:[{type:'DELAY',seconds:1}]};
async function fixture(t,{empty=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'ultra-auto-workspace-'));t.after(()=>rm(dir,{recursive:true,force:true}));const baseline=join(dir,'original.umpf'),workingCopy=join(dir,'working.umpf'),directory=join(dir,'recovery');
 const db=new DatabaseSync(baseline);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');put.run(1,'profile',null,'{"name":"Home"}','{}',0);put.run(2,'profile',null,'{"name":"Work"}','{}',1);put.run(3,'host',null,'{"sn":"test-corebar"}','{}',0);db.close();if(!empty)editNativeAutomation(baseline,'add',rule);await copyFile(baseline,workingCopy);
 const calls=[];let failures=0;const device={withSession:async(fn,options)=>{assert.equal(options.serialNo,'test-corebar');return fn({request:async(action,data)=>{assert.equal(action,30500);calls.push(structuredClone(data));if(failures-->0)throw Error('Transport lost after write');return {code:200,data:'ok'};}});}};
 const options={baseline,workingCopy,directory,device,serialNo:'test-corebar'};let workspace=createAutomationWorkspace(options);
 return {options,workspace,calls,fail:n=>failures=n,restart:()=>createAutomationWorkspace(options)};
}
async function authorize(workspace){const view=await workspace.review();return workspace.confirmBaseline({revision:view.revision,confirm:true,completeBaselineConfirmed:true});}
const deployment=view=>({revision:view.revision,confirm:true,authorityConfirmed:true});

test('only references to unsaved profiles block rule deployment preflight',async t=>{
 const f=await fixture(t),w=f.workspace;
 const db=new DatabaseSync(f.options.workingCopy);
 db.prepare("INSERT INTO json_store VALUES(8,'profile',null,'{\"name\":\"Draft\"}','{}',2)").run();
 db.close();
 let view=await w.review();
 view=await w.edit('rename',{id:view.rules[0].id,revision:view.revision,name:'Unrelated profile_8 label'});
 await w.assertSavedReferences(f.options.baseline);
 view=await w.edit('add',{...rule,name:'Unsaved trigger target',toProfileId:8,revision:view.revision});
 await assert.rejects(w.assertSavedReferences(f.options.baseline),/Save referenced profiles and modules to CoreBAR/);
 view=await w.edit('remove',{id:view.rules.find(item=>item.name==='Unsaved trigger target').id,revision:view.revision});
 await w.edit('add',{...rule,name:'Unsaved switch target',actions:[{type:'CHANGE_PROFILE',profileId:8}],revision:view.revision});
 await assert.rejects(w.assertSavedReferences(f.options.baseline),/Save referenced profiles and modules to CoreBAR/);
 assert.deepEqual(f.calls,[]);
});

test('unsaved module references block preflight while opaque integration IDs remain eligible',async t=>{
 const f=await fixture(t);
 const db=new DatabaseSync(f.options.workingCopy);
 db.prepare("INSERT INTO json_store VALUES(8,'module',null,?, '{}', 0)").run(JSON.stringify({name:'Sense Cube',productId:268435460,sn:'sense-fixture-serial'}));
 db.close();
 const devices=[{id:'8',name:'Switch',category:'SWITCH',property:'switch',options:[{value:'off'},{value:'on'}]}];
 editNativeAutomation(f.options.workingCopy,'add',{name:'Integration switch',trigger:{type:'INTEGRATION_STATE',deviceId:'8',from:'off',to:'on'},actions:rule.actions},{devices});
 await f.workspace.assertSavedReferences(f.options.baseline);
 editNativeAutomation(f.options.workingCopy,'add',{name:'Unsaved Sense trigger',trigger:{type:'DEVICE_STATE',moduleId:8,property:'state',from:'UNOCCUPIED',to:'OCCUPIED'},actions:rule.actions});
 await assert.rejects(f.workspace.assertSavedReferences(f.options.baseline),/Save referenced profiles and modules to CoreBAR/);
 assert.deepEqual(f.calls,[]);
});

test('profile conflict checks use applied device rules and the selected module membership',async t=>{
 const f=await fixture(t),w=f.workspace;
 const db=new DatabaseSync(f.options.workingCopy);
 db.prepare("INSERT INTO json_store VALUES(8,'module',null,?, '{}', 0)").run(JSON.stringify({name:'Sense Cube',productId:268435460,sn:'sense-fixture-serial'}));
 db.close();
 let view=await authorize(w);
 view=await w.edit('add',{revision:view.revision,name:'Presence',enabled:true,
  trigger:{type:'DEVICE_STATE',moduleId:8,property:'state',from:'UNOCCUPIED',to:'OCCUPIED'},actions:[{type:'DELAY',seconds:1}]});
 const id=view.rules.find(item=>item.name==='Presence').id;
 view=await w.deploy(deployment(view));
 const project=new DatabaseSync(f.options.workingCopy);
 project.prepare("UPDATE json_store SET data=? WHERE id=2 AND type='profile'").run('{"ultraCraftExcludedModuleIds":[8]}');
 project.close();
 const profile=profileId=>w.profileConflicts({path:f.options.workingCopy,profileId});
 assert.deepEqual(await profile(1),[]);
 assert.deepEqual(await profile(2),[{ruleId:id,name:'Presence',reason:'Uses Sense Cube that is removed from this profile.'}]);
 view=await w.verify({revision:(await w.review()).revision,confirm:true});
 view=await w.edit('remove',{id,revision:view.revision});
 assert.deepEqual(await profile(2),[{ruleId:id,name:'Presence',reason:'Uses Sense Cube that is removed from this profile.'}]);
 assert.equal(f.calls.length,1);
 view=await w.deploy(deployment(await w.review()));
 await w.verify({revision:view.revision,confirm:true});
 assert.deepEqual(await profile(2),[]);
});

test('profile conflict checks require a complete baseline when a dependency is removed',async t=>{
 const f=await fixture(t),w=f.workspace;
 const db=new DatabaseSync(f.options.workingCopy);
 db.prepare("DELETE FROM json_store WHERE id=2 AND type='profile'").run();
 db.close();
 const input={path:f.options.workingCopy,profileId:1};
 await assert.rejects(w.profileConflicts(input),/Open Automations and confirm the complete/);
 assert.deepEqual(await w.profileConflicts({...input,retainsOtherProfiles:true}),[]);
 assert.deepEqual(await w.profileConflicts({...input,authorityConfirmed:true}),[
  {ruleId:4,name:'Rule',reason:'References the removed profile Work.'},
 ]);
 assert.deepEqual(f.calls,[]);
});

for(const [category,property,from,to] of [['SWITCH','switch','off','on'],['AUDIO_PLAYER','playState','false','true']])test(`${category} dependencies expire, recheck before deployment, guard app removal, and preserve recovery`,async t=>{
 const f=await fixture(t,{empty:true}),calls=[];let clock=0,available=true,validValues=true;
 const choices=values=>values.map(value=>({value,label:value,last:true}));
 const options={...f.options,now:()=>clock,device:{withSession:async(fn,identity)=>{assert.equal(identity.serialNo,'test-corebar');return fn({request:async(action,data)=>{calls.push({action,data});return {code:200,data:action===30701?choices(available&&data===category?['switch-a']:[]):action===30702?choices([property]):action===30703?choices(validValues?[from,to]:['new']):'ok'};}});}}};
 const workspace=createAutomationWorkspace(options);let view=await authorize(workspace);assert.equal(await workspace.appRemovalAllowed('com.example.provider'),true);view=await workspace.refreshDevices({revision:view.revision});assert.equal(view.triggerCatalog.devicesLoaded,true);assert.deepEqual(calls.map(c=>c.action),[30701,30701,30702,30703]);
 const input={name:'Switch rule',trigger:{type:'INTEGRATION_STATE',deviceId:'switch-a',from,to},actions:[{type:'DELAY',seconds:1}],enabled:true};view=await workspace.edit('add',{...input,revision:view.revision});assert.equal(await workspace.appRemovalAllowed('com.example.provider'),false);clock=300001;view=await workspace.review();assert.equal(view.triggerCatalog.devicesLoaded,false);assert.equal(view.rules[0].configurable,false);assert.deepEqual((await createAutomationWorkspace(options).review()).triggerCatalog.devices,[]);
 available=false;await assert.rejects(workspace.deploy(deployment(view)),/no longer available/);assert.equal(calls.some(c=>c.action===30500),false);available=true;validValues=false;await assert.rejects(workspace.deploy(deployment(view)),/property/);validValues=true;view=await workspace.deploy(deployment(view));assert.equal(view.phase,'awaiting-verification');view=await workspace.verify({revision:view.revision,confirm:true});
 view=await workspace.edit('remove',{revision:view.revision,id:view.rules[0].id});assert.equal(await workspace.appRemovalAllowed('com.example.provider'),false);view=await workspace.deploy({...deployment(view),confirmEmpty:true});view=await workspace.verify({revision:view.revision,confirm:true});assert.equal(await workspace.appRemovalAllowed('com.example.provider'),true);
 available=false;view=await workspace.restore({...deployment(view),confirmEmpty:true});assert.equal(view.phase,'awaiting-restore-verification');assert.equal(calls.at(-1).action,30500);
});

test('app launch choices refresh explicitly, expire, and are rechecked before a write',async t=>{
 const f=await fixture(t,{empty:true}),calls=[];let clock=0,available=true,malformed=false;const input={...rule,actions:[{type:'ACTIVITY',package:'com.ultrabar.calculator'}]};
 const options={...f.options,now:()=>clock,device:{withSession:async(fn,identity)=>{assert.equal(identity.serialNo,'test-corebar');return fn({request:async(action,data)=>{calls.push({action,data});if(action===1205){assert.equal(data,'sc.other');return {code:200,data:malformed?[]:[{id:'activity',type:'ACTIVITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:available?[{value:'com.ultrabar.calculator',label:'Calculator',token:'private'}]:[]}]}]};}assert.equal(action,30500);return {code:200,data:'ok'};}});}}};
 const workspace=createAutomationWorkspace(options);let view=await authorize(workspace);assert.equal(view.actionCatalog.appsLoaded,false);await assert.rejects(()=>workspace.edit('add',{...input,revision:view.revision}),/Refresh eligible app actions/);assert.equal(calls.length,0);
 view=await workspace.refreshActions({revision:view.revision});assert.deepEqual(view.actionCatalog.apps,[{value:'com.ultrabar.calculator',label:'Calculator'}]);assert.equal(JSON.stringify(view).includes('private'),false);view=await workspace.edit('add',{...input,revision:view.revision});assert.equal(calls.length,1);clock=300001;view=await workspace.review();assert.equal(view.actionCatalog.appsLoaded,false);assert.equal(view.rules[0].configurable,false);assert.deepEqual((await createAutomationWorkspace(options).review()).actionCatalog.apps,[]);
 available=false;await assert.rejects(()=>workspace.deploy(deployment(view)),/app action is no longer available/);assert.equal(calls.some(c=>c.action===30500),false);available=true;view=await workspace.refreshActions({revision:view.revision});malformed=true;await assert.rejects(()=>workspace.refreshActions({revision:view.revision}),/metadata unavailable/);assert.deepEqual((await workspace.review()).actionCatalog.apps,[]);malformed=false;view=await workspace.deploy(deployment(view));assert.equal(view.phase,'awaiting-verification');assert.equal(calls.at(-1).action,30500);available=false;view=await workspace.restore({...deployment(view),confirmEmpty:true});assert.equal(view.phase,'awaiting-restore-verification');assert.equal(calls.at(-1).action,30500);
});

test('White Noise rules stay local until a fresh provider catalog permits deployment; restore bypasses eligibility',async t=>{
 const f=await fixture(t,{empty:true}),calls=[];let soundAvailable=false;
 f.options.device={withSession:async(fn,options)=>{assert.equal(options.serialNo,'test-corebar');return fn({request:async(action,data)=>{calls.push({action,data});if(action===1205){assert.equal(data,'sc.other');return {code:200,data:soundAvailable?[{id:'sound',type:'SOUND_SCAPE',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[{value:'sys.app.soundscape.1'}]}]}]:[]};}assert.equal(action,30500);return {code:200,data:'ok'};}});}};
 const workspace=createAutomationWorkspace(f.options);let view=await authorize(workspace);view=await workspace.edit('add',{...rule,revision:view.revision,actions:[{type:'SOUND_SCAPE',soundId:'sys.app.soundscape.1'}]});assert.equal(calls.length,0);
 await assert.rejects(()=>workspace.deploy(deployment(view)),/White Noise/);assert.deepEqual(calls.map(c=>c.action),[1205]);assert.equal((await workspace.review()).phase,'ready');
 soundAvailable=true;view=await workspace.deploy(deployment(view));assert.deepEqual(calls.map(c=>c.action),[1205,1205,30500]);assert.equal(view.phase,'awaiting-verification');soundAvailable=false;view=await workspace.restore({...deployment(view),confirmEmpty:true});assert.equal(view.phase,'awaiting-restore-verification');assert.deepEqual(calls.map(c=>c.action),[1205,1205,30500,30500]);assert.deepEqual(calls.at(-1).data,[]);
});

test('deployments remain pending after ACK and preserve an independent verified rule snapshot',async t=>{
 const f=await fixture(t);let view=await authorize(f.workspace);const baseline=previewNativeAutomation(f.options.baseline);
 view=await f.workspace.edit('rename',{revision:view.revision,id:view.rules[0].id,name:'New name'});assert.equal(view.dirty,true);
 view=await f.workspace.deploy(deployment(view));assert.equal(view.phase,'awaiting-verification');assert.equal(view.appliedRules[0].name,'Rule');assert.deepEqual(f.calls[0],previewNativeAutomation(f.options.workingCopy));assert.deepEqual(previewNativeAutomation(f.options.baseline),baseline);
 await assert.rejects(()=>f.workspace.edit('toggle',{revision:view.revision,id:view.rules[0].id,enabled:true}),/Verify or restore/);
 await assert.rejects(()=>f.workspace.verify({revision:view.revision,confirm:false}),/Confirm/);
 view=await f.workspace.verify({revision:view.revision,confirm:true});assert.equal(view.phase,'ready');assert.equal(view.dirty,false);assert.equal(view.appliedRules[0].name,'New name');assert.equal(f.calls.length,1);
});

test('stale reviews, incomplete baseline confirmation and wrong authority cause no device writes',async t=>{
 const f=await fixture(t);let view=await f.workspace.review();await assert.rejects(()=>f.workspace.confirmBaseline({revision:view.revision,confirm:true}),/every current/);
 view=await f.workspace.edit('rename',{revision:view.revision,id:view.rules[0].id,name:'Edited'});await assert.rejects(()=>f.workspace.deploy(deployment(view)),/baseline/);
 view=await authorize(f.workspace);const old=view;view=await f.workspace.edit('toggle',{revision:view.revision,id:view.rules[0].id,enabled:true});await assert.rejects(()=>f.workspace.deploy(deployment(old)),/changed/);await assert.rejects(()=>f.workspace.deploy({revision:view.revision,confirm:true}),/authority/);assert.equal(f.calls.length,0);
});

test('an uncertain write rolls back but still requires physical restore verification',async t=>{
 const f=await fixture(t);let view=await authorize(f.workspace);view=await f.workspace.edit('rename',{revision:view.revision,id:view.rules[0].id,name:'Keep local edits'});f.fail(1);
 view=await f.workspace.deploy(deployment(view));assert.equal(view.phase,'awaiting-restore-verification');assert.equal(f.calls.length,2);assert.deepEqual(f.calls[1],previewNativeAutomation(f.options.baseline));
 view=await f.workspace.verify({revision:view.revision,confirm:true});assert.equal(view.phase,'ready');assert.equal(view.dirty,true);assert.equal(view.rules[0].name,'Keep local edits');assert.equal(view.appliedRules[0].name,'Rule');
});

test('failed rollback survives restart and restore does not discard local edits',async t=>{
 const f=await fixture(t);let view=await authorize(f.workspace);view=await f.workspace.edit('rename',{revision:view.revision,id:view.rules[0].id,name:'Pending'});f.fail(2);view=await f.workspace.deploy(deployment(view));assert.equal(view.phase,'recovery-required');
 const next=f.restart();view=await next.review();assert.equal(view.phase,'recovery-required');await assert.rejects(()=>next.edit('remove',{revision:view.revision,id:view.rules[0].id}),/Verify or restore/);view=await next.restore(deployment(view));assert.equal(view.phase,'awaiting-restore-verification');view=await next.verify({revision:view.revision,confirm:true});assert.equal(view.phase,'ready');assert.equal(view.dirty,true);
});

test('interrupted applying state requires recovery rather than declaring success',async t=>{
 const f=await fixture(t);let view=await authorize(f.workspace);view=await f.workspace.edit('rename',{revision:view.revision,id:view.rules[0].id,name:'Candidate'});view=await f.workspace.deploy(deployment(view));
 const statePath=join(f.options.directory,'automation-state.json'),state=JSON.parse(await readFile(statePath,'utf8'));state.phase='applying';await writeFile(statePath,JSON.stringify(state));view=await f.restart().review();assert.equal(view.phase,'recovery-required');assert.equal(view.appliedRules[0].name,'Rule');assert.equal(f.calls.length,1);
});

test('clearing rules requires a separate empty-list confirmation',async t=>{
 const f=await fixture(t);let view=await authorize(f.workspace);view=await f.workspace.edit('remove',{revision:view.revision,id:view.rules[0].id});await assert.rejects(()=>f.workspace.deploy(deployment(view)),/empty rule list/);assert.equal(f.calls.length,0);
 view=await f.workspace.deploy({...deployment(view),confirmEmpty:true});assert.deepEqual(f.calls,[[]]);assert.equal(view.phase,'awaiting-verification');view=await f.workspace.verify({revision:view.revision,confirm:true});assert.equal(view.appliedRules.length,0);
});

test('empty baseline rollback still requires verification and explicit restore needs empty confirmation',async t=>{
 const f=await fixture(t,{empty:true});let view=await authorize(f.workspace);view=await f.workspace.edit('add',{...rule,revision:view.revision});view=await f.workspace.deploy(deployment(view));await assert.rejects(()=>f.workspace.restore(deployment(view)),/empty rule list/);
 view=await f.workspace.restore({...deployment(view),confirmEmpty:true});assert.deepEqual(f.calls[1],[]);assert.equal(view.phase,'awaiting-restore-verification');
});

test('changed snapshot, source and working identity block writes',async t=>{
 for(const kind of ['snapshot','source','identity']){
  const f=await fixture(t);let view=await authorize(f.workspace);view=await f.workspace.edit('rename',{revision:view.revision,id:view.rules[0].id,name:'Candidate'});
  if(kind==='snapshot'){const state=JSON.parse(await readFile(join(f.options.directory,'automation-state.json'),'utf8'));await writeFile(join(f.options.directory,state.applied.name,'baseline.umpf'),'corrupt');}
  if(kind==='source')editNativeAutomation(f.options.baseline,'rename',{id:view.rules[0].id,name:'Outside edit'});
  if(kind==='identity'){const db=new DatabaseSync(f.options.workingCopy);db.prepare("UPDATE json_store SET columns=? WHERE type='host'").run('{"sn":"other"}');db.close();}
  await assert.rejects(()=>f.workspace.deploy(deployment(view)));assert.equal(f.calls.length,0);
 }
});

test('non-success response codes cannot masquerade as accepted automation writes',async t=>{
 const f=await fixture(t);let requests=0;const service=createAutomationWorkspace({...f.options,device:{withSession:async task=>task({request:async()=>{requests++;return {code:500,data:'ok'};}})}});
 let view=await authorize(service);view=await service.edit('rename',{revision:view.revision,id:view.rules[0].id,name:'Candidate'});view=await service.deploy(deployment(view));assert.equal(requests,2);assert.equal(view.phase,'recovery-required');assert.equal(view.appliedRules[0].name,'Rule');
});

test('app removal checks authority and dependencies in both working and independently applied snapshots',async t=>{
 const f=await fixture(t);assert.equal(await f.workspace.appRemovalAllowed('com.example.app'),false);let view=await authorize(f.workspace);assert.equal(await f.workspace.appRemovalAllowed('com.example.app'),true);
 const db=new DatabaseSync(f.options.workingCopy);const row=db.prepare("SELECT id,data FROM json_store WHERE type='auto'").get(),data=JSON.parse(row.data);data.deployData.futureDependency='com.example.app';db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),row.id);db.close();assert.equal(await f.workspace.appRemovalAllowed('com.example.app'),false);
 view=await f.workspace.review();view=await f.workspace.deploy(deployment(view));assert.equal(await f.workspace.appRemovalAllowed('com.other.app'),false);view=await f.workspace.verify({revision:view.revision,confirm:true});view=await f.workspace.edit('remove',{revision:view.revision,id:row.id});assert.equal(await f.workspace.appRemovalAllowed('com.example.app'),false);assert.equal(await f.workspace.appRemovalAllowed('com.other.app'),true);
});

const appRule={name:'App state',trigger:{type:'APP_STATE',package:'com.ultrabar.calculator',in:'true'},actions:[{type:'DELAY',seconds:1}]};
test('old profile copies in automation snapshots do not block app removal after profile cleanup',async t=>{
 const f=await fixture(t);let view=await authorize(f.workspace);
 const db=new DatabaseSync(f.options.workingCopy);
 db.prepare("UPDATE json_store SET data=? WHERE id=2").run(JSON.stringify({app:'com.example.player'}));db.close();
 view=await f.workspace.edit('rename',{revision:(await f.workspace.review()).revision,id:view.rules[0].id,name:'Updated'});
 view=await f.workspace.deploy(deployment(view));view=await f.workspace.verify({revision:view.revision,confirm:true});
 const clean=new DatabaseSync(f.options.workingCopy);clean.prepare("UPDATE json_store SET data='{}' WHERE id=2").run();clean.close();
 assert.equal(await f.workspace.appRemovalAllowed('com.example.player'),true);
 assert.equal((await f.restart().review()).dirty,false);
 assert.equal(await f.restart().appRemovalAllowed('com.example.player'),true);
});
async function appFixture(t){
 const f=await fixture(t,{empty:true});let clock=1000,apps=[{label:'Calculator',value:'com.ultrabar.calculator',last:true}],states=[{label:'Foreground',value:'true',last:true},{label:'Background',value:'false',last:true}];const calls=[];
 const options={...f.options,now:()=>clock,device:{withSession:async(task,identity)=>{assert.deepEqual(identity,{serialNo:'test-corebar'});return task({request:async(action,data)=>{calls.push({action,data});if(action===30720)return {code:200,data:apps};if(action===30721)return {code:200,data:states};assert.equal(action,30500);return {code:200,data:'ok'};}});}}};
 return {...f,workspace:createAutomationWorkspace(options),calls,restart:()=>createAutomationWorkspace(options),advance:ms=>clock+=ms,setApps:value=>apps=value,setStates:value=>states=value};
}
test('app trigger catalog refresh is explicit, private-field filtered, expiring and device-bound',async t=>{
 const f=await appFixture(t);let view=await f.workspace.review();assert.equal(view.triggerCatalog.appsLoaded,false);assert.deepEqual(f.calls,[]);
 await assert.rejects(()=>f.workspace.edit('add',{...appRule,revision:view.revision}),/Refresh eligible/);assert.deepEqual(f.calls,[]);
 f.setApps([{label:'Calculator',value:'com.ultrabar.calculator',last:true,token:'secret',path:'private'}]);view=await f.workspace.refreshApps({revision:view.revision});assert.equal(view.triggerCatalog.appsLoaded,true);assert.deepEqual(view.triggerCatalog.apps,[{label:'Calculator',value:'com.ultrabar.calculator'}]);assert.equal(JSON.stringify(view).includes('secret'),false);assert.deepEqual(f.calls.map(c=>c.action),[30720,30721]);
 view=await f.workspace.edit('add',{...appRule,revision:view.revision});assert.equal(view.rules[0].configurable,true);assert.equal(f.calls.length,2);
 f.advance(300000);view=await f.workspace.review();assert.equal(view.triggerCatalog.appsLoaded,false);assert.equal(view.rules[0].configurable,false);assert.deepEqual(view.triggerCatalog.apps,[]);assert.equal(f.calls.length,2);
 await assert.rejects(()=>f.workspace.edit('add',{...appRule,revision:view.revision}),/Refresh eligible/);view=await f.workspace.refreshApps({revision:view.revision});assert.equal(view.rules[0].configurable,true);
 assert.equal((await f.restart().review()).triggerCatalog.appsLoaded,false);assert.equal(f.calls.length,4);
});
test('app trigger deployment rechecks live eligibility before replacing rules',async t=>{
 const f=await appFixture(t);let view=await authorize(f.workspace);view=await f.workspace.refreshApps({revision:view.revision});view=await f.workspace.edit('add',{...appRule,revision:view.revision});f.setApps([]);
 await assert.rejects(()=>f.workspace.deploy(deployment(view)),/no longer available/);assert.equal(f.calls.some(c=>c.action===30500),false);assert.equal((await f.workspace.review()).phase,'ready');
 f.setApps([{label:'Calculator',value:'com.ultrabar.calculator',last:true}]);view=await f.workspace.deploy(deployment(await f.workspace.review()));assert.equal(view.phase,'awaiting-verification');assert.equal(f.calls.filter(c=>c.action===30500).length,1);assert.deepEqual(f.calls.at(-1).data[0].triggers,[{type:'APP_STATE',params:{package:'com.ultrabar.calculator',in:'true'}}]);
 // Restoration must remain possible when the app disappeared; it replays the verified baseline.
 f.setApps([]);view=await f.workspace.restore({...deployment(view),confirmEmpty:true});assert.equal(view.phase,'awaiting-restore-verification');assert.deepEqual(f.calls.at(-1),{action:30500,data:[]});
});
test('invalid app metadata clears eligible choices and never admits fabricated states or packages',async t=>{
 const f=await appFixture(t);let view=await f.workspace.review();view=await f.workspace.refreshApps({revision:view.revision});
 for(const apps of [null,[{label:'Broken',value:'https://example.test',last:true}],[{label:'No terminal',value:'com.example.app'}],[{label:'Duplicate',value:'com.example.app',last:true},{label:'Duplicate',value:'com.example.app',last:true}]]){f.setApps(apps);await assert.rejects(()=>f.workspace.refreshApps({revision:view.revision}),/metadata unavailable/);view=await f.workspace.review();assert.equal(view.triggerCatalog.appsLoaded,false);assert.deepEqual(view.triggerCatalog.apps,[]);}
 f.setApps([{label:'Calculator',value:'com.ultrabar.calculator',last:true}]);f.setStates([{label:'Foreground',value:true,last:true},{label:'Background',value:false,last:true}]);await assert.rejects(()=>f.workspace.refreshApps({revision:view.revision}),/metadata unavailable/);assert.equal(f.calls.some(c=>c.action===30500),false);
});

test('host runtime trusts the sent candidate during verification, excludes disabled/local rules, and revokes uncertain changes',async t=>{
 const f=await fixture(t,{empty:true}),w=f.workspace,payload={action:'execCmd',params:{cmd:'printf safe'}};let view=await authorize(w);
 view=await w.edit('add',{...rule,revision:view.revision,actions:[{type:'PC_CONTROL',payload}],enabled:false});assert.deepEqual(await w.allowedHostActions(),[]);
 view=await w.deploy(deployment(view));assert.deepEqual(await w.allowedHostActions(),[]);view=await w.verify({revision:view.revision,confirm:true});view=await w.edit('toggle',{revision:view.revision,id:view.rules[0].id,enabled:true});assert.deepEqual(await w.allowedHostActions(),[]);
 view=await w.deploy(deployment(view));assert.deepEqual(await w.allowedHostActions(),[payload]);assert.deepEqual(await f.restart().allowedHostActions(),[payload]);view=await w.verify({revision:view.revision,confirm:true});
 view=await w.edit('toggle',{revision:view.revision,id:view.rules[0].id,enabled:false});assert.deepEqual(await w.allowedHostActions(),[payload]);view=await w.deploy(deployment(view));assert.deepEqual(await w.allowedHostActions(),[]);view=await w.verify({revision:view.revision,confirm:true});
 view=await w.edit('toggle',{revision:view.revision,id:view.rules[0].id,enabled:true});f.fail(2);view=await w.deploy(deployment(view));assert.equal(view.phase,'recovery-required');assert.deepEqual(await w.allowedHostActions(),[]);
});

test('capability actions require fresh typed metadata, revalidate before writes, and retain provider recovery',async t=>{
 const f=await fixture(t,{empty:true}),calls=[];let clock=0,available=true;
 const tree=()=>[{id:'activity',type:'ACTIVITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[]}]},...(available?[{id:'capability',type:'APP_CAPABILITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[{value:'com.example.player',label:'Player'}]}]}]:[])];
 const options={...f.options,now:()=>clock,device:{withSession:async fn=>fn({request:async(act,data)=>{calls.push({act,data});return {code:200,data:act===1205?tree():act===30750?[{actionId:'play',name:'Play',features:1}]:act===30751?[{id:'volume',name:'Volume',type:'number',required:true}]:'ok'};}})}};
 const w=createAutomationWorkspace(options);let view=await authorize(w);const action={type:'APP_CAPABILITY',packageName:'com.example.player',actionId:'play',params:{volume:10}};
 await assert.rejects(()=>w.edit('add',{...rule,actions:[action],revision:view.revision}),/Refresh app capabilities/);assert.equal(calls.length,0);
 view=await w.refreshActions({revision:view.revision});view=await w.edit('add',{...rule,actions:[action],revision:view.revision});assert.equal(view.rules[0].configurable,true);assert.equal(await w.appRemovalAllowed(action.packageName),false);const dto=previewNativeAutomation(options.workingCopy)[0].actions[0];assert.deepEqual(JSON.parse(dto.values[0].value),{packageName:action.packageName,actionId:'play',params:{volume:10}});
 clock=300001;assert.equal((await w.review()).rules[0].configurable,false);assert.deepEqual((await createAutomationWorkspace(options).review()).actionCatalog.capabilities,[]);
 available=false;await assert.rejects(()=>w.deploy(deployment(view)),/capability is no longer available/);assert.equal(calls.some(c=>c.act===30500),false);
 available=true;view=await w.deploy(deployment(view));assert.equal(view.phase,'awaiting-verification');available=false;view=await w.restore({...deployment(view),confirmEmpty:true});assert.equal(view.phase,'awaiting-restore-verification');assert.deepEqual(calls.at(-1),{act:30500,data:[]});
});

test('search-only app selections are revalidated with fresh results before automation writes',async t=>{
 const f=await fixture(t,{empty:true}),calls=[];let available=true;
 const options={...f.options,device:{withSession:async fn=>fn({request:async(act,data)=>{calls.push({act,data});if(act===1205)return {code:200,data:[{id:'activity',type:'ACTIVITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[]}]},{id:'capability',type:'APP_CAPABILITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[{value:'com.example.radio',label:'Radio'}]}]}]};if(act===30750)return {code:200,data:[{actionId:'play',name:'Play',features:1}]};if(act===30751)return {code:200,data:[{id:'station',name:'Station',type:'SELECT',required:true,options:{provider:'REMOTE',searchable:true}}]};if(act===30752)return {code:200,data:{success:true,hasMore:false,items:available&&data.searchText==='Jazz'?[{value:'id-42',label:'Jazz FM'}]:[]}};if(act===30500)return {code:200,data:'ok'};throw Error('Unexpected request');}})}};
 const w=createAutomationWorkspace(options);let v=await authorize(w);const selected={packageName:'com.example.radio',actionId:'play',params:{},searches:{station:['Jazz']}};v=await w.refreshActions({revision:v.revision,capabilities:[selected]});v=await w.edit('add',{...rule,revision:v.revision,actions:[{type:'APP_CAPABILITY',...selected,params:{station:'id-42'}}]});v=await w.deploy(deployment(v));assert.equal(v.phase,'awaiting-verification');assert.deepEqual(calls.filter(c=>c.act===30752).map(c=>c.data.searchText),['Jazz','Jazz']);assert.equal(JSON.stringify(calls.find(c=>c.act===30500).data).includes('searches'),false);v=await w.verify({revision:v.revision,confirm:true});v=await w.edit('rename',{revision:v.revision,id:v.rules[0].id,name:'Changed'});available=false;await assert.rejects(w.deploy(deployment(v)),/no longer/);assert.equal(calls.filter(c=>c.act===30500).length,1);
});
