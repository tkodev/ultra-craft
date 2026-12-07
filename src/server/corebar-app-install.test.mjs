import test from 'node:test';
import assert from 'node:assert/strict';
import { createCorebarAppInstaller } from './corebar-app-install.mjs';

const app = { packageName: 'com.ultrabar.calculator', versionCode: 2, versionName: '1.0.2', serialNo: 'fixture' };
function fixture({ events = [], query = { status:'INSTALLED', versionCode:2, versionName:'1.0.2' }, rejectWrite = false, failReconnect = false } = {}) {
  const requests = []; let sessions = 0, listener, unsubscribed = false;
  const device = { async withSession(task, options) {
    assert.equal(options.serialNo, 'fixture'); sessions++;
    if (failReconnect && sessions > 1) throw new Error('Disconnected');
    return task({
      subscribe(fn) { listener=fn; return ()=>{listener=null;unsubscribed=true;}; },
      async request(act,data) {
        requests.push({act,data});
        if(data.type===0)return {code:200,data:query};
        if(rejectWrite)throw new Error('Lost acknowledgement');
        for(const event of events)listener({act:30601,code:200,data:{packageName:app.packageName,...event}});
        return {code:200,data:'success'};
      },
    });
  }};
  return { installer:createCorebarAppInstaller({device,timeoutMs:30,pollMs:5}), requests, sessions:()=>sessions, unsubscribed:()=>unsubscribed };
}

test('same-version reinstall waits for terminal progress, then verifies a fresh session',async()=>{
  const {installer,requests,sessions,unsubscribed}=fixture({events:[
    {type:'STATUS',result:'DOWNLOADING'}, {type:'DOWNLOAD',result:75},
    {type:'STATUS',result:'INSTALLING'}, {type:'STATUS',result:'INSTALLED'},
  ]});
  const progress=[];const result=await installer.install(app,value=>progress.push(value));
  assert.equal(result.state,'installed');assert.equal(sessions(),2);assert.equal(unsubscribed(),true);
  assert.deepEqual(requests.map(r=>r.data.type),[0,1,0]);
  assert.deepEqual(requests[1],{act:30600,data:{type:1,appType:100,packageName:app.packageName}});
  assert.ok(progress.some(p=>p.progress===75));
});

test('acknowledgement and pre-existing version alone never prove an installation',async()=>{
  const {installer,requests,unsubscribed}=fixture();
  assert.equal((await installer.install(app)).state,'uncertain');
  assert.equal(requests.filter(r=>r.data.type===1).length,1);assert.equal(unsubscribed(),true);
});

test('device failure is terminal even before acknowledgement and never uninstalls or retries',async()=>{
  const {installer,requests}=fixture({events:[{type:'STATUS',result:'FAIL'}]});
  assert.equal((await installer.install(app)).state,'failed');
  assert.deepEqual(requests.map(r=>r.data.type),[0,1]);
});

test('lost acknowledgement and failed verification remain uncertain',async()=>{
  assert.equal((await fixture({rejectWrite:true}).installer.install(app)).state,'uncertain');
  assert.equal((await fixture({events:[{type:'STATUS',result:'INSTALLED'}],failReconnect:true}).installer.install(app)).state,'uncertain');
  const otherVersion={status:'INSTALLED',versionCode:3,versionName:'1.0.3'};
  const result=await fixture({events:[{type:'STATUS',result:'INSTALLED'}],query:otherVersion}).installer.install(app);
  assert.equal(result.state,'uncertain');assert.deepEqual(result.observed,otherVersion);
});

test('busy device and invalid input cannot start an install; inspect is read-only and sanitized',async()=>{
  const busy=fixture({query:{status:'INSTALLING'}});
  assert.equal((await busy.installer.install(app)).state,'failed');assert.deepEqual(busy.requests.map(r=>r.data.type),[0]);
  await assert.rejects(busy.installer.install({...app,packageName:'bad/path'}),/Invalid app package/);
  const read=fixture({query:{status:'INSTALLED',versionCode:2,versionName:'1.0.2',token:'private'}});
  assert.deepEqual(await read.installer.inspect(app.packageName,{serialNo:app.serialNo}),{status:'INSTALLED',versionCode:2,versionName:'1.0.2'});
  assert.deepEqual(read.requests.map(r=>r.data.type),[0]);
});

test('unrelated and malformed events cannot finish installation, observer errors are isolated',async()=>{
  const {installer}=fixture({events:[{packageName:'other.package',type:'STATUS',result:'INSTALLED'},
    {type:'DOWNLOAD',result:101},{type:'STATUS',result:'not-a-status'},{type:'STATUS',result:'INSTALLED'}]});
  assert.equal((await installer.install(app,()=>{throw new Error('observer');})).state,'installed');
});

test('uninstall waits for callback acknowledgement and verifies absence in a fresh identity-bound session',async()=>{
 const requests=[];let sessions=0;
 const device={async withSession(task,options){assert.equal(options.serialNo,'fixture');const count=++sessions;return task({async request(act,data){requests.push({act,data});return data.type===0?{data:count===1?{status:'INSTALLED',versionCode:1,versionName:'1'}:{status:'NOT_INSTALLED'}}:{code:200};}});}};
 const installer=createCorebarAppInstaller({device});const result=await installer.uninstall(app);
 assert.equal(result.state,'removed');assert.deepEqual(requests.map(x=>x.data.type),[0,2,0]);assert.equal(sessions,3);assert.deepEqual(requests[1],{act:30600,data:{type:2,appType:100,packageName:app.packageName}});
});

test('uninstall rejects busy apps and never claims removal from an acknowledgement alone',async()=>{
 for(const mode of ['busy','retained','disconnect','lost-ack','absent']){
  let sessions=0;const writes=[];
  const installer=createCorebarAppInstaller({device:{async withSession(task){sessions++;if(mode==='disconnect'&&sessions===3)throw Error('disconnect');return task({async request(_act,data){if(data.type===2){writes.push(data);if(mode==='lost-ack')throw Error('lost');return {code:200};}return {data:mode==='busy'?{status:'INSTALLING'}:mode==='absent'?{status:'NOT_INSTALLED'}:{status:'INSTALLED',versionCode:1,versionName:'1'}};}});}}});
  const result=await installer.uninstall(app);
  assert.equal(result.state,mode==='busy'?'failed':mode==='absent'?'removed':'uncertain',mode);
  assert.equal(writes.length,['busy','absent'].includes(mode)?0:1,mode);
 }
});
