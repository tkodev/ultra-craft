import {mkdir,readFile,writeFile,rename,unlink,rm,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {nativeProjectIdentity,previewNativeProfiles} from './native-project.mjs';
import {backupNativeProject} from './native-backup.mjs';

export const configurationLimit=20*1024*1024;
export function createConfigurationService({directory,source,factory,device}){
 const selectionFile=join(directory,'selection.json');let selection,context,initializing,busy=false,staged=null;
 const uuid=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
 async function init(){
  initializing??=(async()=>{
   await mkdir(directory,{recursive:true,mode:0o700});
   try{selection=JSON.parse(await readFile(selectionFile,'utf8'));if(selection.version!==1||!Array.isArray(selection.records)||!selection.records.some(r=>r.id===selection.active)||selection.records.some(r=>!(r.id==='initial'||uuid(r.id))||typeof r.source!=='string'||typeof r.label!=='string'))throw Error();}
   catch(e){if(e.code!=='ENOENT')throw Error('Cannot read configuration selection');selection={version:1,revision:randomUUID(),active:source?'initial':null,records:source?[{id:'initial',label:'Original configuration',source}]:[]};}
   for(const entry of await readdir(directory,{withFileTypes:true})){if(entry.isDirectory()&&uuid(entry.name)&&!selection.records.some(r=>r.id===entry.name))await rm(join(directory,entry.name),{recursive:true,force:true});}
   context=factory(selection.records.find(r=>r.id===selection.active)?.source||'');
  })().catch(e=>{initializing=null;throw e;});await initializing;
 }
 async function persist(next){const temp=selectionFile+'.'+randomUUID()+'.tmp';try{await writeFile(temp,JSON.stringify(next),{flag:'wx',mode:0o600});await rename(temp,selectionFile);}finally{await unlink(temp).catch(()=>{});}}
 async function view(){
  const review=context.configured?await context.workspace.review():null;
  return {configured:context.configured,revision:selection.revision,workspaceRevision:review?.revision||null,active:selection.active,records:selection.records.map(({id,label})=>({id,label})),dirty:Boolean(review?.dirty||review?.automation?.dirty)};
 }
 async function association(sourceFile){const identity=nativeProjectIdentity(sourceFile);const paired=await device.savedIdentity?.();return paired?(paired===identity?'matched':'different'):'unpaired';}
 async function guard(){
  const state=await context.store.status();
  if(state.active)throw Error('Wait for the installation to finish before switching configuration');
  if(state.runtime?.enabled)throw Error('Stop Mac actions in Marketplace before switching configuration');
  if(state.metrics?.enabled)throw Error('Stop Mac metrics in Marketplace before switching configuration');
  if(context.configured){const review=await context.workspace.review();if(review.phase!=='ready'||review.automation&&review.automation.phase!=='ready')throw Error('Recover the active configuration before switching');}
 }
 async function prepare(bytes){
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>configurationLimit)throw Error('Choose a .umpf file under 20 MB');
  await guard();
  if(staged){await rm(staged.directory,{recursive:true,force:true});staged=null;}
  const id=randomUUID(),folder=join(directory,id);await mkdir(folder,{mode:0o700});const sourceFile=join(folder,'source.umpf');
  try{
   await writeFile(sourceFile,bytes,{flag:'wx',mode:0o600});
   const backup=await backupNativeProject(sourceFile,join(folder,'backup'));
   const preview=previewNativeProfiles(sourceFile);nativeProjectIdentity(sourceFile);
   if(!preview.request.data.length||preview.request.data.filter(p=>p.default).length!==1)throw Error('Configuration must have exactly one default profile');
   const current=await view();
   staged={id,directory:folder,source:sourceFile,current,expires:Date.now()+15*60*1000};
   return {token:id,...current,profiles:preview.request.data.map(p=>({name:p.name,widgets:p.widget.length})),moduleCount:backup.inventory.moduleCount,attachmentCount:backup.inventory.attachmentCount,association:await association(sourceFile)};
  }catch(e){staged=null;await rm(folder,{recursive:true,force:true});throw e;}
 }
 async function activate(input){
  if(input.confirm!==true)throw Error('Confirm the configuration switch');await guard();
  const current=await view();if(input.revision!==current.revision||input.workspaceRevision!==current.workspaceRevision)throw Error('Configuration changed. Review the import again');
  let record;
  if(input.token){
   if(!staged||input.token!==staged.id||Date.now()>staged.expires||staged.current.revision!==current.revision||staged.current.workspaceRevision!==current.workspaceRevision)throw Error('Import preview expired or changed. Choose the file again');
   record={id:staged.id,source:staged.source,label:typeof input.name==='string'?input.name.trim().slice(0,100):''};if(!record.label)throw Error('Name this configuration');
  }else{record=selection.records.find(r=>r.id===input.id);if(!record||record.id===selection.active)throw Error('Choose a previous configuration');}
  const candidate=factory(record.source);
  try{
   await candidate.workspace.review();
   if(context.configured)await context.workspace.checkpoint();
   const next={...selection,revision:randomUUID(),active:record.id,records:selection.records.some(r=>r.id===record.id)?selection.records:[...selection.records,record]};
   await persist(next);context.store.close();context=candidate;selection=next;if(input.token)staged=null;
  }catch(e){candidate.store.close();throw e;}
  return view();
 }
 return {
  async run(task){if(busy)throw Error('Configuration operation in progress');busy=true;try{await init();return await task(context,{view,prepare,activate});}finally{busy=false;}},
  close(){context?.store.close();},
 };
}
