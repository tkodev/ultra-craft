import test from 'node:test';import assert from 'node:assert/strict';
import {createSelectableMetrics} from './selectable-metrics.mjs';
test('selected Beszel runtime receives only its supported applied metric types and cannot switch while running',async()=>{
 let options,closed=0;const r=createSelectableMetrics({device:{},workspace:{deviceIdentity:async()=> 'host',allowedMetricTypes:async()=>['CPU','MEMORY','STORAGE','NETWORK']},readBeszelMetrics:async()=>({systemId:'host1',status:'live',observedAt:Date.now(),staleAfterMs:180000,cpu:10}),createRuntime:o=>{options=o;let enabled=false;return {status:()=>({enabled}),start:async()=>{await o.sampler?.check();enabled=true;},stop:()=>{enabled=false;},close:()=>{closed++;enabled=false;}};}});
 assert.equal(r.status().enabled,false);await assert.rejects(r.start({source:'unknown'}));
 await r.start({source:'beszel',systemId:'host1'});assert.equal(r.status().source,'beszel');assert.deepEqual(await options.allowedTypes(),['CPU','MEMORY','STORAGE']);assert.equal(await options.sampler.sample('CPU'),10);
 await assert.rejects(r.start({source:'mac'}),/Stop/);await r.stop();await r.start({source:'mac'});assert.equal(options.sampler,undefined);assert.equal(r.status().systemId,null);await r.close();assert.ok(closed>=2);
});

test('deployments without Mac metrics can still start and stop Beszel sharing',async()=>{
 let started=0,stopped=0;
 const runtime={status:()=>({enabled:started>stopped}),start:async()=>{started++;},stop:()=>{stopped++;},close:()=>{}};
 const metrics=createSelectableMetrics({device:{},workspace:{},macMetricsAvailable:false,createRuntime:({sampler})=>{assert.ok(sampler);return runtime;},readBeszelMetrics:async()=>{}});
 await assert.rejects(metrics.start(),/local macOS/);
 await assert.rejects(metrics.start({source:'mac'}),/local macOS/);
 await metrics.start({source:'beszel',systemId:'host1'});
 assert.equal(metrics.status().enabled,true);
 await metrics.stop();assert.equal(metrics.status().enabled,false);
});

 test('temperature follows explicit consent and shutdown waits for startup',async()=>{
 let release,entered;const enteredPromise=new Promise(r=>entered=r),calls=[];
 const temperature={status:()=>({}),start:async()=>{calls.push('temperature start');entered();await new Promise(r=>release=r);},stop:async()=>calls.push('temperature stop'),close:async()=>calls.push('temperature close')};
 const runtime={status:()=>({enabled:false}),start:async()=>calls.push('metrics start'),stop:()=>calls.push('metrics stop'),close:()=>calls.push('metrics close')};
 const r=createSelectableMetrics({temperature,createRuntime:()=>runtime,readBeszelMetrics:async()=>{},workspace:{},device:{}});
 const start=r.start({source:'beszel',systemId:'host1',temperature:true});await enteredPromise;const stop=r.stop();release();await start;await stop;
 assert.deepEqual(calls,['metrics start','temperature start','metrics stop','temperature stop']);
 await r.start({source:'beszel',systemId:'host1'});assert.equal(calls.filter(c=>c==='temperature start').length,1);
 await r.close();await assert.rejects(r.start({source:'mac'}),/closed/);
 });
 test('temperature startup failure closes native sharing',async()=>{
 let closed=false,stopped=false;const r=createSelectableMetrics({temperature:{status:()=>({}),start:async()=>{throw Error('ownership');},stop:async()=>{stopped=true;}},createRuntime:()=>({status:()=>({}),start:async()=>{},close:()=>{closed=true;}}),workspace:{},readBeszelMetrics:async()=>{}});
 await assert.rejects(r.start({source:'beszel',systemId:'host1',temperature:true}),/ownership/);assert.ok(closed&&stopped);
 });

