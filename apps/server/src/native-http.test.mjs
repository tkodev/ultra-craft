import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './index.mjs';
import { readConfig } from './config.mjs';

test('native HTTP routes enforce origin, body limits, revisions, and close legacy mutation paths',async t=>{
  const calls=[];
  const workspace={review:async()=>({configured:true}),deploy:async input=>{calls.push(input);return {phase:'ready'};},saveProfile:async input=>{calls.push(input);return {phase:'ready',lastResult:'Profile saved locally. CoreBAR has not changed.'};},edit:async()=>{throw new Error('private database detail');}};
  const server=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace:workspace});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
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
  const failed=await post('/api/workspace/rename','{}');
  assert.equal(failed.status,400);assert.equal((await failed.text()).includes('private database detail'),false);
});

test('profile appearance has a bounded upload allowance without broadening other workspace requests',async t=>{
 const calls=[];const workspace={edit:async(action,input)=>{calls.push({action,input});return {phase:'ready'};}};
 const server=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace:workspace});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base=`http://127.0.0.1:${server.address().port}`,send=(action,input)=>fetch(base+'/api/workspace/'+action,{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify(input)});
 const payload={id:1,revision:'r',iconPng:'A'.repeat(15000)};assert.equal((await send('profile-presentation',payload)).status,200);assert.deepEqual(calls,[{action:'profile-presentation',input:payload}]);
 assert.equal((await send('profile-presentation',{iconPng:'A'.repeat(710001)})).status,400);assert.equal((await send('rename',payload)).status,400);assert.equal(calls.length,1);
 for(const action of ['add-shortcut-widget','add-host-widget','configure-host-widget']){const input={revision:'r',payload:{action:'execCmd',params:{cmd:'printf safe'}}};assert.equal((await send(action,input)).status,200);assert.deepEqual(calls.at(-1),{action,input});}
});
