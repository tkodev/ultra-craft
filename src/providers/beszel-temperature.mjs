import {readFile} from 'node:fs/promises';

function configuration(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Temperature publisher configuration is invalid');
 const text=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\p{Cc}]/u.test(v);
 if(!text(raw.url,2048)||!text(raw.token,16384)||!text(raw.sensor,200)||!text(raw.owner,128)||!/^[A-Za-z0-9_.-]+$/.test(raw.owner)||!text(raw.systemId,64)||!/^[A-Za-z0-9]+$/.test(raw.systemId)||!text(raw.entityId,150)||!/^sensor\.ultra_craft_[a-z0-9_]+$/.test(raw.entityId))throw Error('Temperature publisher configuration is invalid');
 const url=new URL(raw.url);
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error('Temperature publisher URL is invalid');
 return {url:url.href.replace(/\/$/,''),token:raw.token,systemId:raw.systemId,sensor:raw.sensor,entityId:raw.entityId,owner:raw.owner};
}

export function createBeszelTemperaturePublisher({readMetrics,configFile,fetchImpl=fetch,intervalMs=15000,now=Date.now}={}){
 if(typeof readMetrics!=='function'||typeof configFile!=='string'||!configFile||!Number.isFinite(intervalMs)||intervalMs<1000||intervalMs>3600000)throw Error('Invalid temperature publisher setup');
 let config=null,enabled=false,owned=false,timer=null,inFlight=null,starting=null,stopping=null,generation=0,stopped=true,lastResult=null,lastState=null,publishedAt=null;
 const status=()=>({enabled,working:!!(inFlight||starting||stopping),owned,entityId:config?.entityId??null,systemId:config?.systemId??null,lastState,publishedAt,lastResult});
 async function request(method,body){
  let response;
  try{response=await fetchImpl(`${config.url}/api/states/${config.entityId}`,{method,headers:{Authorization:`Bearer ${config.token}`,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(10000),...(body?{body:JSON.stringify(body)}:{})});}
  catch{throw Error('Home Assistant temperature request failed');}
  return response;
 }
 async function write(sample,{unavailable=false,requireExisting=false}={}){
  const prior=await request('GET');
  if(prior.status!==404){
   if(!prior.ok)throw Error('Cannot verify temperature entity ownership');
   let body;try{body=await prior.json();}catch{throw Error('Cannot verify temperature entity ownership');}
   if(body?.entity_id!==config.entityId||body.attributes?.ultra_craft_owner!==config.owner)throw Error('Temperature entity belongs to another owner');
  }else if(requireExisting){owned=false;return;}
  const timestamp=sample?.observedAt,age=now()-timestamp;
  const fresh=!unavailable&&sample?.systemId===config.systemId&&sample?.sensor===config.sensor&&sample.status==='live'&&Number.isFinite(timestamp)&&Number.isFinite(sample.staleAfterMs)&&sample.staleAfterMs>0&&sample.staleAfterMs<=180000&&age>=-5000&&age<=sample.staleAfterMs&&typeof sample.temperature==='number'&&Number.isFinite(sample.temperature);
  const state=fresh?String(sample.temperature):'unavailable';
  const attributes={device_class:'temperature',unit_of_measurement:'°C',friendly_name:'CPU temp',ultra_craft_owner:config.owner,source_observed_at:Number.isFinite(timestamp)&&Math.abs(timestamp)<=8640000000000000?new Date(timestamp).toISOString():null};
  const response=await request('POST',{state,attributes});
  if(!response.ok)throw Error('Cannot publish Home Assistant temperature');
  owned=true;lastState=state;publishedAt=now();lastResult=fresh?'Beszel temperature published.':'Temperature marked unavailable.';
 }
 function schedule(current){
  if(!enabled||generation!==current)return;
  timer=setTimeout(()=>{timer=null;run(current).catch(()=>{});},intervalMs);timer.unref?.();
 }
 function run(current){
  if(inFlight)return inFlight;
  inFlight=(async()=>{
   let sample;try{sample=await readMetrics({systemId:config.systemId,sensor:config.sensor});}catch{/* Source errors must not leave a plausible fresh value. */}
   if(!enabled||generation!==current)return;
   try{await write(sample);}catch(error){lastResult=error.message;throw error;}
  })().finally(()=>{inFlight=null;schedule(current);});
  return inFlight;
 }
 return {
  status,
  async start({systemId}={}){
   if(stopping)await stopping;
   if(enabled){if(systemId!==config.systemId)throw Error('Stop temperature publishing before selecting another system');if(starting)await starting;return status();}
   if(starting){await starting;if(systemId!==config?.systemId)throw Error('Temperature publisher system does not match');return status();}
   stopped=false;
   const current=++generation;
   starting=(async()=>{
    let next;try{const bytes=await readFile(configFile);if(bytes.length>32768)throw Error();next=configuration(JSON.parse(bytes.toString('utf8')));}catch{throw Error('Configure the private Home Assistant temperature publisher first');}
    if(systemId!==next.systemId)throw Error('Temperature publisher system does not match');
    if(current!==generation)return;
    config=next;owned=false;enabled=true;
    try{await run(current);}catch(error){enabled=false;clearTimeout(timer);timer=null;throw error;}
   })().finally(()=>{starting=null;});
   await starting;return status();
  },
  stop(){
   if(stopping)return stopping;
   if(stopped)return Promise.resolve(status());
   enabled=false;generation++;clearTimeout(timer);timer=null;
   stopping=(async()=>{
    await starting?.catch(()=>{});await inFlight?.catch(()=>{});
    if(config&&owned){try{await write(null,{unavailable:true,requireExisting:true});}catch(error){lastResult=error.message;throw error;}}
    else lastResult='Temperature publishing stopped.';
    stopped=true;
   })().finally(()=>{stopping=null;});
   return stopping.then(status);
  },
  close(){return this.stop();},
 };
}
