import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createConnections, loadSavedConnections } from './connections.mjs';
import { readConfig } from './config.mjs';

test('Beszel login saves only the returned token, lists permitted systems and activates telemetry without a restart', async t => {
  const directory=await mkdtemp(join(tmpdir(),'ultra-connect-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const stateFile=join(directory,'connections.json');let loginCalls=0;
  const connections=createConnections(readConfig({}),{stateFile,fetchImpl:async (url,options)=>{
    if(String(url).endsWith('/auth-with-password')) {
      loginCalls++;assert.deepEqual(JSON.parse(options.body),{identity:'user@example.com',password:'fixture-password'});
      return new Response(JSON.stringify({token:'fixture-token',record:{id:'user'}}));
    }
    assert.equal(options.headers.Authorization,'fixture-token');
    if(String(url).includes('/systems/records'))return new Response(JSON.stringify({items:[{id:'abc123',name:'Server',token:'do-not-return'}]}));
    return new Response(JSON.stringify({items:[{created:new Date().toISOString(),stats:{cpu:12,mp:34,t:{cpu:45}}}]}));
  }});t.after(()=>connections.close());
  const publicSettings=await connections.loginBeszel({url:'https://beszel.example.com',identity:'user@example.com',password:'fixture-password'});
  assert.equal(loginCalls,1);assert.ok(!JSON.stringify(publicSettings).includes('fixture-token'));
  const saved=await readFile(stateFile,'utf8');assert.ok(saved.includes('fixture-token'));assert.ok(!saved.includes('fixture-password'));
  assert.equal((await stat(stateFile)).mode&0o777,0o600);
  assert.deepEqual(await connections.beszelSystems(),[{id:'abc123',name:'Server'}]);
  await connections.update('beszel',{systemId:'abc123',sensor:'cpu'});
  const source=(await connections.metrics()).find(source=>source.id==='beszel');
  assert.equal(source.status,'live');assert.equal(source.cpu,12);assert.equal(source.ram,34);assert.equal(source.temperature,45);
  const restored=await loadSavedConnections(readConfig({}),stateFile);assert.equal(restored.beszel.systemId,'abc123');
});
test('invalid settings do not replace an existing connection',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ultra-connect-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const connections=createConnections(readConfig({}),{stateFile:join(directory,'connections.json')});t.after(()=>connections.close());
  await connections.update('beszel',{url:'https://beszel.example.com',token:'secret'});
  await assert.rejects(connections.update('beszel',{url:'file:///etc/passwd'}));
  assert.equal(connections.settings().beszel.url,'https://beszel.example.com');
  await assert.rejects(connections.update('beszel',{systemId:'x" || true'}));
  assert.ok(!JSON.stringify(connections.settings()).includes('secret'));
});

test('widget systems have independent samples, share sensor polls and reject stale connection results',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ultra-multi-'));t.after(()=>rm(directory,{recursive:true,force:true}));let now=Date.now(),calls=0,release;
 const c=createConnections(readConfig({BESZEL_URL:'https://example.com',BESZEL_TOKEN:'private',BESZEL_SYSTEM_ID:'original'}),{stateFile:join(directory,'connections.json'),now:()=>now,fetchImpl:async url=>{
  calls++;const id=new URL(url).searchParams.get('filter').match(/system="(\w+)"/)[1];if(id==='pending')await new Promise(r=>{release=r;});
  return new Response(JSON.stringify({items:[{created:new Date(now).toISOString(),stats:{cpu:id==='first'?12:67,mp:25,t:{cpu:40,disk:30}}}]}));
 }});t.after(()=>c.close());
 const [a,b]=await Promise.all([c.beszelSystemMetrics({systemId:'first',sensor:'cpu'}),c.beszelSystemMetrics({systemId:'second'})]);
 assert.equal(a.cpu,12);assert.equal(a.temperature,40);assert.equal(b.cpu,67);assert.equal(b.temperature,null);
 assert.equal((await c.beszelSystemMetrics({systemId:'first',sensor:'disk'})).temperature,30);assert.equal(calls,2);assert.equal(c.settings().beszel.systemId,'original');assert.ok(!JSON.stringify(a).includes('private'));
 await assert.rejects(c.beszelSystemMetrics({systemId:'x" || true'}));assert.equal(calls,2);
 const pending=c.beszelSystemMetrics({systemId:'pending'});await new Promise(r=>setImmediate(r));await c.update('beszel',{token:'replacement'});release();await assert.rejects(pending,/connection changed/);
 await c.beszelSystemMetrics({systemId:'first'});assert.equal(calls,4);
});
