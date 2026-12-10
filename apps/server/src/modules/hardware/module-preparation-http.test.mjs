import test from 'node:test';import assert from 'node:assert/strict';
import {createApp} from '../../app.ts';import {readConfig} from '../../config.mjs';
test('module preparation accepts bounded image candidates, rejects foreign/oversized requests and sanitizes errors',async t=>{
 const calls=[];const server=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace:{modulePreparation:async input=>{calls.push(input);if(input.fail)throw Error(input.fail);return {status:'unapplied',deploymentAvailable:false};}}});
 await server.listen({port:0,host:'127.0.0.1'});t.after(()=>server.close());const base=`http://127.0.0.1:${server.server.address().port}`;
 const send=(input,origin=base)=>fetch(base+'/api/workspace/prepare-module',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)});
 const input={revision:'current',operation:'vivo',moduleId:2,layerChanges:[{operation:'save-button',layerId:1,iconPng:'A'.repeat(20000)}]};
 assert.equal((await send(input,'https://foreign.example')).status,403);assert.equal(calls.length,0);
 const ok=await send(input);assert.equal(ok.status,200);assert.equal((await ok.json()).deploymentAvailable,false);assert.deepEqual(calls,[input]);
 const large=await server.inject({method:'POST',url:'/api/workspace/prepare-module',headers:{host:new URL(base).host,origin:base,'content-type':'application/json'},payload:JSON.stringify({...input,padding:'A'.repeat(4*1024*1024)})});assert.equal(large.statusCode,400);assert.equal(calls.length,1);
 const validation=await send({...input,fail:'Vivo image scale must be between 1 and 100'});assert.match((await validation.json()).error,/between 1 and 100/);
 const unknown=await send({...input,fail:'private network password'});assert.equal((await unknown.text()).includes('private network password'),false);
});

test('module lifecycle mutations share the workspace origin and revision contract',async t=>{
 const calls=[];
 const nativeWorkspace={
  async edit(action,input){calls.push({action,input});if(input.revision!=='current')throw Error('Project changed. Refresh before editing');return {phase:'ready'};},
  async modulePreparation(input){calls.push({action:'prepare-module',input});return {status:'gateway-deployment'};},
 };
 const server=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace});
 await server.listen({port:0,host:'127.0.0.1'});t.after(()=>server.close());
 const host=`http://127.0.0.1:${server.server.address().port}`;
 const post=(action,input,origin=host)=>fetch(`${host}/api/workspace/${action}`,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)});
 const order={revision:'current',ids:[4,3]},remove={revision:'current',moduleId:4,confirm:true};
 for(const [action,input] of [['reorder-modules',order],['remove-module',remove],['prepare-module',{revision:'current',operation:'apply-gateway',confirm:true,authorityConfirmed:true}]]){
  assert.equal((await post(action,input,'https://foreign.example')).status,403);
  assert.equal((await post(action,input)).status,200);
  assert.deepEqual(calls.at(-1),{action,input});
 }
 assert.equal(calls.length,3);
 const stale=await post('remove-module',{...remove,revision:'stale'});
 assert.equal(stale.status,400);
 assert.equal((await stale.json()).error,'Project changed. Refresh before editing');
});
