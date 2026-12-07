import {DatabaseSync} from 'node:sqlite';
import {mkdir,readFile,readdir,open,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {prepareOwnedAssetNamespace,planOwnedAssetNamespaceCleanup} from './native-owned-assets.mjs';
import {readBoundedZip} from './native-assets.mjs';
import {verifyNativeBackup} from './native-backup.mjs';

const validId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
async function durable(path,bytes){const file=await open(path,'wx',0o600);try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}}
async function saveStatus(path,status){
 const temporary=`${path}.${randomUUID()}.tmp`;
 try{await durable(temporary,JSON.stringify(status));await rename(temporary,path);}finally{await unlink(temporary).catch(()=>{});}
}

// Rewrite only recovered icon fields. Unknown references keep the entire upload
// on the legacy path, rather than changing text/actions or breaking their images.
export function scopeProfileAssetReferences(request,mapping){
 const copy=structuredClone(request),rewrite=owner=>{if(owner&&Object.hasOwn(mapping,owner.icon))owner.icon=mapping[owner.icon];};
 for(const profile of copy.data){
  rewrite(profile);
  for(const widget of profile.widget){
   rewrite(widget);
   if(widget.type==='HOT_KEY_GROUP'&&Array.isArray(widget.param?.button))for(const button of widget.param.button)rewrite(button);
  }
 }
 let unsupported=false;
 function scan(value,depth=0){
  if(depth>100)throw Error('Asset references are too deeply nested');
  if(typeof value==='string'&&Object.keys(mapping).some(path=>value.includes(path)))unsupported=true;
  else if(value&&typeof value==='object')for(const [key,child]of Object.entries(value)){scan(key,depth+1);scan(child,depth+1);}
 }
 scan(copy);return unsupported?null:copy;
}
function snapshotReferences(path){
 const db=new DatabaseSync(path,{readOnly:true});
 try{db.exec('PRAGMA trusted_schema=OFF');return db.prepare('SELECT id,type,k1,columns,data FROM json_store').all().map(row=>({...row,columns:JSON.parse(row.columns),data:JSON.parse(row.data)}));}
 finally{db.close();}
}

// These records are private transport history. Portable projects and recovery
// snapshots retain flat paths and attachments; only active transport requests
// reference a namespace. Older snapshots can be reimported into a fresh one.
export function createWorkspaceOwnedAssets({directory,workingCopy,source,transport}){
 const root=join(directory,'owned-assets');
 const pathFor=id=>{if(!validId(id))throw Error('Invalid owned asset journal reference');return join(root,id);};
 async function read(id){
  const path=pathFor(id),manifest=JSON.parse(await readFile(join(path,'manifest.json'),'utf8')),archive=await readFile(join(path,'archive.zip'));
  const prepared=prepareOwnedAssetNamespace(archive,{serialNo:manifest.serialNo,ownedNamespace:`ultra-craft/${id}`});
  if(!isDeepStrictEqual(manifest,prepared.manifest))throw Error('Owned asset journal integrity check failed');
  const status=JSON.parse(await readFile(join(path,'status.json'),'utf8'));
  if(!['prepared','uploading','accepted','cleaning','cleaned'].includes(status.phase))throw Error('Invalid owned asset journal phase');
  if(status.receipt&&(status.receipt.status!=='accepted'||status.receipt.namespace!==manifest.namespace||status.receipt.archiveSha256!==manifest.archiveSha256||status.receipt.extractedFiles!==manifest.assets.length))throw Error('Invalid owned asset upload receipt');
  if(['accepted','cleaning','cleaned'].includes(status.phase)&&!status.receipt)throw Error('Missing owned asset upload receipt');
  return {id,path,manifest,archive,status,mapping:prepared.mapping};
 }
 return {
  async prepare(request,archive,serialNo){
   if(!readBoundedZip(archive).size)return null;
   const prepared=prepareOwnedAssetNamespace(archive,{serialNo}),scoped=scopeProfileAssetReferences(request,prepared.mapping);
   if(!scoped)return null;
   const id=prepared.manifest.namespace.split('/')[1],path=pathFor(id);
   await mkdir(root,{recursive:true,mode:0o700});await mkdir(path,{mode:0o700});
   await durable(join(path,'archive.zip'),prepared.upload.archive);
   await durable(join(path,'manifest.json'),JSON.stringify(prepared.manifest));
   await saveStatus(join(path,'status.json'),{phase:'prepared'});
   return {...await read(id),request:scoped};
  },
  async load(id,request,archive,serialNo){
   if(id==null)return null;
   const entry=await read(id);
   if(entry.manifest.serialNo!==serialNo||!entry.archive.equals(archive))throw Error('Owned assets do not match the applied project');
   const scoped=scopeProfileAssetReferences(request,entry.mapping);
   if(!scoped)throw Error('Owned asset references do not match the applied project');
   return {...entry,request:scoped};
  },
  async upload(entry){
   const current=await read(entry.id);
   if(current.status.phase==='cleaning'||current.status.phase==='cleaned')throw Error('Owned assets require journal recovery');
   if(current.status.receipt){await transport.restore(current.manifest,current.archive,{receipt:current.status.receipt});return;}
   if(current.status.phase!=='prepared')throw Error('Owned asset upload outcome is unknown; restore the previous profiles');
   await saveStatus(join(current.path,'status.json'),{phase:'uploading'});
   const receipt=await transport.upload(current.manifest,current.archive);
   await saveStatus(join(current.path,'status.json'),{phase:'accepted',receipt});
  },
  async cleanup({serialNo,applied,candidate}){
   let entries;try{entries=await readdir(root,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return {pending:0};throw error;}
   let pending=0;
   const kept=new Set([applied?.id,candidate?.id].filter(Boolean));
   // Include every retained local checkpoint, not only the last applied backup.
   const recovery=[];
   for(const item of await readdir(directory,{withFileTypes:true}))if(item.isDirectory()&&(item.name==='baseline'||/^snapshot-[a-f0-9-]{36}$/.test(item.name))){
    await verifyNativeBackup(join(directory,item.name));recovery.push(snapshotReferences(join(directory,item.name,'baseline.umpf')));
   }
   const references={current:[snapshotReferences(source),snapshotReferences(workingCopy)],applied:applied?.request??[],recovery:[...recovery,...(candidate?[candidate.request]:[])]};
   for(const item of entries){
    if(!item.isDirectory()||!validId(item.name)||kept.has(item.name))continue;
    try{
     const entry=await read(item.name);
     if(entry.manifest.serialNo!==serialNo)throw Error('Owned asset device mismatch');
     if(entry.status.phase==='cleaned'||entry.status.phase==='prepared')continue;
     if(entry.status.phase!=='accepted'){pending++;continue;}
     // Check references before recording intent. A rejected plan must not turn
     // a safe, untouched directory into an uncertain cleanup operation.
     planOwnedAssetNamespaceCleanup(entry.manifest,entry.archive,{serialNo,receipt:entry.status.receipt,references});
     await saveStatus(join(entry.path,'status.json'),{...entry.status,phase:'cleaning'});
     await transport.cleanup(entry.manifest,entry.archive,{receipt:entry.status.receipt,references});
     await saveStatus(join(entry.path,'status.json'),{...entry.status,phase:'cleaned'});
    }catch{pending++;}
   }
   return {pending};
  },
 };
}
