import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacVolume,normalizeVolumeRequest,profilesAllowMacVolume} from './host-volume.mjs';
test('volume request parsing rejects invalid percentages, envelopes and extra fields',()=>{
 const request={act:1000000,id:'a',data:{type:'SET_VOLUME',payload:40}};assert.deepEqual(normalizeVolumeRequest(request),{action:'SET_VOLUME',percent:40});
 for(const payload of [-1,101,1.5,'40',null,{},true])assert.equal(normalizeVolumeRequest({...request,data:{...request.data,payload}}),null);
 for(const patch of [{id:''},{code:200},{act:1},{data:{...request.data,extra:true}}])assert.equal(normalizeVolumeRequest({...request,...patch}),null);
 assert.deepEqual(normalizeVolumeRequest({...request,data:{type:'GET_VOLUME',payload:null}}),{action:'GET_VOLUME'});assert.equal(normalizeVolumeRequest({...request,data:{type:'GET_VOLUME',payload:40}}),null);
});
test('only a native Knob rotation with the exact Mac-volume target grants volume capability',()=>{
 const profile={module:[{productId:268435458,config:{clockwise:{id:'pc:volume',type:'PC_VOLUME'}}}]};assert.equal(profilesAllowMacVolume([profile]),true);
 for(const module of [{productId:268435457,config:profile.module[0].config},{productId:268435458,config:{clockwise:{id:'local:volume',type:'PC_VOLUME'}}},{productId:268435458,config:{button:profile.module[0].config}}])assert.equal(profilesAllowMacVolume([{module:[module]}]),false);
});
test('Mac volume uses fixed bounded AppleScript calls and validates readings without inventing a percentage',async()=>{
 const calls=[];let stdout='42\n';const volume=createMacVolume({platform:'darwin',run:async(...args)=>{calls.push(args);return {stdout};}});
 assert.equal(await volume({action:'GET_VOLUME'}),42);assert.equal(calls[0][0],'/usr/bin/osascript');assert.deepEqual(calls[0][1],['-e','output volume of (get volume settings)']);assert.equal(calls[0][2].timeout,3000);
 assert.equal(await volume({action:'SET_VOLUME',percent:0}),0);assert.deepEqual(calls[1][1],['-e','set volume output volume 0']);
 const before=calls.length;for(const percent of ['50;do shell script "bad"',101,-1,NaN])await assert.rejects(volume({action:'SET_VOLUME',percent}));assert.equal(calls.length,before);
 for(stdout of ['-1','101','40 extra',''])await assert.rejects(volume({action:'GET_VOLUME'}),/unavailable/);
 await assert.rejects(createMacVolume({platform:'linux'})({action:'GET_VOLUME'}),/unavailable/);
});
