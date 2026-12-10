import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {DatabaseSync} from 'node:sqlite';
import {createNativeWorkspace} from '../workspace/native-workspace.mjs';
async function fixture(t){
 const directory=await mkdtemp(join(tmpdir(),'vivo-status-workspace-'));t.after(()=>rm(directory,{recursive:true,force:true}));const source=join(directory,'source.umpf'),db=new DatabaseSync(source);
 db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
 const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');put.run(1,'profile',null,'{"name":"Home","preferred":true,"showName":false,"icon":""}','{}',0);put.run(2,'host',null,'{"sn":"fixture-host","token":"private-token"}','{}',0);
 put.run(3,'module',null,JSON.stringify({name:'Vivo',sn:'0011223344556677',productId:268435459,gatewayType:'can',netId:3,workMode:0,extraConfig:null}),JSON.stringify({netConfig:{ssid:'private-ssid',password:'private-password'},dataConfig:{layers:[{id:1,name:'Home',uniqueId:'home',default:true,widgets:[]}]}}),0);
 put.run(4,'module',null,JSON.stringify({name:'Sense',sn:'8899aabbccddeeff',productId:268435460,gatewayType:'can',netId:4,workMode:0,extraConfig:null}),'{}',0);db.close();
 const calls=[],sessions=[],options={source,workingCopy:join(directory,'working.umpf'),directory:join(directory,'state'),device:{withSession:async(operation,identity)=>{sessions.push(identity);return operation({request:async(act,input)=>{calls.push({act,input});return {code:200,data:{...input,result:input.propertyId===1?'1.0.0':input.propertyId===9?(1<<16)|101:1}};}});}}};
 const workspace=createNativeWorkspace(options),view=await workspace.review();return {source,options,workspace,view,calls,sessions};
}
test('explicit Vivo status uses project-bound authentication without changing files, revision or local edits',async t=>{
 const f=await fixture(t),before=await readFile(f.options.workingCopy);assert.equal(f.calls.length,0);
 const result=await f.workspace.modulePreparation({revision:f.view.revision,operation:'status-vivo',moduleId:3});
 assert.deepEqual(f.sessions,[{serialNo:'fixture-host'}]);assert.equal(f.calls.length,6);assert.equal(result.status,'device-status');assert.equal(result.complete,true);assert.equal(result.moduleId,3);
 assert.deepEqual(await readFile(f.options.workingCopy),before);const after=await f.workspace.review();assert.equal(after.revision,f.view.revision);assert.equal(after.dirty,false);
 for(const privateValue of ['0011223344556677','private-ssid','private-password','private-token'])assert.ok(!JSON.stringify(result).includes(privateValue));
 const saved=await f.workspace.modulePreparation({revision:after.revision,operation:'vivo',moduleId:3,saveLocal:true,confirmLocal:true,layerChanges:[{operation:'add',name:'Local only'}]});
 const locallyChanged=await readFile(f.options.workingCopy);await f.workspace.modulePreparation({revision:saved.revision,operation:'status-vivo',moduleId:3});assert.deepEqual(await readFile(f.options.workingCopy),locallyChanged);assert.equal((await f.workspace.review()).vivoLocal.pending,true);
});
test('Vivo status rejects stale revisions, non-Vivo modules and changed identity before opening a session',async t=>{
 const f=await fixture(t);for(const input of [{revision:'stale',moduleId:3},{revision:f.view.revision,moduleId:4},{revision:f.view.revision,moduleId:99}])await assert.rejects(f.workspace.modulePreparation({...input,operation:'status-vivo'}));assert.equal(f.sessions.length,0);
 const db=new DatabaseSync(f.options.workingCopy),columns=JSON.parse(db.prepare('SELECT columns FROM json_store WHERE id=3').get().columns);columns.sn='ffeeddccbbaa9988';db.prepare('UPDATE json_store SET columns=? WHERE id=3').run(JSON.stringify(columns));db.close();
 const view=await f.workspace.review();await assert.rejects(f.workspace.modulePreparation({revision:view.revision,moduleId:3,operation:'status-vivo'}),/unchanged Vivo Cube identity/);assert.equal(f.sessions.length,0);
});
test('Vivo status preserves recovery and changed-source guards',async t=>{
 const f=await fixture(t),statePath=join(f.options.directory,'state.json'),state=JSON.parse(await readFile(statePath));await writeFile(statePath,JSON.stringify({...state,phase:'recovery-required'}));
 await assert.rejects(createNativeWorkspace(f.options).modulePreparation({revision:f.view.revision,moduleId:3,operation:'status-vivo'}),/Restore/);assert.equal(f.sessions.length,0);await writeFile(statePath,JSON.stringify(state));
 const db=new DatabaseSync(f.source);db.prepare('UPDATE json_store SET columns=? WHERE id=1').run('{"name":"External edit","preferred":true,"showName":false,"icon":""}');db.close();
 await assert.rejects(f.workspace.modulePreparation({revision:f.view.revision,moduleId:3,operation:'status-vivo'}),/Source project changed/);assert.equal(f.sessions.length,0);
});

