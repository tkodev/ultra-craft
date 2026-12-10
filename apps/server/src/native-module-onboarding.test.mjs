import {prepareNativeVivoArchive} from './native-vivo-archive.mjs';
import {editNativeVivoLayers} from './native-vivo-edit.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {addNativeWiredModules} from './native-module-onboarding.mjs';import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';import {nativeVivoLayerReview} from './native-vivo-layers.mjs';
const event=(productId,serialNumber,netId)=>({act:30102,code:200,data:{interfaceType:'can',serialNumber,productId,netId,workMode:1}});
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'module-add-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'p.umpf'),db=new DatabaseSync(path);t.after(()=>db.close());db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER); CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');put.run(2,'profile',null,'{"name":"Home","preferred":true,"showName":true,"icon":""}','{}',0);put.run(5,'module',null,JSON.stringify({name:'Dot',sn:'0000000000000005',productId:268435457,gatewayType:'can',netId:51,workMode:1,extraConfig:null}),'{"profiles":{"profile_2":{"deployConfig":[{"keyCode":2,"singleClick":{"actions":[]}}]}},"opaque":true}',0);put.run(8,'module',null,JSON.stringify({name:'Sense',sn:'0000000000000008',productId:268435460,gatewayType:'can',netId:75,workMode:1,extraConfig:null}),'{}',1);db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(5,'private',Buffer.from('preserve'));return {path,db};}
const next=()=>[event(268435458,'000000000000000A',114),event(268435459,'000000000000000b',22)];
test('new Knob and Vivo records retain old modules, profiles and attachments with separate private gateway snapshots',async t=>{const {path,db}=await fixture(t),rows=db.prepare('SELECT * FROM json_store ORDER BY id').all(),files=db.prepare('SELECT * FROM file_store').all(),profiles=previewNativeProfiles(path).request;const result=addNativeWiredModules(path,{discoveries:next()});assert.equal(result.added.length,2);assert.deepEqual(db.prepare('SELECT * FROM json_store WHERE id IN (2,5,8) ORDER BY id').all(),rows);assert.deepEqual(db.prepare('SELECT * FROM file_store').all(),files);assert.deepEqual(previewNativeProfiles(path).request,profiles);assert.equal(result.previousGateway.data.canGateway.endpoints.length,2);assert.equal(result.nextGateway.data.canGateway.endpoints.length,4);assert.equal(result.nextGateway.data.canGateway.endpoints[2].serialNumber,'000000000000000A');assert.equal(result.review.modules[1].mayConfigureWifi,true);assert.equal(JSON.stringify(result.review).includes('000000000000000a'),false);const vivo=nativeVivoLayerReview(path);assert.equal(vivo[0].supported,true);assert.equal(vivo[0].layers[0].widgets.length,0);});
test('duplicate identities and unsupported additions roll back entire batches',async t=>{const {path,db}=await fixture(t),before=db.prepare('SELECT * FROM json_store ORDER BY id').all();for(const edit of [a=>a[1].data.serialNumber=a[0].data.serialNumber,a=>a[1].data.serialNumber='0000000000000005',a=>a[1].data.productId=268435462,a=>a[1].data.interfaceType='mesh',a=>a[1].data.extraConfig={network:'unknown'},a=>a[1].data.netId=0]){const discoveries=next();edit(discoveries);assert.throws(()=>addNativeWiredModules(path,{discoveries}));assert.deepEqual(db.prepare('SELECT * FROM json_store ORDER BY id').all(),before);}assert.throws(()=>addNativeWiredModules(path,{discoveries:[]}));});


test('new Vivo supports the first saved layer edit and archive with CoreBAR hotspot network defaults',async t=>{
 const {path,db}=await fixture(t),result=addNativeWiredModules(path,{discoveries:next()}),vivo=result.added.find(module=>module.kind==='vivo-cube');
 const initial=prepareNativeVivoArchive(path,vivo.id);
 assert.equal(initial.review.layers,1);assert.equal(initial.review.files,1);assert.ok(initial.archive.length>0);
 assert.deepEqual(initial.extraConfig.netConfig,{ssid:'',password:''});
 const edited=editNativeVivoLayers(path,vivo.id,[{operation:'add',name:'System metrics'}]);
 assert.equal(edited.layers.length,2);
 const archive=prepareNativeVivoArchive(path,vivo.id);
 assert.equal(archive.review.layers,2);assert.equal(archive.review.prepared,true);assert.ok(archive.archive.length>0);
 assert.deepEqual(archive.extraConfig.netConfig,{ssid:'',password:''});
 assert.deepEqual(JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=?').get(vivo.id).data).netConfig,{ssid:'',password:''});
 assert.doesNotMatch(nativeVivoLayerReview(path)[0].reason,/no Vivo Cube is available/);
});

test('all supported wired products can be added with empty profiles and separate Vivo configurations', async t => {
 const {path,db} = await fixture(t);
 const profiles = previewNativeProfiles(path).request;
 const discoveries = [
  event(268435457,'000000000000001a',51),
  event(268435458,'000000000000001b',94),
  event(268435459,'000000000000001c',75),
  event(268435459,'000000000000001d',75),
  event(268435460,'000000000000001e',94),
  event(268435461,'000000000000001f',126),
 ];
 const {added,nextGateway} = addNativeWiredModules(path,{discoveries});
 assert.deepEqual(added.map(({kind,address}) => [kind,address]),[
  ['dot-key',1],['knob-key',94],['vivo-cube',2],['vivo-cube',3],['sense-cube',4],['pc-boot-card',126],
 ]);
 const endpoints = nextGateway.data.canGateway.endpoints;
 for (const field of ['uid','serialNumber','netId']) assert.equal(new Set(endpoints.map(endpoint => endpoint[field])).size,endpoints.length);
 assert.deepEqual(previewNativeProfiles(path).request,profiles);

 const [first,second] = added.filter(module => module.kind === 'vivo-cube');
 const stored = id => JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=?').get(id).data);
 assert.notEqual(stored(first.id).dataConfig.layers[0].uniqueId,stored(second.id).dataConfig.layers[0].uniqueId);
 const secondBefore = prepareNativeVivoArchive(path,second.id).archive;
 editNativeVivoLayers(path,first.id,[{operation:'add',name:'System metrics'}]);
 assert.deepEqual(nativeVivoLayerReview(path).map(item => [item.moduleId,item.layers.length]),[[first.id,2],[second.id,1]]);
 assert.deepEqual(prepareNativeVivoArchive(path,second.id).archive,secondBefore);
});
