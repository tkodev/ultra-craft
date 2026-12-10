import {mkdir,writeFile,rm,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {nativeProjectIdentity,previewNativeProfiles} from '@ultra-craft/corebar/native-project';
import {backupNativeProject} from '@ultra-craft/corebar/native-backup';
import {fileStateStore} from '../../state-store.mjs';

export const configurationLimit=20*1024*1024;
/**
 * @template Context
 * @param {{directory: string, source: string, factory: (source: string) => Context,
 *   device: {savedIdentity?(): Promise<string | null>}, stateStore?: typeof fileStateStore}} options
 */
export function createConfigurationService({directory,source,factory,device,stateStore=fileStateStore}){
 const selectionFile=join(directory,'selection.json');let selection,initializing,busy=false,staged=null;
 /** @type {Context} */
 let context;
 const uuid=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
 async function init(){
  initializing??=(async()=>{
   await mkdir(directory,{recursive:true,mode:0o700});
   try{selection=await stateStore.readJson(selectionFile);if(selection.version!==1||!Array.isArray(selection.records)||!selection.records.some(r=>r.id===selection.active)||selection.records.some(r=>!(r.id==='initial'||uuid(r.id))||typeof r.source!=='string'||typeof r.label!=='string'))throw Error();}
   catch(e){if(e.code!=='ENOENT')throw Error('Cannot read configuration selection');selection={version:1,revision:randomUUID(),active:source?'initial':null,records:source?[{id:'initial',label:'Original configuration',source}]:[]};}
   for(const entry of await readdir(directory,{withFileTypes:true})){if(entry.isDirectory()&&uuid(entry.name)&&!selection.records.some(r=>r.id===entry.name))await rm(join(directory,entry.name),{recursive:true,force:true});}
   context=factory(selection.records.find(r=>r.id===selection.active)?.source||'');
  })().catch(e=>{initializing=null;throw e;});await initializing;
 }
 async function persist(next){await stateStore.writeJson(selectionFile,next);}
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
 async function rename(input) {
  if (input.revision !== selection.revision) throw Error('Workspace changed. Close and reopen Rename workspace.');
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 100) throw Error('Enter a workspace name of 1 to 100 characters.');
  if (!selection.records.some(record => record.id === input.id)) throw Error('Workspace no longer exists. Refresh Settings.');
  const next = { ...selection, revision: randomUUID(), records: selection.records.map(record => record.id === input.id ? { ...record, label: input.name.trim() } : record) };
  await persist(next);
  selection = next;
  return view();
 }
 async function acquire() {
  if (busy) throw Error('Configuration operation in progress');
  busy = true;
  try {
   await init();
   let released = false;
   return {
    context,
    api: { view, prepare, activate, rename },
    release() {
     if (released) return;
     released = true;
     busy = false;
    },
   };
  } catch (error) {
   busy = false;
   throw error;
  }
 }
 return {
  acquire,
  async observeActive() {
   if (busy) return null;
   await init();
   return busy ? null : context;
  },
  /**
   * @template Result
   * @param {(context: Context, api: Awaited<ReturnType<typeof acquire>>['api']) => Result | Promise<Result>} task
   */
  async run(task) {
   const lease = await acquire();
   try { return await task(lease.context, lease.api); }
   finally { lease.release(); }
  },
  close(){context?.store.close();},
 };
}
