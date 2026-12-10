import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';
import {createNativeWorkspace} from '../workspace/native-workspace.mjs';

const dot='000000000000000A',sense='000000000000000B',firstVivo='00000000000000C1',secondVivo='00000000000000C2';
const knob='000000000000000C',retainedDot='000000000000000D';
const product={dot:268435457,knob:268435458,vivo:268435459,sense:268435460};
const network={ssid:'Test Wi-Fi',password:'private-network-secret'};
const discovery=(serialNumber,netId)=>({act:30102,code:200,data:{interfaceType:'can',serialNumber,netId,workMode:0,productId:product.vivo}});
const scene={name:'Fixture scene',icon:'',show:false,actions:[{type:'DELAY',id:'delay',values:[{id:'1',value:'1'}]}]};
const bindings={dot:[{keyCode:0,singleClick:scene}],sense:[{mode:2,...scene}],knob:{button:{keyCode:0,doubleClick:scene}}};
const profileRequest=path=>previewNativeProfiles(path).request.data;

async function fixture(t,{mesh=false,widget=false,custom=false,configured=false,second=configured}={}){
  const directory=await mkdtemp(join(tmpdir(),'ultra-module-gateway-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const source=join(directory,'source.umpf'),workingCopy=join(directory,'working.umpf'),stateDirectory=join(directory,'state');
  const statePath=join(stateDirectory,'state.json'),db=new DatabaseSync(source);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY AUTOINCREMENT,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER,created_at INTEGER DEFAULT 42,updated_at INTEGER DEFAULT 42)');
  db.exec('CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB)');
  const insert=db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)');
  const insertProfile=(name,preferred,order,serials=[])=>insert.run('profile',null,
    JSON.stringify({name,preferred,showName:false,icon:''}),JSON.stringify({moduleConfigList:serials.map(serialNo=>({serialNo,opaque:'retained profile setting'}))}),order);
  function insertModule(name,sn,kind,netId,order,profileIds=[]){
    const profiles=Object.fromEntries(profileIds.map(id=>[`profile_${id}`,{deployConfig:bindings[kind]}]));
    insert.run('module',null,JSON.stringify({name,sn,productId:product[kind],gatewayType:kind==='sense'&&mesh?'mesh':'can',workMode:0,netId}),
      JSON.stringify(profileIds.length?{profiles}:{}),order);
  }
  const affectedProfiles=configured?[1,5]:[];
  const profileSerials=configured?[dot,sense,knob,retainedDot]:[];
  insertProfile('Home',true,0,profileSerials);
  insert.run('host',null,JSON.stringify({sn:'corebar-fixture',token:'private-host-token'}),'{}',0);
  insertModule('Dot',dot,'dot',3,0,affectedProfiles);
  insertModule('Sense',sense,'sense',4,1,affectedProfiles);
  if(widget)insert.run('profileCbWidget','1',JSON.stringify({name:'Sense widget'}),JSON.stringify({moduleUid:'4',deploymentData:{id:'fixture',type:'SENSE_CUBE_ILLUMINANCE',param:{uid:'4'}}}),0);
  if(custom)insert.run('module',null,JSON.stringify({name:'Imported Vivo',sn:'00000000000000D1',productId:product.vivo,gatewayType:'can',workMode:0,netId:5,extraConfig:custom==='incomplete'?null:{netConfig:network}}),JSON.stringify({netConfig:network}),2);
  if(second)insertProfile('Second',false,1,profileSerials);
  if(configured){
    insertModule('Knob',knob,'knob',6,2,affectedProfiles);
    insertModule('Retained Dot',retainedDot,'dot',7,3,[...affectedProfiles,8]);
    insertProfile('Third',false,2,[retainedDot]);
  }
  db.close();

  const calls=[],writes=[],runtime=new Map([[dot,true],[sense,false]]),reports=new Map();
  if(configured){runtime.set(knob,true);runtime.set(retainedDot,true);}
  const flags={uncertainAck:false,wrongInventory:false,uncertainProfileAck:false};
  const hardware={profiles:profileRequest(source)};
  let listener;
  const device={async withSession(task,identity){
    assert.deepEqual(identity,{serialNo:'corebar-fixture'});
    return task({subscribe(fn){listener=fn;return()=>{listener=null;};},async request(act,data){
      calls.push({act,data});
      if(act===30100){[discovery(firstVivo,3),discovery(secondVivo,3)].forEach(listener);return {code:200};}
      if(act===30101)return {code:200};
      if(act===30500)return {code:200,data:'ok'};
      if(act===30710)return {code:200,data:hardware.profiles.map(profile=>({value:profile.id,label:profile.name}))};
      if(act===30730)return {code:200,data:[...runtime].map(([serialNo,online])=>({serialNo,online:reports.get(serialNo)??online}))};
      if(act===30200){reports.delete(data.serialNo);return {code:200};}
      if(act===1108){
        hardware.profiles=structuredClone(data);
        if(flags.uncertainProfileAck)throw Error('Simulated lost profile acknowledgement');
        return {code:200};
      }
      if(act===1103)return {code:200};
      if(act===30300){
        const journal=JSON.parse(await readFile(statePath));
        assert.equal(journal.phase,'applying');
        assert.equal(journal.gatewayDeployment.phase,'applying');
        writes.push(structuredClone(data));
        runtime.clear();
        for(const endpoint of Object.values(data).flatMap(item=>item.endpoints))runtime.set(endpoint.serialNumber,endpoint.serialNumber!==sense);
        if(flags.wrongInventory)runtime.set('00000000000000EE',false);
        if(flags.uncertainAck)throw Error('Simulated lost acknowledgement');
        return {code:200};
      }
      throw Error(`Unexpected act ${act}`);
    }},{async refreshProfiles(){calls.push({act:'refresh'});}});
  }};
  const receipt=manifest=>({status:'accepted',namespace:manifest.namespace,archiveSha256:manifest.archiveSha256,extractedFiles:manifest.assets.length});
  const ownedAssetsTransport={
    async upload(manifest){calls.push({act:'asset-upload',namespace:manifest.namespace});return receipt(manifest);},
    async restore(manifest){calls.push({act:'asset-restore',namespace:manifest.namespace});return receipt(manifest);},
  };
  const options={source,workingCopy,directory:stateDirectory,device,ownedAssetsTransport,discoveryWait:async()=>{},gatewayWait:async()=>{}};
  return {workspace:createNativeWorkspace(options),options,source,workingCopy,statePath,calls,writes,runtime,reports,flags,hardware};
}

