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

const vivoProduct=268435459;
const resourcePath=/^widget\/[1-6]0[1-6]\/(?:rawIcon|unpressedIcon|pressedIcon)$/;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const identity=columns=>({sn:columns.sn,productId:columns.productId,gatewayType:columns.gatewayType,netId:columns.netId,workMode:columns.workMode,extraConfig:columns.extraConfig});
export const vivoLocalReason='Vivo changes are saved locally. Apply and verify this display separately, or discard its changes, before applying profiles.';
function resources(db,id){
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='file_store'").get())return [];
 return db.prepare('SELECT file_name,data FROM file_store WHERE owner_id=? ORDER BY file_name,rowid').all(id).filter(row=>resourcePath.test(row.file_name));
}
function inventory(path){
 summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly:true});
 try{return db.prepare("SELECT id,columns,data FROM json_store WHERE type='module' ORDER BY id").all().flatMap(row=>{
  const columns=JSON.parse(row.columns);if(columns.productId!==vivoProduct)return [];
  const data=JSON.parse(row.data);return [{id:row.id,name:columns.name??'Vivo Cube',identity:identity(columns),
   dataConfig:data.dataConfig,netConfig:data.netConfig,resources:resources(db,row.id).map(file=>({name:file.file_name,
    ...(file.data instanceof Uint8Array?{sha256:digest(file.data)}:{invalidType:file.data===null?'null':typeof file.data,value:String(file.data)})}))}];
 });}finally{db.close();}
}
export function reviewLocalVivoChanges(current,applied){
 const before=inventory(applied),after=inventory(current),ids=new Set([...before,...after].map(module=>module.id));
 const modules=[...ids].filter(id=>{
  const a=after.find(module=>module.id===id),b=before.find(module=>module.id===id);
  const content=value=>value&&(({name,...rest})=>rest)(value);
  return !isDeepStrictEqual(content(a),content(b));
 }).map(id=>({id,name:(after.find(module=>module.id===id)??before.find(module=>module.id===id)).name}));
 return {pending:modules.length>0,modules,applyAvailable:false,reason:vivoLocalReason};
}

function discardInCopy(path,applied,moduleId){
 const previous=new DatabaseSync(applied,{readOnly:true}),db=new DatabaseSync(path);
 try{
  const row=previous.prepare("SELECT columns,data FROM json_store WHERE id=? AND type='module'").get(moduleId);
  const current=db.prepare("SELECT columns,data FROM json_store WHERE id=? AND type='module'").get(moduleId);
  if(!row||!current||JSON.parse(row.columns).productId!==vivoProduct||!isDeepStrictEqual(identity(JSON.parse(row.columns)),identity(JSON.parse(current.columns))))throw Error('Vivo module identity changed; restore its source configuration first');
  const saved=JSON.parse(row.data),data=JSON.parse(current.data);
  // Restore only binding removals implied by missing original buttons. Other
  // binding edits remain protected, including edits made outside Ultra Craft.
  if(!isDeepStrictEqual(data.profiles,saved.profiles)){
   planVivoLayerAssets(saved.dataConfig);planVivoLayerAssets(data.dataConfig);
   const currentWidgets=data.dataConfig.layers.flatMap(layer=>layer.widgets);
   const removed=saved.dataConfig.layers.flatMap(layer=>layer.widgets).filter(widget=>!currentWidgets.some(item=>item.id===widget.id&&item.uniqueId===widget.uniqueId));
   let expected;
   try{expected=removeVivoButtonBindings(saved.profiles,removed).profiles;}catch{throw Error('Discard Vivo binding changes before discarding its saved resources');}
   if(!removed.length||!isDeepStrictEqual(data.profiles,expected))throw Error('Discard Vivo binding changes before discarding its saved resources');
   data.profiles=structuredClone(saved.profiles);
  }
  for(const key of ['dataConfig','netConfig']){if(Object.hasOwn(saved,key))data[key]=saved[key];else delete data[key];}
  db.exec('BEGIN IMMEDIATE');
  try{
   db.prepare("UPDATE json_store SET data=? WHERE id=? AND type='module'").run(JSON.stringify(data),moduleId);
   const files=resources(db,moduleId);for(const file of files)db.prepare('DELETE FROM file_store WHERE owner_id=? AND file_name=?').run(moduleId,file.file_name);
   for(const file of resources(previous,moduleId))db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)').run(moduleId,file.file_name,file.data);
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
   discardInCopy(temporary,applied,input.moduleId);result={operation:'vivo',status:'local-discarded',deploymentAvailable:false};
  }else{
   if(!Array.isArray(input.layerChanges)||!input.layerChanges.length)throw Error('Prepare Vivo edits before saving them');
   const candidate=editNativeVivoLayers(temporary,input.moduleId,input.layerChanges),archive=prepareNativeVivoArchive(temporary,input.moduleId);
   result={operation:'vivo',status:'local-saved',deploymentAvailable:false,layers:candidate.layers,buttonPreview:candidate.buttonPreview,bindingCleanup:candidate.bindingCleanup,review:archive.review,archiveBase64:archive.archive.toString('base64')};
  }
  // The read verifies there is no live WAL before the atomic replacement.
  await readClosedNativeFile(temporary);
  if(!isDeepStrictEqual(await readClosedNativeFile(path),original))throw Error('Project changed. Refresh before editing');
  await rename(temporary,path);return result;
 }finally{await unlink(temporary).catch(()=>{});}
}
