import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {writeFile,rename,unlink} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {readClosedNativeFile} from '@ultra-craft/corebar/native-file';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {editNativeVivoLayers} from './native-vivo-edit.mjs';
import {prepareNativeVivoArchive} from './native-vivo-archive.mjs';
import {removeVivoButtonBindings} from './native-vivo-binding-cleanup.mjs';
import {planVivoLayerAssets} from './native-vivo-layers.mjs';
import {assertNativeVivoProfile,nativeVivoDisplay,nativeVivoProfileId,nativeVivoProfiles,nativeVivoResourceRows,removeNativeVivoDisplay,vivoProfileDisplays} from './native-vivo-profile.mjs';

const vivoProduct=268435459;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const identity=columns=>({sn:columns.sn,productId:columns.productId,gatewayType:columns.gatewayType,netId:columns.netId,workMode:columns.workMode,extraConfig:columns.extraConfig});
export const vivoLocalReason='Vivo changes are saved locally. Apply and verify this display separately, or discard its changes, before applying profiles.';
function displayInventory(db,id,data,profileId){
 const {dataConfig,attachmentPrefix}=nativeVivoDisplay(data,profileId);
 return {dataConfig,resources:nativeVivoResourceRows(db,id,attachmentPrefix).map(file=>({name:file.file_name.slice(attachmentPrefix.length),
  ...(file.data instanceof Uint8Array?{sha256:digest(file.data)}:{invalidType:file.data===null?'null':typeof file.data,value:String(file.data)})}))};
}
function inventory(path,profileId){
 summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly:true});
 try{return db.prepare("SELECT id,columns,data FROM json_store WHERE type='module' ORDER BY id").all().flatMap(row=>{
  const columns=JSON.parse(row.columns);if(columns.productId!==vivoProduct)return [];
  const data=JSON.parse(row.data),base=displayInventory(db,row.id,data,profileId);
  const overlays=profileId==null?Object.keys(nativeVivoProfiles(data)).filter(key=>nativeVivoProfileId(key)!==null)
   .map(key=>({key,...displayInventory(db,row.id,data,nativeVivoProfileId(key))})):undefined;
  return [{id:row.id,name:columns.name??'Vivo Cube',identity:identity(columns),netConfig:data.netConfig,...base,overlays}];
 });}finally{db.close();}
}
export function reviewLocalVivoChanges(current,applied,profileId){
 const before=inventory(applied,profileId),after=inventory(current,profileId),ids=new Set([...before,...after].map(module=>module.id));
 const modules=[...ids].filter(id=>{
  const a=after.find(module=>module.id===id),b=before.find(module=>module.id===id);
  const content=value=>value&&(({name,...rest})=>rest)(value);
  return !isDeepStrictEqual(content(a),content(b));
 }).map(id=>({id,name:(after.find(module=>module.id===id)??before.find(module=>module.id===id)).name}));
 return {pending:modules.length>0,modules,applyAvailable:false,reason:vivoLocalReason};
}

