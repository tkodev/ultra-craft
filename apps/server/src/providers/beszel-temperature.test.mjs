import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createBeszelTemperaturePublisher} from './beszel-temperature.mjs';
const config={url:'https://ha.example',token:'private-token',systemId:'system123',sensor:'cpu',entityId:'sensor.ultra_craft_beszel_temp',owner:'fixture-owner'};
const sample={systemId:config.systemId,sensor:config.sensor,status:'live',observedAt:1000,staleAfterMs:180000,temperature:0};
async function fixture(t,{initial=null,readMetrics=async()=>sample,patch={},stateStore}={}){
 const dir=await mkdtemp(join(tmpdir(),'ultra-temperature-'));t.after(()=>rm(dir,{recursive:true,force:true}));const configFile=join(dir,'private.json');await writeFile(configFile,JSON.stringify({...config,...patch}),{mode:0o600});let entity=initial;const calls=[];
 const publisher=createBeszelTemperaturePublisher({configFile,stateStore,readMetrics,now:()=>2000,intervalMs:1000,fetchImpl:async(url,options)=>{
  assert.equal(url,'https://ha.example/api/states/'+config.entityId);assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer private-token');assert.ok(options.signal);calls.push({method:options.method,body:options.body&&JSON.parse(options.body)});
  if(options.method==='GET')return new Response(JSON.stringify(entity),{status:entity?200:404});
  entity={entity_id:config.entityId,...JSON.parse(options.body)};return new Response(JSON.stringify(entity));
 }});t.after(()=>publisher.stop().catch(()=>{}));return {publisher,calls,configFile,get entity(){return entity;},set entity(value){entity=value;}};
}
test('database-mode publisher reads its state store even when a legacy file remains',async t=>{
 const reads=[];
 const f=await fixture(t,{patch:{token:'legacy-token'},stateStore:{async readJson(path,options){reads.push({path,options});return config;}}});
 await f.publisher.start({systemId:config.systemId});
 assert.deepEqual(reads,[{path:f.configFile,options:{maxBytes:32768}}]);
 assert.equal(f.entity.state,'0');
});
test('lazy startup creates only owned genuine temperature, preserves zero, and stop marks it unavailable',async t=>{
 const f=await fixture(t);assert.equal(f.calls.length,0);assert.equal(f.publisher.status().enabled,false);await f.publisher.start({systemId:config.systemId});
 assert.equal(f.entity.state,'0');assert.deepEqual(f.entity.attributes,{device_class:'temperature',unit_of_measurement:'°C',friendly_name:'CPU temp',ultra_craft_owner:config.owner,source_observed_at:new Date(1000).toISOString()});assert.equal(f.publisher.status().owned,true);assert.ok(!JSON.stringify(f.publisher.status()).includes(config.token));
 await f.publisher.stop();assert.equal(f.entity.state,'unavailable');assert.equal(f.publisher.status().enabled,false);assert.deepEqual(f.calls.map(c=>c.method),['GET','POST','GET','POST']);const count=f.calls.length;await f.publisher.close();await f.publisher.stop();assert.equal(f.calls.length,count);
});
test('foreign entity cannot be overwritten at startup or shutdown',async t=>{
 const original={entity_id:config.entityId,state:'123',attributes:{ultra_craft_owner:'someone-else'}};
 const f=await fixture(t,{initial:original});await assert.rejects(f.publisher.start({systemId:config.systemId}),/another owner/);assert.deepEqual(f.entity,original);await f.publisher.stop();assert.equal(f.calls.length,1);
 const g=await fixture(t);await g.publisher.start({systemId:config.systemId});g.entity=original;await assert.rejects(g.publisher.stop(),/another owner/);assert.equal(g.calls.filter(c=>c.method==='POST').length,1);
});
test('stale, mismatched, missing and failed telemetry publishes unavailable rather than zero',async t=>{
 for(const value of [{...sample,status:'stale'},{...sample,observedAt:-200000},{...sample,temperature:null},{...sample,systemId:'other'},{...sample,sensor:'disk'},{...sample,observedAt:20000},null]){
  const f=await fixture(t,{readMetrics:async()=>{if(value===null)throw Error('upstream private');return value;}});await f.publisher.start({systemId:config.systemId});assert.equal(f.entity.state,'unavailable');await f.publisher.stop();
 }
});
test('stop cancels an in-flight initial read before it creates an entity',async t=>{
 let release,entered;const reached=new Promise(r=>{entered=r;});const f=await fixture(t,{readMetrics:()=>{entered();return new Promise(r=>{release=r;});}});
 const start=f.publisher.start({systemId:config.systemId});await reached;const stop=f.publisher.stop();release(sample);await start;await stop;assert.equal(f.calls.length,0);assert.equal(f.publisher.status().enabled,false);
});
test('ownership is checked before each periodic write, and deleted owned entities are not recreated on stop',async t=>{
 let count=0;const f=await fixture(t,{readMetrics:async()=>{if(++count>1)throw Error('failed');return sample;}});await f.publisher.start({systemId:config.systemId});await new Promise(r=>setTimeout(r,1100));assert.equal(f.entity.state,'unavailable');assert.equal(f.calls.filter(c=>c.method==='GET').length,2);f.entity=null;await f.publisher.stop();assert.equal(f.entity,null);assert.equal(f.publisher.status().owned,false);
});
test('invalid private configuration and mismatched selected system perform no requests',async t=>{
 for(const patch of [{url:'file:///etc/passwd'},{url:'https://user:pass@ha.example'},{url:'https://ha.example/?token=x'},{owner:''},{entityId:'light.bedroom'},{entityId:'sensor.unowned'},{sensor:''},{token:'secret\nheader'}]){
  const f=await fixture(t,{patch});await assert.rejects(f.publisher.start({systemId:config.systemId}),/Configure/);assert.equal(f.calls.length,0);
 }
 const f=await fixture(t);await assert.rejects(f.publisher.start({systemId:'other'}),/does not match/);assert.equal(f.calls.length,0);
});
