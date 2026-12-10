import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync,gunzipSync,deflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {crc32} from '../workspace/native-assets.mjs';
import {prepareVivoArchive} from './native-vivo-archive.mjs';
import {uploadVivoArchive,verifyVivoArchiveCache} from './corebar-vivo-upload.mjs';

const host='192.168.1.173',serialNo='0123456789abcdef';
const config={netConfig:{ssid:'',password:''},dataConfig:{layers:[{id:1,uniqueId:'home',name:'Home',default:true,widgets:[]}]}};
const archive=prepareVivoArchive(config,new Map()).archive;
const accepted=()=>new Response(JSON.stringify({state:200,msg:'ok',data:''}),{headers:{'content-type':'application/json'}});
const input=fetchImpl=>({host,serialNo,archive,fetchImpl});

test('Vivo upload uses native multipart contract and verifies exact cached bytes',async()=>{
 const calls=[];
 const result=await uploadVivoArchive(input(async(url,options)=>{
  calls.push({url,options});assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);
  if(calls.length===1){
   assert.equal(url,`http://${host}:8080/upload`);assert.equal(options.method,'POST');assert.ok(options.body instanceof FormData);
   assert.equal(options.body.get('serialNo'),serialNo.toUpperCase());
   const file=options.body.get('file');assert.equal(file.name,`${serialNo}.tgz`);assert.equal(file.type,'application/gzip');assert.deepEqual(Buffer.from(await file.arrayBuffer()),archive);
   return accepted();
  }
  assert.equal(url,`http://${host}:8080/tgz/${serialNo}.tgz`);assert.equal(options.method,'GET');return new Response(archive);
 }));
 assert.equal(calls.length,2);
 assert.deepEqual(result,{accepted:true,cacheVerified:true,installedResourcesVerified:false,bytes:archive.length,sha256:createHash('sha256').update(archive).digest('hex')});
 assert.ok(!JSON.stringify(result).includes(serialNo));
});

test('Vivo rejects invalid targets, gzip bombs and foreign archive members before any request',async()=>{
 let calls=0;const fetchImpl=()=>{calls++;throw Error('Unexpected request');};
 const foreign=gunzipSync(archive);foreign.write('../escaped');
 for(const patch of [{host:'device.local'},{host:'127.0.0.1:8080'},{host:'1.2.3.999'},{serialNo:'0000000000000000'},{serialNo:'../secret'},{archive:Buffer.from('invalid')},{archive:gzipSync(Buffer.alloc(3*1024*1024))},{archive:gzipSync(foreign)},{archive:Buffer.alloc(2*1024*1024+1)}]){
  await assert.rejects(uploadVivoArchive({...input(fetchImpl),...patch}));
 }
 assert.equal(calls,0);
});

test('Vivo rejects HTTP failures, invalid JSON and non-success state without retry or GET',async()=>{
 for(const response of [new Response('failure',{status:500}),new Response('not json'),new Response('{"state":-1,"msg":"private device error"}'),new Response('{"state":"200"}'),new Response('x'.repeat(16385))]){
  let calls=0;
  await assert.rejects(uploadVivoArchive(input(async()=>{calls++;return response;})),error=>error.uncertain===true&&error.phase==='upload'&&!error.message.includes('private'));
  assert.equal(calls,1);
 }
});

test('Vivo aborts and redirect errors are sanitized uncertain outcomes without retry',async()=>{
 for(const name of ['TimeoutError','AbortError','TypeError']){
  let calls=0;
  await assert.rejects(uploadVivoArchive(input(async()=>{calls++;const error=Error('private serial/token');error.name=name;throw error;})),error=>error.uncertain&&error.phase==='upload'&&!error.message.includes('private'));
  assert.equal(calls,1);
 }
});

test('Vivo cache failures and same-length corruption do not claim installed or cached verification',async()=>{
 const corrupt=Buffer.from(archive);corrupt[10]^=1;
 for(const response of [new Response(corrupt),new Response(archive.subarray(1)),new Response('missing',{status:404}),new Response(archive,{headers:{'content-length':String(archive.length+1)}})]){
  let calls=0;
  await assert.rejects(uploadVivoArchive(input(async()=>++calls===1?accepted():response)),error=>error.uncertain&&error.phase==='cache');
  assert.equal(calls,2);
 }
});

test('Vivo cancels oversized streamed cache responses',async()=>{
 let cancelled=false,calls=0;
 const body=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(archive.length+1));},cancel(){cancelled=true;}});
 await assert.rejects(uploadVivoArchive(input(async()=>++calls===1?accepted():new Response(body))),error=>error.phase==='cache');
 assert.equal(cancelled,true);assert.equal(calls,2);
});

test('Vivo cache preflight only reads and reports failed verification as non-mutating',async()=>{
 let calls=0;
 const fetchImpl=async(url,options)=>{calls++;assert.equal(options.method,'GET');return new Response(archive);};
 const result=await verifyVivoArchiveCache(input(fetchImpl));assert.equal(result.cacheVerified,true);assert.equal(result.installedResourcesVerified,false);assert.equal(calls,1);
 await assert.rejects(verifyVivoArchiveCache(input(async()=>{throw Error('private network details');})),error=>error.uncertain===false&&error.phase==='cache'&&!error.message.includes('private'));
});

test('Vivo accepts prepared image resources and rejects damaged image payloads before upload',async()=>{
 const chunk=(type,data)=>{const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(type,4);data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);return out;};
 const ihdr=Buffer.from('00000001000000010806000000','hex');
 const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.from([0,255,0,0,255]))),chunk('IEND',Buffer.alloc(0))]);
 const data=structuredClone(config);data.dataConfig.layers[0].widgets=[{id:101,uniqueId:'button',name:'Test',type:1,icon:'widget/101/rawIcon',iconUnpressed:'widget/101/unpressedIcon',iconPressed:'widget/101/pressedIcon',iconScalePercent:80}];
 const prepared=prepareVivoArchive(data,new Map([['widget/101/unpressedIcon',png],['widget/101/pressedIcon',png]])).archive;
 let calls=0;await uploadVivoArchive({...input(async()=>++calls===1?accepted():new Response(prepared)),archive:prepared});assert.equal(calls,2);
 const tar=gunzipSync(prepared);tar.writeUInt32LE(123,512+4);
 calls=0;await assert.rejects(uploadVivoArchive({...input(async()=>{calls++;throw Error('Should not upload');}),archive:gzipSync(tar)}),/Invalid Vivo button image/);assert.equal(calls,0);
});
