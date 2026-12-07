import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {createMacMetricsSampler,createNativeMetricsRuntime,validateNativeMetric} from './native-metrics.mjs';

const raw=(ticks={user:100,system:20,idle:200,nice:0})=>({cpuTicks:ticks,MEMORY:45,STORAGE:65,NETWORK:{totalReceived:5000000000,totalSent:10000000000},private:'not returned'});
test('Mac sampler measures CPU tick differences, shares a bounded cache, and retains 64-bit network counters',async()=>{
 let calls=0,clock=0;const outputs=[raw(),raw({user:120,system:30,idle:250,nice:0})];const sampler=createMacMetricsSampler({platform:'darwin',now:()=>clock,wait:async ms=>{clock+=ms;},execute:async(path,args,options)=>{assert.ok(path.endsWith('ultra-craft-host-metrics'));assert.deepEqual(args,[]);assert.equal(options.timeout,2000);calls++;return {stdout:JSON.stringify(outputs.shift()||raw({user:130,system:30,idle:260,nice:0}))};}});
 assert.equal(calls,0);await sampler.check();assert.equal(await sampler.sample('MEMORY'),45);assert.equal(await sampler.sample('CPU'),38);assert.deepEqual(await sampler.sample('NETWORK'),{totalReceived:5000000000,totalSent:10000000000});assert.equal(calls,2);clock+=1000;await Promise.all([sampler.sample('STORAGE'),sampler.sample('MEMORY')]);assert.equal(calls,3);assert.throws(()=>validateNativeMetric('CPU',-1));assert.throws(()=>validateNativeMetric('NETWORK',{totalReceived:Number.MAX_SAFE_INTEGER+1,totalSent:0}));
});

test('missing samples, failed helpers, invalid counters and unsupported platforms never become zero metrics',async()=>{
 let output=raw(),clock=0,fail=false;const sampler=createMacMetricsSampler({platform:'darwin',now:()=>clock,wait:async()=>{},execute:async()=>{if(fail)throw Error('private path');return {stdout:JSON.stringify(output)};}});await sampler.check();delete output.MEMORY;clock=2000;await assert.rejects(()=>sampler.sample('MEMORY'),/unavailable/);output={cpuTicks:{user:-1}};clock=4000;await assert.rejects(()=>sampler.sample('MEMORY'),/Invalid/);fail=true;await assert.rejects(()=>sampler.sample('MEMORY'),/Build the macOS/);await assert.rejects(()=>createMacMetricsSampler({platform:'linux'}).check(),/require macOS/);
});

function runtimeFixture(){let listener,types=['CPU','NETWORK'],serial='paired-corebar',checks=0,samples=0;const replies=[],sessions=[];const sampler={check:async()=>checks++,sample:async type=>{samples++;return type==='NETWORK'?{totalReceived:1,totalSent:2}:30;}};const device={openEvents:async identity=>{assert.deepEqual(identity,{serialNo:'paired-corebar'});const session={closed:false,subscribe(fn){listener=fn;return()=>{listener=null;};},reply(message,code=200,data){replies.push({id:message.id,act:message.act,code,...(data===undefined?{}:{data})});},close(){this.closed=true;},request:async()=>({code:200})};sessions.push(session);return session;}};const runtime=createNativeMetricsRuntime({device,serialNo:async()=>serial,allowedTypes:async()=>types,sampler});return {runtime,sampler,replies,sessions,push:(id,type,payload=null)=>listener({id,act:1000000,data:{type,payload}}),setTypes:v=>types=v,setSerial:v=>serial=v,counts:()=>({checks,samples})};}

test('host metric sharing is opt-in and replies only to freshly permitted paired widget types',async()=>{
 const f=runtimeFixture();assert.deepEqual(f.counts(),{checks:0,samples:0});assert.equal(f.runtime.status().enabled,false);f.setTypes([]);await assert.rejects(()=>f.runtime.start(),/Apply a native/);assert.equal(f.sessions.length,0);f.setTypes(['CPU','NETWORK']);await f.runtime.start();assert.equal(f.runtime.status().enabled,true);
 f.push('plugin','PC_CONTROL',{action:'inputText'});f.push('malformed','CPU',{command:'x'});f.push('absent','MEMORY');await setImmediate();assert.deepEqual(f.replies.map(r=>r.code),[400,403]);assert.equal(f.counts().samples,0);
 f.push('cpu','CPU');await setImmediate();assert.deepEqual(f.replies.at(-1),{id:'cpu',act:1000000,code:200,data:{type:'CPU',payload:30}});f.push('cpu','CPU');await setImmediate();assert.equal(f.counts().samples,1);
 f.setTypes([]);f.push('removed','CPU');await setImmediate();assert.equal(f.replies.at(-1).code,403);f.setTypes(['CPU']);f.setSerial('other-corebar');f.push('changed','CPU');await setImmediate();assert.equal(f.runtime.status().enabled,false);assert.equal(f.counts().samples,1);f.runtime.close();
});

test('removed widgets, stop, and failed samples cannot leak stale metric replies',async()=>{
 const f=runtimeFixture();let complete;f.sampler.sample=()=>new Promise(resolve=>{complete=resolve;});await f.runtime.start();f.push('pending','CPU');await setImmediate();f.setTypes([]);complete(50);await setImmediate();assert.equal(f.replies.at(-1).code,403);
 f.setTypes(['CPU']);f.sampler.sample=async()=>{throw Error('private machine state');};f.push('failure','CPU');await setImmediate();assert.deepEqual(f.replies.at(-1),{id:'failure',act:1000000,code:503});assert.equal(f.runtime.status().lastResult.includes('private'),false);
 f.sampler.sample=()=>new Promise(resolve=>{complete=resolve;});f.push('stop','CPU');await setImmediate();const before=f.replies.length;f.runtime.stop();complete(75);await setImmediate();assert.equal(f.replies.length,before);assert.equal(f.runtime.status().enabled,false);
});
