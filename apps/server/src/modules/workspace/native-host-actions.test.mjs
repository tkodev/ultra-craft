import test from 'node:test';import assert from 'node:assert/strict';
import {hostActionsFromProfiles,hostActionsFromRules,sceneHostPayload} from './native-host-actions.mjs';
import {buildNativeAction,summarizeNativeAction,mergeNativeAction} from '../automation/native-automation.mjs';
const payload={action:'execCmd',params:{cmd:'printf safe'}},action=buildNativeAction({type:'PC_CONTROL',payload},[]),scene={actions:[action.deployData]};
test('host actions use the firmware scene envelope and reject ambiguous or malformed payloads',()=>{
 assert.deepEqual(action.deployData,{id:'1',type:'PC_CONTROL',values:[{id:'1',value:{output:10,payload}}]});assert.deepEqual(summarizeNativeAction(action.deployData),{type:'PC_CONTROL',supported:true,payload});
 for(const bad of [{...action.deployData,id:'other'},{...action.deployData,values:[...action.deployData.values,...action.deployData.values]},{...action.deployData,values:[{id:'1',value:{output:5,payload}}]},{...action.deployData,values:[{id:'1',value:{output:10,payload,keys:[4]}}]}])assert.equal(sceneHostPayload(bad),null);
 assert.throws(()=>buildNativeAction({type:'PC_CONTROL',payload:{...payload,params:{cmd:'printf safe',extra:true}}},[]),/Unsupported Mac/);
 const previous=structuredClone(action);previous.foreign={keep:true};previous.deployData.values[0].foreign='keep';const next=buildNativeAction({type:'PC_CONTROL',payload:{action:'openFile',params:{path:'/tmp/a'}}},[]),merged=mergeNativeAction(previous,next);assert.deepEqual(merged.foreign,previous.foreign);assert.equal(merged.deployData.values[0].foreign,'keep');assert.deepEqual(sceneHostPayload(merged.deployData),next.deployData.values[0].value.payload);
});
test('allowlists cover only executable widget, module and enabled rule locations, excluding opaque metadata',()=>{
 const profile={widget:[{type:'SCENE',param:{type:'ACTION',...scene}},{type:'UNKNOWN',param:scene}],module:[{productId:268435457,config:[{keyCode:1,doubleClick:scene}]},{productId:268435460,config:[{mode:0,...scene}]},{productId:268435458,config:{button:{keyCode:0,longPress:scene}}},{productId:999,config:scene}],unknown:scene};
 assert.deepEqual(hostActionsFromProfiles([profile]),[payload]);
 for(const module of profile.module.slice(0,3))assert.deepEqual(hostActionsFromProfiles([{module:[module]}]),[payload]);
 assert.deepEqual(hostActionsFromProfiles([{widget:[profile.widget[1]],module:[profile.module[3]],unknown:scene}]),[]);
 assert.deepEqual(hostActionsFromRules([{enabled:false,...scene},{enabled:true,...scene}]),[payload]);
});
