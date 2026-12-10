import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../app.ts';
import { readConfig } from '../../config.mjs';

test('native HTTP routes enforce origin, body limits, revisions, and close legacy mutation paths',async t=>{
  const calls=[];
  const workspace={saveDraft:async input=>{calls.push(input);return {configured:true,phase:'ready'};},review:async()=>({configured:true}),deploy:async input=>{calls.push(input);return {phase:'ready'};},saveProfile:async input=>{calls.push(input);return {phase:'ready',lastResult:'Profile saved locally. CoreBAR has not changed.'};},edit:async()=>{throw new Error('private database detail');}};
  const server=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace:workspace});
  await server.listen({port:0,host:'127.0.0.1'});
  t.after(()=>server.close());
  const base=`http://127.0.0.1:${server.server.address().port}`;
  const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body});
  assert.equal((await post('/api/workspace/deploy','{}',{Origin:'https://foreign.example'})).status,403);
  assert.equal((await post('/api/workspace/deploy','x'.repeat(10001))).status,400);
  assert.equal((await post('/api/workspace/save-profile','{}',{Origin:'https://foreign.example'})).status,403);
  assert.equal((await post('/api/workspace/save-profile','x'.repeat(10001))).status,400);
  assert.equal((await post('/api/native-project/create','{"name":"Bypass"}')).status,405);
  assert.equal(calls.length,0);
  const payload={revision:'reviewed-hash',authorityConfirmed:true,profileId:2};
  assert.equal((await post('/api/workspace/deploy',JSON.stringify(payload),{Origin:base})).status,200);
  assert.deepEqual(calls,[payload]);
  const local=await post('/api/workspace/save-profile','{"revision":"reviewed-hash"}',{Origin:base});
  assert.equal(local.status,200);assert.equal((await local.json()).lastResult,'Profile saved locally. CoreBAR has not changed.');
  assert.deepEqual(calls,[payload,{revision:'reviewed-hash'}]);
  assert.equal((await post('/api/workspace/save-draft','{}',{Origin:'https://foreign.example'})).status,403);
  const draft={revision:'draft-revision',profileId:2};
  assert.equal((await post('/api/workspace/save-draft',JSON.stringify(draft),{Origin:base})).status,200);
  assert.deepEqual(calls.at(-1),draft);
  const failed=await post('/api/workspace/rename','{}');
  assert.equal(failed.status,400);assert.equal((await failed.text()).includes('private database detail'),false);
});

test('profile appearance has a bounded upload allowance without broadening other workspace requests',async t=>{
 const calls=[];const workspace={edit:async(action,input)=>{calls.push({action,input});return {phase:'ready'};}};
 const server=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace:workspace});await server.listen({port:0,host:'127.0.0.1'});t.after(()=>server.close());
 const base=`http://127.0.0.1:${server.server.address().port}`,send=(action,input)=>fetch(base+'/api/workspace/'+action,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(input)});
 const payload={id:1,revision:'r',iconPng:'A'.repeat(15000)};assert.equal((await send('profile-presentation',payload)).status,200);assert.deepEqual(calls,[{action:'profile-presentation',input:payload}]);
 assert.equal((await send('profile-presentation',{iconPng:'A'.repeat(710001)})).status,400);assert.equal((await send('rename',payload)).status,400);assert.equal(calls.length,1);
 for(const action of ['add-shortcut-widget','add-host-widget','configure-host-widget']){const input={revision:'r',payload:{action:'execCmd',params:{cmd:'printf safe'}}};assert.equal((await send(action,input)).status,200);assert.deepEqual(calls.at(-1),{action,input});}
});

test('profile sync metadata uses the reserved workspace and library writes retain reviewed revisions',async t=>{
 const observation={revision:'draft',deviceRevision:'device',checkedAt:'2026-12-10T00:00:00.000Z',profiles:[{id:'profile_1',name:'Home'}],activeProfileId:'profile_1',changes:[]};
 const calls=[];
 const workspace={profileSync:async()=>observation,deploy:async input=>{calls.push(input);throw Error('Device profiles changed. Sync from device and review the changes again');}};
 const app=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace:workspace});
 await app.listen({port:0,host:'127.0.0.1'});t.after(()=>app.close());
 const base=`http://127.0.0.1:${app.server.address().port}`;
 assert.deepEqual(await (await fetch(base+'/api/workspace/profile-sync')).json(),observation);
 const input={revision:'draft',deviceRevision:'device',scope:'library',profileId:1,authorityConfirmed:true};
 const response=await fetch(base+'/api/workspace/deploy',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(input)});
 assert.equal(response.status,400);
 assert.deepEqual(await response.json(),{error:'Device profiles changed. Sync from device and review the changes again'});
 assert.deepEqual(calls,[input]);
});


test('profile sync exposes known connection failures but hides unexpected private errors', async t => {
 let failure = 'CoreBAR request timed out';
 const workspace = {profileSync:async()=>{throw Error(failure);}};
 const app=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace:workspace});
 t.after(()=>app.close());
 for (const reason of ['CoreBAR request timed out','CoreBAR operation in progress','CoreBAR rejected the request']) {
  failure=reason;
  const response=await app.inject({method:'GET',url:'/api/workspace/profile-sync',headers:{host:'localhost'}});
  assert.equal(response.statusCode,400);
  assert.deepEqual(response.json(),{error:reason});
 }
 failure='Private device credentials';
 const response=await app.inject({method:'GET',url:'/api/workspace/profile-sync',headers:{host:'localhost'}});
 assert.equal(response.statusCode,400);
 assert.doesNotMatch(response.body,/Private device credentials/);
});
