import test from 'node:test';import assert from 'node:assert/strict';
import {readNativeVivoStatus} from './native-vivo-status.mjs';
const identity={productId:268435459,serialNo:'0011223344556677'};
const values=new Map([[1,'1.0.2'],[2,102],[3,240],[4,1],[6,2],[9,(3<<16)|302]]);
const reply=(input,value=values.get(input.propertyId))=>({code:200,data:{...input,result:value}});

test('Vivo diagnostics read only public proxy fields and decode current selection',async()=>{
 const calls=[];const status=await readNativeVivoStatus({request:async(act,input)=>{calls.push({act,input});return reply(input);}},identity);
 assert.deepEqual(calls.map(call=>[call.act,call.input.deviceId,call.input.propertyId]),[1,2,3,4,6,9].map(id=>[30200,256,id]));
 assert.ok(calls.every(call=>call.input.serialNo===identity.serialNo&&call.input.extra===null));
 assert.equal(status.available,true);assert.equal(status.complete,true);assert.equal(status.readOnly,true);
 assert.deepEqual(status.fields.selection,{available:true,value:{layerId:3,widgetId:302}});assert.equal(status.fields.firmwareName.value,'1.0.2');
 assert.ok(!JSON.stringify(status).includes(identity.serialNo));assert.ok(!calls.some(call=>call.input.propertyId===7));
});
test('Vivo diagnostics reject unrelated devices before any request',async()=>{
 let calls=0;const session={request:async()=>{calls++;}};
 for(const input of [{...identity,productId:268435460},{...identity,serialNo:'bad'},{...identity,serialNo:'0000000000000000'},{}])await assert.rejects(readNativeVivoStatus(session,input),/valid saved identity/);
 assert.equal(calls,0);
});
test('Vivo diagnostics reject mismatched echoes and malformed values without leaking raw data',async()=>{
 for(const change of [data=>({...data,serialNo:'8899aabbccddeeff'}),data=>({...data,propertyId:7}),data=>({...data,deviceId:0}),data=>({...data,result:{password:'private-fixture'}}),data=>({...data,result:-1}),data=>({...data,result:Infinity})]){
  const status=await readNativeVivoStatus({request:async(act,input)=>({code:200,data:change(reply(input).data)})},identity);
  assert.equal(status.available,false);assert.equal(status.complete,false);assert.ok(!JSON.stringify(status).includes('private-fixture'));
 }
 const status=await readNativeVivoStatus({request:async(act,input)=>reply(input,input.propertyId===1?'bad\nname':input.propertyId===4?256:values.get(input.propertyId))},identity);
 assert.equal(status.fields.firmwareName.available,false);assert.equal(status.fields.screenState.available,false);assert.equal(status.fields.firmwareCode.available,true);
});
test('Vivo diagnostics retain successful fields and stop after a failed request',async()=>{
 let calls=0;const status=await readNativeVivoStatus({request:async(act,input)=>{calls++;if(calls===3)throw Error('private network error');return reply(input);}},identity);
 assert.equal(calls,3);assert.equal(status.available,true);assert.equal(status.complete,false);assert.equal(status.fields.firmwareCode.value,102);assert.equal(status.fields.selection.available,false);assert.ok(!JSON.stringify(status).includes('private network'));
});
