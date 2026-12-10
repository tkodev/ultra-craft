import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {createBoundedZip,readBoundedZip} from '../workspace/native-assets.mjs';
import {prepareOwnedAssetNamespace} from '../workspace/native-owned-assets.mjs';
import {createCorebarOwnedAssets} from './corebar-owned-assets.mjs';
async function fixture(){const pack=readBoundedZip(await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/zoom-v1.0.0.zip',import.meta.url)));const icon=[...pack].find(([name])=>name.endsWith('.png'))[1];return prepareOwnedAssetNamespace(createBoundedZip(new Map([['image/probe.png',icon]])),{serialNo:'fixture-device'});}
function fakeDevice({host='192.0.2.1',serial='fixture-device'}={}){return {sessions:0,async withSession(run,{serialNo}){this.sessions++;if(serialNo!==serial)throw Error('Project belongs to a different CoreBAR');return run({}, {host});}};}
const references={current:[],applied:[],recovery:[]};
test('owned asset transport authenticates device and scopes upload/cleanup/restore to one namespace',async()=>{
 const p=await fixture(),device=fakeDevice(),requests=[];
 const transport=createCorebarOwnedAssets(device,{fetchImpl:async(url,options)=>{
  const parsed=new URL(url);assert.equal(parsed.origin,'http://192.0.2.1:8080');assert.equal(parsed.pathname,'/upload/zip');assert.equal(parsed.searchParams.get('subDir'),p.manifest.namespace);assert.equal(options.redirect,'error');assert.equal(options.method,'POST');assert.ok(options.signal instanceof AbortSignal);assert.deepEqual([...options.body.keys()],['file']);
  const archive=Buffer.from(await options.body.get('file').arrayBuffer()),files=readBoundedZip(archive).size;requests.push({full:parsed.searchParams.get('isFull'),archive,files});return Response.json({state:200,data:files});
 }});
 const receipt=await transport.upload(p.manifest,p.upload.archive);assert.equal(receipt.extractedFiles,1);assert.equal(receipt.status,'accepted');
 const cleaned=await transport.cleanup(p.manifest,p.upload.archive,{receipt,references});assert.equal(cleaned.extractedFiles,0);assert.equal(cleaned.operation,'cleanup');
 const restored=await transport.restore(p.manifest,p.upload.archive,{receipt});assert.equal(restored.operation,'restore');assert.equal(device.sessions,3);assert.deepEqual(requests.map(x=>x.full),['false','true','false']);assert.deepEqual(requests[0].archive,p.upload.archive);assert.deepEqual(requests[2].archive,p.upload.archive);
});
test('identity, provenance and active references are checked before any HTTP mutation',async()=>{
 const p=await fixture();let calls=0;const transport=createCorebarOwnedAssets(fakeDevice(),{fetchImpl:async()=>{calls++;throw Error('unexpected');}});
 await assert.rejects(transport.upload({...p.manifest,namespace:'image'},p.upload.archive),/namespace/);
 await assert.rejects(transport.upload({...p.manifest,archiveSha256:'bad'},p.upload.archive),/manifest/);
 const receipt={status:'accepted',namespace:p.manifest.namespace,archiveSha256:p.manifest.archiveSha256,extractedFiles:1};
 await assert.rejects(transport.cleanup(p.manifest,p.upload.archive,{receipt,references:{...references,current:{icon:Object.values(p.mapping)[0]}}}),/still referenced/);
 await assert.rejects(transport.cleanup(p.manifest,p.upload.archive,{receipt,references:{current:[],applied:[]}}),/every retained/);
 await assert.rejects(transport.restore(p.manifest,p.upload.archive,{receipt:{...receipt,namespace:'image'}}),/receipt/);
 await assert.rejects(createCorebarOwnedAssets(fakeDevice({serial:'other-device'}),{fetchImpl:async()=>{calls++;}}).upload(p.manifest,p.upload.archive),/different CoreBAR/);
 await assert.rejects(createCorebarOwnedAssets(fakeDevice({host:'example.test'}),{fetchImpl:async()=>{calls++;}}).upload(p.manifest,p.upload.archive),/address/);assert.equal(calls,0);
});
test('transport redacts unconfirmed outcomes and never retries failed acknowledgements',async()=>{
 const p=await fixture();
 const responses=[()=>new Response('secret',{status:500}),()=>Response.json({state:500,data:1}),()=>Response.json({state:200,data:0}),()=>Response.json({state:200,data:'1'}),()=>new Response('not json'),()=>new Response('x'.repeat(10001)),()=>new Response('{}',{headers:{'content-length':'999999'}}),()=>new Response('{}',{status:302,headers:{location:'https://untrusted.example'}})];
 for(const make of responses){let calls=0;const transport=createCorebarOwnedAssets(fakeDevice(),{fetchImpl:async()=>{calls++;return make();}});await assert.rejects(transport.upload(p.manifest,p.upload.archive),error=>error.code==='OWNED_ASSET_OUTCOME_UNKNOWN'&&!error.message.includes('secret'));assert.equal(calls,1);}
 const failed=createCorebarOwnedAssets(fakeDevice(),{fetchImpl:async()=>{throw Error('private response');}});await assert.rejects(failed.upload(p.manifest,p.upload.archive),error=>error.code==='OWNED_ASSET_OUTCOME_UNKNOWN'&&!error.message.includes('private'));
});
test('transport times out a stalled response, aborts it and serializes concurrent operations',async()=>{
 const p=await fixture();let signal,calls=0;const transport=createCorebarOwnedAssets(fakeDevice(),{timeoutMs:20,fetchImpl:async(_url,options)=>{calls++;signal=options.signal;return new Response(new ReadableStream({start(){}}));}});
 const pending=transport.upload(p.manifest,p.upload.archive);await assert.rejects(transport.upload(p.manifest,p.upload.archive),/in progress/);await assert.rejects(pending,error=>error.code==='OWNED_ASSET_OUTCOME_UNKNOWN');assert.equal(signal.aborted,true);assert.equal(calls,1);
 await assert.rejects(transport.upload(p.manifest,p.upload.archive),error=>error.code==='OWNED_ASSET_OUTCOME_UNKNOWN');assert.equal(calls,2);
});
