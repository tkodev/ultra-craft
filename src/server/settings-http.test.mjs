import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createApp} from './index.mjs';import {readConfig} from './config.mjs';
test('settings routes enforce origin and size checks and hide private errors',async t=>{
 const calls=[];const hardwareSettings={review:async()=>({inventory:[]}),change:async(action,body)=>{calls.push({action,body});if(action==='screensaver')throw Error('private identity');return {state:'applied'};}};
 const artifactsDirectory=await mkdtemp(join(tmpdir(),'settings-http-'));t.after(()=>rm(artifactsDirectory,{recursive:true,force:true}));
 const server=createApp(readConfig({}),{artifactsDirectory,hardwareSettings});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));const base=`http://127.0.0.1:${server.address().port}`;
 const post=(action,body,origin=base)=>fetch(base+'/api/settings/'+action,{method:'POST',headers:{Origin:origin},body});
 assert.equal((await post('sensitivity','{}','https://other.test')).status,403);assert.equal((await post('sensitivity','x'.repeat(10001))).status,400);assert.equal(calls.length,0);
 assert.equal((await post('sensitivity','{"confirm":true}')).status,200);assert.equal(calls[0].body.confirm,true);
 assert.equal((await post('restart','{"confirm":true,"revision":"r"}')).status,200);assert.deepEqual(calls.at(-1),{action:'restart',body:{confirm:true,revision:'r'}});
 const error=await post('screensaver','{}');assert.equal(error.status,400);assert.equal((await error.text()).includes('private identity'),false);
 for(const path of ['/settings','/settings.mjs','/action-sequence.mjs','/constants/settings.mjs','/api/settings'])assert.equal((await fetch(base+path)).status,200);
});

test('fresh setup returns guidance without opening a hardware session',async t=>{
 const corebarManager={withSession(){throw Error('unexpected hardware access');}};
 const artifactsDirectory=await mkdtemp(join(tmpdir(),'fresh-settings-'));t.after(()=>rm(artifactsDirectory,{recursive:true,force:true}));
 const server=createApp(readConfig({}),{artifactsDirectory,corebarManager,store:{close(){}}});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base=`http://127.0.0.1:${server.address().port}`;
 for(const route of ['/api/workspace','/api/settings']){const r=await fetch(base+route);assert.equal(r.status,200);assert.deepEqual(await r.json(),{configured:false});}
});
