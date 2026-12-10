import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {setImmediate} from 'node:timers/promises';import {createStore} from './store.mjs';
test('installation requires reviewed download and confirmation, persists completion, and reconciles interrupted work',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ultra-store-'));t.after(()=>rm(directory,{recursive:true,force:true}));let finish,installs=0;
 const entry={id:'com.ultrabar.calculator',kind:'app',sha256:'a'.repeat(64),versionCode:2,versionName:'1.0.2',path:'/private/cache'};
 const deps={directory,workspace:{plugins:async()=>[],deviceIdentity:async()=>'fixture-device',apps:async()=>[]},runtime:{status:()=>({enabled:false}),close(){}},marketplace:{download:async()=>entry},installer:{install:async(_input,progress)=>{installs++;progress({state:'installing',progress:50});return new Promise(r=>finish=r);},inspect:async()=>({status:'INSTALLED',versionCode:2,versionName:'1.0.2'})}};
 const store=createStore(deps);const input={id:entry.id,sha256:entry.sha256,confirm:true};await assert.rejects(store.install(input),/Download/);await store.download({kind:'app',id:entry.id});await assert.rejects(store.install({...input,confirm:false}),/Download/);
 await store.install(input);await assert.rejects(store.install(input),/progress/);assert.equal(installs,1);finish({state:'installed'});
 for(let i=0;i<100&&(await store.status()).active;i++)await new Promise(r=>setTimeout(r,2));
 assert.equal((await store.status()).job.state,'installed');assert.equal(JSON.parse(await readFile(join(directory,'install.json'))).state,'installed');
 await writeFile(join(directory,'install.json'),JSON.stringify({state:'installing',packageName:entry.id}));const restarted=createStore(deps);assert.equal((await restarted.status()).job.state,'uncertain');await restarted.download({kind:'app',id:entry.id});await assert.rejects(restarted.install(input),/Check the previous/);assert.equal((await restarted.inspect()).job.observed.versionCode,2);
});

