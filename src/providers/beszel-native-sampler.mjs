import {validateNativeMetric} from '../server/native-metrics.mjs';

export const BESZEL_NATIVE_METRICS=Object.freeze(['CPU','MEMORY','STORAGE']);
const fields={CPU:'cpu',MEMORY:'ram',STORAGE:'disk'};

// The stock CoreBAR requests only a metric type, so this adapter deliberately
// serves one selected Beszel system. Temperature needs a separate sensor path.
export function createBeszelNativeSampler({readMetrics,systemId,now=Date.now}={}){
 if(typeof readMetrics!=='function'||typeof systemId!=='string'||!/^[a-zA-Z0-9]{1,64}$/.test(systemId))throw Error('Choose a Beszel system');
 async function read(){
  const sample=await readMetrics({systemId});
  const age=now()-sample?.observedAt;
  if(sample?.systemId!==systemId||sample.status!=='live'||!Number.isFinite(sample.observedAt)||!Number.isFinite(sample.staleAfterMs)||sample.staleAfterMs<=0||sample.staleAfterMs>180000||age< -5000||age>sample.staleAfterMs)throw Error('Fresh Beszel telemetry is unavailable');
  return sample;
 }
 return {
  async check(){await read();},
  async sample(type){
   if(!BESZEL_NATIVE_METRICS.includes(type))throw Error('This Beszel widget type is unavailable');
   const value=(await read())[fields[type]];
   if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>100)throw Error('Beszel percentage is unavailable');
   return validateNativeMetric(type,Math.round(value));
  },
 };
}