function discardInCopy(path,applied,moduleId,profileId){
 const previous=new DatabaseSync(applied,{readOnly:true}),db=new DatabaseSync(path);
 try{
  const row=previous.prepare("SELECT columns,data FROM json_store WHERE id=? AND type='module'").get(moduleId);
  const current=db.prepare("SELECT columns,data FROM json_store WHERE id=? AND type='module'").get(moduleId);
  if(!row||!current||JSON.parse(row.columns).productId!==vivoProduct||!isDeepStrictEqual(identity(JSON.parse(row.columns)),identity(JSON.parse(current.columns))))throw Error('Vivo module identity changed; restore its source configuration first');
  const saved=JSON.parse(row.data),data=JSON.parse(current.data);
  assertNativeVivoProfile(db,profileId,moduleId);
  const currentDisplay=nativeVivoDisplay(data,profileId),savedDisplay=nativeVivoDisplay(saved,profileId),scope=currentDisplay.profileKey;
  const bindings=value=>{
   if(!scope||value.profiles===undefined)return value.profiles;
   if(!value.profiles||typeof value.profiles!=='object'||Array.isArray(value.profiles))throw Error('Unsupported Vivo profile bindings');
   return Object.hasOwn(value.profiles,scope)?{[scope]:value.profiles[scope]}:undefined;
  };
  const localBindings=bindings(data),savedBindings=bindings(saved);
  // Restore only binding removals implied by missing original buttons. Other
  // binding edits remain protected, including edits made outside Ultra Craft.
  if(!isDeepStrictEqual(localBindings,savedBindings)){
   planVivoLayerAssets(savedDisplay.dataConfig);planVivoLayerAssets(currentDisplay.dataConfig);
   const currentWidgets=currentDisplay.dataConfig.layers.flatMap(layer=>layer.widgets);
   const removed=savedDisplay.dataConfig.layers.flatMap(layer=>layer.widgets).filter(widget=>!currentWidgets.some(item=>item.id===widget.id&&item.uniqueId===widget.uniqueId));
   let expected;
   try{expected=removeVivoButtonBindings(savedBindings,removed).profiles;}catch{throw Error('Discard Vivo binding changes before discarding its saved resources');}
   if(!removed.length||!isDeepStrictEqual(localBindings,expected))throw Error('Discard Vivo binding changes before discarding its saved resources');
   if(scope){
    if(Object.hasOwn(saved.profiles??{},scope)){data.profiles??={};data.profiles[scope]=saved.profiles[scope];}
    else if(data.profiles)delete data.profiles[scope];
   }else data.profiles=structuredClone(saved.profiles);
  }
  if(scope){
   removeNativeVivoDisplay(data,profileId);
   if(savedDisplay.overlay){data[vivoProfileDisplays]??={};data[vivoProfileDisplays][scope]=savedDisplay.overlay;}
  }else for(const key of ['dataConfig','netConfig']){if(Object.hasOwn(saved,key))data[key]=saved[key];else delete data[key];}
  db.exec('BEGIN IMMEDIATE');
  try{
   db.prepare("UPDATE json_store SET data=? WHERE id=? AND type='module'").run(JSON.stringify(data),moduleId);
   const prefix=currentDisplay.scopedPrefix??'';
   const files=nativeVivoResourceRows(db,moduleId,prefix);for(const file of files)db.prepare('DELETE FROM file_store WHERE owner_id=? AND file_name=?').run(moduleId,file.file_name);
   if(!scope||savedDisplay.overlay)for(const file of nativeVivoResourceRows(previous,moduleId,prefix))db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)').run(moduleId,file.file_name,file.data);
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
 }finally{db.close();previous.close();}
}

// Validate the complete candidate before replacing the closed working file.
export async function saveLocalVivoChanges(path,applied,input){
 if(input.operation!=='vivo'||input.confirmLocal!==true||!Number.isSafeInteger(input.moduleId)||input.moduleId<=0)throw Error('Confirm saving Vivo changes locally');
 const temporary=`${path}.${randomUUID()}.vivo`;
 try{
  const original=await readClosedNativeFile(path);
  if(digest(original)!==input.revision)throw Error('Project changed. Refresh before editing');
  await writeFile(temporary,original,{mode:0o600,flag:'wx'});
  let result;
  if(input.discardLocal===true){
   if(input.layerChanges?.length)throw Error('Choose either saving or discarding Vivo changes');
   discardInCopy(temporary,applied,input.moduleId,input.profileId);result={operation:'vivo',status:'local-discarded',deploymentAvailable:false};
  }else{
   if(!Array.isArray(input.layerChanges)||!input.layerChanges.length)throw Error('Prepare Vivo edits before saving them');
   const candidate=editNativeVivoLayers(temporary,input.moduleId,input.layerChanges,input.profileId),archive=prepareNativeVivoArchive(temporary,input.moduleId,input.profileId);
   result={operation:'vivo',status:'local-saved',deploymentAvailable:false,layers:candidate.layers,buttonPreview:candidate.buttonPreview,bindingCleanup:candidate.bindingCleanup,review:archive.review,archiveBase64:archive.archive.toString('base64')};
  }
  // The read verifies there is no live WAL before the atomic replacement.
  await readClosedNativeFile(temporary);
  if(!isDeepStrictEqual(await readClosedNativeFile(path),original))throw Error('Project changed. Refresh before editing');
  await rename(temporary,path);return result;
 }finally{await unlink(temporary).catch(()=>{});}
}