async function authorize(workspace){
  const view=await workspace.review();
  return workspace.confirmBaseline({baselineHash:view.baselineHash,authorityConfirmed:true});
}
async function addVivos(workspace){
  const {revision}=await workspace.review();
  const scan=await workspace.modulePreparation({revision,operation:'discover-wired'});
  return workspace.modulePreparation({revision,operation:'add-discovered-wired',confirmLocal:true,identities:scan.modules.map(item=>item.identity)});
}
const apply=revision=>({revision,operation:'apply-gateway',confirm:true,authorityConfirmed:true});
const follow=(result,operation,fields={})=>({revision:result.revision,verificationId:result.gatewayDeployment.verificationId,operation,confirm:true,...fields});

async function authorizeAutomation(workspace){
  const {revision}=await workspace.automation();
  return workspace.automation('confirm-baseline',{revision,confirm:true,completeBaselineConfirmed:true});
}

async function removeModules(workspace,ids){
  let view=await workspace.review();
  for(const moduleId of ids)view=await workspace.edit('remove-module',{revision:view.revision,moduleId,confirm:true});
  return view;
}

test('legacy module reorder is revision guarded and persists as a local draft without a device session',async t=>{
  const {workspace,options,calls}=await fixture(t);
  const original=await workspace.review();
  const reordered=await workspace.edit('reorder-modules',{revision:original.revision,ids:[4,3]});
  assert.deepEqual(reordered.modules.modules.map(module=>module.id),[4,3]);
  assert.equal(reordered.dirty,true);
  assert.equal(reordered.gatewayLocal.pending,false);
  await assert.rejects(workspace.edit('reorder-modules',{revision:original.revision,ids:[3,4]}),/Project changed/);
  await assert.rejects(workspace.edit('reorder-modules',{revision:reordered.revision,ids:[4,1]}),/every project module/);
  const restored=await createNativeWorkspace(options).review();
  assert.deepEqual(restored.modules.modules.map(module=>module.id),[4,3]);
  assert.equal(restored.dirty,true);
  assert.equal(calls.length,0);
});

