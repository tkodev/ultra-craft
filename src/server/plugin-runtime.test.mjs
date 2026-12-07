import test from 'node:test';import assert from 'node:assert/strict';import {setImmediate} from 'node:timers/promises';
import {createPluginRuntime} from './plugin-runtime.mjs';
test('Knob volume requires opt-in and an applied binding, preserves request order and revokes permission on removal',async()=>{
 let listener,allowed=false;const executed=[],replies=[],runtime=createPluginRuntime({device:{openEvents:async()=>({closed:false,subscribe:f=>{listener=f;return()=>listener=null;},reply:(m,code=200,data)=>replies.push({id:m.id,code,data}),close(){this.closed=true;}})},allowedActions:async()=>[],allowedVolume:async()=>allowed,macVolume:async action=>{executed.push(action);return action.percent??45;}});
 await assert.rejects(runtime.start({volume:true}),/Apply a Knob/);allowed=true;await assert.rejects(runtime.start(),/matching action type/);await runtime.start({volume:true});assert.equal(runtime.status().volumeEnabled,true);
 const push=(id,type,payload)=>listener({act:1000000,id,data:{type,payload}});
 push('get','GET_VOLUME',null);push('set','SET_VOLUME',60);await setImmediate();assert.deepEqual(executed,[{action:'GET_VOLUME'},{action:'SET_VOLUME',percent:60}]);assert.deepEqual(replies.slice(0,2),[{id:'get',code:200,data:{type:'GET_VOLUME',payload:45}},{id:'set',code:200,data:{type:'SET_VOLUME',payload:60}}]);
 push('set','SET_VOLUME',60);push('bad','SET_VOLUME',101);await setImmediate();assert.equal(executed.length,2);assert.equal(replies.at(-1).code,403);
 allowed=false;push('removed','SET_VOLUME',10);await setImmediate();assert.equal(executed.length,2);assert.equal(replies.at(-1).code,403);runtime.stop();assert.equal(runtime.status().volumeEnabled,false);
});
test('volume errors reply unavailable and stopping cancels queued volume work',async()=>{
 let listener,release,blocked=false;const replies=[],executed=[],runtime=createPluginRuntime({device:{openEvents:async()=>({closed:false,subscribe:f=>{listener=f;return()=>{};},reply:(m,code=200)=>replies.push(code),close(){this.closed=true;}})},allowedActions:async()=>[],allowedVolume:async()=>blocked?new Promise(r=>release=r):true,macVolume:async action=>{executed.push(action);throw Error('private diagnostics');}});
 await runtime.start({volume:true});listener({act:1000000,id:'bad',data:{type:'GET_VOLUME',payload:null}});await setImmediate();assert.equal(replies.at(-1),503);assert.equal(runtime.status().lastResult,'Mac output volume is unavailable.');
 blocked=true;listener({act:1000000,id:'later',data:{type:'SET_VOLUME',payload:10}});listener({act:1000000,id:'queued',data:{type:'SET_VOLUME',payload:20}});await setImmediate();runtime.stop();release(true);await setImmediate();assert.equal(executed.length,1);
});
test('duplicate pending volume requests wait for the original result rather than sending a premature acknowledgement',async()=>{
 let listener,release;const replies=[],runtime=createPluginRuntime({device:{openEvents:async()=>({closed:false,subscribe:f=>{listener=f;return()=>{};},reply:(m,code=200,data)=>replies.push({code,data}),close(){this.closed=true;}})},allowedActions:async()=>[],allowedVolume:async()=>true,macVolume:()=>new Promise(r=>release=r)});
 await runtime.start({volume:true});const message={act:1000000,id:'volume',data:{type:'GET_VOLUME',payload:null}};listener(message);await setImmediate();listener(message);assert.deepEqual(replies,[]);release(30);await setImmediate();assert.deepEqual(replies,[{code:200,data:{type:'GET_VOLUME',payload:30}}]);runtime.stop();
});
test('website actions require an applied URL and stop when disabled or the placement is removed',async()=>{
 let listener,urls=['https://www.google.com'];const opened=[],replies=[];const session={closed:false,subscribe:f=>{listener=f;return()=>{listener=null;};},reply:(m,code=200)=>replies.push(code),close(){this.closed=true;}};
 const runtime=createPluginRuntime({device:{openEvents:async()=>session},allowedUrls:async()=>urls,openUrl:async url=>opened.push(url)});
 await runtime.start();const push=url=>({act:1000000,id:url,data:{type:'PC_CONTROL',payload:{action:'openBrowser',params:{url}}}});
 listener({act:1000000,id:'metric',data:{type:'CPU',payload:null}});await setImmediate();assert.equal(replies.length,0);
 listener(push('https://evil.test'));await setImmediate();assert.deepEqual(opened,[]);assert.equal(replies[0],403);
 urls=[];listener(push('https://www.google.com'));await setImmediate();assert.deepEqual(opened,[]);
 urls=['https://www.google.com'];listener(push('https://www.google.com'));await setImmediate();assert.deepEqual(opened,urls);
 listener(push('https://www.google.com'));await setImmediate();assert.equal(opened.length,1);
 runtime.stop();assert.equal(runtime.status().enabled,false);assert.equal(listener,null);
});

