import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {DatabaseSync} from 'node:sqlite';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';

export const NATIVE_METRIC_TYPES=Object.freeze(['CPU','MEMORY','STORAGE','NETWORK']);
const exec=promisify(execFile),object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const count=value=>Number.isSafeInteger(value)&&value>=0;
export function nativeMetricTypes(path){summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly:true});try{db.exec('PRAGMA trusted_schema=OFF');return [...new Set(db.prepare("SELECT data FROM json_store WHERE type='profileCbWidget'").all().map(row=>JSON.parse(row.data).deploymentData?.type).filter(type=>NATIVE_METRIC_TYPES.includes(type)))];}finally{db.close();}}
export function validateNativeMetric(type,value){
 if(!NATIVE_METRIC_TYPES.includes(type))throw Error('Unsupported host metric');
 if(type==='NETWORK'){if(!object(value)||!count(value.totalReceived)||!count(value.totalSent))throw Error('Host network sample is unavailable');return {totalReceived:value.totalReceived,totalSent:value.totalSent};}
 if(!Number.isInteger(value)||value<0||value>100)throw Error('Host percentage sample is unavailable');return value;
}
export function createMacMetricsSampler({helperPath=fileURLToPath(new URL('../../../artifacts/runtime/ultra-craft-host-metrics',import.meta.url)),execute=exec,now=Date.now,wait=delay,platform=process.platform}={}){
 let previousTicks=null,cached=null,inFlight=null;
 async function read(){
  if(platform!=='darwin')throw Error('Native host metrics currently require macOS');
  let result;try{result=await execute(helperPath,[],{timeout:2000,maxBuffer:8192,encoding:'utf8'});}catch{cached=null;throw Error('Build the macOS metrics helper with node scripts/build-host-metrics.mjs before enabling metrics');}
  let raw;try{raw=JSON.parse(result.stdout);}catch{cached=null;throw Error('Invalid host metrics sample');}
  if(!object(raw)||!object(raw.cpuTicks)||!['user','system','idle','nice'].every(key=>count(raw.cpuTicks[key])))throw Error('Invalid host metrics sample');
  const values={};for(const type of ['MEMORY','STORAGE','NETWORK'])if(raw[type]!==undefined)values[type]=validateNativeMetric(type,raw[type]);
  const ticks=raw.cpuTicks;
  if(previousTicks){const delta=Object.fromEntries(['user','system','idle','nice'].map(key=>[key,ticks[key]-previousTicks[key]])),total=Object.values(delta).reduce((a,b)=>a+b,0);if(Object.values(delta).every(count)&&Number.isSafeInteger(total)&&total>0)values.CPU=Math.round((total-delta.idle)*100/total);}
  previousTicks={user:ticks.user,system:ticks.system,idle:ticks.idle,nice:ticks.nice};cached={at:now(),values};return values;
 }
 async function load(){if(!inFlight)inFlight=read().catch(error=>{cached=null;throw error;}).finally(()=>{inFlight=null;});return inFlight;}
 return {
  async check(){await load();},
  async sample(type){if(!NATIVE_METRIC_TYPES.includes(type))throw Error('Unsupported host metric');let values=cached&&now()-cached.at>=0&&now()-cached.at<1000?cached.values:await load();if(type==='CPU'&&values.CPU===undefined){await wait(200);values=await load();}return validateNativeMetric(type,values[type]);},
 };
}

// Constructing this object is inert. Only an explicit start opens a paired event
// session. Replies are limited to types present in the applied configuration.
export function createNativeMetricsRuntime({device,allowedTypes,serialNo,sampler=createMacMetricsSampler(),heartbeatMs=20000,now=Date.now,sourceLabel='Mac'}){
 let session,unsubscribe,starting,heartbeat,generation=0,lastResult=null,working=0;
 const seen=new Map(),pending=new Set();
 function stop(){generation++;clearTimeout(heartbeat);unsubscribe?.();session?.close();session=null;unsubscribe=null;seen.clear();pending.clear();}
 const identity=async()=>typeof serialNo==='function'?await serialNo():serialNo;
 const status=()=>({enabled:Boolean(session&&!session.closed),working:working>0,lastResult});
 return {
  status,
  async start(){
   if(session&&!session.closed)return status();if(starting)return starting;const current=generation;
   starting=(async()=>{
    const serial=await identity();if(typeof serial!=='string'||!serial||serial.length>200)throw Error('Choose a paired native configuration before enabling host metrics');
    const types=await allowedTypes();if(!Array.isArray(types)||!types.some(type=>NATIVE_METRIC_TYPES.includes(type)))throw Error('Apply a native host metrics widget before enabling metrics');
    await sampler.check();if(current!==generation)return status();const connection=await device.openEvents({serialNo:serial});if(current!==generation){connection.close();return status();}session=connection;
    const keepAlive=async()=>{if(connection.closed||current!==generation)return;try{if(await identity()!==serial)throw Error('Changed device');await connection.request(20,null);}catch{connection.close();lastResult='Host metrics connection lost. Enable metrics again after reconnecting.';return;}if(!connection.closed&&current===generation){heartbeat=setTimeout(keepAlive,heartbeatMs);heartbeat.unref?.();}};
    heartbeat=setTimeout(keepAlive,heartbeatMs);heartbeat.unref?.();
    unsubscribe=connection.subscribe(message=>{
     if(message?.act!==1000000||!NATIVE_METRIC_TYPES.includes(message.data?.type))return;
     const type=message.data.type;if(typeof message.id!=='string'||!message.id||message.id.length>200||message.code!==undefined||message.data.payload!=null||Object.keys(message.data).some(key=>!['type','payload'].includes(key))){connection.reply(message,400);return;}
     if(pending.has(type)||working>=4)return;
     const prior=seen.get(message.id);if(prior!==undefined&&now()-prior>=0&&now()-prior<30000)return;
     seen.set(message.id,now());if(seen.size>200)seen.delete(seen.keys().next().value);pending.add(type);working++;
     Promise.resolve().then(async()=>{
      if(await identity()!==serial){stop();lastResult='The selected CoreBAR changed. Enable metrics again for the current configuration.';return;}
      const permitted=await allowedTypes();if(connection.closed||current!==generation)return;if(!Array.isArray(permitted)||!permitted.includes(type)){connection.reply(message,403);return;}
      const payload=validateNativeMetric(type,await sampler.sample(type));
      // A profile or device can change while the sample is collected.
      if(connection.closed||current!==generation)return;if(await identity()!==serial){stop();return;}if(!(await allowedTypes()).includes(type)){connection.reply(message,403);return;}
      connection.reply(message,200,{type,payload});lastResult=`Sharing aggregate ${sourceLabel} metrics with the applied CoreBAR widgets.`;
     }).catch(()=>{if(!connection.closed&&current===generation)connection.reply(message,503);lastResult='A host metrics sample was unavailable. No placeholder value was sent.';}).finally(()=>{pending.delete(type);working--;});
    });
    lastResult='Host metrics enabled for applied widgets.';return status();
   })().finally(()=>{starting=null;});return starting;
  },
  stop(){stop();lastResult='Host metrics stopped.';return status();},
  close:stop,
 };
}