test('discovery is revision guarded, project authenticated and leaves the working file unchanged on failure',async t=>{
 const f=await fixture(t),before=await readFile(f.options.workingCopy),calls=[];let unsubscribed=false;
 f.options.device.withSession=async(operation,identity)=>{assert.deepEqual(identity,{serialNo:'fixture-host'});return operation({subscribe:()=>()=>{unsubscribed=true;},request:async(act,data)=>{calls.push({act,data});if(act===30100)throw Error('Connection lost');return {code:200};}});};
 await assert.rejects(f.workspace.modulePreparation({revision:'stale',operation:'discover-wired'}));assert.equal(calls.length,0);
 const result=await f.workspace.modulePreparation({revision:f.view.revision,operation:'discover-wired'});assert.equal(result.complete,false);assert.equal(result.stopped,true);assert.equal(unsubscribed,true);assert.deepEqual(calls,[{act:30100,data:'can'},{act:30101,data:null}]);
 assert.deepEqual(await readFile(f.options.workingCopy),before);assert.equal((await f.workspace.review()).revision,f.view.revision);
 const stopped=await f.workspace.modulePreparation({revision:f.view.revision,operation:'stop-discovery'});assert.equal(stopped.stopped,true);assert.equal(calls.at(-1).act,30101);
});

test('adding discovered modules uses a private fresh scan, keeps both sets and blocks profile apply without hardware writes',async t=>{
 const f=await fixture(t),source=await readFile(f.source),original=await readFile(f.options.workingCopy),calls=[];let listener;
 const events=[{act:30102,code:200,data:{interfaceType:'can',serialNumber:'00000000000000aa',productId:268435458,netId:114,workMode:1}},{act:30102,code:200,data:{interfaceType:'can',serialNumber:'00000000000000bb',productId:268435459,netId:22,workMode:1}}];
 f.options.device.withSession=async operation=>operation({subscribe:fn=>{listener=fn;return()=>{};},request:async(act,data)=>{calls.push({act,data});if(act===30100)events.forEach(listener);return {code:200};}});
 const add={revision:f.view.revision,operation:'add-discovered-wired',confirmLocal:true,identities:['unknown']};
 await assert.rejects(f.workspace.modulePreparation(add),/Scan connected/);
 const scan=await f.workspace.modulePreparation({revision:f.view.revision,operation:'discover-wired'});assert.equal(scan.complete,true);
 assert.equal(JSON.stringify(scan).includes('00000000000000aa'),false);assert.deepEqual(await readFile(f.options.workingCopy),original);
 await assert.rejects(f.workspace.modulePreparation(add),/module from the latest scan/);
 const identities=scan.modules.map(module=>module.identity);
 await assert.rejects(f.workspace.modulePreparation({...add,identities,confirmLocal:false}),/Confirm/);
 await assert.rejects(f.workspace.modulePreparation({...add,identities:[identities[0],identities[0]]}),/Choose discovered/);
 const clock=Date.now;Date.now=()=>clock()+300001;
 try{await assert.rejects(f.workspace.modulePreparation({...add,identities}),/Scan connected/);}finally{Date.now=clock;}
 const added=await f.workspace.modulePreparation({...add,identities:[identities[0]]});
 assert.equal(added.deploymentAvailable,false);assert.equal(added.gatewayLocal.pending,true);assert.equal(added.vivoLocal.pending,false);assert.equal(added.added.length,1);
 assert.equal(JSON.stringify(added).includes('00000000000000aa'),false);
 const view=await f.workspace.review();assert.equal(view.dirty,true);assert.equal(view.modules.modules.length,3);assert.equal(view.appliedModules.modules.length,2);assert.equal(view.gatewayLocal.modules.length,1);assert.deepEqual(await readFile(f.source),source);
 await assert.rejects(f.workspace.modulePreparation({...add,revision:view.revision,identities:[identities[1]]}),/Scan connected/);
 await f.workspace.confirmBaseline({baselineHash:view.baselineHash,authorityConfirmed:true});
 assert.equal(view.gatewayLocal.reason,'The applied project lacks recoverable Vivo gateway configuration');
 await assert.rejects(f.workspace.deploy({revision:view.revision,authorityConfirmed:true}),{message:view.gatewayLocal.reason});
 assert.deepEqual(calls.map(call=>call.act),[30100,30101]);
});
