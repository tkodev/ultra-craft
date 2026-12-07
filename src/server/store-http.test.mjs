import test from 'node:test';import assert from 'node:assert/strict';import {createApp} from './index.mjs';import {readConfig} from './config.mjs';
test('store rejects cross-origin and oversized writes and hides internal errors',async t=>{
 const calls=[];const store={list:async(...args)=>{calls.push(args);return {items:[],total:0};},install:async body=>{calls.push(body);return {active:true};},download:async()=>{throw Error('secret');},close(){}};
 const server=createApp(readConfig({}),{store});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));const base=`http://127.0.0.1:${server.address().port}`;
 const post=(body,headers={})=>fetch(base+'/api/store/install',{method:'POST',headers,body});
 assert.equal((await post('{}',{Origin:'https://other.test'})).status,403);assert.equal((await post('x'.repeat(10001))).status,400);assert.equal(calls.length,0);
 assert.equal((await post('{"confirm":true}',{Origin:base})).status,200);assert.equal(calls[0].confirm,true);
 const response=await fetch(base+'/api/store/download',{method:'POST',body:'{}'});assert.equal(response.status,400);assert.equal((await response.text()).includes('secret'),false);
 const catalog=await fetch(base+'/api/store/catalog?kind=plugin&page=2&keyword=Zoom%20%26%20OBS');assert.equal(catalog.status,200);assert.deepEqual(calls.at(-1),['plugin',2,'Zoom & OBS']);
 for(const path of ['/marketplace','/store','/store.mjs','/constants/store.mjs'])assert.equal((await fetch(base+path)).status,200);
});

test('catalog images load independently of configuration operations and never accept arbitrary URLs',async t=>{
 const calls=[];const server=createApp(readConfig({}),{marketplace:{media:async input=>{calls.push(input);if(input.id!=='known')throw Error('private URL');return Buffer.from('fixture');}}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));const base=`http://127.0.0.1:${server.address().port}`,path='/api/marketplace/media?kind=plugin&id=known&sha256=reviewed&index=0';
 const results=await Promise.all([fetch(base+path),fetch(base+path)]);assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(results[0].headers.get('Content-Type'),'image/png');assert.equal(results[0].headers.get('X-Content-Type-Options'),'nosniff');assert.equal(calls.length,2);
 assert.equal((await fetch(base+path.replace('index=0','index=-1'))).status,404);
 assert.equal((await fetch(base+'/api/marketplace/media?url=http://127.0.0.1')).status,404);assert.equal(calls.length,2);
 assert.equal((await fetch(base+path,{method:'POST'})).status,405);
 const bad=await fetch(base+path.replace('id=known','id=unknown'));assert.equal(bad.status,404);assert.equal((await bad.text()).includes('private'),false);
});
