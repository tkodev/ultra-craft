import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {parseModuleDiscovery} from '../workspace/native-gateway.mjs';
const kinds={268435457:'dot-key',268435458:'knob-key',268435459:'vivo-cube',268435460:'sense-cube',268435461:'pc-boot-card'};

// CAN discovery only: no pairing, address assignment or gateway replacement.
export async function discoverWiredModules(session,known=[],{wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onComplete=()=>{}}={}){
 const found=new Map();let rejected=0,conflicting=false;
 const unsubscribe=session.subscribe(message=>{
  if(message?.act!==30102)return;
  try{
   const module=parseModuleDiscovery(message);if(module.interfaceType!=='can')return;
   module.serialNumber=module.serialNumber.toLowerCase();
   const prior=found.get(module.serialNumber);
   if(prior&&!isDeepStrictEqual(prior,module)){conflicting=true;return;}
   if(!prior&&found.size>=128){rejected++;return;}
   found.set(module.serialNumber,module);
  }catch{rejected++;}
 });
 let error,stopped=false;
 try{await session.request(30100,'can');await wait(5000);}catch{error=true;}
 finally{try{await session.request(30101,null);stopped=true;}catch{/* Acknowledgement is unknown; expose an explicit stop retry. */}finally{unsubscribe();}}
 const modules=[...found.values()].map(module=>{
  const saved=known.find(item=>item.serialNo?.toLowerCase()===module.serialNumber);
  return {identity:createHash('sha256').update(module.serialNumber).digest('hex').slice(0,12),kind:kinds[module.productId],address:module.netId,workMode:module.workMode,configured:!!saved,identityMatches:!saved||saved.productId===module.productId,...(saved?{moduleId:saved.id}:{})};
 });
 const complete=!error&&stopped&&!conflicting&&rejected===0;
 if(complete)onComplete([...found.values()].map(data=>({act:30102,code:200,data:structuredClone(data)})));
 return {status:'module-discovery',complete,stopped,conflicting,rejected,modules,
  warning:!stopped?'Discovery stop was not confirmed. Use Stop module discovery before continuing.':error?'Discovery was interrupted. Results may be incomplete.':conflicting||rejected?'Some discovery records were invalid or conflicting. Do not use this scan for configuration.':'Scan finished. Discovered modules have not been added or paired.'};
}
