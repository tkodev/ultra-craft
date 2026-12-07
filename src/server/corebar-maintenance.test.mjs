import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createCorebarMaintenance} from './corebar-maintenance.mjs';
async function fixture(t){const directory=await mkdtemp(join(tmpdir(),'ultra-restart-'));t.after(()=>rm(directory,{recursive:true,force:true}));let time=100000,fail=false;const calls=[],project={revision:'r',authorityConfirmed:true,sourceChanged:false,phase:'ready',dirty:false,automation:{phase:'ready',dirty:false}},operations={active:false,runtime:{enabled:false,working:false},metrics:{enabled:false,working:false}};
 const options={directory,workspace:{review:async()=>project,deviceIdentity:async()=>'private-serial'},operationStatus:async()=>operations,now:()=>time,device:{withSession:async(fn,identity)=>{assert.equal(identity.serialNo,'private-serial');return fn({request:async(...args)=>{calls.push(args);if(fail)throw Error('lost private details');return {code:200};}});}}};
 return {options,project,operations,calls,fail:()=>fail=true,advance:()=>time+=60001,service:createCorebarMaintenance(options)};
}
test('normal restart sends one identity-bound command and retains cooldown across server restart',async t=>{
 const f=await fixture(t);assert.equal((await f.service.review()).canRestart,true);await assert.rejects(f.service.restart({revision:'r'}),/Confirm/);assert.equal(f.calls.length,0);
 const result=await f.service.restart({revision:'r',confirm:true});assert.equal(result.state,'acknowledged');assert.equal(result.canRestart,false);assert.deepEqual(f.calls,[[20100,null]]);assert.equal(JSON.stringify(result).includes('private'),false);
 const restarted=createCorebarMaintenance(f.options);await assert.rejects(restarted.restart({revision:'r',confirm:true}),/Wait/);assert.equal(f.calls.length,1);f.advance();assert.equal((await restarted.review()).canRestart,true);
});
test('lost reboot acknowledgements stay uncertain and never retry the command',async t=>{
 const f=await fixture(t);f.fail();const result=await f.service.restart({revision:'r',confirm:true});assert.equal(result.state,'uncertain');assert.equal(f.calls.length,1);assert.match(result.lastResult,/never retried automatically/);assert.equal(JSON.stringify(result).includes('private'),false);assert.equal((await createCorebarMaintenance(f.options).review()).state,'uncertain');
});
test('restart refuses stale, dirty or recovering configuration and active Mac work before any write',async t=>{
 const f=await fixture(t),input={revision:'r',confirm:true};await assert.rejects(f.service.restart({...input,revision:'old'}));
 for(const [object,key,value]of [[f.project,'authorityConfirmed',false],[f.project,'sourceChanged',true],[f.project,'dirty',true],[f.project,'phase','recovery-required'],[f.project.automation,'dirty',true],[f.project.automation,'phase','awaiting-verification'],[f.operations,'active',true],[f.operations.runtime,'enabled',true],[f.operations.runtime,'working',true],[f.operations.metrics,'enabled',true],[f.operations.metrics,'working',true]]){const original=object[key];object[key]=value;await assert.rejects(f.service.restart(input));object[key]=original;}
 assert.deepEqual(f.calls,[]);assert.equal((await f.service.review()).state,'idle');
});
