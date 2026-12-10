import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {reviewNativeModulePreparation,prepareNativeModuleChange} from './native-module-preparation.mjs';

test('replacement review changes only a disposable copy and excludes physical identities',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'module-preparation-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=join(dir,'source.umpf');
 const db=new DatabaseSync(file);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);');
 db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Home"}','{}',0);
 db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(2,'module',null,JSON.stringify({name:'Sense',sn:'0011223344556677',productId:268435460,gatewayType:'can',netId:2,workMode:0,extraConfig:null}),'{}',0);db.close();
 const before=await readFile(file),inventory=reviewNativeModulePreparation(file);assert.equal(inventory.modules[0].canPrepareReplacement,true);
 const result=await prepareNativeModuleChange(file,{operation:'replace-wired',moduleId:2,serialNumber:'8899aabbccddeeff',address:3});
 assert.deepEqual(await readFile(file),before);assert.equal(result.before.address,2);assert.equal(result.after.address,3);assert.equal(result.status,'unapplied');assert.equal(result.deploymentAvailable,false);
 for(const secret of ['0011223344556677','8899aabbccddeeff'])assert.ok(!JSON.stringify(result).includes(secret));
 await assert.rejects(prepareNativeModuleChange(file,{operation:'replace-wired',moduleId:2,serialNumber:'bad',address:3}));assert.deepEqual(await readFile(file),before);
});

test('workspace preparation checks revision and does not open a device session or dirty the workspace',async t=>{
 const {createNativeWorkspace}=await import('../workspace/native-workspace.mjs');
 const dir=await mkdtemp(join(tmpdir(),'module-workspace-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));const source=join(dir,'source.umpf'),db=new DatabaseSync(source);
 db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);');
 const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
 put.run(1,'profile',null,'{"name":"Home","preferred":true,"showName":false,"icon":""}','{}',0);
 put.run(2,'host',null,'{"sn":"fixture-host","token":"private"}','{}',0);
 put.run(3,'module',null,'{"name":"Sense","sn":"0011223344556677","productId":268435460,"gatewayType":"can","netId":3,"workMode":0,"extraConfig":null}','{}',0);db.close();
 let requests=0;const workspace=createNativeWorkspace({source,workingCopy:join(dir,'working.umpf'),directory:join(dir,'state'),device:{withSession(){requests++;throw Error('Unexpected device operation');}}});
 const before=await workspace.review(),bytes=await readFile(join(dir,'working.umpf'));
 await assert.rejects(workspace.modulePreparation({revision:'old',operation:'replace-wired',moduleId:3,serialNumber:'8899aabbccddeeff',address:4}),/Project changed/);
 const result=await workspace.modulePreparation({revision:before.revision,operation:'replace-wired',moduleId:3,serialNumber:'8899aabbccddeeff',address:4});
 assert.equal(result.status,'unapplied');assert.equal(requests,0);assert.deepEqual(await readFile(join(dir,'working.umpf')),bytes);assert.equal((await workspace.review()).revision,before.revision);
});

test('Vivo layer candidate changes reach the archive without changing the active project or exposing network credentials',async t=>{
 const {gunzipSync}=await import('node:zlib');const dir=await mkdtemp(join(tmpdir(),'module-vivo-candidate-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=join(dir,'source.umpf'),db=new DatabaseSync(file);
 db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
 const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');put.run(1,'profile',null,'{"name":"Home"}','{}',0);
 put.run(2,'module',null,JSON.stringify({name:'Vivo',sn:'0011223344556677',productId:268435459,gatewayType:'can',netId:2,workMode:0,extraConfig:null}),JSON.stringify({netConfig:{ssid:'private-ssid',password:'private-password'},dataConfig:{layers:[{id:1,name:'Original',uniqueId:'original',default:true,widgets:[]}]}}),0);db.close();
 const before=await readFile(file),result=await prepareNativeModuleChange(file,{operation:'vivo',moduleId:2,layerChanges:[{operation:'add',name:'Second'},{operation:'default',layerId:2},{operation:'reorder',ids:[2,1]}]});
 assert.deepEqual(await readFile(file),before);const tar=gunzipSync(Buffer.from(result.archiveBase64,'base64')),size=parseInt(tar.toString('ascii',124,136).replaceAll('\0',''),8);assert.deepEqual(JSON.parse(tar.subarray(512,512+size)),{layers:[{id:2,items:[]},{id:1,items:[]}],defaultLayer:2});assert.ok(!JSON.stringify(result).includes('private-'));assert.equal(result.deploymentAvailable,false);
});
