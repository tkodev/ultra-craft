import test from 'node:test';import assert from 'node:assert/strict';
import {discoverWiredModules} from './corebar-module-discovery.mjs';
const event=(data={})=>({act:30102,code:200,data:{interfaceType:'can',serialNumber:'0011223344556677',productId:268435458,netId:3,workMode:0,extraConfig:{private:'hidden'},...data}});
function fixture({startFails=false,stopFails=false}={}){let listener,removed=false;const calls=[];return {calls,get removed(){return removed;},emit:e=>listener(e),session:{subscribe:fn=>{listener=fn;return()=>{removed=true;};},request:async(act,data)=>{calls.push({act,data});if(act===30100&&startFails||act===30101&&stopFails)throw Error('private transport detail');return {code:200};}}};}
test('wired discovery deduplicates identity, strips private data and always stops',async()=>{
 const f=fixture(),result=await discoverWiredModules(f.session,[{id:9,serialNo:'0011223344556677',productId:268435458}],{wait:async ms=>{assert.equal(ms,5000);f.emit(event());f.emit(event());f.emit(event({interfaceType:'mesh'}));f.emit({act:30104});}});
 assert.equal(result.complete,true);assert.equal(result.modules.length,1);assert.equal(result.modules[0].moduleId,9);assert.equal(result.modules[0].configured,true);assert.equal(result.modules[0].kind,'knob-key');assert.equal(JSON.stringify(result).includes('0011223344556677'),false);assert.equal(JSON.stringify(result).includes('hidden'),false);assert.deepEqual(f.calls,[{act:30100,data:'can'},{act:30101,data:null}]);assert.equal(f.removed,true);
});
test('failed starts, waits and stops cannot become successful discovery',async()=>{
 for(const options of [{startFails:true},{stopFails:true},{}]){const f=fixture(options),result=await discoverWiredModules(f.session,[],{wait:async()=>{if(!options.startFails&&!options.stopFails)throw Error('interrupted');}});assert.equal(result.complete,false);assert.equal(result.stopped,!options.stopFails);assert.equal(f.calls.at(-1).act,30101);assert.equal(f.removed,true);assert.ok(!JSON.stringify(result).includes('private transport'));}
});
test('conflicting, malformed and excessive discovery records make a scan incomplete',async()=>{
 const f=fixture(),result=await discoverWiredModules(f.session,[],{wait:async()=>{f.emit(event());f.emit(event({netId:4}));f.emit({act:30102});for(let i=0;i<130;i++)f.emit(event({serialNumber:i.toString(16).padStart(16,'0')}));}});
 assert.equal(result.complete,false);assert.equal(result.conflicting,true);assert.ok(result.rejected>0);assert.equal(result.modules.length,128);assert.equal(f.removed,true);
});

test('private discovery callback receives validated identities only after a complete stopped scan',async()=>{
 const f=fixture(),records=[];const result=await discoverWiredModules(f.session,[],{wait:async()=>f.emit(event({extraConfig:null})),onComplete:items=>records.push(items)});
 assert.equal(records.length,1);assert.equal(records[0][0].data.serialNumber,'0011223344556677');assert.ok(!JSON.stringify(result).includes('0011223344556677'));
 const failed=fixture({stopFails:true});await discoverWiredModules(failed.session,[],{wait:async()=>failed.emit(event()),onComplete:items=>records.push(items)});assert.equal(records.length,1);
});
