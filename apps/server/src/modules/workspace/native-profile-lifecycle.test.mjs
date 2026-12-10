import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nativeProfileDeletionReview,removeNativeProfile} from './native-profile-lifecycle.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'ultra-profile-delete-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'test.umpf'), db = new DatabaseSync(path);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER); CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB)');
  const put = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  put.run(1,'profile','true','{"name":"Home","preferred":true}','{}',0);
  put.run(2,'profile','false','{"name":"Spare","preferred":false}','{}',1);
  put.run(3,'profileCbWidget','1','{"uid":"clock","widgetType":"basic"}','{"typeId":"clock","deploymentData":{"id":"clock","type":"TIME"}}',0);
  put.run(4,'profileCbWidget','2','{"uid":"spare","widgetType":"basic"}','{"typeId":"clock","deploymentData":{"id":"spare","type":"TIME"}}',0);
  put.run(5,'module',null,'{"productId":268435457,"sn":"dot","unknown":true}',JSON.stringify({profiles:{profile_1:{opaque:'keep'},profile_2:{actions:[{value:'profile_2'}]}},foreign:{keep:1}}),0);
  put.run(6,'module',null,'{"productId":268435460,"sn":"sense"}',JSON.stringify({profiles:{profile_1:{deployConfig:[]},profile_2:{deployConfig:[],future:true}},other:'keep'}),1);
  db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(4,'widget_icon',Buffer.from('retained'));
  db.close();
  return path;
}
function withDb(path,fn) { const db = new DatabaseSync(path); try { return fn(db); } finally { db.close(); } }
function rows(path) { return withDb(path,db => db.prepare('SELECT * FROM json_store ORDER BY id').all()); }
function add(path,{id = 10,type = 'future',k1 = null,columns = {},data = {}}) {
  withDb(path,db => db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(id,type,k1,JSON.stringify(columns),JSON.stringify(data),0));
}

test('deletes only the owned profile, placements, and module profile mapping; retains attachments and foreign metadata',t => {
  const path = fixture(t), before = rows(path);
  assert.deepEqual(nativeProfileDeletionReview(path,2),{allowed:true,reason:null});
  const summary = removeNativeProfile(path,{id:2});
  assert.deepEqual(summary.profiles.map(profile => profile.id),[1]);
  const after = rows(path);
  assert.deepEqual(after.filter(row => ![5,6].includes(row.id)),before.filter(row => ![2,4,5,6].includes(row.id)));
  for (const id of [5,6]) {
    const expected = {...before.find(row => row.id === id)}, data = JSON.parse(expected.data);
    delete data.profiles.profile_2;
    expected.data = JSON.stringify(data);
    assert.deepEqual({...after.find(row => row.id === id)},expected);
  }
  assert.equal(withDb(path,db => db.prepare('SELECT count(*) AS n FROM file_store').get().n),1);
});

test('blocks default, last, missing, and invalid profiles without changing records',t => {
  const path = fixture(t), before = rows(path);
  for (const id of [1,999,0,'2']) {
    assert.equal(nativeProfileDeletionReview(path,id).allowed,false);
    assert.throws(() => removeNativeProfile(path,{id}));
  }
  assert.deepEqual(rows(path),before);
  removeNativeProfile(path,{id:2});
  assert.match(nativeProfileDeletionReview(path,1).reason,/last profile/);
});

test('blocks references in automation, unknown rows, keys, columns, numeric profile fields and foreign module metadata',t => {
  const references = [
    {type:'auto',data:{nested:{action:{value:'profile_2'}}}},
    {data:{profile_2:{opaque:true}}},
    {columns:{future:'prefix/profile_2/suffix'}},
    {data:{targetProfileId:2}},
    {data:{profile_ids:['2']}},
    {data:{profiles:{2:{opaque:true}}}},
    {k1:'2'},
    {type:'module',data:{profiles:{profile_1:{actions:[{value:'profile_2'}]}}}},
    {type:'module',data:{profiles:{profile_2:{}},foreign:{value:'profile_2'}}},
  ];
  for (const reference of references) {
    const path = fixture(t);
    add(path,reference);
    const before = rows(path);
    assert.equal(nativeProfileDeletionReview(path,2).allowed,false,JSON.stringify(reference));
    assert.throws(() => removeNativeProfile(path,{id:2}));
    assert.deepEqual(rows(path),before);
  }
});

