import {isDeepStrictEqual} from 'node:util';

const DOT_KEY=268435457;
const gestures=['singleClick','doubleClick','longPress'];
function keys(module){
 if(!module)return new Map();
 if(!Array.isArray(module.config))throw Error('Unsupported Dot Key scene configuration');
 const result=new Map();
 for(const key of module.config){
  if(!key||!Number.isInteger(key.keyCode)||key.keyCode<0||key.keyCode>2||result.has(key.keyCode))throw Error('Unsupported Dot Key button');
  for(const event of gestures)if(key[event]!==undefined&&(!key[event]||!Array.isArray(key[event].actions)))throw Error('Unsupported Dot Key scene');
  result.set(key.keyCode,key);
 }
 return result;
}
// LineOS removes missing gestures only for keys that are present in the list.
// Send omitted keys once with no gestures before applying the canonical profile.
export function dotCleanupProfiles(previousProfiles,nextProfiles){
 const cleanup=structuredClone(nextProfiles);let needed=false;
 for(const previous of previousProfiles){
  let next=cleanup.find(profile=>profile.id===previous.id);const deleted=!next;
  if(deleted)next={...structuredClone(previous),default:false,widget:[],module:[]};
  let profileNeeded=false;
  for(const module of previous.module.filter(module=>module.productId===DOT_KEY)){
   let target=next.module.find(candidate=>candidate.productId===DOT_KEY&&candidate.serialNo===module.serialNo);
   if(target&&isDeepStrictEqual(module.config,target.config))continue;
   const before=keys(module),after=keys(target);
   for(const [keyCode,key] of before){
    if(after.has(keyCode)||!gestures.some(event=>key[event]?.actions.length))continue;
    if(!target){target={...structuredClone(module),config:[]};next.module.push(target);}
    target.config.push({keyCode});needed=true;profileNeeded=true;
   }
  }
  if(deleted&&profileNeeded)cleanup.push(next);
 }
 return needed?cleanup:null;
}