test('website listener sends heartbeats and exposes failure instead of silently remaining enabled',async()=>{
 let calls=0;const session={closed:false,request:async act=>{assert.equal(act,20);calls++;throw Error('lost');},subscribe:()=>()=>{},close(){this.closed=true;}};
 const runtime=createPluginRuntime({device:{openEvents:async()=>session},allowedUrls:async()=>['https://example.com'],heartbeatMs:5});await runtime.start();
 await new Promise(r=>setTimeout(r,20));assert.equal(calls,1);assert.equal(runtime.status().enabled,false);assert.match(runtime.status().lastResult,/connection lost/);runtime.stop();
});

test('text actions need separate opt-in, exact applied payload, permissions, and deduplicate without logging text',async()=>{
 let listener,allowed=[{action:'openBrowser',params:{url:'https://example.com'}},{action:'inputText',params:{text:'😊'}}],time=10000,checks=0;const inputs=[],opened=[],replies=[];
 const device={openEvents:async()=>({closed:false,subscribe:f=>{listener=f;return()=>listener=null;},reply:(m,code=200)=>replies.push(code),close(){this.closed=true;}})};
 const runtime=createPluginRuntime({device,allowedActions:async()=>allowed,now:()=>time,openUrl:async u=>opened.push(u),textInput:{check:async()=>checks++,input:async text=>inputs.push(text)}});
 const push=(id,action)=>listener({act:1000000,id,data:{type:'PC_CONTROL',payload:action}});
 await runtime.start();push('disabled',allowed[1]);await setImmediate();assert.deepEqual(inputs,[]);assert.equal(replies.at(-1),403);assert.equal(checks,0);runtime.stop();
 await runtime.start({textEntry:true});assert.equal(checks,1);assert.equal(runtime.status().textEntryEnabled,true);
 push('unknown',{action:'inputText',params:{text:'other'}});await setImmediate();assert.equal(replies.at(-1),403);
 push('extra',{action:'inputText',params:{text:'😊',cmd:'x'}});await setImmediate();assert.equal(replies.at(-1),403);
 push('valid',allowed[1]);await setImmediate();assert.deepEqual(inputs,['😊']);assert.ok(!runtime.status().lastResult.includes('😊'));assert.match(runtime.status().lastResult,/Posted/);
 time+=2000;push('valid',allowed[1]);await setImmediate();assert.equal(inputs.length,1);
 const action=allowed[1];allowed=[allowed[0]];push('removed',action);await setImmediate();assert.equal(inputs.length,1);assert.equal(replies.at(-1),403);
 allowed.push(action);push('new',action);await setImmediate();assert.equal(inputs.length,2);push('next',action);await setImmediate();assert.equal(inputs.length,3);runtime.close();assert.equal(runtime.status().textEntryEnabled,false);
});