test('does not confuse profile_20 or unrelated numeric values with profile_2',t => {
  const path = fixture(t);
  add(path,{data:{value:'profile_20',count:2,ids:[2],opaque:'2'}});
  assert.equal(nativeProfileDeletionReview(path,2).allowed,true);
  removeNativeProfile(path,{id:2});
  assert.equal(rows(path).find(row => row.id === 10).data,'{"value":"profile_20","count":2,"ids":[2],"opaque":"2"}');
});

test('blocks malformed module mappings and retained opaque JSON; missing mappings are preserved',t => {
  for (const profiles of [null,[], 'profile_2']) {
    const path = fixture(t);
    add(path,{type:'module',data:{profiles}});
    const before = rows(path);
    assert.match(nativeProfileDeletionReview(path,2).reason,/unsupported profile mapping/);
    assert.throws(() => removeNativeProfile(path,{id:2}));
    assert.deepEqual(rows(path),before);
  }
  const path = fixture(t);
  add(path,{type:'module',data:{metadata:'retain'}});
  removeNativeProfile(path,{id:2});
  assert.equal(rows(path).find(row => row.id === 10).data,'{"metadata":"retain"}');
});

test('mutation rechecks references added after a successful review',t => {
  const path = fixture(t);
  assert.equal(nativeProfileDeletionReview(path,2).allowed,true);
  add(path,{type:'auto',data:{value:'profile_2'}});
  const before = rows(path);
  assert.throws(() => removeNativeProfile(path,{id:2}),/references/);
  assert.deepEqual(rows(path),before);
});

test('ignoring stale native automation references preserves their records and still blocks unknown references',t => {
  const path = fixture(t);
  const options = {ignoreAutomationReferences:true};
  add(path,{type:'auto',data:{target:'profile_2'}});
  assert.equal(nativeProfileDeletionReview(path,2).allowed,false);
  assert.equal(nativeProfileDeletionReview(path,2,options).allowed,true);
  const rule = rows(path).find(row => row.id === 10);
  add(path,{id:11,type:'automation',data:{target:'profile_2'}});
  assert.equal(nativeProfileDeletionReview(path,2,options).allowed,false);
  withDb(path,db => db.prepare('DELETE FROM json_store WHERE id=11').run());
  removeNativeProfile(path,{id:2},options);
  assert.deepEqual(rows(path).find(row => row.id === 10),rule);
});

test('profile deletion blocks unsupported ownership from deleting other rows',t => {
  const path = fixture(t);
  withDb(path,db => db.exec('CREATE TABLE extension(owner_id INTEGER REFERENCES json_store(id) ON DELETE CASCADE); INSERT INTO extension VALUES(2)'));
  const before = rows(path);
  assert.match(nativeProfileDeletionReview(path,2).reason,/unsupported record ownership/);
  assert.throws(() => removeNativeProfile(path,{id:2}),/unsupported record ownership/);
  assert.deepEqual(rows(path),before);
  assert.equal(withDb(path,db => db.prepare('SELECT owner_id FROM extension').get().owner_id),2);
});

test('native schema guard rejects unexpected triggers',t => {
  const path = fixture(t);
  withDb(path,db => db.exec('CREATE TRIGGER unsafe AFTER DELETE ON json_store BEGIN DELETE FROM file_store; END'));
  assert.throws(() => nativeProfileDeletionReview(path,2),/Unsupported native project schema/);
  assert.throws(() => removeNativeProfile(path,{id:2}),/Unsupported native project schema/);
});
