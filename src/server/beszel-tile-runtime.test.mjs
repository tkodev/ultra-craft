import test from 'node:test';import assert from 'node:assert/strict';
import {createBeszelTileRuntime} from './beszel-tile-runtime.mjs';
const widgets=[{id:3,uid:'tile1',name:'First',systemId:'first',sensor:'cpu'},{id:4,uid:'tile2',name:'Second',systemId:'second',sensor:'package'}];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function fixture(options={}){
 const reads=[],publications=[],inventory=[];
 const runtime=createBeszelTileRuntime({intervalMs:options.intervalMs??10000,workspace:{appliedBeszelTiles:async()=>{inventory.push(true);return {applied:'applied-lease',widgets:options.widgets??widgets};},publishBeszelTiles:async input=>{publications.push(input);await options.publish?.(input,publications.length);}},readMetrics:async input=>{reads.push(input);return options.read?options.read(input):{...input,status:'live',cpu:12};}});
 return {runtime,reads,publications,inventory};
}
test('combined tile runtime is inert until explicit start and reads each applied widget selection separately',async t=>{
 const f=fixture();t.after(()=>f.runtime.close());assert.deepEqual(f.runtime.status(),{enabled:false,working:false,lastResult:null});await pause(10);
 assert.deepEqual(f.reads,[]);assert.deepEqual(f.publications,[]);assert.deepEqual(f.inventory,[]);
 await f.runtime.start();assert.equal(f.runtime.status().enabled,true);assert.deepEqual(f.reads,[{systemId:'first',sensor:'cpu'},{systemId:'second',sensor:'package'}]);
 assert.equal(f.publications.length,1);assert.equal(f.publications[0].lease,'applied-lease');assert.deepEqual(f.publications[0].frames,widgets.map(widget=>({...widget,sample:{systemId:widget.systemId,sensor:widget.sensor,status:'live',cpu:12},stopped:false})));
 await f.runtime.stop();assert.equal(f.runtime.status().enabled,false);assert.equal(f.reads.length,2);assert.deepEqual(f.publications[1].frames,widgets.map(widget=>({...widget,sample:undefined,stopped:true})));assert.match(f.runtime.status().lastResult,/paused/);
 await f.runtime.close();assert.equal(f.publications.length,2);
});
test('one failed Beszel source publishes an unavailable frame without fabricating values or stopping other widgets',async t=>{
 const f=fixture({read:async input=>{if(input.systemId==='first')throw Error('private source failure');return {...input,status:'live',cpu:0};}});t.after(()=>f.runtime.close());
 await f.runtime.start();const [missing,live]=f.publications[0].frames;
 assert.deepEqual(missing.sample,{status:'unavailable',systemId:'first',sensor:'cpu'});assert.equal(missing.stopped,false);assert.equal(live.sample.cpu,0);assert.equal(live.sample.systemId,'second');assert.equal(f.runtime.status().enabled,true);assert.ok(!JSON.stringify(f.runtime.status()).includes('private'));
});
test('initial publication failure stops sharing and stop or close cannot retry the uncertain publication',async()=>{
 const f=fixture({intervalMs:1,publish:async()=>{throw Error('private deployment details');}});
 await assert.rejects(f.runtime.start(),/refresh failed/);assert.equal(f.runtime.status().enabled,false);assert.equal(f.runtime.status().working,false);assert.match(f.runtime.status().lastResult,/Review workspace recovery/);assert.ok(!JSON.stringify(f.runtime.status()).includes('private'));
 await pause(20);await f.runtime.stop();await f.runtime.close();assert.equal(f.publications.length,1);assert.equal(f.reads.length,2);
});
test('later refresh failure cancels the loop without automatic retry or an extra pause deployment',async()=>{
 let failed;const failure=new Promise(resolve=>failed=resolve),f=fixture({intervalMs:2,publish:async(_input,count)=>{if(count===2){failed();throw Error('uncertain write');}}});
 await f.runtime.start();await Promise.race([failure,pause(1000).then(()=>{throw Error('Expected periodic refresh');})]);await pause(20);
 assert.equal(f.runtime.status().enabled,false);assert.equal(f.publications.length,2);await f.runtime.stop();assert.equal(f.publications.length,2);
});
test('empty applied inventory remains stopped and cannot publish frames',async()=>{
 const f=fixture({widgets:[]});await f.runtime.start();await f.runtime.stop();assert.equal(f.runtime.status().enabled,false);assert.deepEqual(f.reads,[]);assert.deepEqual(f.publications,[]);
});
test('stop waits for an active publication, then publishes the paused frame without overlapping writes',async()=>{
 let release,entered;const pending=new Promise(resolve=>entered=resolve),events=[];
 const f=fixture({publish:async(input,count)=>{events.push(input.frames[0].stopped?'paused':'live start');if(count===1){entered();await new Promise(resolve=>release=resolve);events.push('live done');}}});
 const start=f.runtime.start();await pending;const stop=f.runtime.stop();assert.equal(f.runtime.status().working,true);assert.deepEqual(events,['live start']);release();
 // A stop during startup cancels sharing; start reports that it did not remain enabled.
 await assert.rejects(start,/refresh failed/);await stop;assert.deepEqual(events,['live start','live done','paused']);assert.equal(f.runtime.status().enabled,false);assert.equal(f.runtime.status().working,false);
});
