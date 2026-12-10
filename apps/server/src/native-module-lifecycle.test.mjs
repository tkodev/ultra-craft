import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {renameNativeModule} from './native-module-lifecycle.mjs';
import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(),'ultra-module-rename-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const path = join(directory,'project.umpf'), db = new DatabaseSync(path);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
  const insert = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  insert.run(1,'profile',null,JSON.stringify({name:'Home',icon:'',preferred:true,showName:false}),'{}',0);
  insert.run(2,'module',null,JSON.stringify({name:'Sense Cube',sn:'fixture-cube',productId:268435460,gatewayType:'CAN',netId:3,workMode:0,extraConfig:{unknown:true}}),JSON.stringify({profiles:{profile_1:{deployConfig:{tapMode:0},unknown:{preserve:true}}},unknown:'retain bytes'}),0);
  insert.run(3,'profileCbWidget','1','{"name":"Temperature","widgetType":"basic"}',JSON.stringify({moduleUid:'2',deploymentData:{id:'widget',type:'SENSE_CUBE',param:{uid:'2'}}}),0);
  insert.run(4,'automation',null,'{}','{"trigger":{"uid":"2"},"name":"Sense Cube"}',0);
  db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(2,'unknown_asset',Buffer.from('preserve'));
  return {path,db};
}
test('module rename changes only its local name and preserves serialized deployment and references',async t=>{
  const {path,db}=await fixture(t);t.after(()=>db.close());
  const before=db.prepare('SELECT * FROM json_store ORDER BY id').all(),assets=db.prepare('SELECT * FROM file_store').all(),payload=previewNativeProfiles(path).request;
  assert.deepEqual(renameNativeModule(path,{moduleId:2,name:'  Living room cube  '}),{moduleId:2,name:'Living room cube'});
  const expected=before.map(row=>Object.assign(Object.create(null),row));expected[1].columns=JSON.stringify({...JSON.parse(expected[1].columns),name:'Living room cube'});
  assert.deepEqual(db.prepare('SELECT * FROM json_store ORDER BY id').all(),expected);
  assert.deepEqual(db.prepare('SELECT * FROM file_store').all(),assets);assert.deepEqual(previewNativeProfiles(path).request,payload);
});
test('invalid names, wrong record types and unknown module identities leave the project unchanged',async t=>{
  const {path,db}=await fixture(t);t.after(()=>db.close());const before=db.prepare('SELECT * FROM json_store ORDER BY id').all();
  for(const input of [{moduleId:1,name:'Other'},{moduleId:99,name:'Other'},{moduleId:2,name:''},{moduleId:2,name:'  '},{moduleId:2,name:'x'.repeat(101)},{moduleId:2,name:'a\nb'},{moduleId:2,name:'a\u007fb'},{moduleId:'2',name:'Other'}])assert.throws(()=>renameNativeModule(path,input));
  assert.deepEqual(db.prepare('SELECT * FROM json_store ORDER BY id').all(),before);
  db.prepare('UPDATE json_store SET columns=? WHERE id=2').run('{"name":"Unknown"}');assert.throws(()=>renameNativeModule(path,{moduleId:2,name:'Other'}),/identity/);
  assert.equal(db.prepare('SELECT columns FROM json_store WHERE id=2').get().columns,'{"name":"Unknown"}');
});
