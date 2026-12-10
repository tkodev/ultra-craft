import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {createNativeWorkspace} from '../workspace/native-workspace.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'vivo-deploy-'));t.after(()=>rm(dir,{recursive:true,force:true}));const source=join(dir,'source.umpf'),db=new DatabaseSync(source);
 db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
 const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');put.run(1,'profile',null,'{"name":"Home","preferred":true,"showName":false,"icon":""}','{}',0);put.run(2,'host',null,'{"sn":"fixture-host","token":"private-token"}','{}',0);
 put.run(3,'module',null,JSON.stringify({name:'Vivo',sn:'0011223344556677',productId:268435459,gatewayType:'can',netId:3,workMode:1,extraConfig:null}),JSON.stringify({netConfig:{ssid:'private-network',password:'private-password'},dataConfig:{layers:[{id:1,name:'Home',uniqueId:'home',default:true,widgets:[]}]}}),0);db.close();
 const calls=[],control={cache:true,upload:true,online:true},options={source,workingCopy:join(dir,'working.umpf'),directory:join(dir,'state'),vivoWait:async()=>{},vivoTransport:{verify:async args=>{calls.push({stage:'cache',hash:hash(args.archive)});if(!control.cache)throw Error('secret detail');return {cacheVerified:true,sha256:hash(args.archive)};},upload:async args=>{calls.push({stage:'upload',hash:hash(args.archive)});if(!control.upload)throw Error('secret detail');return {accepted:true,cacheVerified:true,sha256:hash(args.archive)};}},device:{withSession:async(operation,identity)=>{assert.equal(identity.serialNo,'fixture-host');return operation({request:async(act,data)=>{calls.push({act,data});if(act===30730)return {code:200,data:[{serialNo:data[0],online:control.online}]};if(act===30200){if(data.deviceId===0&&control.onlineAfterProbe)control.online=true;return {code:200,data:{...data,result:data.propertyId===1?'1.0':1}};}return {code:200};}},{host:'192.168.1.2'});}}};
 const workspace=createNativeWorkspace(options),view=await workspace.review();await workspace.confirmBaseline({baselineHash:view.baselineHash,authorityConfirmed:true});
 const saved=await workspace.modulePreparation({revision:view.revision,operation:'vivo',moduleId:3,saveLocal:true,confirmLocal:true,layerChanges:[{operation:'add',name:'Work'}]});
 return {options,workspace,calls,control,revision:saved.revision,source};
}
const apply=f=>f.workspace.modulePreparation({revision:f.revision,operation:'apply-vivo',moduleId:3,confirm:true});
test('Vivo apply checks previous cache before writes, waits for status and advances only after explicit display verification',async t=>{
 const f=await fixture(t),before=await readFile(f.options.workingCopy),source=await readFile(f.source),appliedBefore=JSON.parse(await readFile(join(f.options.directory,'state.json'))).applied;
 const result=await apply(f);assert.equal(result.vivoDeployment.phase,'verification-required');assert.equal(result.vivoDeployment.installedResourcesVerified,false);assert.deepEqual(await readFile(f.options.workingCopy),before);
 assert.equal(f.calls[0].stage,'cache');assert.equal(f.calls[1].act,30300);assert.equal(f.calls[2].act,30730);assert.equal(f.calls.filter(c=>c.act===30200).length,6);assert.equal(f.calls.at(-1).stage,'upload');
 assert.equal(JSON.parse(await readFile(join(f.options.directory,'state.json'))).applied,appliedBefore);
 for(const secret of ['0011223344556677','private-network','private-password'])assert.ok(!JSON.stringify(result).includes(secret));
 await assert.rejects(f.workspace.deploy({revision:result.revision,authorityConfirmed:true}),/Vivo display/);await assert.rejects(f.workspace.restore({revision:result.revision,authorityConfirmed:true}),/Vivo display/);
 await assert.rejects(f.workspace.modulePreparation({revision:result.revision,operation:'verify-vivo',confirm:true}),/explicitly confirm/);
 const verified=await f.workspace.modulePreparation({revision:result.revision,operation:'verify-vivo',confirm:true,displayVerified:true});assert.equal(verified.vivoDeployment,null);
 const view=await f.workspace.review();assert.equal(view.phase,'ready');assert.equal(view.dirty,false);assert.equal(view.modules.modules[0].kind,'vivo-cube');assert.equal(view.modules.modules[0].profiles[0].bindings.length,0);assert.deepEqual(await readFile(f.source),source);
 const state=JSON.parse(await readFile(join(f.options.directory,'state.json')));assert.notEqual(state.applied,appliedBefore);assert.deepEqual(await readFile(f.options.workingCopy),await readFile(join(f.options.directory,state.applied,'baseline.umpf')));
});
test('missing baseline cache and unrelated changes prevent all writes and leave local edits intact',async t=>{
 const f=await fixture(t),before=await readFile(f.options.workingCopy);f.control.cache=false;await assert.rejects(apply(f),/previous Vivo upload cache/);assert.equal(f.calls.filter(c=>c.act===30300).length,0);assert.equal((await f.workspace.review()).phase,'ready');assert.deepEqual(await readFile(f.options.workingCopy),before);
 f.control.cache=true;f.calls.length=0;const db=new DatabaseSync(f.options.workingCopy);db.prepare('UPDATE json_store SET columns=? WHERE id=1').run('{"name":"Other","preferred":true,"showName":false,"icon":""}');db.close();f.revision=(await f.workspace.review()).revision;
 await assert.rejects(apply(f),/unrelated project changes/);assert.equal(f.calls.length,0);
});
test('uncertain uploads persist across restart, never retry automatically, and restore requires its own display verification',async t=>{
 const f=await fixture(t);f.control.upload=false;const result=await apply(f);assert.equal(result.vivoDeployment.phase,'recovery-required');assert.equal(f.calls.filter(c=>c.stage==='upload').length,1);
 const restarted=createNativeWorkspace(f.options);assert.equal((await restarted.review()).vivoDeployment.phase,'recovery-required');assert.equal(f.calls.filter(c=>c.stage==='upload').length,1);
 await assert.rejects(restarted.modulePreparation({revision:result.revision,operation:'verify-vivo',confirm:true,displayVerified:true}),/Check the Vivo display/);
 await assert.rejects(restarted.edit('reset',{revision:result.revision}),/Restore/);
 f.control.upload=true;const restored=await restarted.modulePreparation({revision:result.revision,operation:'restore-vivo',confirm:true});assert.equal(restored.vivoDeployment.direction,'restore');assert.equal(restored.vivoDeployment.phase,'verification-required');assert.equal((await restarted.review()).phase,'recovery-required');
 assert.equal(f.calls.filter(c=>c.stage==='cache').length,1);assert.equal(f.calls.at(-1).hash,f.calls[0].hash);
 await restarted.modulePreparation({revision:restored.revision,operation:'verify-vivo',confirm:true,displayVerified:true});const view=await restarted.review();assert.equal(view.phase,'ready');assert.equal(view.dirty,false);assert.deepEqual(await readFile(f.options.workingCopy),await readFile(f.source));
});
test('interrupted Vivo write becomes recoverable and offline module prevents upload after bounded reconnect checks',async t=>{
 const f=await fixture(t);f.control.online=false;const result=await apply(f);assert.equal(result.vivoDeployment.phase,'recovery-required');assert.equal(f.calls.filter(c=>c.act===30730).length,30);assert.equal(f.calls.some(c=>c.stage==='upload'),false);
 const path=join(f.options.directory,'state.json'),state=JSON.parse(await readFile(path));await writeFile(path,JSON.stringify({...state,phase:'applying',vivoDeployment:{...state.vivoDeployment,phase:'applying'}}));
 const count=f.calls.length,restarted=createNativeWorkspace(f.options),view=await restarted.review();assert.equal(view.phase,'recovery-required');assert.equal(view.vivoDeployment.phase,'recovery-required');assert.equal(f.calls.length,count);
});