test('Vivo connection review shows configured mode and SSID with no credentials',async t=>{
  const {workspace,calls}=await fixture(t,{custom:true});
  const review=await workspace.review(),preparation=await workspace.modulePreparation();
  assert.deepEqual(review.modules.modules.at(-1).connection,{mode:'custom',ssid:network.ssid});
  assert.deepEqual(preparation.modules.at(-1).connection,{mode:'custom',ssid:network.ssid});
  assert.equal(JSON.stringify({review,preparation}).includes(network.password),false);
  assert.equal(calls.length,0);
});

test('a full gateway write is unavailable when it would lose a retained Vivo network configuration',async t=>{
  const {workspace,writes}=await fixture(t,{custom:'incomplete'});
  await authorize(workspace);
  const added=await addVivos(workspace);
  assert.equal(added.gatewayLocal.deploymentAvailable,false);
  assert.match(added.gatewayLocal.reason,/lacks recoverable Vivo/);
  await assert.rejects(workspace.modulePreparation(apply(added.revision)),/lacks recoverable Vivo/);
  assert.equal(writes.length,0);
});

test('gateway addition checks complete runtime identity and preserves unrelated profile drafts and unverified Vivo displays',async t=>{
  const {workspace,options,runtime,reports,writes,calls}=await fixture(t);
  const added=await addVivos(workspace);
  assert.equal(added.gatewayLocal.mayConfigureWifi,true);
  assert.equal(added.gatewayLocal.deploymentAvailable,true);
  await assert.rejects(workspace.modulePreparation(apply(added.revision)),/complete current project/);
  await authorize(workspace);
  await assert.rejects(workspace.modulePreparation(apply('stale')),/Project changed/);
  const draft=await workspace.edit('rename',{revision:added.revision,id:1,name:'Unsaved draft'});
  runtime.set('00000000000000EE',false);
  await assert.rejects(workspace.modulePreparation(apply(draft.revision)),/inventory differs/);
  assert.equal(writes.length,0);
  runtime.delete('00000000000000EE');
  reports.set(firstVivo,false);
  const attempted=await workspace.modulePreparation(apply(draft.revision));
  assert.equal(attempted.gatewayDeployment.phase,'verification-required');
  assert.equal(attempted.gatewayDeployment.exactReadbackAvailable,false);
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0].canGateway.endpoints.map(item=>item.serialNumber),[dot,sense,firstVivo,secondVivo]);
  assert.deepEqual(writes[0].canGateway.endpoints.map(item=>item.netId),[3,4,1,2]);
  assert.deepEqual(writes[0].meshGateway,{endpoints:[]});
  assert.equal(calls.filter(call=>call.act===30200).length,1);
  assert.equal(JSON.stringify(attempted).includes(firstVivo),false);
  const restart=createNativeWorkspace(options),pending=await restart.review();
  assert.equal(pending.phase,'recovery-required');
  assert.equal(pending.appliedModules.modules.length,2);
  await assert.rejects(restart.modulePreparation(follow(attempted,'verify-gateway')),/Test the connected modules/);
  const confirmed=await restart.modulePreparation(follow(attempted,'verify-gateway',{modulesVerified:true}));
  assert.equal(confirmed.status,'gateway-verified');
  const final=await restart.review();
  assert.equal(final.gatewayLocal.pending,false);
  assert.equal(final.dirty,true);
  assert.equal(final.project.profiles[0].name,'Unsaved draft');
  assert.equal(final.appliedProject.profiles[0].name,'Home');
  const vivos=final.appliedModules.modules.filter(module=>module.kind==='vivo-cube');
  assert.equal(vivos.length,2);
  assert.ok(vivos.every(module=>module.displayResourcesUnverified&&module.connection.mode==='automatic'));
});

