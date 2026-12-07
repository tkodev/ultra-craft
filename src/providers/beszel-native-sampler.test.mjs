import test from 'node:test';import assert from 'node:assert/strict';
import {createBeszelNativeSampler} from './beszel-native-sampler.mjs';
const good={systemId:'arcturus123',status:'live',observedAt:10000,staleAfterMs:180000,cpu:12.6,ram:0,disk:100};
function sampler(sample=good){return createBeszelNativeSampler({systemId:good.systemId,now:()=>11000,readMetrics:async request=>{assert.deepEqual(request,{systemId:good.systemId});return sample;}});}
test('one Beszel system supplies native CPU, memory and disk percentages without Mac sampling',async()=>{
 const s=sampler();await s.check();assert.equal(await s.sample('CPU'),13);assert.equal(await s.sample('MEMORY'),0);assert.equal(await s.sample('STORAGE'),100);
 await assert.rejects(s.sample('NETWORK'),/type is unavailable/);await assert.rejects(s.sample('TEMPERATURE'),/type is unavailable/);
});
test('invalid, unavailable, mismatched, stale and future telemetry never yields a plausible placeholder',async()=>{
 for(const change of [{systemId:'other'},{status:'stale'},{status:'error'},{status:'unconfigured'},{observedAt:null},{observedAt:NaN},{observedAt:-200000},{observedAt:20000},{staleAfterMs:0},{staleAfterMs:180001}])await assert.rejects(sampler({...good,...change}).sample('CPU'),/Fresh Beszel/);
 for(const cpu of [null,undefined,'12',NaN,Infinity,-1,100.1])await assert.rejects(sampler({...good,cpu}).sample('CPU'),/percentage/);
});
test('invalid selections are rejected before any network access',()=>{
 for(const systemId of ['',null,'id" || true','a'.repeat(65)])assert.throws(()=>createBeszelNativeSampler({systemId,readMetrics:async()=>good}),/Choose/);
});