test('confirmation, baseline authority and unchanged source are required before Vivo network activity',async t=>{
 const f=await fixture(t);
 await assert.rejects(f.workspace.modulePreparation({revision:f.revision,operation:'apply-vivo',moduleId:3}),/Confirm the Vivo/);assert.equal(f.calls.length,0);
 const statePath=join(f.options.directory,'state.json'),state=JSON.parse(await readFile(statePath));await writeFile(statePath,JSON.stringify({...state,authorityConfirmed:false}));
 const unconfirmed=createNativeWorkspace(f.options);await assert.rejects(unconfirmed.modulePreparation({revision:f.revision,operation:'apply-vivo',moduleId:3,confirm:true}),/complete current project baseline/);assert.equal(f.calls.length,0);
 await writeFile(statePath,JSON.stringify(state));const db=new DatabaseSync(f.source);db.prepare('UPDATE json_store SET columns=? WHERE id=1').run('{"name":"Changed source","preferred":true}');db.close();
 await assert.rejects(createNativeWorkspace(f.options).modulePreparation({revision:f.revision,operation:'apply-vivo',moduleId:3,confirm:true}),/Source project changed/);assert.equal(f.calls.length,0);
});

test('external edits during verification cannot be overwritten or marked applied',async t=>{
 const f=await fixture(t),result=await apply(f),statePath=join(f.options.directory,'state.json'),before=JSON.parse(await readFile(statePath));
 const db=new DatabaseSync(f.options.workingCopy);db.prepare('UPDATE json_store SET columns=? WHERE id=1').run('{"name":"External edit","preferred":true,"showName":false,"icon":""}');db.close();const changed=await readFile(f.options.workingCopy),view=await f.workspace.review();
 await assert.rejects(f.workspace.modulePreparation({revision:view.revision,operation:'verify-vivo',confirm:true,displayVerified:true}),/Local project changed/);
 assert.deepEqual(await readFile(f.options.workingCopy),changed);assert.equal(JSON.parse(await readFile(statePath)).applied,before.applied);assert.equal((await f.workspace.review()).vivoDeployment.phase,result.vivoDeployment.phase);
});