test('uncertain gateway write survives interruption and can recheck and restore from sealed snapshots',async t=>{
  const {workspace,options,source,workingCopy,statePath,flags,writes}=await fixture(t);
  await authorize(workspace);
  const added=await addVivos(workspace);
  flags.uncertainAck=true;
  const failed=await workspace.modulePreparation(apply(added.revision));
  assert.equal(failed.gatewayDeployment.phase,'recovery-required');
  assert.equal(failed.gatewayDeployment.canRecheck,true);
  assert.equal(writes.length,1);
  await assert.rejects(workspace.restore({revision:failed.revision,authorityConfirmed:true}),/pending gateway deployment/);
  const interrupted=JSON.parse(await readFile(statePath));
  await writeFile(statePath,JSON.stringify({...interrupted,phase:'applying',gatewayDeployment:{...interrupted.gatewayDeployment,phase:'applying'}}));
  const restart=createNativeWorkspace(options);
  const recovered=await restart.modulePreparation(follow(failed,'recheck-gateway'));
  assert.equal(recovered.gatewayDeployment.phase,'verification-required');
  assert.equal(writes.length,1);
  for(const file of [source,workingCopy]){
    const db=new DatabaseSync(file);
    db.prepare('UPDATE json_store SET columns=? WHERE id=1').run(JSON.stringify({name:'External draft',preferred:true,showName:false,icon:''}));
    db.close();
  }
  flags.uncertainAck=false;
  const current=await restart.review();
  assert.equal(current.sourceChanged,true);
  const restored=await restart.modulePreparation(follow(current,'restore-gateway'));
  assert.equal(restored.gatewayDeployment.direction,'restore');
  assert.equal(restored.gatewayDeployment.phase,'verification-required');
  assert.deepEqual(writes[1].canGateway.endpoints.map(item=>item.serialNumber),[dot,sense]);
  await assert.rejects(restart.modulePreparation(follow({...recovered,revision:current.revision},'verify-gateway',{modulesVerified:true})),/Gateway recovery changed/);
  await restart.modulePreparation(follow(restored,'verify-gateway',{modulesVerified:true}));
  const final=await restart.review();
  assert.equal(final.phase,'ready');
  assert.equal(final.gatewayLocal.pending,true);
  assert.equal(final.project.profiles[0].name,'External draft');
  assert.equal(final.appliedModules.modules.length,2);
});

test('an acknowledged gateway write with unexpected runtime inventory still requires recovery',async t=>{
  const {workspace,flags,writes}=await fixture(t);
  await authorize(workspace);
  const added=await addVivos(workspace);
  flags.wrongInventory=true;
  const result=await workspace.modulePreparation(apply(added.revision));
  assert.equal(result.gatewayDeployment.phase,'recovery-required');
  assert.equal(result.gatewayDeployment.inventoryMatched,false);
  await assert.rejects(workspace.modulePreparation(follow(result,'verify-gateway',{modulesVerified:true})),/Test the connected modules/);
  assert.equal(writes.length,1);
  assert.equal((await workspace.review()).appliedModules.modules.length,2);
});

test('removing a wired module requires a complete applied automation baseline and physical verification',async t=>{
  const {workspace,runtime,writes}=await fixture(t);
  const original=await authorize(workspace);
  const remove={revision:original.revision,moduleId:4,confirm:true};
  await assert.rejects(workspace.edit('remove-module',{...remove,revision:'stale'}),/Project changed/);
  await assert.rejects(workspace.edit('remove-module',{...remove,confirm:false}),/Confirm project-wide/);
  const draft=await workspace.edit('remove-module',remove);
  assert.deepEqual(draft.gatewayLocal.modules,[{id:4,name:'Sense',kind:'sense-cube',change:'removed'}]);
  assert.equal(runtime.has(sense),true);
  await assert.rejects(workspace.modulePreparation(apply(draft.revision)),/complete automation baseline/);
  assert.equal(writes.length,0);
  const automation=await workspace.automation();
  await workspace.automation('confirm-baseline',{revision:automation.revision,confirm:true,completeBaselineConfirmed:true});
  const result=await workspace.modulePreparation(apply(draft.revision));
  assert.equal(result.gatewayDeployment.inventoryMatched,true);
  assert.equal(runtime.has(sense),false);
  assert.equal((await workspace.review()).appliedModules.modules.length,2);
  await workspace.modulePreparation(follow(result,'verify-gateway',{modulesVerified:true}));
  const final=await workspace.review();
  assert.equal(final.gatewayLocal.pending,false);
  assert.deepEqual(final.appliedModules.modules.map(module=>module.id),[3]);
});

