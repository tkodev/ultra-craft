import {createBeszelTileRuntime} from './beszel-tile-runtime.mjs';
import {createNativeMetricsRuntime} from './native-metrics.mjs';
import {createBeszelNativeSampler,BESZEL_NATIVE_METRICS} from './providers/beszel-native-sampler.mjs';
export function createSelectableMetrics({device,workspace,readBeszelMetrics,temperature,macMetricsAvailable=true,createRuntime=createNativeMetricsRuntime}){
 const tiles=workspace.appliedBeszelTiles?createBeszelTileRuntime({workspace,readMetrics:readBeszelMetrics}):null;
 let runtime=null,source=null,systemId=null,transition=null,closed=false;
 const serial=operation=>{const next=(transition??Promise.resolve()).catch(()=>{}).then(operation);transition=next;void next.finally(()=>{if(transition===next)transition=null;}).catch(()=>{});return next;};
 const status=()=>({...runtime?.status(),enabled:!!(runtime?.status().enabled||tiles?.status().enabled),working:!!(runtime?.status().working||tiles?.status().working),tiles:tiles?.status(),source,systemId,temperatureAvailable:!!temperature,temperature:temperature?.status()});
 return {
  status,
  start(input={}){return serial(async()=>{
   if(closed)throw Error('Metrics runtime is closed');
   if(input.temperature===true&&(input.source!=='beszel'||!temperature))throw Error('Temperature publisher is unavailable');
   if(runtime?.status().enabled||tiles?.status().enabled)throw Error('Stop metrics before choosing a source');
   const selected=input.source??'mac';if(!['mac','beszel'].includes(selected))throw Error('Choose a supported metrics source');
   if(selected==='mac'&&!macMetricsAvailable)throw Error('Mac metrics require a local macOS server');
   const sampler=selected==='beszel'?createBeszelNativeSampler({readMetrics:readBeszelMetrics,systemId:input.systemId}):undefined;

    const next=createRuntime({device,serialNo:()=>workspace.deviceIdentity(),allowedTypes:async()=>{const types=await workspace.allowedMetricTypes();return selected==='beszel'?types.filter(type=>BESZEL_NATIVE_METRICS.includes(type)):types;},...(sampler?{sampler}:{}),sourceLabel:selected==='beszel'?'Beszel':'Mac'});
    runtime?.close();runtime=next;source=selected;systemId=selected==='beszel'?input.systemId:null;
    try{const hasTiles=selected==='beszel'&&(await workspace.appliedBeszelTiles?.())?.widgets.length;if(!hasTiles||(await workspace.allowedMetricTypes()).some(type=>BESZEL_NATIVE_METRICS.includes(type)))await next.start();if(hasTiles)await tiles.start();if(input.temperature===true)await temperature.start({systemId});}catch(error){next.close();await tiles?.stop().catch(()=>{});await temperature?.stop().catch(()=>{});throw error;}
    return status();
  });},
  stop(){return serial(async()=>{runtime?.stop();try{await tiles?.stop();}finally{await temperature?.stop();}return status();});},
  close(){closed=true;runtime?.close();return serial(async()=>{runtime?.close();try{await tiles?.close();}finally{await temperature?.close();}});},
 };
}