test('text permission failure prevents listener startup and executor errors do not reveal configured text',async()=>{
 let connected=false;const permission=createPluginRuntime({device:{openEvents:async()=>{connected=true;}},allowedActions:async()=>[{action:'inputText',params:{text:'secret'}}],textInput:{check:async()=>{throw Error('Accessibility access required');}}});
 await assert.rejects(permission.start({textEntry:true}),/Accessibility/);assert.equal(connected,false);assert.equal(permission.status().enabled,false);
 let listener;const runtime=createPluginRuntime({device:{openEvents:async()=>({closed:false,subscribe:f=>{listener=f;return()=>{};},reply(){},close(){this.closed=true;}})},allowedActions:async()=>[{action:'inputText',params:{text:'secret'}}],textInput:{check:async()=>{},input:async()=>{throw Error('secret should never be logged');}}});await runtime.start({textEntry:true});listener({act:1000000,id:'1',data:{type:'PC_CONTROL',payload:{action:'inputText',params:{text:'secret'}}}});await setImmediate();assert.ok(!runtime.status().lastResult.includes('secret'));assert.match(runtime.status().lastResult,/Could not post/);runtime.close();
});

test('host actions bind their listener to the applied project device identity',async()=>{
 const runtime=createPluginRuntime({device:{openEvents:async options=>{assert.deepEqual(options,{serialNo:'expected-device'});throw Error('Project belongs to a different CoreBAR');}},serialNo:async()=>'expected-device',allowedActions:async()=>[{action:'openBrowser',params:{url:'https://example.com'}}]});
 await assert.rejects(runtime.start(),/different CoreBAR/);assert.equal(runtime.status().enabled,false);
});

test('file and command actions each require opt-in and exact applied parameters on every event',async()=>{
 let listener,time=0,allowed=[{action:'openFile',params:{path:'/tmp/a'}},{action:'startApp',params:{path:'/Applications/Notes.app',launchMode:2}},{action:'execCmd',params:{cmd:'printf harmless'}}];
 const executed=[],replies=[],runtime=createPluginRuntime({device:{openEvents:async()=>({closed:false,subscribe:f=>{listener=f;return()=>listener=null;},reply:(m,code=200)=>replies.push(code),close(){this.closed=true;}})},allowedActions:async()=>allowed,now:()=>time,hostExecutor:async action=>executed.push(action)});
 const push=async(payload,id=String(time))=>{listener({act:1000000,id,data:{type:'PC_CONTROL',payload}});await setImmediate();time+=2000;};
 await assert.rejects(runtime.start(),/matching action type/);await assert.rejects(runtime.start({commands:'yes'}),/option/);
 await runtime.start({localFiles:true});await push(allowed[2]);assert.equal(replies.at(-1),403);await push(allowed[0]);await push(allowed[1]);assert.equal(executed.length,2);
 await push({action:'openFile',params:{path:'/tmp/b'}});assert.equal(replies.at(-1),403);runtime.stop();
 await runtime.start({commands:true});await push(allowed[0]);assert.equal(replies.at(-1),403);
 await push({...allowed[2],params:{cmd:'printf altered'}});assert.equal(replies.at(-1),403);
 const cmd=allowed[2];await push(cmd,'dedupe');assert.deepEqual(executed.at(-1),cmd);await push(cmd,'dedupe');assert.equal(executed.length,3);
 allowed=[];await push(cmd);assert.equal(replies.at(-1),403);assert.equal(executed.length,3);assert.ok(!runtime.status().lastResult.includes(cmd.params.cmd));runtime.stop();assert.equal(runtime.status().commandsEnabled,false);assert.equal(runtime.status().localFilesEnabled,false);
});

test('stopping during allowlist lookup prevents execution and failures do not reveal paths or command output',async()=>{
 let listener,resolve,block=false,time=0;const command={action:'execCmd',params:{cmd:'private-command'}};
 const runtime=createPluginRuntime({device:{openEvents:async()=>({closed:false,subscribe:f=>{listener=f;return()=>{};},reply(){},close(){this.closed=true;}})},now:()=>time+=2000,allowedActions:async()=>block?new Promise(r=>resolve=r):[command],hostExecutor:async()=>{throw Error('private-command private-output');}});
 await runtime.start({commands:true});listener({act:1000000,id:'a',data:{type:'PC_CONTROL',payload:command}});await setImmediate();assert.match(runtime.status().lastResult,/failed/);assert.ok(!runtime.status().lastResult.includes('private'));
 runtime.stop();await runtime.start({commands:true});block=true;listener({act:1000000,id:'b',data:{type:'PC_CONTROL',payload:command}});await setImmediate();runtime.stop();resolve([command]);await setImmediate();assert.equal(runtime.status().enabled,false);
});