test('removing configured Dot, Sense and Knob modules clears their own bindings in every local profile',async t=>{
  const {workspace,options,source,workingCopy,calls}=await fixture(t,{configured:true});
  const original=await workspace.review();
  for(const id of [3,4,6]){
    const removal=original.moduleRemoval.find(module=>module.moduleId===id);
    assert.equal(removal.allowed,true);
    assert.deepEqual(removal.profileIds,[1,5]);
  }
  let draft=await removeModules(workspace,[3,4,6]);
  assert.equal(draft.dirty,true);
  const reopened=await createNativeWorkspace(options).review();
  assert.deepEqual(reopened.modules.modules.map(module=>module.id),[7]);
  assert.deepEqual(reopened.appliedModules.modules.map(module=>module.id),[3,4,6,7]);
  assert.deepEqual(profileRequest(workingCopy),profileRequest(source).map(profile=>({...profile,
    module:profile.module.filter(module=>module.serialNo===retainedDot),
  })));
  const db=new DatabaseSync(workingCopy,{readOnly:true});
  try{
    const rows=db.prepare("SELECT data FROM json_store WHERE type='profile' ORDER BY id").all();
    assert.deepEqual(rows.map(row=>JSON.parse(row.data).moduleConfigList),
      Array.from({length:3},()=>[{serialNo:retainedDot,opaque:'retained profile setting'}]));
  }finally{db.close();}
  assert.deepEqual(calls,[]);
});

test('gateway apply clears removed scenes before replacing inventory and preserves unrelated applied profiles and draft edits',async t=>{
  const {workspace,source,calls,writes,hardware}=await fixture(t,{configured:true});
  await authorize(workspace);
  await authorizeAutomation(workspace);
  const removal=await removeModules(workspace,[3,4,6]);
  const draft=await workspace.edit('rename',{revision:removal.revision,id:5,name:'Unrelated draft'});
  const result=await workspace.modulePreparation(apply(draft.revision));
  assert.equal(result.gatewayDeployment.phase,'verification-required');
  const profileAndGatewayWrites=calls.filter(call=>[1108,30300].includes(call.act));
  assert.deepEqual(profileAndGatewayWrites.map(call=>call.act),[1108,1108,30300]);
  const [cleanup,canonical]=profileAndGatewayWrites.map(call=>call.data);
  const before=profileRequest(source),after=before.map(profile=>({...profile,module:profile.module.filter(module=>module.serialNo===retainedDot)}));
  for(const profile of cleanup.slice(0,2)){
    assert.deepEqual(Object.fromEntries(profile.module.map(module=>[module.serialNo,module.config])),{
      [dot]:[{keyCode:0}],
      [sense]:[{mode:2,name:'',icon:'',show:false,actions:[]}],
      [knob]:{button:{keyCode:0}},
      [retainedDot]:bindings.dot,
    });
  }
  assert.deepEqual(cleanup[2],before[2]);
  assert.deepEqual(canonical,after);
  assert.deepEqual(hardware.profiles,after);
  assert.deepEqual(writes[0].canGateway.endpoints.map(endpoint=>endpoint.serialNumber),[retainedDot]);
  await workspace.modulePreparation(follow(result,'verify-gateway',{modulesVerified:true}));
  const final=await workspace.review();
  assert.equal(final.gatewayLocal.pending,false);
  assert.equal(final.dirty,true);
  assert.equal(final.project.profiles[1].name,'Unrelated draft');
  assert.equal(final.appliedProject.profiles[1].name,'Second');
  assert.deepEqual(final.appliedModules.modules.map(module=>module.id),[7]);
  assert.equal(final.moduleReloadRequired,true);
});