test('read-only controller probe refreshes a stale offline flag before display upload',async t=>{
 const f=await fixture(t);f.control.online=false;f.control.onlineAfterProbe=true;
 const result=await apply(f);assert.equal(result.vivoDeployment.phase,'verification-required');
 const probe=f.calls.findIndex(c=>c.act===30200&&c.data.deviceId===0&&c.data.propertyId===8);
 assert.ok(probe>0);assert.equal(f.calls[probe+1].act,30730);assert.equal(f.calls.filter(c=>c.stage==='upload').length,1);assert.equal(f.calls.some(c=>c.act===30201),false);
});

test('uncertain upload can be reconciled read-only after restart, but still requires display confirmation',async t=>{
 const f=await fixture(t);f.control.upload=false;const result=await apply(f);assert.equal(result.vivoDeployment.canRecheck,true);
 const restarted=createNativeWorkspace(f.options),before=await readFile(f.options.workingCopy),uploads=f.calls.filter(c=>c.stage==='upload').length,writes=f.calls.filter(c=>c.act===30300).length;
 f.control.cache=false;await assert.rejects(restarted.modulePreparation({revision:result.revision,operation:'recheck-vivo',confirm:true}));assert.equal((await restarted.review()).vivoDeployment.phase,'recovery-required');
 f.control.cache=true;const checked=await restarted.modulePreparation({revision:result.revision,operation:'recheck-vivo',confirm:true});assert.equal(checked.vivoDeployment.phase,'verification-required');assert.equal(checked.vivoDeployment.installedResourcesVerified,false);assert.deepEqual(await readFile(f.options.workingCopy),before);
 assert.equal(f.calls.filter(c=>c.stage==='upload').length,uploads);assert.equal(f.calls.filter(c=>c.act===30300).length,writes);
 await assert.rejects(restarted.modulePreparation({revision:checked.revision,operation:'verify-vivo',confirm:true}),/explicitly confirm/);
 await restarted.modulePreparation({revision:checked.revision,operation:'verify-vivo',confirm:true,displayVerified:true});assert.equal((await restarted.review()).phase,'ready');
});
test('gateway or reconnect failure before upload cannot use cache reconciliation',async t=>{
 const f=await fixture(t);f.control.online=false;const result=await apply(f);assert.equal(result.vivoDeployment.canRecheck,false);
 await assert.rejects(f.workspace.modulePreparation({revision:result.revision,operation:'recheck-vivo',confirm:true}),/No attempted/);
});