test('queued actions execute in order, recheck applied permissions, deduplicate, and stop before pending work',async()=>{
 let listener,release,allowed=[{action:'execCmd',params:{cmd:'first'}},{action:'execCmd',params:{cmd:'second'}}];const executed=[],replies=[];
 const runtime=createPluginRuntime({device:{openEvents:async()=>({closed:false,subscribe:f=>{listener=f;return()=>{};},reply:(m,code=200)=>replies.push([m.id,code]),close(){this.closed=true;}})},allowedActions:async()=>allowed,hostExecutor:async a=>{executed.push(a.params.cmd);if(a.params.cmd==='first')await new Promise(r=>release=r);}});
 const push=(id,payload)=>listener({act:1000000,id,data:{type:'PC_CONTROL',payload}});
 await runtime.start({commands:true});push('a',allowed[0]);push('b',allowed[1]);push('b',allowed[1]);await setImmediate();assert.deepEqual(executed,['first']);release();await setImmediate();assert.deepEqual(executed,['first','second']);
 push('c',allowed[0]);push('d',allowed[1]);await setImmediate();allowed=allowed.slice(0,1);release();await setImmediate();assert.deepEqual(executed,['first','second','first']);assert.ok(replies.some(([id,code])=>id==='d'&&code===403));
 push('e',allowed[0]);push('f',allowed[0]);await setImmediate();runtime.stop();release();await setImmediate();assert.equal(executed.length,4);assert.equal(runtime.status().working,false);
});
test('runtime bounds bursts and queue size with explicit rejection rather than successful dropped actions',async()=>{
 let listener,release,time=0;const payload={action:'execCmd',params:{cmd:'safe'}},replies=[],executed=[];
 const runtime=createPluginRuntime({device:{openEvents:async()=>({closed:false,subscribe:f=>{listener=f;return()=>{};},reply:(m,code=200)=>replies.push(code),close(){this.closed=true;}})},allowedActions:async()=>[payload],now:()=>time,hostExecutor:async()=>{executed.push(1);if(executed.length===1)await new Promise(r=>release=r);}});
 await runtime.start({commands:true});for(let id=0;id<25;id++)listener({act:1000000,id:String(id),data:{type:'PC_CONTROL',payload}});await setImmediate();assert.equal(executed.length,1);assert.equal(replies.filter(c=>c===429).length,4);release();await setImmediate();assert.equal(executed.length,20);assert.equal(replies.filter(c=>c===429).length,5);
 time=30001;listener({act:1000000,id:'later',data:{type:'PC_CONTROL',payload}});await setImmediate();assert.equal(executed.length,21);runtime.stop();
});

test('a competing desktop listener blocks startup and stops queued execution if it reconnects',async()=>{
 let competing=true,listener,connected=0;const executed=[],payload={action:'execCmd',params:{cmd:'safe'}},peerCheck=async()=>{if(competing)throw Object.assign(Error('Quit UltraWorkspace'),{code:'HOST_PEER_ACTIVE'});};
 const runtime=createPluginRuntime({peerCheck,device:{openEvents:async()=>{connected++;return{closed:false,subscribe:f=>{listener=f;return()=>{};},reply(){},close(){this.closed=true;}};}},allowedActions:async()=>[payload],hostExecutor:async()=>executed.push(1)});
 await assert.rejects(runtime.start({commands:true}),/Quit UltraWorkspace/);assert.equal(connected,0);competing=false;await runtime.start({commands:true});competing=true;listener({act:1000000,id:'one',data:{type:'PC_CONTROL',payload}});listener({act:1000000,id:'two',data:{type:'PC_CONTROL',payload}});await setImmediate();assert.deepEqual(executed,[]);assert.equal(runtime.status().enabled,false);assert.equal(runtime.status().commandsEnabled,false);assert.match(runtime.status().lastResult,/Quit UltraWorkspace/);runtime.stop();
});