test('gateway cleanup and canonical profiles preserve applied owned image paths',async t=>{
  const {workspace,calls,hardware,statePath}=await fixture(t,{configured:true});
  const original=await authorize(workspace);
  await authorizeAutomation(workspace);
  const edited=await workspace.edit('add-host-widget',{revision:original.revision,profileId:1,name:'Retained icon',
    payload:{action:'openBrowser',params:{url:'https://example.com/'}}});
  const installed=await workspace.deploy({revision:edited.revision,authorityConfirmed:true});
  assert.equal(installed.dirty,false);
  const {assetApplied}=JSON.parse(await readFile(statePath));
  assert.ok(assetApplied);
  const before=structuredClone(hardware.profiles),icon=before[0].widget[0].icon;
  assert.match(icon,/^file:\/\/ultra-craft\//);
  const draft=await removeModules(workspace,[4]);
  calls.length=0;
  const result=await workspace.modulePreparation(apply(draft.revision));
  assert.equal(result.gatewayDeployment.phase,'verification-required');
  const profiles=calls.filter(call=>call.act===1108).map(call=>call.data);
  assert.equal(profiles.length,2);
  assert.ok(profiles.every(data=>data[0].widget[0].icon===icon));
  assert.deepEqual(profiles[1],before.map(profile=>({...profile,module:profile.module.filter(module=>module.serialNo!==sense)})));
  assert.deepEqual(calls.filter(call=>typeof call.act==='string'&&call.act.startsWith('asset-')),
    [{act:'asset-restore',namespace:`ultra-craft/${assetApplied}`}]);
  await workspace.modulePreparation(follow(result,'verify-gateway',{modulesVerified:true}));
  assert.equal(JSON.parse(await readFile(statePath)).assetApplied,assetApplied);
});

test('a lost gateway acknowledgement rechecks without writes and restore reconnects modules before restoring bindings',async t=>{
  const {workspace,options,source,calls,writes,flags,hardware}=await fixture(t,{configured:true});
  await authorize(workspace);
  await authorizeAutomation(workspace);
  const draft=await removeModules(workspace,[3,4,6]);
  flags.uncertainAck=true;
  const failed=await workspace.modulePreparation(apply(draft.revision));
  assert.equal(failed.gatewayDeployment.phase,'recovery-required');
  assert.equal(failed.gatewayDeployment.canRecheck,true);
  assert.ok(hardware.profiles.every(profile=>profile.module.every(module=>module.serialNo===retainedDot)));
  const restarted=createNativeWorkspace(options),callsBeforeRecheck=calls.length;
  const rechecked=await restarted.modulePreparation(follow(failed,'recheck-gateway'));
  assert.equal(rechecked.gatewayDeployment.phase,'verification-required');
  assert.ok(calls.slice(callsBeforeRecheck).every(call=>call.act===30730));
  flags.uncertainAck=false;
  const callsBeforeRestore=calls.length;
  const restored=await restarted.modulePreparation(follow(rechecked,'restore-gateway'));
  assert.equal(restored.gatewayDeployment.phase,'verification-required');
  assert.deepEqual(calls.slice(callsBeforeRestore).filter(call=>[1108,30300].includes(call.act)).map(call=>call.act),[30300,1108]);
  assert.deepEqual(writes[1].canGateway.endpoints.map(endpoint=>endpoint.serialNumber),[dot,sense,knob,retainedDot]);
  assert.deepEqual(hardware.profiles,profileRequest(source));
  await restarted.modulePreparation(follow(restored,'verify-gateway',{modulesVerified:true}));
  const final=await restarted.review();
  assert.equal(final.phase,'ready');
  assert.equal(final.gatewayLocal.pending,true);
  assert.deepEqual(final.modules.modules.map(module=>module.id),[7]);
  assert.deepEqual(final.appliedModules.modules.map(module=>module.id),[3,4,6,7]);
});

test('a lost profile acknowledgement prevents gateway changes and requires explicit restore after restart',async t=>{
  const {workspace,options,source,calls,writes,flags,hardware}=await fixture(t,{configured:true});
  await authorize(workspace);
  await authorizeAutomation(workspace);
  const draft=await removeModules(workspace,[4]);
  flags.uncertainProfileAck=true;
  const failed=await workspace.modulePreparation(apply(draft.revision));
  assert.equal(failed.gatewayDeployment.phase,'recovery-required');
  assert.equal(failed.gatewayDeployment.canRecheck,false);
  assert.equal(writes.length,0);
  assert.equal(calls.filter(call=>call.act===1108).length,1);
  const restarted=createNativeWorkspace(options);
  await assert.rejects(restarted.modulePreparation(follow(failed,'recheck-gateway')),/Restore the previous gateway and profiles/);
  await assert.rejects(restarted.modulePreparation(follow(failed,'verify-gateway',{modulesVerified:true})),/Test the connected modules/);
  flags.uncertainProfileAck=false;
  const restored=await restarted.modulePreparation(follow(failed,'restore-gateway'));
  assert.equal(restored.gatewayDeployment.phase,'verification-required');
  assert.deepEqual(hardware.profiles,profileRequest(source));
  await restarted.modulePreparation(follow(restored,'verify-gateway',{modulesVerified:true}));
  assert.equal((await restarted.review()).phase,'ready');
});

test('mesh removals and external widget dependencies gate gateway deployment',async t=>{
  const mesh=await fixture(t,{mesh:true}),wired=await fixture(t,{widget:true});
  await authorize(mesh.workspace);
  const meshView=await removeModules(mesh.workspace,[4]);
  assert.equal(meshView.gatewayLocal.deploymentAvailable,false);
  await assert.rejects(mesh.workspace.modulePreparation(apply(meshView.revision)),/Only fresh wired/);
  const first=await authorize(wired.workspace);
  await assert.rejects(wired.workspace.edit('remove-module',{revision:first.revision,moduleId:4,confirm:true}),/Remove the widget references/);
  await wired.workspace.edit('remove-widget',{revision:first.revision,profileId:1,id:5});
  const draft=await removeModules(wired.workspace,[4]);
  await authorizeAutomation(wired.workspace);
  await assert.rejects(wired.workspace.modulePreparation(apply(draft.revision)),/Reset local changes or import a saved project/);
  assert.equal(wired.calls.length+mesh.calls.length,0);
  const reset=await wired.workspace.edit('reset',{revision:draft.revision});
  const widgetRemoved=await wired.workspace.edit('remove-widget',{revision:reset.revision,profileId:1,id:5});
  const widgetApplied=await wired.workspace.deploy({revision:widgetRemoved.revision,authorityConfirmed:true});
  assert.equal(widgetApplied.dirty,false);
  const removal=await removeModules(wired.workspace,[4]);
  const attempted=await wired.workspace.modulePreparation(apply(removal.revision));
  assert.equal(attempted.gatewayDeployment.phase,'verification-required');
});

test('a mixed gateway change preserves unrelated automation drafts without blocking registration',async t=>{
  const {workspace,calls}=await fixture(t,{second:true});
  await authorize(workspace);
  let automation=await workspace.automation();
  automation=await workspace.automation('confirm-baseline',{revision:automation.revision,confirm:true,completeBaselineConfirmed:true});
  const added=await addVivos(workspace);
  await workspace.edit('remove-module',{revision:added.revision,moduleId:4,confirm:true});
  automation=await workspace.automation();
  automation=await workspace.automation('add',{revision:automation.revision,name:'Local rule',fromProfileId:1,toProfileId:5,actions:[{type:'DELAY',seconds:1}]});
  const {revision}=await workspace.review();
  const result=await workspace.modulePreparation(apply(revision));
  await workspace.modulePreparation(follow(result,'verify-gateway',{modulesVerified:true}));
  const final=await workspace.automation();
  assert.equal(final.dirty,true);
  assert.equal(final.rules[0].name,'Local rule');
  assert.equal(final.appliedRules.length,0);
  assert.equal(calls.some(call=>call.act===30500),false);
});

test('automation references block local removal while present and block gateway deployment until rule cleanup is verified',async t=>{
  const {workspace,writes}=await fixture(t,{configured:true});
  await authorize(workspace);
  let automation=await workspace.automation();
  automation=await workspace.automation('confirm-baseline',{revision:automation.revision,confirm:true,completeBaselineConfirmed:true});
  const property=automation.triggerCatalog.properties[0];
  automation=await workspace.automation('add',{revision:automation.revision,name:'Sense rule',
    trigger:{type:'DEVICE_STATE',moduleId:4,property:property.id,from:property.options[0].value,to:property.options[1].value},actions:[{type:'DELAY',seconds:1}]});
  automation=await workspace.automation('deploy',{revision:automation.revision,confirm:true,authorityConfirmed:true});
  automation=await workspace.automation('verify',{revision:automation.revision,confirm:true});
  const referenced=await workspace.review();
  await assert.rejects(workspace.edit('remove-module',{revision:referenced.revision,moduleId:4,confirm:true}),/Remove the automation references/);
  automation=await workspace.automation('remove',{revision:automation.revision,id:automation.rules[0].id});
  const draft=await removeModules(workspace,[4]);
  await assert.rejects(workspace.modulePreparation(apply(draft.revision)),/remove applied rule references/);
  automation=await workspace.automation();
  assert.equal(automation.profilesDirty,false);
  automation=await workspace.automation('deploy',{revision:automation.revision,confirm:true,authorityConfirmed:true,confirmEmpty:true});
  await workspace.automation('verify',{revision:automation.revision,confirm:true});
  const {revision}=await workspace.review();
  const result=await workspace.modulePreparation(apply(revision));
  assert.equal(result.gatewayDeployment.phase,'verification-required');
  assert.equal(writes.length,1);
});
