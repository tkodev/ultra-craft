import {readAppCapabilities,resolveCapabilityOptions,capabilitySearches,capabilityRequest,capabilityMatch,validateCapabilityParams} from '../marketplace/app-capabilities.mjs';
import {hostActionsFromRules,uniqueHostActions} from '../workspace/native-host-actions.mjs';
import {mkdir} from 'node:fs/promises';
import {fileStateStore} from '../../state-store.mjs';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {readClosedNativeFile} from '@ultra-craft/corebar/native-file';
import {nativeProjectIdentity,nativeAppReferences,summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {backupNativeProject,verifyNativeBackup} from '@ultra-craft/corebar/native-backup';
import {readIntegrationTriggers,integrationTriggerSupported} from './automation-integrations.mjs';
import {automationReferencesProfile,nativeAutomationProfileConflicts,nativeIntegrationTriggers,nativeAutomations,previewNativeAutomation,editNativeAutomation,validateNativeSoundOptions,validateNativeActivityOptions} from './native-automation.mjs';
import {nativeAutomationModuleReferences,nativeAutomationRuleReferencesModule} from '../hardware/native-module-lifecycle.mjs';
import {nativeModuleIdentities} from '../hardware/native-module-settings.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const phases=['ready','applying','awaiting-verification','awaiting-restore-verification','recovery-required'];

export function createAutomationWorkspace({baseline,workingCopy,directory,device,serialNo,now=Date.now,stateStore=fileStateStore}){
 if(!baseline||!workingCopy||!directory||!device?.withSession||typeof serialNo!=='string'||!serialNo)throw Error('Automation workspace configuration is incomplete');
 const statePath=join(directory,'automation-state.json');let state,initializing,busy=false,appCatalog=null,actionCatalog=null,integrationCatalog=null;
 const currentDevices=()=>integrationCatalog&&now()-integrationCatalog.fetchedAt>=0&&now()-integrationCatalog.fetchedAt<300000?integrationCatalog.devices:[];
 async function loadDevices(){integrationCatalog=null;const devices=await device.withSession(session=>readIntegrationTriggers(session),{serialNo});integrationCatalog={devices,fetchedAt:now()};return devices;}
 const currentApps=()=>appCatalog&&now()-appCatalog.fetchedAt>=0&&now()-appCatalog.fetchedAt<300000?appCatalog.apps:[];
 const currentActionApps=()=>actionCatalog&&now()-actionCatalog.fetchedAt>=0&&now()-actionCatalog.fetchedAt<300000?actionCatalog.apps:[];
 const currentCapabilities=()=>actionCatalog&&now()-actionCatalog.fetchedAt>=0&&now()-actionCatalog.fetchedAt<300000?actionCatalog.capabilities:[];
 async function loadActionApps(selections=[]){actionCatalog=null;const loaded=await device.withSession(async session=>{const tree=await session.request(1205,'sc.other'),apps=validateNativeActivityOptions(tree),capabilities=await readAppCapabilities(session,tree);if(!Array.isArray(selections)||selections.length>100)throw Error('Invalid app capability selections');for(const selection of selections){const selected=capabilityMatch(capabilities,selection);if(!selected)throw Error('App capability is no longer available');capabilities[capabilities.indexOf(selected)]=await resolveCapabilityOptions(session,selected,selection.params,selection.searches);}return {apps,capabilities};},{serialNo});actionCatalog={...loaded,fetchedAt:now()};return loaded.apps;}
 async function loadApps(){
  appCatalog=null;
  const apps=await device.withSession(async session=>{
   const response=await session.request(30720,null),states=await session.request(30721,null);
   if(response?.code!==200||states?.code!==200||!Array.isArray(response.data)||response.data.length>2000||!Array.isArray(states.data)||states.data.length!==2||!['true','false'].every(value=>states.data.filter(s=>s?.value===value&&s.last===true&&typeof s.label==='string').length===1))throw Error('App trigger metadata unavailable');
   const packages=new Set();return response.data.map(app=>{
    if(!app||app.last!==true||typeof app.value!=='string'||app.value.length>200||!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(app.value)||typeof app.label!=='string'||app.label.length>200||packages.has(app.value))throw Error('App trigger metadata unavailable');
    packages.add(app.value);return {value:app.value,label:app.label};
   });
  },{serialNo});
  appCatalog={apps,fetchedAt:now()};return apps;
 }
 function folder(ref){if(!/^automation-[a-f0-9-]{36}$/.test(ref?.name)||!/^[a-f0-9]{64}$/.test(ref?.hash))throw Error('Invalid automation snapshot reference');return join(directory,ref.name);}
 const file=ref=>join(folder(ref),'baseline.umpf');
 async function save(next){await stateStore.writeJson(statePath,next);state=next;}
 async function snapshot(source){const name=`automation-${randomUUID()}`,manifest=await backupNativeProject(source,join(directory,name));const ref={name,hash:manifest.sha256};await readSnapshot(ref);return ref;}
 async function readSnapshot(ref){const manifest=await verifyNativeBackup(folder(ref));if(manifest.sha256!==ref.hash||nativeProjectIdentity(file(ref))!==serialNo)throw Error('Automation snapshot changed or belongs to another device');return previewNativeAutomation(file(ref));}
 async function ensure(){initializing??=(async()=>{
  await mkdir(directory,{recursive:true,mode:0o700});
  try{state=await stateStore.readJson(statePath);}catch(error){if(error.code!=='ENOENT')throw Error('Cannot read automation recovery state');
   if(nativeProjectIdentity(baseline)!==serialNo)throw Error('Automation baseline belongs to another device');
   const original=await snapshot(baseline);await save({version:1,serialNo,baseline:original,applied:original,candidate:null,phase:'ready',authorityConfirmed:false,lastResult:null});
  }
  if(state.version!==1||state.serialNo!==serialNo||!phases.includes(state.phase)||typeof state.authorityConfirmed!=='boolean')throw Error('Unsupported automation recovery state');
  await readSnapshot(state.baseline);await readSnapshot(state.applied);if(state.candidate)await readSnapshot(state.candidate);
  if(['applying','awaiting-verification'].includes(state.phase)&&!state.candidate)throw Error('Automation candidate snapshot is missing');
  if(state.phase==='applying')await save({...state,phase:'recovery-required',lastResult:'Automation deployment was interrupted. Restore the last verified rules.'});
 })().catch(error=>{initializing=null;throw error;});await initializing;}
 async function checked(){
  await readSnapshot(state.baseline);await readSnapshot(state.applied);if(state.candidate)await readSnapshot(state.candidate);
  if(hash(await readClosedNativeFile(baseline))!==state.baseline.hash||nativeProjectIdentity(baseline)!==serialNo)throw Error('Automation source baseline changed');
  const bytes=await readClosedNativeFile(workingCopy);if(nativeProjectIdentity(workingCopy)!==serialNo)throw Error('Automation working copy belongs to another device');return hash(bytes);
 }
 async function review(){const workingHash=await checked(),apps=currentApps(),actionApps=currentActionApps(),devices=currentDevices(),capabilities=currentCapabilities(),local=nativeAutomations(workingCopy,{apps,actionApps,devices,capabilities}),applied=nativeAutomations(file(state.applied),{apps,actionApps,devices,capabilities});let dirty=true;try{dirty=!isDeepStrictEqual(previewNativeAutomation(workingCopy),await readSnapshot(state.applied));}catch{}
  return {...local,actionCatalog:{...local.actionCatalog,appsLoaded:actionCatalog!==null&&actionApps===actionCatalog.apps},triggerCatalog:{...local.triggerCatalog,devicesLoaded:integrationCatalog!==null&&devices===integrationCatalog.devices,appsLoaded:appCatalog!==null&&apps===appCatalog.apps},deploymentAvailable:true,appliedRules:applied.rules,dirty,phase:state.phase,authorityConfirmed:state.authorityConfirmed,revision:hash(JSON.stringify({workingHash,state})),lastResult:state.lastResult,recoveryAvailable:state.authorityConfirmed};
 }
 async function exclusive(task){if(busy)throw Error('Automation operation in progress');busy=true;try{await ensure();return await task();}finally{busy=false;}}
 async function current(input){const view=await review();if(input?.revision!==view.revision)throw Error('Automation changed. Review the latest state first');return view;}
 function ready(){if(state.phase!=='ready')throw Error('Verify or restore the pending automation change before continuing');}
 function authorize(input){if(!state.authorityConfirmed||input.confirm!==true||input.authorityConfirmed!==true)throw Error('Confirm the complete baseline and current device authority before sending rules');}
 async function send(dto){await device.withSession(async session=>{const response=await session.request(30500,dto);if(response?.code!==200||response?.data!=='ok')throw Error('Automation acknowledgement unavailable');},{serialNo});}
 async function restore(input){await current(input);authorize(input);const previous=await readSnapshot(state.applied);if(previous.length===0&&input.confirmEmpty!==true)throw Error('Confirm replacing all automation with an empty rule list');
  await save({...state,phase:'applying',candidate:state.candidate||state.applied});
  try{await send(previous);await save({...state,phase:'awaiting-restore-verification',lastResult:'Restore acknowledged. Check the previous rules on CoreBAR before confirming recovery.'});}
  catch{await save({...state,phase:'recovery-required',lastResult:'Automation restore could not be confirmed. Reconnect and try restoring again.'});}
  return review();
 }
 return {
  review:()=>exclusive(review),
  allowedHostActions:()=>exclusive(async()=>{
   if(!state.authorityConfirmed||state.phase==='recovery-required'||state.phase==='applying')return [];
   const active=state.phase==='awaiting-verification'?state.candidate:state.applied;
   return uniqueHostActions(hostActionsFromRules(await readSnapshot(active)));
  }),
  refreshDevices:input=>exclusive(async()=>{await current(input);ready();await loadDevices();return review();}),
  refreshApps:input=>exclusive(async()=>{await current(input);ready();await loadApps();return review();}),
  refreshActions:input=>exclusive(async()=>{await current(input);ready();await loadActionApps(input.capabilities??(input.capability?[input.capability]:[]));return review();}),
  profileRemovalAllowed:(profileId,{authorityConfirmed=false}={})=>exclusive(async()=>{
   await checked();
   if((!state.authorityConfirmed&&!authorityConfirmed)||!['ready','awaiting-verification'].includes(state.phase)||!Number.isSafeInteger(profileId))return false;
   const active=state.phase==='awaiting-verification'?state.candidate:state.applied;
   return !(await readSnapshot(active)).some(rule=>automationReferencesProfile(rule,profileId));
  }),
  profileConflicts:({path,profileId,authorityConfirmed=false,retainsOtherProfiles=false})=>exclusive(async()=>{
   await checked();
   if(!['ready','awaiting-verification'].includes(state.phase))throw Error('Open Automations and resolve the pending device rule change before applying this profile.');
   if(nativeProjectIdentity(path)!==serialNo)throw Error('Profile project belongs to another device');
   const active=state.phase==='awaiting-verification'?state.candidate:state.applied;
   return nativeAutomationProfileConflicts(file(active),path,{profileId,authorityConfirmed:authorityConfirmed||state.authorityConfirmed,retainsOtherProfiles});
  }),
  assertSavedReferences:appliedPath=>exclusive(async()=>{
   await checked();
   if(nativeProjectIdentity(appliedPath)!==serialNo)throw Error('Profile project belongs to another device');
   const rules=previewNativeAutomation(workingCopy);
   if(!rules.length)return;
   const savedProfiles=new Set(summarizeNativeProject(appliedPath).profiles.map(profile=>profile.id));
   const unsavedProfiles=summarizeNativeProject(workingCopy).profiles.filter(profile=>!savedProfiles.has(profile.id));
   const savedModules=new Set(nativeModuleIdentities(appliedPath).map(module=>module.id));
   const unsavedModules=nativeModuleIdentities(workingCopy).filter(module=>!savedModules.has(module.id));
   if(!unsavedProfiles.length&&!unsavedModules.length)return;
   const referencesUnsaved=rules.some(({name,triggers,...rule})=>{
    // Switch and audio-player trigger IDs come from integrations, not module rows.
    const nativeTriggers=triggers.filter(trigger=>trigger.type!=='DEVICE_STATE'||!['switch','playState'].includes(trigger.params.property));
    const nativeRule={...rule,triggers:nativeTriggers};
    if(unsavedProfiles.some(profile=>automationReferencesProfile(nativeRule,profile.id)))return true;
    const row={columns:'{}',data:JSON.stringify(nativeRule)};
    return unsavedModules.some(({id,serialNo})=>typeof serialNo==='string'&&serialNo.length>0&&serialNo.length<=200
     ?nativeAutomationRuleReferencesModule(row,{moduleId:id,serialNo})
     :nativeTriggers.some(trigger=>trigger.type==='DEVICE_STATE'&&String(trigger.params.id)===String(id)));
   });
   if(referencesUnsaved)throw Error('Save referenced profiles and modules to CoreBAR before applying these rules');
  }),
  moduleRemovalAllowed:module=>exclusive(async()=>{
   await checked();
   if(!state.authorityConfirmed||state.phase!=='ready')return false;
   return !nativeAutomationModuleReferences(file(state.applied),module)&&!nativeAutomationModuleReferences(workingCopy,module);
  }),
  appliedModuleReferences:modules=>exclusive(async()=>{
   await checked();
   return new Set(modules.filter(module=>nativeAutomationModuleReferences(file(state.applied),module)).map(module=>module.moduleId));
  }),
  // Automation snapshots also contain old profiles. Their current/applied dependencies
  // belong to the profile workspace; only automation rows are authoritative here.
  appRemovalAllowed:packageName=>exclusive(async()=>{await checked();return state.authorityConfirmed&&state.phase==='ready'&&nativeIntegrationTriggers(file(state.applied)).length===0&&nativeIntegrationTriggers(workingCopy).length===0&&!nativeAppReferences(file(state.applied),packageName).includes('auto')&&!nativeAppReferences(workingCopy,packageName).includes('auto');}),
  edit:(action,input)=>exclusive(async()=>{await current(input);ready();editNativeAutomation(workingCopy,action,input,{apps:currentApps(),actionApps:currentActionApps(),devices:currentDevices(),capabilities:currentCapabilities()});return review();}),
  confirmBaseline:input=>exclusive(async()=>{await current(input);ready();if(input.confirm!==true||input.completeBaselineConfirmed!==true)throw Error('Explicitly confirm the imported baseline contains every current automation rule');await readSnapshot(state.baseline);await save({...state,authorityConfirmed:true,lastResult:'Complete automation baseline confirmed by the owner.'});return review();}),
  deploy:input=>exclusive(async()=>{
   const view=await current(input);ready();authorize(input);if(!view.dirty)throw Error('No automation changes to deploy');const dto=previewNativeAutomation(workingCopy);if(dto.length===0&&input.confirmEmpty!==true)throw Error('Confirm replacing all automation with an empty rule list');
   const integrationTriggers=nativeIntegrationTriggers(workingCopy);
   if(integrationTriggers.length){const ids=[...new Set(integrationTriggers.map(t=>t.params.id))],devices=await device.withSession(session=>readIntegrationTriggers(session,{ids}),{serialNo});if(integrationTriggers.some(t=>!integrationTriggerSupported(t,devices)))throw Error('An integration trigger is no longer available on CoreBAR');}
   const appTriggers=dto.flatMap(rule=>rule.triggers).filter(trigger=>trigger.type==='APP_STATE');
   if(appTriggers.length){const apps=await loadApps();if(appTriggers.some(trigger=>!['true','false'].includes(trigger.params.in)||!apps.some(a=>a.value===trigger.params.package)))throw Error('An app trigger is no longer available on CoreBAR');}
   const appActions=dto.flatMap(rule=>rule.actions).filter(action=>action.type==='ACTIVITY');
   if(appActions.length){const apps=await loadActionApps();if(appActions.some(action=>action.id!=='activity'||action.values?.length!==1||action.values[0]?.id!=='1'||!apps.some(app=>app.value===action.values[0]?.value)))throw Error('An app action is no longer available on CoreBAR');}
   const capabilityActions=dto.flatMap(rule=>rule.actions).filter(action=>action.type==='APP_CAPABILITY');
   if(capabilityActions.length)await device.withSession(async session=>{const catalog=await readAppCapabilities(session,await session.request(1205,'sc.other'));for(const action of capabilityActions){const request=capabilityRequest(action),capability=request&&capabilityMatch(catalog,request);if(!capability)throw Error('An app capability is no longer available');const resolved=await resolveCapabilityOptions(session,capability,request.params,capabilitySearches(capabilityMatch(currentCapabilities(),request)??capability,request.params));validateCapabilityParams(resolved,request.params);}},{serialNo});
   const soundActions=dto.flatMap(rule=>rule.actions).filter(action=>action.type==='SOUND_SCAPE');
   if(soundActions.length){const options=await device.withSession(async session=>validateNativeSoundOptions(await session.request(1205,'sc.other')),{serialNo});if(soundActions.some(action=>action.id!=='sound'||action.values?.length!==1||action.values[0]?.id!=='1'||!options.includes(action.values[0]?.value)))throw Error('A White Noise sound is no longer available on CoreBAR');}
   const candidate=await snapshot(workingCopy);if(hash(await readClosedNativeFile(workingCopy))!==candidate.hash)throw Error('Automation project changed while preparing deployment');
   // Recheck the reviewed revision after snapshot creation and before any device write.
   await current(input);const previous=await readSnapshot(state.applied);const candidateDto=await readSnapshot(candidate);await save({...state,candidate,phase:'applying'});
   try{await send(candidateDto);await save({...state,phase:'awaiting-verification',lastResult:'Deployment acknowledged. Check the rule behavior on CoreBAR before confirming it.'});}
   catch{
    try{await send(previous);await save({...state,phase:'awaiting-restore-verification',lastResult:'Deployment failed. Previous rules were sent back; check their behavior before confirming recovery. Local edits are retained.'});}
    catch{await save({...state,phase:'recovery-required',lastResult:'Deployment and rollback could not be confirmed. Restore the last verified rules.'});}
   }
   return review();
  }),
  restore:input=>exclusive(()=>restore(input)),
  verify:input=>exclusive(async()=>{await current(input);if(input.confirm!==true)throw Error('Confirm the rules were checked on CoreBAR');if(!['awaiting-verification','awaiting-restore-verification'].includes(state.phase))throw Error('No automation verification is pending');
   const applied=state.phase==='awaiting-verification'?state.candidate:state.applied;await readSnapshot(applied);await save({...state,applied,candidate:null,phase:'ready',lastResult:'Rule behavior verified. Local edits are retained.'});return review();
  }),
 };
}
