import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshCorebarProfiles } from './corebar-profile-refresh.mjs';

test('homescreen refresh sends an empty ZIP and explicitly preserves existing assets', async () => {
  await refreshCorebarProfiles('192.0.2.1', { fetchImpl: async (url, options) => {
    assert.equal(url, 'http://192.0.2.1:8080/upload/zip?isFull=false');
    assert.equal(options.redirect, 'error');
    assert.equal(options.method, 'POST');
    assert.deepEqual([...options.body.keys()], ['file']);
    const file = options.body.get('file');
    assert.equal(file.name, 'core_bar_assets.zip');
    const bytes = Buffer.from(await file.arrayBuffer());
    assert.equal(bytes.length, 22);
    assert.equal(bytes.readUInt32LE(), 0x06054b50);
    assert.ok(bytes.subarray(4).every(byte => byte === 0));
    return Response.json({state:200,msg:'ok',data:0});
  }});
});

test('homescreen refresh rejects HTTP errors, device errors, and invalid responses', async () => {
  for (const response of [new Response('',{status:500}), Response.json({state:500,data:0}),
    Response.json({state:200,data:1}), new Response('x'.repeat(10001)), new Response('invalid')]) {
    await assert.rejects(refreshCorebarProfiles('192.0.2.1',{fetchImpl:async()=>response}));
  }
  await assert.rejects(refreshCorebarProfiles('example.test'),/Invalid CoreBAR/);
});

test('homescreen refresh uploads validated widget icons without full asset deletion',async()=>{
  const {readFile}=await import('node:fs/promises');const {readBoundedZip,createBoundedZip}=await import('../workspace/native-assets.mjs');
  const pack=readBoundedZip(await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/zoom-v1.0.0.zip',import.meta.url)));
  const icon=[...pack].find(([name])=>name.endsWith('.png'))[1],archive=createBoundedZip(new Map([['image/widget123.png',icon]]));
  await refreshCorebarProfiles('192.0.2.1',{archive,fetchImpl:async(url,options)=>{assert.ok(url.endsWith('?isFull=false'));assert.deepEqual(Buffer.from(await options.body.get('file').arrayBuffer()),archive);return Response.json({state:200,data:1});}});
  for(const count of [0,2,'1',null,-1])await assert.rejects(refreshCorebarProfiles('192.0.2.1',{archive,fetchImpl:async()=>Response.json({state:200,data:count})}),/refresh failed/);
  const two=createBoundedZip(new Map([['image/a.png',icon],['image/b.png',icon]]));
  await refreshCorebarProfiles('192.0.2.1',{archive:two,fetchImpl:async()=>Response.json({state:200,data:2})});
  let called=false;await assert.rejects(refreshCorebarProfiles('192.0.2.1',{archive:createBoundedZip(new Map([['profile.json',Buffer.from('{}')]])),fetchImpl:async()=>{called=true;}}),/asset path/);assert.equal(called,false);
});