async function appStoreFixture(t){
 const directory=await mkdtemp(join(tmpdir(),'ultra-store-app-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const entry={kind:'app',id:'com.example.vendorapp',sha256:'b'.repeat(64),versionCode:5,versionName:'5.0',path:'/private/cache'};
 let apps=[],allowed=true,serialNo='device-a',finish;const operations=[];
 const workspace={plugins:async()=>[],deviceIdentity:async()=>serialNo,apps:async()=>apps,appRemovalReview:async()=>({allowed})};
 const deps={directory,workspace,runtime:{status:()=>({enabled:false}),close(){}},marketplace:{download:async()=>entry},installer:{
  install:async(input)=>{operations.push({kind:'install',input});return new Promise(r=>finish=r);},
  uninstall:async(input)=>{operations.push({kind:'uninstall',input});return new Promise(r=>finish=r);},
  inspect:async(packageName,options)=>{operations.push({kind:'inspect',packageName,options});return {status:'NOT_INSTALLED'};},
 }};
 const store=createStore(deps);await store.download({kind:'app',id:entry.id,sha256:entry.sha256});
 return {store,deps,entry,operations,setApps:value=>apps=value,setAllowed:value=>allowed=value,setIdentity:value=>serialNo=value,finish:async result=>{finish(result);for(let i=0;i<100&&(await store.status()).active;i++)await new Promise(r=>setTimeout(r,2));}};
}

test('vendor-reviewed apps generalize installation while retaining confirmation, hash and identity checks',async t=>{
 const f=await appStoreFixture(t);const input={id:f.entry.id,sha256:f.entry.sha256,confirm:true};
 await assert.rejects(f.store.install({...input,sha256:'stale'}),/Download/);await assert.rejects(f.store.install({...input,confirm:false}),/Download/);
 // Bundled/system packages may receive a reviewed vendor update, as Calculator does.
 f.setApps([{application:f.entry.id,systemApp:true,isScreensaver:false}]);const started=await f.store.install(input);assert.equal(started.job.serialNo,undefined);assert.equal(f.operations[0].input.serialNo,'device-a');assert.equal(f.operations[0].input.packageName,f.entry.id);
 await f.finish({state:'installed'});const privateJob=JSON.parse(await readFile(join(f.deps.directory,'install.json')));assert.equal(privateJob.serialNo,'device-a');assert.equal((await f.store.status()).job.serialNo,undefined);
 f.setApps([{application:f.entry.id,isScreensaver:true}]);await assert.rejects(f.store.install(input),/Screensaver/);assert.equal(f.operations.length,1);
});

test('removal requires fresh explicit non-system metadata and resolved dependencies before any write',async t=>{
 const f=await appStoreFixture(t),input={id:f.entry.id,confirm:true};
 for(const candidate of [null,{application:f.entry.id},{application:f.entry.id,systemApp:true,isScreensaver:false},{application:f.entry.id,systemApp:false,isScreensaver:true}]){
  f.setApps(candidate?[candidate]:[]);await assert.rejects(f.store.uninstall(input),/non-system/);
 }
 f.setApps([{application:f.entry.id,systemApp:false,isScreensaver:false}]);f.setAllowed(false);await assert.rejects(f.store.uninstall(input),/dependencies/);f.setAllowed(undefined);await assert.rejects(f.store.uninstall(input),/dependencies/);assert.equal(f.operations.length,0);
 f.setAllowed(true);await assert.rejects(f.store.uninstall({...input,confirm:false}),/Confirm/);
 await f.store.uninstall(input);assert.equal(f.operations[0].kind,'uninstall');assert.equal(f.operations[0].input.serialNo,'device-a');assert.equal((await f.store.status()).job.operation,'uninstall');
 await assert.rejects(f.store.install({id:f.entry.id,sha256:f.entry.sha256,confirm:true}),/progress/);await f.finish({state:'removed'});assert.equal((await f.store.status()).job.state,'removed');
});

test('interrupted removal remains uncertain and cannot be checked against another device',async t=>{
 const f=await appStoreFixture(t);await writeFile(join(f.deps.directory,'install.json'),JSON.stringify({operation:'uninstall',state:'removing',packageName:f.entry.id,serialNo:'device-a'}));
 const store=createStore(f.deps);assert.equal((await store.status()).job.state,'uncertain');assert.equal((await store.status()).job.serialNo,undefined);
 f.setIdentity('device-b');await assert.rejects(store.inspect(),/original CoreBAR/);assert.equal(f.operations.length,0);
 f.setIdentity('device-a');const result=await store.inspect();assert.equal(result.job.observed.status,'NOT_INSTALLED');assert.equal(result.job.serialNo,undefined);assert.equal(f.operations[0].options.serialNo,'device-a');
});

test('reconciliation locks the current operation and requires a terminal app state before retry',async t=>{
 const f=await appStoreFixture(t);await writeFile(join(f.deps.directory,'install.json'),JSON.stringify({operation:'install',state:'installing',packageName:f.entry.id,serialNo:'device-a'}));
 let finish;f.deps.installer.inspect=async()=>new Promise(resolve=>finish=resolve);const store=createStore(f.deps);await store.download({kind:'app',id:f.entry.id,sha256:f.entry.sha256});
 const inspect=store.inspect();while(!finish)await setImmediate();
 await assert.rejects(store.install({id:f.entry.id,sha256:f.entry.sha256,confirm:true}),/progress/);
 finish({status:'INSTALLING'});await inspect;
 await assert.rejects(store.install({id:f.entry.id,sha256:f.entry.sha256,confirm:true}),/Check the previous/);
 assert.equal(f.operations.length,0);
});

test('restored downloads remain private and are rechecked before installation',async t=>{
 const f=await appStoreFixture(t);let checks=0;
 f.deps.marketplace.cachedDownloads=async()=>[f.entry];
 f.deps.marketplace.verifyDownload=async entry=>{assert.deepEqual(entry,f.entry);checks++;throw Error('Cached package changed');};
 const restarted=createStore(f.deps),status=await restarted.status();
 assert.equal(status.downloads.length,1);assert.equal(status.downloads[0].path,undefined);
 await assert.rejects(restarted.install({id:f.entry.id,sha256:f.entry.sha256,confirm:true}),/Cached package changed/);
 assert.equal(checks,1);assert.equal(f.operations.length,0);assert.equal((await restarted.status()).active,false);
});

test('plugin capability results survive library reload and catalog identity is enforced before registration',async t=>{
 const {parsePluginPack}=await import('../workspace/native-plugin.mjs');const {createHash}=await import('node:crypto');
 const directory=await mkdtemp(join(tmpdir(),'ultra-store-plugin-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const bytes=await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/word-v1.0.0.zip',import.meta.url)),{config}=parsePluginPack(bytes);
 const path=join(directory,'package.zip');await writeFile(path,bytes);let imports=0;
 let entry={kind:'plugin',id:config.identifier,name:config.name,sha256:createHash('sha256').update(bytes).digest('hex'),versionCode:config.versionCode,versionName:config.versionName,path};
 const deps={directory,workspace:{plugins:async()=>[],importPlugin:async()=>{imports++;return {ok:true};}},runtime:{status:()=>({enabled:false}),close(){}},marketplace:{download:async()=>entry,cachedDownloads:async()=>[entry]}};
 const store=createStore(deps);let view=await store.status();assert.equal(view.downloads[0].support.supported,true);assert.equal(view.downloads[0].support.supportedButtons,36);assert.equal(view.downloads[0].path,undefined);
 assert.deepEqual(await store.register({id:entry.id,sha256:entry.sha256,revision:'fixture'}),{ok:true});assert.equal(imports,1);
 entry={...entry,id:'different-catalog-package'};const other=createStore(deps);view=await other.status();assert.equal(view.downloads[0].support.supported,false);
 await assert.rejects(other.register({id:entry.id,sha256:entry.sha256,revision:'fixture'}),/does not match/);assert.equal(imports,1);
 entry={...entry,id:config.identifier,versionCode:config.versionCode+1};const mismatched=createStore(deps);await assert.rejects(mismatched.register({id:entry.id,sha256:entry.sha256,revision:'fixture'}),/does not match/);assert.equal(imports,1);
});
