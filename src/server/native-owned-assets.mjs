import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {createBoundedZip,readBoundedZip,validateWidgetAssetArchive} from './native-assets.mjs';

const prefix='ultra-craft/';
const namespacePattern=/^ultra-craft\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function identity(serialNo){
 if(typeof serialNo!=='string'||!serialNo||serialNo.length>200||/[\u0000-\u0020\u007f]/u.test(serialNo))throw Error('A stable CoreBAR identity is required for owned assets');
 return serialNo;
}
function namespace(value){
 if(typeof value!=='string'||!namespacePattern.test(value))throw Error('Invalid owned asset namespace');
 return value;
}

// No I/O. A caller must retain the manifest/archive privately before uploading.
// The mapping applies only to asset references; it must not rewrite arbitrary text.
export function prepareOwnedAssetNamespace(input,{serialNo,ownedNamespace=prefix+randomUUID()}={}){
 const root=namespace(ownedNamespace),archive=validateWidgetAssetArchive(input),entries=readBoundedZip(archive);
 if(!entries.size)throw Error('An owned namespace needs at least one image');
 const assets=[...entries].map(([path,bytes])=>({path,bytes:bytes.length,sha256:sha(bytes)})).sort((a,b)=>a.path.localeCompare(b.path,'en'));
 const manifest={version:1,namespace:root,serialNo:identity(serialNo),archiveSha256:sha(archive),assets};
 const mapping=Object.fromEntries(assets.map(({path})=>[`file://${path}`,`file://${root}/${path}`]));
 return {manifest,mapping,upload:{subDir:root,isFull:false,archive},expectedExtractedFiles:assets.length};
}

function assertUnreferenced(value,root){
 let visited=0;const ancestors=new Set();
 function walk(item,depth=0){
  if(++visited>1000000||depth>100)throw Error('Asset reference inventory exceeds the inspection limit');
  if(typeof item==='string'){
   if(item.length>1048576)throw Error('Asset reference inventory exceeds the inspection limit');
   if(item.includes(root))throw Error('Owned assets are still referenced by a current, applied or recovery configuration');
   return;
  }
  if(item===null||typeof item==='boolean'||typeof item==='number'&&Number.isFinite(item))return;
  if(!item||typeof item!=='object'||(!Array.isArray(item)&&![Object.prototype,null].includes(Object.getPrototypeOf(item))))throw Error('Asset reference inventory must contain complete JSON snapshots');
  if(ancestors.has(item))throw Error('Asset reference inventory contains a cycle');
  ancestors.add(item);
  for(const [key,child]of Object.entries(item)){walk(key,depth+1);walk(child,depth+1);}
  ancestors.delete(item);
 }
 walk(value);
}

// Planning only. The caller must load these records from its trusted private
// deployment journal, collect every retained recovery snapshot, and serialize
// cleanup against imports/deployments. Hashes verify integrity, not ownership.
export function planOwnedAssetNamespaceCleanup(manifest,archive,{serialNo,receipt,references}={}){
 if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))throw Error('Missing owned asset manifest');
 const restored=prepareOwnedAssetNamespace(archive,{serialNo,ownedNamespace:manifest.namespace});
 if(!isDeepStrictEqual(restored.manifest,manifest))throw Error('Owned asset manifest does not match its saved device archive');
 if(!receipt||receipt.namespace!==manifest.namespace||receipt.archiveSha256!==manifest.archiveSha256||receipt.status!=='accepted'||receipt.extractedFiles!==manifest.assets.length)throw Error('Owned asset cleanup needs a matching successful upload receipt');
 if(!references||typeof references!=='object'||Array.isArray(references)||Object.keys(references).sort().join(',')!=='applied,current,recovery')throw Error('Inspect current, applied and every retained recovery configuration before cleanup');
 for(const value of Object.values(references))assertUnreferenced(value,manifest.namespace);
 return {namespace:manifest.namespace,removedImages:manifest.assets.length,
  cleanup:{subDir:manifest.namespace,isFull:true,archive:createBoundedZip(new Map()),expectedExtractedFiles:0},
  restore:{...restored.upload,isFull:true,expectedExtractedFiles:manifest.assets.length},
  hardwareVerified:false};
}
