import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {replaceNativeWiredModule} from './native-module-replacement.mjs';import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';

const serial='0000000000000008',replacement='000000000000000a';
const discovery=()=>({act:30102,code:200,data:{interfaceType:'can',serialNumber:replacement,productId:268435460,workMode:0,netId:10}});
async function fixture(t){
 const directory=await mkdtemp(join(tmpdir(),'ultra-module-replace-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const path=join(directory,'project.umpf'),db=new DatabaseSync(path);t.after(()=>db.close());
 db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
 const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
 put.run(2,'profile',null,'{"name":"Home","preferred":true,"icon":"","showName":false}',JSON.stringify({moduleConfigList:[{serialNo:serial,foreign:true}]}),0);
 put.run(8,'module',null,JSON.stringify({name:'My Sense Cube',sn:serial,productId:268435460,gatewayType:'can',netId:8,workMode:0,extraConfig:null}),JSON.stringify({profiles:{profile_2:{deployConfig:[{mode:0,actions:[]}]}},future:'preserve'}),0);
 put.run(9,'profileCbWidget','2','{"name":"Temperature","widgetType":"basic"}',JSON.stringify({moduleUid:'8',deploymentData:{id:'widget',type:'SENSE_CUBE',param:{uid:'8'}}}),0);
 put.run(11,'automation',null,'{}','{"triggers":[{"type":"DEVICE_STATE","params":{"id":"8"}}]}',0);
 db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(8,'private-attachment',Buffer.from('unchanged'));
 return{path,db};
}
test('same-product replacement preserves stable module UID, user label, actions, widgets, automations and assets',async t=>{
 const {path,db}=await fixture(t),before=db.prepare('SELECT * FROM json_store ORDER BY id').all(),assets=db.prepare('SELECT * FROM file_store').all();
 const originalProfile=previewNativeProfiles(path).request.data;
 const result=replaceNativeWiredModule(path,{moduleId:8,discovery:discovery()});
 const after=db.prepare('SELECT * FROM json_store ORDER BY id').all();
 assert.equal(JSON.parse(after[1].columns).sn,replacement);assert.equal(JSON.parse(after[1].columns).netId,10);
 assert.equal(JSON.parse(after[1].columns).name,'My Sense Cube');assert.equal(after[1].data,before[1].data);
 assert.deepEqual(after.slice(2),before.slice(2));assert.deepEqual(db.prepare('SELECT * FROM file_store').all(),assets);
 assert.equal(JSON.parse(after[0].data).moduleConfigList[0].serialNo,replacement);
 const expected=structuredClone(originalProfile);expected[0].module[0].serialNo=replacement;assert.deepEqual(previewNativeProfiles(path).request.data,expected);
 assert.equal(result.previousGateway.data.canGateway.endpoints[0].serialNumber,serial);
 assert.equal(result.nextGateway.data.canGateway.endpoints[0].serialNumber,replacement);
 assert.equal(result.nextGateway.data.canGateway.endpoints[0].uid,'8');assert.equal(result.review.requiresGatewayDeployment,true);
 assert.ok(!JSON.stringify(result.review).includes(replacement));
});
test('foreign serial references and incompatible discoveries roll back without touching source records',async t=>{
 const {path,db}=await fixture(t);let before=db.prepare('SELECT * FROM json_store').all();
 for(const patch of [{productId:268435459},{interfaceType:'mesh'},{workMode:1},{serialNumber:serial},{extraConfig:{future:true}}]){
  const event=discovery();Object.assign(event.data,patch);assert.throws(()=>replaceNativeWiredModule(path,{moduleId:8,discovery:event}));
  assert.deepEqual(db.prepare('SELECT * FROM json_store').all(),before);
 }
 db.prepare('UPDATE json_store SET data=? WHERE id=11').run(JSON.stringify({opaque:{serial}}));before=db.prepare('SELECT * FROM json_store').all();
 assert.throws(()=>replaceNativeWiredModule(path,{moduleId:8,discovery:discovery()}),/unsupported record/);
 assert.deepEqual(db.prepare('SELECT * FROM json_store').all(),before);
});
test('replacement rejects duplicate gateway addresses before any persisted mutation',async t=>{
 const {path,db}=await fixture(t);
 db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(12,'module',null,JSON.stringify({name:'Dot',sn:'000000000000000c',productId:268435457,gatewayType:'can',netId:10,workMode:0,extraConfig:null}),'{}',1);
 const before=db.prepare('SELECT * FROM json_store').all();assert.throws(()=>replaceNativeWiredModule(path,{moduleId:8,discovery:discovery()}),/network address/);
 assert.deepEqual(db.prepare('SELECT * FROM json_store').all(),before);
});
