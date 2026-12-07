import test from 'node:test';import assert from 'node:assert/strict';
import {createApp} from './index.mjs';import {readConfig} from './config.mjs';
test('module preparation accepts bounded image candidates, rejects foreign/oversized requests and sanitizes errors',async t=>{
 const calls=[];const server=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace:{modulePreparation:async input=>{calls.push(input);if(input.fail)throw Error(input.fail);return {status:'unapplied',deploymentAvailable:false};}}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));const base=`http://127.0.0.1:${server.address().port}`;
 const send=(input,origin=base)=>fetch(base+'/api/workspace/prepare-module',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)});
 const input={revision:'current',operation:'vivo',moduleId:2,layerChanges:[{operation:'save-button',layerId:1,iconPng:'A'.repeat(20000)}]};
 assert.equal((await send(input,'https://foreign.example')).status,403);assert.equal(calls.length,0);
 const ok=await send(input);assert.equal(ok.status,200);assert.equal((await ok.json()).deploymentAvailable,false);assert.deepEqual(calls,[input]);
 const large=await send({...input,padding:'A'.repeat(4*1024*1024)});assert.equal(large.status,400);assert.equal(calls.length,1);
 const validation=await send({...input,fail:'Vivo image scale must be between 1 and 100'});assert.match((await validation.json()).error,/between 1 and 100/);
 const unknown=await send({...input,fail:'private network password'});assert.equal((await unknown.text()).includes('private network password'),false);
});
