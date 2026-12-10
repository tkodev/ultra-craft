import test from 'node:test';import assert from 'node:assert/strict';
import {readIntegrationTriggers,integrationTriggerSupported} from './automation-integrations.mjs';
const item=(value,label=value)=>({value,label,last:true});
test('audio discovery keeps boolean play-state values distinct from switch states and rejects ambiguous identities',async()=>{
 const session={request:async(act,data)=>({code:200,data:act===30701?(data==='AUDIO_PLAYER'?[item('player','Player')]:[]):act===30702?[item('playState')]:[item('true','Playing'),item('false','Paused')]})};
 const devices=await readIntegrationTriggers(session);assert.deepEqual(devices,[{id:'player',name:'Player',category:'AUDIO_PLAYER',property:'playState',options:[item('false','Paused'),item('true','Playing')].map(({last,...choice})=>choice)}]);
 const trigger={type:'DEVICE_STATE',params:{id:'player',property:'playState',from:'false',to:'true'}};assert.equal(integrationTriggerSupported(trigger,devices),true);
 for(const patch of [{property:'switch'},{from:'off'},{to:true},{to:'false'}])assert.equal(integrationTriggerSupported({...trigger,params:{...trigger.params,...patch}},devices),false);
 assert.deepEqual(await readIntegrationTriggers(session,{ids:['player']}),devices);
 await assert.rejects(readIntegrationTriggers({request:async()=>({code:200,data:[item('duplicate')]})}),/Ambiguous/);
});
test('switch discovery reads advertised state choices and retains no provider secrets',async()=>{
 const calls=[],session={request:async(act,data)=>{calls.push({act,data});return {code:200,data:act===30701?(data==='SWITCH'?[{...item('switch-a','Switch A'),token:'private'}]:[]):act===30702?[item('switch'),item('other')]:[item('off','Off'),item('on','On')]};}};
 const devices=await readIntegrationTriggers(session);assert.deepEqual(calls.map(c=>c.act),[30701,30701,30702,30703]);assert.equal(calls[0].data,'SWITCH');assert.deepEqual(calls[3].data,{id:'switch-a',property:'switch'});assert.equal(JSON.stringify(devices).includes('private'),false);
 const trigger={type:'DEVICE_STATE',params:{id:'switch-a',property:'switch',from:'off',to:'on'}};assert.equal(integrationTriggerSupported(trigger,devices),true);assert.equal(integrationTriggerSupported({...trigger,params:{...trigger.params,to:'off'}},devices),false);assert.equal(integrationTriggerSupported({...trigger,params:{...trigger.params,id:'unknown'}},devices),false);
 await assert.rejects(readIntegrationTriggers(session,{ids:['removed']}),/no longer available/);
});
test('malformed, duplicate and oversized catalogs fail closed; unsupported state schemas are omitted',async()=>{
 for(const data of [[item('a'),item('a')],[item('bad\n')],Array(201).fill(item('a')),[{...item('a'),last:false}]])await assert.rejects(readIntegrationTriggers({request:async()=>({code:200,data})}));
 const session={request:async (act,category)=>({code:200,data:act===30701?(category==='SWITCH'?[item('a')]:[]):act===30702?[item('switch')]:[item('true'),item('false')]})};assert.deepEqual(await readIntegrationTriggers(session),[]);await assert.rejects(readIntegrationTriggers(session,{ids:['a']}),/property/);
});
