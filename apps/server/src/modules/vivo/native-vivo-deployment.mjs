import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {writeFile} from 'node:fs/promises';
import {readClosedNativeFile} from '@ultra-craft/corebar/native-file';
import {prepareNativeVivoArchive} from './native-vivo-archive.mjs';
import {previewNativeGateway} from '../workspace/native-gateway.mjs';
import {isNativeVivoResource,nativeVivoDisplay,removeNativeVivoDisplay} from './native-vivo-profile.mjs';

function comparable(path,moduleId,profileId){
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  const module=db.prepare("SELECT data FROM json_store WHERE type='module' AND id=?").get(moduleId);
  if(!module)throw Error('Choose a Vivo Cube module');
  const {scopedPrefix}=nativeVivoDisplay(JSON.parse(module.data),profileId);
  const schema=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  return schema.map(table=>{
   const rows=db.prepare(`SELECT * FROM "${table.name.replaceAll('"','""')}"`).all().flatMap(row=>{
    if(table.name==='file_store'&&row.owner_id===moduleId&&isNativeVivoResource(row.file_name,scopedPrefix))return [];
    if(table.name==='json_store'&&row.id===moduleId&&row.type==='module'){
     const columns=JSON.parse(row.columns),data=JSON.parse(row.data);
     if(columns.productId!==268435459)throw Error('Choose a Vivo Cube module');
     // The native trigger updates this timestamp when display data is saved.
     const {updated_at,...fields}=row;
     if(profileId==null)delete data.dataConfig;
     else removeNativeVivoDisplay(data,profileId);
     return [{...fields,data:JSON.stringify(data)}];
    }
    return [row];
   }).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b),'en'));
   return {...table,rows};
  });
 }finally{db.close();}
}
export async function stageVivoDeployment(current,applied,moduleId,staging,{profileId,beforeProfileId}={}){
 if(!Number.isSafeInteger(moduleId)||moduleId<1)throw Error('Choose a Vivo Cube module');
 if(!isDeepStrictEqual(comparable(current,moduleId,profileId),comparable(applied,moduleId,profileId)))throw Error('Apply or discard unrelated project changes before deploying this Vivo display');
 const previous=prepareNativeVivoArchive(applied,moduleId,beforeProfileId),candidate=prepareNativeVivoArchive(current,moduleId,profileId);
 if(previous.archive.equals(candidate.archive))throw Error('No saved Vivo display changes to apply');
 await writeFile(staging,await readClosedNativeFile(current),{mode:0o600,flag:'wx'});
 const db=new DatabaseSync(staging);
 try{
  const row=db.prepare("SELECT columns FROM json_store WHERE id=? AND type='module'").get(moduleId),columns=JSON.parse(row.columns);
  columns.extraConfig=candidate.extraConfig;
  db.prepare('UPDATE json_store SET columns=? WHERE id=?').run(JSON.stringify(columns),moduleId);
 }finally{db.close();}
 return {previous,candidate,gateway:vivoDeploymentPayload(staging,moduleId,profileId).gateway};
}
export function vivoDeploymentPayload(path,moduleId,profileId){
 const archive=prepareNativeVivoArchive(path,moduleId,profileId),gateway=previewNativeGateway(path).request;
 const endpoint=[...gateway.data.canGateway.endpoints,...gateway.data.meshGateway.endpoints].find(item=>item.uid===String(moduleId));
 if(!endpoint||endpoint.productId!==268435459)throw Error('Choose a configured Vivo Cube module');
 endpoint.extraConfig=archive.extraConfig;
 return {gateway,archive:archive.archive,serialNo:endpoint.serialNumber};
}