test('combined-only Beszel profiles share and pause without starting native metric sessions or temperature publishing',async()=>{
 const calls=[],frames=[],widgets=[{id:1,systemId:'first',sensor:'cpu'},{id:2,systemId:'second',sensor:'package'}];
 const runtime={status:()=>({enabled:false}),start:async()=>{calls.push('native start');throw Error('No native metrics widgets');},stop:()=>calls.push('native stop'),close:()=>calls.push('native close')};
 const r=createSelectableMetrics({device:{},workspace:{allowedMetricTypes:async()=>[],appliedBeszelTiles:async()=>({applied:'lease',widgets}),publishBeszelTiles:async input=>frames.push(input)},readBeszelMetrics:async selection=>{calls.push(selection);return {...selection,status:'live',cpu:5};},createRuntime:()=>runtime,temperature:{status:()=>({enabled:false}),start:async()=>calls.push('temperature start'),stop:async()=>calls.push('temperature stop'),close:async()=>calls.push('temperature close')}});
 assert.equal(r.status().enabled,false);assert.deepEqual(calls,[]);await r.start({source:'beszel',systemId:'first'});
 assert.equal(r.status().enabled,true);assert.equal(r.status().tiles.enabled,true);assert.equal(calls.includes('native start'),false);assert.equal(calls.includes('temperature start'),false);
 assert.deepEqual(calls.filter(call=>typeof call==='object'),[{systemId:'first',sensor:'cpu'},{systemId:'second',sensor:'package'}]);assert.equal(frames.length,1);
 await assert.rejects(r.start({source:'mac'}),/Stop metrics/);await r.stop();assert.equal(r.status().enabled,false);assert.equal(frames.length,2);assert.ok(frames[1].frames.every(frame=>frame.stopped&&frame.sample===undefined));
 await r.close();assert.equal(frames.length,2);await assert.rejects(r.start({source:'beszel',systemId:'first'}),/closed/);
});

test('combined startup completes before queued stop publishes paused tiles, and does not reuse temperature consent',async()=>{
 let release,entered;const entry=new Promise(resolve=>entered=resolve),events=[],widget={id:1,systemId:'first',sensor:'cpu'};
 const r=createSelectableMetrics({device:{},workspace:{allowedMetricTypes:async()=>[],appliedBeszelTiles:async()=>({applied:'lease',widgets:[widget]}),publishBeszelTiles:async({frames})=>{if(!events.length){events.push('live started');entered();await new Promise(resolve=>release=resolve);events.push('live finished');}else events.push(frames[0].stopped?'paused':'live');}},readBeszelMetrics:async()=>({status:'live'}),createRuntime:()=>({status:()=>({enabled:false}),start:async()=>assert.fail('No native runtime needed'),stop:()=>events.push('native stopped'),close:()=>{}}),temperature:{status:()=>({enabled:false}),start:async()=>events.push('temperature started'),stop:async()=>events.push('temperature stopped'),close:async()=>{}}});
 const start=r.start({source:'beszel',systemId:'first'});await entry;const stop=r.stop();assert.deepEqual(events,['live started']);release();await start;await stop;
 assert.deepEqual(events,['live started','live finished','native stopped','paused','temperature stopped']);assert.equal(r.status().enabled,false);assert.equal(r.status().working,false);await r.close();
});

test('combined publication failure closes native sharing and shutdown does not repeat uncertain tile writes',async()=>{
 let publications=0,closed=0;const r=createSelectableMetrics({device:{},workspace:{allowedMetricTypes:async()=>[],appliedBeszelTiles:async()=>({applied:'lease',widgets:[{id:1,systemId:'first',sensor:'cpu'}]}),publishBeszelTiles:async()=>{publications++;throw Error('uncertain upload');}},readBeszelMetrics:async()=>({status:'live'}),createRuntime:()=>({status:()=>({enabled:false}),start:async()=>assert.fail('No native runtime needed'),stop:()=>{},close:()=>closed++})});
 await assert.rejects(r.start({source:'beszel',systemId:'first'}),/refresh failed/);assert.equal(r.status().enabled,false);assert.equal(publications,1);assert.ok(closed>0);await r.stop();await r.close();assert.equal(publications,1);
});
