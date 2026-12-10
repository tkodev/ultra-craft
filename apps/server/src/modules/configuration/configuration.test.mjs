import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../../app.ts';
import {readConfig} from '../../config.mjs';

async function fixture(t,overrides={}){
 const directory=await mkdtemp(join(tmpdir(),'ultra-config-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 async function project(name,serial='fixture-device'){
  const file=join(directory,name+'.umpf'),db=new DatabaseSync(file);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,"columns" TEXT,data TEXT,sort_id INTEGER)');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  put.run(1,'profile','true',JSON.stringify({name,preferred:true,showName:false,icon:''}),'{}',0);put.run(2,'host',null,JSON.stringify({sn:serial,token:'private-token'}),'{}',0);put.run(3,'profileCbWidget','1',JSON.stringify({name:'Clock'}),JSON.stringify({deploymentData:{id:'clock',type:'TIME',unknown:{keep:true}}}),0);db.close();return {file,bytes:await readFile(file)};
 }
 const initial=await project('Original'),imported=await project('Imported');let server,base;
 const start=async(source=initial.file)=>{server=createApp(readConfig({NATIVE_PROJECT_FILE:source}),{artifactsDirectory:join(directory,'artifacts'),corebarManager:{savedIdentity:async()=>'fixture-device',withSession(){throw Error('No hardware request permitted');}},...overrides});await server.listen({port:0,host:'127.0.0.1'});base=`http://127.0.0.1:${server.server.address().port}`;};
 const stop=()=>server.close();t.after(async()=>{if(server.server.listening)await stop();});await start();
 const get=async path=>{const r=await fetch(base+path);assert.equal(r.status,200,await r.clone().text());return r.json();};
 const post=async(path,body,raw=false,origin=base)=>{const r=await fetch(base+path,{method:'POST',headers:{Origin:origin},body:raw?body:JSON.stringify(body)});return {status:r.status,data:await r.json().catch(()=>null)};};
 return {directory,initial,imported,project,start,stop,get,post,base:()=>base};
}

test('configuration import reviews locally, preserves edits and credentials, persists selection, and returns to prior state',async t=>{
 const f=await fixture(t);let w=await f.get('/api/workspace');
 await f.post('/api/workspace/rename',{id:1,name:'Unsaved to hardware',revision:w.revision});
 const prepared=await f.post('/api/configuration/preview',f.imported.bytes,true);assert.equal(prepared.status,200);assert.equal(prepared.data.association,'matched');assert.equal(prepared.data.profiles[0].name,'Imported');assert.equal(prepared.data.dirty,true);assert.ok(!JSON.stringify(prepared.data).includes('private-token'));assert.ok(!JSON.stringify(prepared.data).includes('fixture-device'));
 assert.equal((await f.get('/api/workspace')).project.profiles[0].name,'Unsaved to hardware');
 const input={...prepared.data,name:'Imported setup',confirm:true};const activated=await f.post('/api/configuration/activate',input);assert.equal(activated.status,200);assert.equal(activated.data.records.length,2);
 w=await f.get('/api/workspace');assert.equal(w.project.profiles[0].name,'Imported');assert.equal(w.authorityConfirmed,false);
 const exported=Buffer.from(await(await fetch(f.base()+'/api/workspace/export')).arrayBuffer());assert.equal(exported.includes(Buffer.from('private-token')),false);assert.deepEqual(await readFile(f.initial.file),f.initial.bytes);
 const selection=join(f.directory,'artifacts/configurations/selection.json');assert.equal((await stat(selection)).mode&0o777,0o600);
 await f.stop();await f.start();assert.equal((await f.get('/api/workspace')).project.profiles[0].name,'Imported');
 let state=await f.get('/api/configuration');assert.equal((await f.post('/api/configuration/activate',{...state,id:'initial',confirm:true})).status,200);
 w=await f.get('/api/workspace');assert.equal(w.project.profiles[0].name,'Unsaved to hardware');assert.equal(w.dirty,true);assert.equal(w.appliedProject.profiles[0].name,'Original');
});

