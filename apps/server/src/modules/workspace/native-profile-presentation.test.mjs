import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setNativeProfilePresentation} from './native-profile-presentation.mjs';
import {summarizeNativeProject,previewNativeProfiles} from '@ultra-craft/corebar/native-project';
import {buildNativeWidgetAssets} from './native-plugin.mjs';
import {readBoundedZip} from './native-assets.mjs';

async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'ultra-profile-icon-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'project.umpf');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,PRIMARY KEY(owner_id,file_name))');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile','true',JSON.stringify({name:'Home',icon:'',preferred:true,showName:false,opaque:{keep:1}}),JSON.stringify({unrelated:'keep'}),0);db.close();
  const entries=readBoundedZip(await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/zoom-v1.0.0.zip',import.meta.url)));
  return {path,icons:[...entries].filter(([name])=>name.endsWith('.png')).map(([,bytes])=>bytes)};
}
test('profile appearance preserves metadata and builds content-addressed PNG assets across replacement and removal',async t=>{
  const {path,icons}=await fixture(t);setNativeProfilePresentation(path,{id:1,showName:true,iconPng:icons[0].toString('base64')});
  const first=previewNativeProfiles(path).request.data[0],archive=readBoundedZip(buildNativeWidgetAssets(path));
  assert.equal(first.showName,true);assert.deepEqual(archive.get(first.icon.slice(7)),icons[0]);assert.equal(summarizeNativeProject(path).profiles[0].hasIcon,true);
  const next=icons.find(icon=>!icon.equals(icons[0]));assert.ok(next);setNativeProfilePresentation(path,{id:1,iconPng:next.toString('base64')});
  const second=previewNativeProfiles(path).request.data[0];assert.notEqual(second.icon,first.icon);assert.equal(second.showName,true);
  assert.deepEqual(readBoundedZip(buildNativeWidgetAssets(path)).get(second.icon.slice(7)),next);
  setNativeProfilePresentation(path,{id:1,showName:false,clearIcon:true});assert.equal(readBoundedZip(buildNativeWidgetAssets(path)).size,0);
  const db=new DatabaseSync(path);const row=db.prepare('SELECT columns,data FROM json_store WHERE id=1').get();assert.deepEqual(JSON.parse(row.columns).opaque,{keep:1});assert.equal(JSON.parse(row.data).unrelated,'keep');assert.equal(db.prepare('SELECT count(*) AS count FROM file_store').get().count,1);db.close();
});
test('malformed icons and missing or mismatched attachments fail without losing profile settings',async t=>{
  const {path,icons}=await fixture(t);const before=await readFile(path);
  for(const input of [{showName:'true'},{iconPng:'bad'},{iconPng:icons[0].toString('base64'),clearIcon:true},{iconPng:Buffer.from('not png').toString('base64')}])assert.throws(()=>setNativeProfilePresentation(path,{id:1,...input}));
  assert.deepEqual(await readFile(path),before);setNativeProfilePresentation(path,{id:1,iconPng:icons[0].toString('base64')});
  const db=new DatabaseSync(path);db.prepare('UPDATE file_store SET data=?').run(icons.find(icon=>!icon.equals(icons[0])));assert.throws(()=>buildNativeWidgetAssets(path),/integrity/);db.exec('DELETE FROM file_store');assert.throws(()=>buildNativeWidgetAssets(path),/attachment/);db.close();
});
