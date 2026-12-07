import {createHostPeerCheck} from './host-runtime-peer.mjs';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {createMarketplace} from './marketplace.mjs';
import {createCorebarAppInstaller} from './corebar-app-install.mjs';
import {createPluginRuntime} from './plugin-runtime.mjs';
import {inspectPluginPack} from './native-plugin.mjs';
import {createNativeMetricsRuntime} from './native-metrics.mjs';

export function createStore({directory,device,workspace,marketplace=createMarketplace({directory:join(directory,'packages')}),installer=createCorebarAppInstaller({device}),runtime=createPluginRuntime({device,peerCheck:createHostPeerCheck(),allowedVolume:()=>workspace.allowedMacVolume?.()??false,serialNo:()=>workspace.deviceIdentity(),allowedUrls:()=>workspace.allowedPluginUrls(),allowedActions:workspace.allowedPluginActions?()=>workspace.allowedPluginActions():undefined}),metrics=createNativeMetricsRuntime({device,serialNo:()=>workspace.deviceIdentity(),allowedTypes:()=>workspace.allowedMetricTypes()})}) {
  let job=null,initialized,active=false,queue=Promise.resolve();const downloads=new Map();
  const statePath=join(directory,'install.json');
  async function describeDownload(entry){
    if(entry.kind!=='plugin')return entry;
    let support;
    try {
      const bytes=await readFile(entry.path);
      if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error();
      support=inspectPluginPack(bytes);
      if(support.identifier!==entry.id||support.versionCode!==entry.versionCode||support.versionName!==entry.versionName)throw Error();
    }catch{support={supported:false,supportedButtons:0,totalButtons:0,reason:'Package does not match a supported, verified catalog entry'};}
    return {...entry,support};
  }
  async function persist(value){await mkdir(directory,{recursive:true,mode:0o700});await writeFile(statePath+'.tmp',JSON.stringify(value),{mode:0o600});await rename(statePath+'.tmp',statePath);}
  function save(value){job=value;queue=queue.catch(()=>{}).then(()=>persist(value));return queue;}
  function publicJob(){if(!job)return null;const {serialNo,...value}=job;return value;}
  async function init(){initialized??=(async()=>{try{job=JSON.parse(await readFile(statePath,'utf8'));if(['starting','downloading','installing','removing','checking'].includes(job.state)){await save({...job,state:'uncertain',message:'Bridge restarted during an app operation. Check the device state before retrying.'});}}catch(e){if(e.code!=='ENOENT')throw e;}for(const entry of await marketplace.cachedDownloads?.()??[])downloads.set(`${entry.kind}:${entry.id}`,await describeDownload(entry));})().catch(error=>{initialized=null;throw error;});await initialized;}
  async function identity(){const serialNo=await workspace.deviceIdentity();if(typeof serialNo!=='string'||!serialNo)throw Error('Configure the intended CoreBAR first');return serialNo;}
  function requireReconciled(){if(job?.state==='uncertain'&&!['INSTALLED','NOT_INSTALLED'].includes(job.observed?.status))throw new Error('Check the previous app operation before retrying');}
  function launch(operation){
    void operation().then(result=>save({...job,...result,progress:result.state==='installed'?100:null}))
      .catch(()=>save({...job,state:'uncertain',message:'Cannot record operation completion. Check the device.'}))
      .finally(()=>{active=false;}).catch(()=>{});
  }
  return {
    list:(kind,page,keyword)=>marketplace.list(kind,page,keyword),
    async status(){await init();return {job:publicJob(),active,runtime:runtime.status(),macVolumeAvailable:await workspace.allowedMacVolume?.()??false,hostActions:workspace.allowedPluginActions?await workspace.allowedPluginActions():[],metrics:metrics.status(),downloads:[...downloads.values()].map(({path,...item})=>item),plugins:await workspace.plugins()};},
    async download(input){await init();const entry=await describeDownload(await marketplace.download(input.kind,input.id,input.sha256));downloads.set(`${input.kind}:${input.id}`,entry);const {path,...result}=entry;return result;},
    async install(input){
      await init();if(active)throw new Error('App operation already in progress');
      const entry=downloads.get(`app:${input.id}`);
      if(input.confirm!==true||!entry||entry.kind!=='app'||entry.sha256!==input.sha256)throw new Error('Download and review the app first');
      requireReconciled();active=true;
      try{
        await marketplace.verifyDownload?.(entry);
        const serialNo=await identity(),apps=await workspace.apps();
        if(!Array.isArray(apps))throw Error('Installed app inventory unavailable');
        const existing=apps.find(app=>app.application===entry.id);
        // Bundled Calculator is a system app, but its vendor update is supported.
        if(existing&&existing.isScreensaver!==false)throw Error('Screensaver or unknown app type cannot be installed here');
        await save({operation:'install',state:'starting',serialNo,packageName:entry.id,versionCode:entry.versionCode,versionName:entry.versionName,message:'CoreBAR downloads its own vendor copy; local checksum verification does not attest device bytes.'});
        launch(()=>installer.install({packageName:entry.id,versionCode:entry.versionCode,versionName:entry.versionName,serialNo},progress=>{void save({...job,...progress}).catch(()=>{});}));
      }catch(e){active=false;throw e;}
      return {job:publicJob(),active};
    },
    async uninstall(input){
      await init();if(active)throw Error('App operation already in progress');
      if(input.confirm!==true)throw Error('Confirm app removal');
      requireReconciled();active=true;
      try{
        const serialNo=await identity(),apps=await workspace.apps();
        const existing=Array.isArray(apps)?apps.find(app=>app.application===input.id):null;
        if(!existing||existing.systemApp!==false||existing.isScreensaver!==false)throw Error('Only installed non-system apps can be removed');
        const review=await workspace.appRemovalReview(input.id);
        if(review?.allowed!==true)throw Error('App dependencies are present or could not be verified');
        await save({operation:'uninstall',state:'removing',serialNo,packageName:input.id,message:'Removing this app may erase its app-local settings. Project backups cannot restore them.'});
        launch(()=>installer.uninstall({packageName:input.id,serialNo}));
      }catch(e){active=false;throw e;}
      return {job:publicJob(),active};
    },
    async inspect(){
      await init();if(active||!job)throw new Error('No completed app operation to check');
      active=true;const checked=job;try{
      const serialNo=await identity();if(checked.serialNo&&checked.serialNo!==serialNo)throw Error('Select the configuration for the original CoreBAR before checking this operation');
      const observed=await installer.inspect(checked.packageName,{serialNo});await save({...checked,observed});return {job:publicJob()};}finally{active=false;}
    },
    async register(input){await init();const entry=downloads.get(`plugin:${input.id}`);if(!entry||entry.sha256!==input.sha256)throw new Error('Download and review the plugin first');await marketplace.verifyDownload?.(entry);const bytes=await readFile(entry.path);if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error('Downloaded plugin changed. Verify it again');const support=inspectPluginPack(bytes);if(support.identifier!==entry.id||support.versionCode!==entry.versionCode||support.versionName!==entry.versionName)throw new Error('Downloaded plugin does not match the reviewed catalog entry');if(!support.supported)throw new Error('This plugin has no supported buttons');if(input.replace===true&&input.confirm!==true)throw new Error('Confirm template update');return workspace.importPlugin(bytes,input.revision,input.replace===true);},
    async enable(input){if(input.enabled===true){if(input.confirm!==true)throw new Error('Confirm Mac actions first');return runtime.start({textEntry:input.textEntry??false,localFiles:input.localFiles??false,commands:input.commands??false,volume:input.volume??false});}return runtime.stop();},
    async 'enable-metrics'(input){if(input.enabled===true){if(input.confirm!==true)throw new Error('Confirm sharing metrics first');return metrics.start(input);}return metrics.stop();},
    close(){runtime.close();void Promise.resolve(metrics.close()).catch(()=>{});},
  };
}
