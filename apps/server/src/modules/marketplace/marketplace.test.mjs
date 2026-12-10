import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm,readdir,writeFile,readFile,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMarketplace} from './marketplace.mjs';

test('catalog uses recovered requests and downloads only reviewed hash-verified entries',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ultra-market-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const bytes=Buffer.from('fixture-package');const sha256=createHash('sha256').update(bytes).digest('hex');let calls=0;
  const market=createMarketplace({directory,fetchImpl:async(url,options)=>{
    calls++;
    if(url.includes('fetchListV2')){assert.deepEqual(JSON.parse(options.body),{pi:1,ps:20,keyword:''});return Response.json({state:200,data:{records:[{application:'com.ultrabar.calculator',appName:'Calculator',versionCode:2,versionName:'1.0.2',sha256,fileUrl:'https://sslcdn.lifex360.com/app.apk'}],total:1}});}
    assert.equal(url,'https://sslcdn.lifex360.com/app.apk');assert.equal(options.redirect,'error');return new Response(bytes);
  }});
  await assert.rejects(market.download('app','com.ultrabar.calculator',sha256),/Refresh/);
  const catalog=await market.list('app');assert.equal(catalog.items[0].url,undefined);
  await assert.rejects(market.download('app','com.ultrabar.calculator','stale'),/Refresh/);
  const downloaded=await market.download('app','com.ultrabar.calculator',sha256);assert.equal(downloaded.bytes,bytes.length);
  await market.download('app','com.ultrabar.calculator',sha256);assert.equal(calls,2);
  await writeFile(downloaded.path,'corrupt');await market.download('app','com.ultrabar.calculator',sha256);assert.equal(calls,3);
});

test('failed hashes leave no package and rejected hosts never become download targets',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ultra-market-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  let url='https://sslcdn.lifex360.com/test.zip';
  const market=createMarketplace({directory,fetchImpl:async target=>target.includes('/plugin/page')?Response.json({state:200,data:{records:[{identifier:'website',name:'Website',versionCode:1,versionName:'1',sha256:'a'.repeat(64),file:url}]}}):new Response('bad')});
  await market.list('plugin');await assert.rejects(market.download('plugin','website','a'.repeat(64)),/checksum/);assert.deepEqual(await readdir(directory),[]);
  url='http://127.0.0.1/private';await assert.rejects(market.list('plugin'),/Unsupported download/);
});

test('marketplace search preserves keywords for both vendor catalogs and bounds input',async()=>{
 const calls=[];const market=createMarketplace({directory:'/unused',fetchImpl:async(url,options)=>{calls.push({url,options});return Response.json({state:200,data:{records:[],total:0}});}});
 await market.list('app',2,'  Home Assistant  ');
 assert.deepEqual(JSON.parse(calls[0].options.body),{pi:2,ps:20,keyword:'Home Assistant'});
 await market.list('plugin',1,'Zoom & OBS');
 const query=new URL(calls[1].url).searchParams;assert.equal(query.get('keyword'),'Zoom & OBS');assert.equal(query.get('ps'),'20');
 await assert.rejects(market.list('app',1,'x'.repeat(101)),/search/);assert.equal(calls.length,2);
});

test('download library survives restart, derives private paths and rejects altered or missing packages',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ultra-market-library-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const bytes=Buffer.from('reviewed package'),sha256=createHash('sha256').update(bytes).digest('hex');
 const metadata={application:'com.example.app',appName:'Example',versionCode:1,versionName:'1',sha256,fileUrl:'https://sslcdn.lifex360.com/app.apk'};
 const market=createMarketplace({directory,fetchImpl:async url=>url.includes('fetchListV2')?Response.json({state:200,data:{records:[metadata],total:1}}):new Response(bytes)});
 await market.list('app');const entry=await market.download('app',metadata.application,sha256);
 const index=JSON.parse(await readFile(join(directory,'downloads.json'),'utf8'));assert.equal(index.entries[0].path,undefined);assert.equal(index.entries[0].url,undefined);
 const fresh=()=>createMarketplace({directory,fetchImpl:()=>assert.fail('Loading local downloads must not request the network')});
 assert.deepEqual(await fresh().cachedDownloads(),[entry]);
 await writeFile(entry.path,Buffer.alloc(bytes.length));assert.deepEqual(await fresh().cachedDownloads(),[]);await assert.rejects(market.verifyDownload(entry),/changed/);
 await rm(entry.path);assert.deepEqual(await fresh().cachedDownloads(),[]);
 const external=join(directory,'outside.apk');await writeFile(external,bytes);await symlink(external,entry.path);assert.deepEqual(await fresh().cachedDownloads(),[]);
 await rm(entry.path);await writeFile(entry.path,bytes);
 index.entries[0].path='/private/untrusted';index.entries[0].url='http://localhost/private';await writeFile(join(directory,'downloads.json'),JSON.stringify(index));
 assert.deepEqual(await fresh().cachedDownloads(),[entry]);
 index.entries[0].sha256='../escape';await writeFile(join(directory,'downloads.json'),JSON.stringify(index));assert.deepEqual(await fresh().cachedDownloads(),[]);
 await writeFile(join(directory,'downloads.json'),'{broken');assert.deepEqual(await fresh().cachedDownloads(),[]);
});

test('catalog details expose only local image references and media is bounded, validated and coalesced',async()=>{
 const {readBoundedZip}=await import('../workspace/native-assets.mjs');
 const png=[...readBoundedZip(await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/zoom-v1.0.0.zip',import.meta.url)))].find(([name])=>name.endsWith('.png'))[1];
 let icon='http://cdn.lifex360.com/icon.png',payload=png,mediaCalls=0;
 const market=createMarketplace({directory:'/unused',fetchImpl:async(url,options)=>{
  if(url.includes('/plugin/page'))return Response.json({state:200,data:{records:[{identifier:'p',name:'Pack',author:'Vendor',official:1,desc:'<script>text</script>',preview:['https://sslcdn.lifex360.com/preview.png','http://localhost/private'],icon,versionCode:1,versionName:'1',sha256:'a'.repeat(64),file:'https://sslcdn.lifex360.com/p.zip'}],total:1}});
  mediaCalls++;assert.equal(options.redirect,'error');await new Promise(r=>setImmediate(r));return new Response(payload);
 }});
 const entry=(await market.list('plugin')).items[0];assert.equal(entry.author,'Vendor');assert.equal(entry.official,true);assert.equal(entry.previews.length,1);assert.equal(JSON.stringify(entry).includes('lifex360'),false);assert.equal(entry.description,'<script>text</script>');
 const request={kind:'plugin',id:'p',sha256:entry.sha256,index:0};
 await assert.rejects(market.media({...request,sha256:'stale'}),/Refresh/);assert.equal(mediaCalls,0);
 const results=await Promise.all([market.media(request),market.media(request)]);assert.deepEqual(results,[png,png]);assert.equal(mediaCalls,1);
 await assert.rejects(market.media({...request,index:2}),/Refresh/);assert.equal(mediaCalls,1);
 payload=Buffer.from('<svg onload="bad()"/>');await assert.rejects(market.media({...request,index:1}),/PNG/);
 payload=Buffer.alloc(512*1024+1);await assert.rejects(market.media({...request,index:1}),/too large/);
 icon='http://127.0.0.1/secret';assert.equal((await market.list('plugin')).items[0].icon,null);
});
