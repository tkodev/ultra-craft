import test from 'node:test';
import assert from 'node:assert/strict';
import {appConfigurationUrl,openAppConfiguration,checkAppConfiguration} from './app-configuration.mjs';
test('configuration URL uses authenticated device host and fresh app capability without returning token',async()=>{
 const app={application:'com.ultrabar.homeassistant',config:true,port:60652,sessionToken:'private&token?#'};let opened;
 const device={withSession:async(task,identity)=>{assert.equal(identity.serialNo,'expected');return task({request:async(act,data)=>{assert.equal(act,1000);assert.equal(data,null);return {data:[app]};}},{host:'192.0.2.1'});}};
 const fetchImpl=async(url,options)=>{assert.equal(new URL(url).searchParams.get('sessionToken'),app.sessionToken);assert.equal(options.redirect,'manual');return new Response('private page content');};
 const result=await openAppConfiguration({device,serialNo:'expected',packageName:app.application,openUrl:async url=>opened=url,fetchImpl});assert.deepEqual(result,{opened:true});const url=new URL(opened);assert.equal(url.hostname,'192.0.2.1');assert.equal(url.port,'60652');assert.equal(url.searchParams.get('sessionToken'),app.sessionToken);
 const hosted=await openAppConfiguration({device,serialNo:'expected',packageName:app.application,returnUrl:true,fetchImpl,openUrl:()=>assert.fail('Hosted configuration should open on the browser client')});assert.deepEqual(hosted,{url:opened});
 for(const invalid of [{...app,config:false},{...app,port:0},{...app,port:65536},{...app,sessionToken:''}])assert.throws(()=>appConfigurationUrl(invalid,'192.0.2.1'));
 assert.throws(()=>appConfigurationUrl(app,'attacker.example'));
 await assert.rejects(openAppConfiguration({device,serialNo:'expected',packageName:'com.missing.app',openUrl:async()=>assert.fail()}));
 await assert.rejects(openAppConfiguration({device,serialNo:'expected',packageName:app.application,fetchImpl,openUrl:async()=>{throw Error('private&token');}}),error=>!error.message.includes('private&token'));
 await assert.rejects(openAppConfiguration({device,serialNo:'expected',packageName:app.application,fetchImpl:async()=>{throw Error('private&token');},openUrl:()=>assert.fail('Do not open a broken service')}),/service is not responding/);
});

test('configuration check discards page contents, bounds the request and reports failures without secrets',async()=>{
 let cancelled=false;
 await checkAppConfiguration('http://192.0.2.1:1234/?sessionToken=secret',async(_url,options)=>{assert.ok(options.signal);return {status:200,body:{cancel:async()=>{cancelled=true;}}};});
 assert.equal(cancelled,true);
 for(const status of [401,404,500])await assert.rejects(checkAppConfiguration('unused',async()=>({status,body:{cancel:async()=>{}}})),/service is not responding/);
 await assert.rejects(checkAppConfiguration('unused',async()=>{throw Error('secret');}),error=>!error.message.includes('secret'));
});