test('invalid imports, missing confirmation, stale previews and foreign requests leave active configuration unchanged',async t=>{
 const f=await fixture(t),original=await f.get('/api/configuration');
 assert.equal((await f.post('/api/configuration/preview',Buffer.from('not SQLite'),true)).status,400);
 assert.equal((await f.post('/api/configuration/preview',f.imported.bytes,true,'https://foreign.test')).status,403);
 const prepared=(await f.post('/api/configuration/preview',f.imported.bytes,true)).data;
 assert.equal((await f.post('/api/configuration/activate',{...prepared,name:'Other'})).status,400);
 const w=await f.get('/api/workspace');await f.post('/api/workspace/rename',{revision:w.revision,id:1,name:'Changed after preview'});
 assert.equal((await f.post('/api/configuration/activate',{...prepared,name:'Other',confirm:true})).status,400);
 assert.equal((await f.get('/api/configuration')).active,original.active);
 assert.equal((await f.get('/api/workspace')).project.profiles[0].name,'Changed after preview');
});

test('fresh setup imports without env changes and reports a different device without pairing it',async t=>{
 const f=await fixture(t);await f.stop();await f.start('');assert.deepEqual(await f.get('/api/workspace'),{configured:false});
 const other=await f.project('Other','other-device');const preview=(await f.post('/api/configuration/preview',other.bytes,true)).data;assert.equal(preview.association,'different');
 assert.equal((await f.post('/api/configuration/activate',{...preview,name:'Other',confirm:true})).status,200);
 assert.equal((await f.get('/api/workspace')).configured,true);
});

test('configuration switching blocks active installs and host actions',async t=>{
 let active=false,enabled=false;const store={status:async()=>({active,runtime:{enabled}}),close(){}};
 const f=await fixture(t,{store});
 const preview=(await f.post('/api/configuration/preview',f.imported.bytes,true)).data;
 active=true;assert.equal((await f.post('/api/configuration/activate',{...preview,name:'New',confirm:true})).status,400);
 active=false;enabled=true;assert.equal((await f.post('/api/configuration/activate',{...preview,name:'New',confirm:true})).status,400);
 assert.equal((await f.get('/api/configuration')).active,'initial');
});

test('workspace rename persists only its label and rejects stale or invalid edits', async t => {
 const f = await fixture(t);
 const selection = await f.get('/api/configuration');
 const workspace = await f.get('/api/workspace');
 const input = { id: selection.active, revision: selection.revision, name: '  My desk  ' };
 assert.equal((await f.post('/api/configuration/rename', input, false, 'https://foreign.test')).status, 403);
 for (const name of ['', '  ', 42, 'x'.repeat(101)]) {
  assert.equal((await f.post('/api/configuration/rename', { ...input, name })).status, 400);
 }
 assert.equal((await f.post('/api/configuration/rename', { ...input, id: 'missing' })).status, 400);
 assert.deepEqual(await f.get('/api/configuration'), selection);
 const renamed = await f.post('/api/configuration/rename', input);
 assert.equal(renamed.status, 200);
 assert.equal(renamed.data.records.find(record => record.id === selection.active).label, 'My desk');
 assert.equal(renamed.data.active, selection.active);
 assert.notEqual(renamed.data.revision, selection.revision);
 assert.equal(renamed.data.workspaceRevision, selection.workspaceRevision);
 const stale = await f.post('/api/configuration/rename', { ...input, name: 'Old edit' });
 assert.equal(stale.status, 400);
 assert.equal(stale.data.error, 'Workspace changed. Close and reopen Rename workspace.');
 assert.deepEqual(await f.get('/api/workspace'), workspace);
 assert.deepEqual(await readFile(f.initial.file), f.initial.bytes);
 await f.stop();
 await f.start();
 assert.deepEqual(await f.get('/api/configuration'), renamed.data);
});
