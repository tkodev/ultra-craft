import {profileLabels,profileSyncReview,profileListConflicts} from './profile-sync.mjs';
import {stageSelectedProfile,profileChanges} from './profile-snapshot.mjs';
import {profileGateway,planProfileDevices,verifyProfileDisplayBaseline,sendProfileGateway,sendProfileDisplay} from './profile-device-sync.mjs';
import {nativeProfileModuleMembership,removeNativeProfileModule,nativeProfileModuleRemovalReviews,nativeProfileModuleIncluded,filterProfileBindings} from '../hardware/profile-module-scope.mjs';
import {nativePreviewAsset} from './native-preview.mjs';
import {stageVivoDeployment,vivoDeploymentPayload} from '../vivo/native-vivo-deployment.mjs';
import {uploadVivoArchive,verifyVivoArchiveCache} from '../vivo/corebar-vivo-upload.mjs';
import {addNativeWiredModules} from '../hardware/native-module-onboarding.mjs';
import {discoverWiredModules} from '../device/corebar-module-discovery.mjs';
import {previewNativeGateway} from './native-gateway.mjs';
import {gatewayChangePlan,gatewayInventoryMatches,nativeVivoConnections,profilesWithoutModuleBindings,readGatewayInventory,stageGatewayDeployment,vivoGatewayBaselineAvailable,waitForGatewayInventory} from '../hardware/native-module-gateway-sync.mjs';
import {reviewNativeWeatherConfig,configureNativeWeather} from './native-weather-config.mjs';
import {readAppCapabilities,resolveCapabilityOptions,capabilitySearches,capabilityRequest,capabilityMatch,validateCapabilityParams} from '../marketplace/app-capabilities.mjs';
import {reviewNativeModulePreparation,prepareNativeModuleChange} from '../hardware/native-module-preparation.mjs';
import {reviewLocalVivoChanges,saveLocalVivoChanges,vivoLocalReason} from '../vivo/native-vivo-local.mjs';
import {readNativeVivoStatus} from '../vivo/native-vivo-status.mjs';
import {profilesAllowMacVolume} from '../host-actions/host-volume.mjs';
import {addNativeShortcutWidget} from './native-shortcut-widget.mjs';
import {hostActionsFromProfiles,uniqueHostActions} from './native-host-actions.mjs';
import {nativeModuleActions,editNativeModuleActions} from '../hardware/native-module-actions.mjs';
import {setNativeProfilePresentation,showNativeProfileNames} from './native-profile-presentation.mjs';
import {openAppConfiguration,validAppPackage} from '../marketplace/app-configuration.mjs';
import { writeFile, mkdir, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { createNativeProject, summarizeNativeProject, previewNativeProfiles, nativeProjectIdentity, nativeAppReferences, renameNativeWidget } from '@ultra-craft/corebar/native-project';
import { backupNativeProject, verifyNativeBackup } from '@ultra-craft/corebar/native-backup';
import { readClosedNativeFile } from '@ultra-craft/corebar/native-file';
import {registerNativePlugin,listNativePlugins,addNativePluginButton,setNativePluginScale,buildNativeWidgetAssets,listNativePluginShortcuts,setNativePluginShortcut,listNativePluginGroups,addNativePluginGroup} from './native-plugin.mjs';
import {nativeModuleSettings,nativeModuleIdentities,setDotKeyProfile} from '../hardware/native-module-settings.mjs';

import {nativeWidgetCatalog,nativeProfileLayout,addNativeWidget,configureNativeWidget} from '@ultra-craft/corebar/native-widget-catalog';

import {createAutomationWorkspace} from '../automation/automation-workspace.mjs';
import {fileStateStore} from '../../state-store.mjs';
import {nativeModuleRemovalReviews,removeNativeModule,renameNativeModule,reorderNativeModules} from '../hardware/native-module-lifecycle.mjs';
import {nativeProfileDeletionReview,removeNativeProfile} from './native-profile-lifecycle.mjs';

import {updateNativePlugin,removeNativePlugin} from './native-plugin-lifecycle.mjs';
import {moduleBindingsChanged} from '../hardware/module-reload.mjs';
import {setSenseCubeProfile} from '../hardware/native-sense-bindings.mjs';
import {senseCubeCleanupProfiles} from '../hardware/sense-scene-cleanup.mjs';
import {listNativeSceneCards,addNativeSceneCard,configureNativeSceneCard} from './native-scene-card.mjs';
import {listNativeHostWidgets,addNativeHostWidget,configureNativeHostWidget} from './native-host-widget.mjs';
import {readKnobTargets,profileKnobIntegrationTargets} from '../hardware/knob-targets.mjs';
import {normalizeIntegrationCatalog,integrationEntityStatus,addNativeIntegrationWidget,listNativeIntegrationWidgets,nativeIntegrationReferences,assertNativeIntegrationEligibility} from './native-integration-widget.mjs';
import {validateNativeSoundOptions,validateNativeActivityOptions} from '../automation/native-automation.mjs';
import {editKnobKey} from '../hardware/native-knob-bindings.mjs';
import {dotCleanupProfiles} from '../hardware/dot-scene-cleanup.mjs';
import {knobCleanupProfiles} from '../hardware/knob-scene-cleanup.mjs';
import {nativeMetricTypes} from '../metrics/native-metrics.mjs';
import {createCorebarOwnedAssets} from '../device/corebar-owned-assets.mjs';
import {createWorkspaceOwnedAssets} from './workspace-owned-assets.mjs';
import {createBoundedZip} from './native-assets.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const labelsFor = request => request.data.map(p => ({ id: p.id, name: p.name })).sort((a,b) => a.id.localeCompare(b.id));
function actionsOfType(value,type,depth=0){
  if(depth>100)throw new Error('Native action nesting is too deep');
  if(!value||typeof value!=='object')return [];
  return [...(value.type===type?[value]:[]),...Object.values(value).flatMap(child=>actionsOfType(child,type,depth+1))];
}
function moduleCleanupProfiles(previous,next){
  const sense=senseCubeCleanupProfiles(previous,next);
  const knob=knobCleanupProfiles(previous,sense??next);
  return dotCleanupProfiles(previous,knob??sense??next)??knob??sense;
}

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const gatewayApplyReason='Gateway deployment is required before applying profiles. Review and apply the pending module changes first.';
const gatewayRecoveryReason='Check or restore the pending gateway deployment before continuing.';
const gatewayProfilesRecoveryReason='The profile write could not be confirmed. Restore the previous gateway and profiles.';
const gatewayOperations=new Set(['apply-gateway','restore-gateway','recheck-gateway','verify-gateway']);
export const deferredModuleStatus={profiles:[],modules:[],deferred:true};

export function createNativeWorkspace({ source, workingCopy, directory, device, openUrl, browserAppConfiguration=false, ownedAssetsTransport, vivoTransport={upload:uploadVivoArchive,verify:verifyVivoArchiveCache}, vivoWait=wait, gatewayWait=wait, discoveryWait=wait, stateStore=fileStateStore }) {
  const project = createNativeProject(source, workingCopy);
  const ownedAssets=createWorkspaceOwnedAssets({directory,workingCopy,source,stateStore,transport:ownedAssetsTransport??createCorebarOwnedAssets(device)});
  const statePath = join(directory, 'state.json');
  let state, initializing, busy = false, automation, integrationCache, sceneActionCache,knobTargetCache,moduleDiscoveryCache;
  const currentIntegrationCatalog=()=>integrationCache&&Date.now()-integrationCache.fetchedAt>=0&&Date.now()-integrationCache.fetchedAt<300000?integrationCache.catalog:null;
  const currentKnobTargetCatalog=()=>knobTargetCache&&Date.now()-knobTargetCache.fetchedAt>=0&&Date.now()-knobTargetCache.fetchedAt<300000?knobTargetCache:null;
  async function loadKnobTargets(){knobTargetCache=null;const targets=await device.withSession(readKnobTargets,{serialNo:nativeProjectIdentity(fileFor('baseline'))});knobTargetCache={targets,fetchedAt:Date.now()};return targets;}
  const currentSceneActionCatalog=()=>sceneActionCache&&Date.now()-sceneActionCache.fetchedAt>=0&&Date.now()-sceneActionCache.fetchedAt<300000?sceneActionCache:null;
  async function loadSceneActionApps(selections=[]){
    sceneActionCache=null;
    const loaded=await device.withSession(async session=>{const tree=await session.request(1205,'sc.other'),apps=validateNativeActivityOptions(tree),capabilities=await readAppCapabilities(session,tree);if(!Array.isArray(selections)||selections.length>100)throw Error('Invalid app capability selections');for(const selection of selections){const selected=capabilityMatch(capabilities,selection);if(!selected)throw Error('App capability is no longer available');capabilities[capabilities.indexOf(selected)]=await resolveCapabilityOptions(session,selected,selection.params,selection.searches);}return {apps,capabilities};},{serialNo:nativeProjectIdentity(fileFor('baseline'))});
    sceneActionCache={...loaded,fetchedAt:Date.now()};return loaded.apps;
  }
  async function loadIntegrationCatalog(){
    integrationCache=null;
    const loaded=await device.withSession(async(session,{host})=>{
      const root=await session.request(1002,'sys.widget.iot');
      if(root.code!==200||!Array.isArray(root.data)||root.data.length>100)throw new Error('Integration catalog unavailable');
      const categories=new Set(['light','switch','scene','ac','curtain','fan','temp','humid']),parents=new Set(),branches=[];
      for(const node of root.data){
        if(typeof node?.id!=='string'||!node.id.startsWith('sys.widget.iot.')||!categories.has(node.id.slice('sys.widget.iot.'.length)))continue;
        if(node.last!==false||parents.has(node.id))throw new Error('Integration catalog unavailable');
        parents.add(node.id);const result=await session.request(1002,node.id);branches.push({parent:node.id,...result});
      }
      const catalog=normalizeIntegrationCatalog(branches,{origin:`http://${host}:8080`});
      let status=new Map();
      try{status=integrationEntityStatus(catalog,await session.request(1300,null));}catch{/* Status is optional; catalog eligibility remains usable. */}
      return {catalog,status};
    },{serialNo:nativeProjectIdentity(fileFor('baseline'))});
    integrationCache={...loaded,fetchedAt:Date.now()};return loaded.catalog;
  }
  const snapshotPath = name => {
    if (name !== 'baseline' && !/^snapshot-[a-f0-9-]{36}$/.test(name)) throw new Error('Invalid recovery reference');
    return join(directory, name);
  };
  const fileFor = name => join(snapshotPath(name), 'baseline.umpf');
  const wireProfiles = (path,profileId) => {
    const request=previewNativeProfiles(path).request;
    return Number.isSafeInteger(profileId)?filterProfileBindings(request,profileId,{path}):request;
  };
  const bindingProfileId=()=>Object.hasOwn(state,'appliedBindingsProfileId')?state.appliedBindingsProfileId:state.appliedProfileId;
  const appliedProfiles = () => wireProfiles(fileFor(state.applied),bindingProfileId());
  async function save(next) {
    await stateStore.writeJson(statePath, next);
    state = next;
  }
  async function ensure() {
    if (!source) throw new Error('Configure NATIVE_PROJECT_FILE first');
    initializing ??= (async () => {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      try { state = await stateStore.readJson(statePath); }
      catch (error) {
        if (error.code !== 'ENOENT') throw new Error('Cannot read workspace recovery state');
        let baseline;
        try { baseline = await backupNativeProject(source, snapshotPath('baseline')); }
        catch (error) { if (error.code !== 'EEXIST') throw error; baseline = await verifyNativeBackup(snapshotPath('baseline')); }
        await save({ version: 1, baselineHash: baseline.sha256, applied: 'baseline', authorityConfirmed: false, phase: 'ready', lastResult: null });
      }
      if (state.version !== 1 || !['ready','applying','recovery-required'].includes(state.phase)) throw new Error('Unsupported workspace recovery state');
      const baseline = await verifyNativeBackup(snapshotPath('baseline'));
      if (baseline.sha256 !== state.baselineHash) throw new Error('Baseline changed');
      await verifyNativeBackup(snapshotPath(state.applied));
      await project.path();
      automation??=createAutomationWorkspace({baseline:fileFor('baseline'),workingCopy,directory:join(directory,'automation'),device,stateStore,serialNo:nativeProjectIdentity(fileFor('baseline'))});
      if (state.phase === 'applying') await save({ ...state, phase: 'recovery-required',
        ...(state.vivoDeployment?{vivoDeployment:{...state.vivoDeployment,phase:'recovery-required'}}:{}),
        ...(state.gatewayDeployment?{gatewayDeployment:{...state.gatewayDeployment,phase:'recovery-required'}}:{}),
        lastResult:state.gatewayDeployment?gatewayRecoveryReason:'The last deployment was interrupted. Restore the last applied profile state before continuing.' });
    })().catch(error => { initializing = null; throw error; });
    await initializing;
  }
  async function exclusive(task) {
    if (busy) throw new Error('Native workspace operation in progress');
    busy = true;
    try { await ensure(); return await task(); }
    finally { busy = false; }
  }
  async function sourceCurrent() {
    try { return hash(await readClosedNativeFile(source)) === state.baselineHash; }
    catch { return false; }
  }
  function moduleSettings(path){
    const settings=nativeModuleSettings(path),connections=nativeVivoConnections(path);
    const unverified=new Set(state.vivoDisplayUnverified??[]);
    return {...settings,modules:settings.modules.map(module=>connections.has(module.id)?{...module,connection:connections.get(module.id),
      ...(unverified.has(module.id)?{displayResourcesUnverified:true}:{})}:module)};
  }
  const moduleMetadata=settings=>settings.modules.map(({id,name})=>({id,name}));
  function gatewayLocalChanges(current,applied) {
    const afterIds=new Set(current.modules.map(module=>module.id)),beforeIds=new Set(applied.modules.map(module=>module.id));
    const modules=[...current.modules.filter(module=>!beforeIds.has(module.id)).map(({id,name,kind})=>({id,name,kind,change:'added'})),
      ...applied.modules.filter(module=>!afterIds.has(module.id)).map(({id,name,kind})=>({id,name,kind,change:'removed'}))];
    let deploymentAvailable=false,mayConfigureWifi=false,reason=null;
    try{
      const plan=gatewayChangePlan(previewNativeGateway(fileFor(state.applied)).request,previewNativeGateway(workingCopy).request);
      const changedIds=new Set(plan.changed.map(endpoint=>Number(endpoint.uid)));
      for(const {id,name,kind} of current.modules)if(changedIds.has(id))modules.push({id,name,kind,change:'changed'});
      if(modules.length){
        const vivoBaselineAvailable=!plan.mayConfigureWifi||vivoGatewayBaselineAvailable(fileFor(state.applied));
        deploymentAvailable=!plan.unsupported&&vivoBaselineAvailable;
        mayConfigureWifi=plan.mayConfigureWifi;
        reason=plan.unsupported?'Only fresh wired additions and wired removals can be applied here':vivoBaselineAvailable?gatewayApplyReason:'The applied project lacks recoverable Vivo gateway configuration';
      }
    }catch{
      const previous=new Map(nativeModuleIdentities(fileFor(state.applied)).map(module=>[module.id,module]));
      const changedIds=new Set(nativeModuleIdentities(workingCopy).filter(module=>previous.has(module.id)&&!isDeepStrictEqual(module,previous.get(module.id))).map(module=>module.id));
      for(const {id,name,kind} of current.modules)if(changedIds.has(id))modules.push({id,name,kind,change:'changed'});
      if(modules.length)reason='The complete gateway configuration could not be validated';
    }
    return {pending:modules.length>0,modules,deploymentAvailable,reason,mayConfigureWifi};
  }
  function vivoLocalChanges(gatewayLocal){
    const vivo=reviewLocalVivoChanges(workingCopy,fileFor(state.applied));
    const changing=new Set(gatewayLocal.modules.filter(module=>module.change!=='changed').map(module=>module.id));
    const modules=vivo.modules.filter(module=>!changing.has(module.id));
    return {...vivo,pending:modules.length>0,modules};
  }
  async function review() {
    const current = await readClosedNativeFile(await project.path());
    const profileEdits = path => previewNativeProfiles(path).request.data.map(({showName,...profile})=>profile);
    const request = profileEdits(workingCopy);
    const applied = profileEdits(fileFor(state.applied));
    const modules=moduleSettings(workingCopy),appliedModules=moduleSettings(fileFor(state.applied));
    const gatewayLocal=gatewayLocalChanges(modules,appliedModules),vivoLocal=vivoLocalChanges(gatewayLocal);
    const profileModules=nativeProfileModuleMembership(workingCopy),appliedProfileModules=nativeProfileModuleMembership(fileFor(state.applied));
    const membership=profiles=>profiles.map(({profileId,moduleIds})=>({profileId,moduleIds:[...moduleIds].sort((a,b)=>a-b)})).sort((a,b)=>a.profileId-b.profileId);
    const membershipDirty=!isDeepStrictEqual(membership(profileModules),membership(appliedProfileModules));
    const moduleMetadataDirty=!isDeepStrictEqual(moduleMetadata(modules),state.savedModuleMetadata??moduleMetadata(appliedModules));
    let automationStatus;try{const a=await automation.review();automationStatus={phase:a.phase,dirty:a.dirty,authorityConfirmed:a.authorityConfirmed};}catch{automationStatus={phase:'unavailable',dirty:false,authorityConfirmed:false};}
    const appliedIds=new Set(summarizeNativeProject(fileFor(state.applied)).profiles.map(p=>p.id)),profileDeletion=[];
    for(const profile of summarizeNativeProject(workingCopy).profiles){let deletion=nativeProfileDeletionReview(workingCopy,profile.id);if(deletion.allowed&&appliedIds.has(profile.id)){try{if(!await automation.profileRemovalAllowed(profile.id,{authorityConfirmed:true}))deletion={allowed:false,reason:'Open Automations and resolve device rules that reference this profile before deleting it'};}catch{deletion={allowed:false,reason:'Automation baseline is unavailable'};}}profileDeletion.push({id:profile.id,...deletion});}
    const profileAutomationConflicts=[];
    for(const {profileId} of profileModules){
      try{profileAutomationConflicts.push(...(await automation.profileConflicts({path:workingCopy,profileId,authorityConfirmed:true,retainsOtherProfiles:false})).map(conflict=>({...conflict,profileId})));}
      catch(error){profileAutomationConflicts.push({profileId,ruleId:null,name:'Automations',reason:error.message});}
    }
    return {
      profileAutomationConflicts,profileChanges:profileChanges(workingCopy,fileFor(state.applied)),
      weather:reviewNativeWeatherConfig(workingCopy),
      automation:automationStatus, profileDeletion,
      configured: true, widgetCatalog:nativeWidgetCatalog(workingCopy), layout:nativeProfileLayout(workingCopy), project: summarizeNativeProject(workingCopy),
      appliedProject: summarizeNativeProject(fileFor(state.applied)),
      revision: hash(current), baselineHash: state.baselineHash,
      dirty: !isDeepStrictEqual(request, applied)||vivoLocal.pending||gatewayLocal.pending||moduleMetadataDirty||membershipDirty, vivoLocal, gatewayLocal, authorityConfirmed: state.authorityConfirmed,
      sourceChanged: !(await sourceCurrent()), phase: state.phase, lastResult: state.lastResult,
      recoveryAvailable: true, vivoDeployment:vivoDeploymentReview(),gatewayDeployment:gatewayDeploymentReview(),
      assetCleanup:state.assetCleanup??{pending:0},
      moduleReloadRequired: state.moduleReloadRequired === true, lastFailure: state.lastFailure ?? null,
      modules,appliedModules,profileModules,appliedProfileModules,appliedProfileId:state.appliedProfileId??null,
      profileModuleRemoval:nativeProfileModuleRemovalReviews(workingCopy),
      moduleRemoval:nativeModuleRemovalReviews(workingCopy),
      pluginShortcuts:listNativePluginShortcuts(workingCopy), appliedPluginShortcuts:listNativePluginShortcuts(fileFor(state.applied)),
      pluginGroups:listNativePluginGroups(workingCopy), appliedPluginGroups:listNativePluginGroups(fileFor(state.applied)),
      knobTargets:{loaded:!!currentKnobTargetCatalog(),targets:currentKnobTargetCatalog()?.targets??[]},
      hostWidgets:listNativeHostWidgets(workingCopy),appliedHostWidgets:listNativeHostWidgets(fileFor(state.applied)),
      moduleActions:nativeModuleActions(workingCopy,currentSceneActionCatalog()?.apps,currentSceneActionCatalog()?.capabilities),appliedModuleActions:nativeModuleActions(fileFor(state.applied),currentSceneActionCatalog()?.apps,currentSceneActionCatalog()?.capabilities),
      sceneCards:{...listNativeSceneCards(workingCopy,currentSceneActionCatalog()?.apps,currentSceneActionCatalog()?.capabilities),appsLoaded:!!currentSceneActionCatalog()}, appliedSceneCards:listNativeSceneCards(fileFor(state.applied),currentSceneActionCatalog()?.apps,currentSceneActionCatalog()?.capabilities),
      integrationCatalog:{available:!!currentIntegrationCatalog(),fetchedAt:currentIntegrationCatalog()?integrationCache.fetchedAt:null,entities:(currentIntegrationCatalog()?.entities??[]).map(({iconUrl,...entity})=>({...entity,...(integrationCache.status.get(entity.id)??{online:null,reading:null,unit:null})}))},
      integrationWidgets:listNativeIntegrationWidgets(workingCopy),
    };
  }
  async function assertEditable() {
    if (state.gatewayDeployment) throw Error(gatewayRecoveryReason);
    if (state.phase !== 'ready') throw new Error('Restore the last applied profile state before editing');
    if (!(await sourceCurrent())) throw new Error('Source project changed. Import its current export using a new source path before continuing');
  }
  const backupWorkingCopy = () => backupNativeProject(workingCopy, snapshotPath(`snapshot-${randomUUID()}`));
  async function readLabels(serialNo) {
    return device.withSession(async session => {
      const result = await session.request(30710, null);
      return profileLabels(result.data);
    }, { serialNo });
  }
  async function readProfileSync(view) {
    const serialNo=nativeProjectIdentity(fileFor('baseline'));
    const observed=await device.withSession(async session=>{
      const profiles=profileLabels((await session.request(30710,null)).data);
      let activeProfileId=null;
      try{
        const result=(await session.request(1003,null)).data;
        if(typeof result?.id==='string'&&profiles.some(profile=>profile.id===result.id))activeProfileId=result.id;
      }catch{ /* Older firmware exposes only the profile list. */ }
      return {profiles,activeProfileId};
    },{serialNo});
    return profileSyncReview({revision:view.revision,serialNo,deviceProfiles:observed.profiles,activeProfileId:observed.activeProfileId,localProfiles:labelsFor(previewNativeProfiles(workingCopy).request)});
  }
  async function installedApps() {
    const serialNo = nativeProjectIdentity(fileFor('baseline'));
    return device.withSession(async session => {
      const { data } = await session.request(1000, null);
      if (!Array.isArray(data) || data.length > 2000) throw new Error('Installed apps unavailable');
      return data.filter(a => typeof a?.application === 'string' && typeof a?.appName === 'string').map(a => ({
        application: a.application, appName: a.appName.slice(0,200), icon: typeof a.icon === 'string' ? a.icon : '',
        allowProfile: a.allowProfile === true, supported: a.allowProfile === true && validAppPackage(a.application),
        systemApp: typeof a.systemApp==='boolean'?a.systemApp:null, isScreensaver:typeof a.screensaver==='boolean'?a.screensaver:null,
        configurable:a.config===true, configLabel:typeof a.configBtnName==='string'?a.configBtnName.slice(0,100):'',
        versionCode:Number.isSafeInteger(a.versionCode)?a.versionCode:null,versionName:typeof a.versionName==='string'?a.versionName.slice(0,100):'',
      }));
    }, { serialNo });
  }
  async function apply(request, serialNo, archive, cleanup = null, assets = null, displayProfileId, reloadModules = false, onProfileWrite = async()=>{}) {
    if(assets)request=assets.request;
    const defaults = request.data.filter(p => p.default);
    if (defaults.length !== 1) throw new Error('Choose exactly one default profile');
    let stage = 'connection';
    try {
    if(assets){stage='asset-upload';await ownedAssets.upload(assets);}
    await device.withSession(async (session, { refreshProfiles }) => {
      await onProfileWrite();
      if(cleanup){stage='module-cleanup';await session.request(1108,cleanup);}
      stage = 'profile-write';
      await session.request(1108, request.data);
      stage = 'asset-refresh';
      await refreshProfiles({archive:assets?createBoundedZip(new Map()):archive});
      stage = 'profile-selection';
      const targetId=displayProfileId===null?null:displayProfileId??defaults[0].id;
      const alternate=reloadModules&&targetId!==null?request.data.find(profile=>profile.id!==targetId):null;
      if(alternate)await session.request(1103,alternate.id);
      if(targetId!==null)await session.request(1103,targetId);
    }, { serialNo });
    stage = 'profile-readback';
    if (!isDeepStrictEqual(await readLabels(serialNo), labelsFor(request))) throw new Error('Profile labels did not match after reconnecting');
    } catch {
      const reason = {
        connection:'Could not open an authenticated connection to the intended CoreBAR.',
        'asset-upload':'The owned image upload was not confirmed; its private recovery journal was retained.',
        'module-cleanup':'CoreBAR did not acknowledge clearing removed module actions.',
        'profile-write':'CoreBAR did not acknowledge the profile write.',
        'asset-refresh':'The image upload or homescreen refresh was not acknowledged.',
        'profile-selection':'CoreBAR did not acknowledge the profile switch.',
        'profile-readback':'Profile labels could not be verified after reconnecting.',
      }[stage];
      throw Object.assign(new Error(reason),{stage});
    }
  }
  async function deploy(input, restoring = false, {activate=true} = {}) {
    if(state.gatewayDeployment)throw Error(gatewayRecoveryReason);
    if(state.vivoDeployment)throw Error('Resolve Vivo display verification or restore before deploying profiles');
    await verifyNativeBackup(snapshotPath('baseline'));
    await verifyNativeBackup(snapshotPath(state.applied));
    const view = await review();
    if (input?.revision !== view.revision) throw new Error('Project changed. Review the latest changes first');
    if (view.sourceChanged) throw new Error('Source project changed. Import a current export under a new path');
    const selectedProfileId=restoring?state.appliedProfileId:(input.profileId??state.appliedProfileId);
    const scoped=Number.isSafeInteger(selectedProfileId);
    const librarySync=!restoring&&input.scope==='library';
    const restoringLibrary=restoring&&state.librarySync===true;
    const restoreProfiles=!(restoringLibrary&&state.profileWriteAttempted===false);
    if(!restoring&&input.scope!==undefined&&input.scope!=='library')throw Error('Unknown profile sync scope');
    if(librarySync&&(!scoped||typeof input.deviceRevision!=='string'))throw Error('Review Sync to device before replacing the profile library');
    if(scoped&&input.authorityConfirmed===true&&!state.authorityConfirmed)await save({...state,authorityConfirmed:true});
    if (!state.authorityConfirmed || input.authorityConfirmed !== true) throw new Error('Confirm this project is current and no external configuration changes need importing');
    let targetBindingProfileId=restoring?bindingProfileId():(activate?selectedProfileId:bindingProfileId());
    if(!restoring && !['ready','awaiting-verification'].includes(view.automation.phase))throw new Error('Resolve automation recovery or verification before deploying profiles');
    if (!restoring && state.phase !== 'ready') throw new Error('Recovery is required before deployment');
    if (!restoring && !scoped && view.gatewayLocal.pending) throw new Error(view.gatewayLocal.reason);
    if (!restoring && !scoped && view.vivoLocal.pending) throw new Error(vivoLocalReason);
    let displayProfileId;
    if (!restoring && input.profileId !== undefined) {
      if (!Number.isSafeInteger(input.profileId) || !view.project.profiles.some(profile => profile.id === input.profileId)) {
        throw new Error('Unknown profile to display');
      }
      displayProfileId = `profile_${input.profileId}`;
    }
    if(scoped)displayProfileId=activate?`profile_${selectedProfileId}`:null;
    const previous = appliedProfiles();
    let recoveryFrom = previous;
    if(restoring && state.candidate){await verifyNativeBackup(snapshotPath(state.candidate));recoveryFrom=wireProfiles(fileFor(state.candidate),Object.hasOwn(state,'candidateBindingsProfileId')?state.candidateBindingsProfileId:state.candidateProfileId);}
    const serialNo = nativeProjectIdentity(fileFor('baseline'));
    if(!restoring&&!scoped)for(const profile of previous.data){if(!view.project.profiles.some(p=>`profile_${p.id}`===profile.id)&&!await automation.profileRemovalAllowed(Number(profile.id.slice(8)),{authorityConfirmed:state.authorityConfirmed}))throw new Error('Resolve profile dependencies before deleting');}
    let syncReview=null;
    if(!restoring){
      if(librarySync){
        syncReview=await readProfileSync(view);
        if(syncReview.deviceRevision!==input.deviceRevision)throw Error('Device profiles changed. Sync from device and review the changes again');
      }else{
        const live=await readLabels(serialNo);
        if(scoped){
          if(profileListConflicts(labelsFor(previous),live,selectedProfileId).length)throw Error('Other profiles on CoreBAR changed. Sync from device and review Sync to device before replacing the profile library');
        }else if(!isDeepStrictEqual(live,labelsFor(previous)))throw Error('CoreBAR profile names differ from the last applied project. Import external changes first');
      }
    }
    let candidate = state.applied;
    if (!restoring) {
      candidate = `snapshot-${randomUUID()}`;
      const staging=`${workingCopy}.${randomUUID()}.profile-stage`;
      try{
        if(scoped&&!librarySync){
          const staged=await stageSelectedProfile(workingCopy,fileFor(state.applied),selectedProfileId,staging);
          if(staged.sourceRevision!==input.revision)throw Error('Project changed while preparing deployment');
        }else{
          const bytes=await readClosedNativeFile(workingCopy);
          if(hash(bytes)!==input.revision)throw Error('Project changed while preparing deployment');
          await writeFile(staging,bytes,{mode:0o600,flag:'wx'});
        }
        showNativeProfileNames(staging);
        await backupNativeProject(staging,snapshotPath(candidate));
      }finally{await unlink(staging).catch(()=>{});}
    }
    const stagedRequest = previewNativeProfiles(fileFor(candidate)).request;
    const priorDisplayId=restoring?state.recoveryProfileId:syncReview?.activeProfileId;
    const recoveryProfileId=previous.data.some(profile=>profile.id===priorDisplayId)?priorDisplayId:(state.appliedProfileId?`profile_${state.appliedProfileId}`:previous.data.find(profile=>profile.default)?.id);
    if(restoringLibrary&&restoreProfiles)displayProfileId=recoveryProfileId;
    if(librarySync&&!activate&&syncReview.activeProfileId&&stagedRequest.data.some(profile=>profile.id===syncReview.activeProfileId))targetBindingProfileId=Number(syncReview.activeProfileId.slice(8));
    if(!restoring){
      const removed=previous.data.filter(profile=>!stagedRequest.data.some(next=>next.id===profile.id));
      for(const profile of removed)if(!await automation.profileRemovalAllowed(Number(profile.id.slice(8)),{authorityConfirmed:state.authorityConfirmed}))throw Error('Open Automations to edit or remove the conflicting device rules before applying this profile');
      const activeId=syncReview?.activeProfileId??(state.appliedProfileId?`profile_${state.appliedProfileId}`:previous.data.find(profile=>profile.default)?.id);
      const deviceRemovals=librarySync?syncReview.profiles.filter(profile=>!stagedRequest.data.some(next=>next.id===profile.id)):removed;
      if(!activate&&((librarySync&&syncReview.activeProfileId===null&&deviceRemovals.length>0)||deviceRemovals.some(profile=>profile.id===activeId)))throw Error('Use Save and apply when deleting the active or startup profile');
      if(!activate&&targetBindingProfileId!=null&&!stagedRequest.data.some(profile=>profile.id===`profile_${targetBindingProfileId}`)){
        const active=stagedRequest.data.find(profile=>profile.id===activeId);
        targetBindingProfileId=active&&/^profile_[1-9][0-9]*$/.test(active.id)?Number(active.id.slice(8)):null;
      }
    }

    const request=wireProfiles(fileFor(candidate),targetBindingProfileId);
    if(!restoring){const conflicts=await automation.profileConflicts({path:fileFor(candidate),profileId:scoped&&activate?selectedProfileId:null,authorityConfirmed:true});if(conflicts.length)throw Error('Open Automations to edit or remove the conflicting device rules before applying this profile');}
    if (displayProfileId && !request.data.some(profile => profile.id === displayProfileId)) throw new Error('Unknown profile to display');
    for(const ref of Object.values(state.appliedDisplayRefs??{}))await verifyNativeBackup(snapshotPath(ref.snapshot));
    const devicePlan=!restoring&&scoped?planProfileDevices({candidate:fileFor(candidate),previous:fileFor(state.applied),profileId:selectedProfileId,activate,displayRefs:state.appliedDisplayRefs??{},fileFor,previousSnapshot:state.applied}):null;
    if(devicePlan)await verifyProfileDisplayBaseline(devicePlan,{device,serialNo,transport:vivoTransport});
    const previousDevicePlan=state.profileDevicePlan;
    const restoreDevicePlan=async plan=>{
      if(!plan)return;
      if(plan.gatewayChanged)await sendProfileGateway(profileGateway(fileFor(state.applied),state.appliedDisplayRefs??{},fileFor),{device,serialNo,online:plan.displays.map(entry=>vivoDeploymentPayload(fileFor(entry.beforeRef.snapshot),entry.moduleId,entry.beforeRef.profileId??undefined).serialNo.toLowerCase()),wait:gatewayWait});
      for(const entry of plan.displays){
        await verifyNativeBackup(snapshotPath(entry.beforeRef.snapshot));
        const payload=vivoDeploymentPayload(fileFor(entry.beforeRef.snapshot),entry.moduleId,entry.beforeRef.profileId??undefined);
        await sendProfileDisplay(payload,{device,serialNo,transport:vivoTransport});
      }
    };
    if(!restoring&&listNativeIntegrationWidgets(fileFor(candidate)).length)assertNativeIntegrationEligibility(fileFor(candidate),await loadIntegrationCatalog());
    if(!restoring){const knobTargets=profileKnobIntegrationTargets(request.data);if(knobTargets.length){const available=await loadKnobTargets();if(knobTargets.some(target=>!available.some(item=>item.id===target.id&&item.type===target.type)))throw Error('A Knob rotation target is no longer available on CoreBAR');}}
    const appActions=actionsOfType(request.data,'ACTIVITY');
    if(!restoring&&appActions.length){
      const apps=await loadSceneActionApps();
      if(appActions.some(action=>action.id!=='activity'||action.values?.length!==1||action.values[0]?.id!=='1'||!apps.some(app=>app.value===action.values[0]?.value)))throw Error('An app action is no longer available on CoreBAR');
    }
    const capabilityActions=actionsOfType(request.data,'APP_CAPABILITY');
    if(!restoring&&capabilityActions.length)await device.withSession(async session=>{const catalog=await readAppCapabilities(session,await session.request(1205,'sc.other'));for(const action of capabilityActions){const parsed=capabilityRequest(action),capability=parsed&&capabilityMatch(catalog,parsed);if(!capability)throw Error('An app capability is no longer available');validateCapabilityParams(await resolveCapabilityOptions(session,capability,parsed.params,capabilitySearches(capabilityMatch(currentSceneActionCatalog()?.capabilities??[],parsed)??capability,parsed.params)),parsed.params);}},{serialNo});
    const soundActions=actionsOfType(request.data,'SOUND_SCAPE');
    if(!restoring&&soundActions.length){
      const sounds=await device.withSession(async session=>validateNativeSoundOptions(await session.request(1205,'sc.other')),{serialNo});
      if(soundActions.some(action=>action.id!=='sound'||action.values?.length!==1||action.values[0]?.id!=='1'||!sounds.includes(action.values[0]?.value)))throw new Error('A White Noise sound is no longer available on CoreBAR');
    }
    if (!restoring && activate) {
      const configs = profiles => new Map(profiles.flatMap(p=>p.module.map(m=>[`${p.id}:${m.serialNo}`,m])));
      const before=configs(previous.data),after=configs(request.data),changed=new Set();
      for(const key of new Set([...before.keys(),...after.keys()]))if(!isDeepStrictEqual(before.get(key),after.get(key)))changed.add((after.get(key)||before.get(key)).serialNo);
      const added=new Set(devicePlan?.addedSerials??[]);
      const activeChanged=new Set([...changed].filter(serial=>!added.has(serial.toLowerCase())&&request.data.some(profile=>profile.module.some(module=>module.serialNo===serial))));
      if(activeChanged.size)await device.withSession(async session=>{
        const result=(await session.request(30730,[...activeChanged])).data;
        if(!Array.isArray(result)||[...activeChanged].some(sn=>!result.some(m=>m.serialNo===sn&&m.online===true)))throw new Error('A changed module is offline. Reconnect it before applying');
      },{serialNo});
    }
    if (request.data.filter(p => p.default).length !== 1) throw new Error('Choose exactly one default profile');
    const requiresWhiteNoise=nativeAppReferences(fileFor(candidate),'com.ultrabar.whitenoise').some(type=>type!=='auto');
    if (!restoring && (requiresWhiteNoise||request.data.some(p => p.widget.some(w => w.type==='APPS')))) {
      const apps = await installedApps();
      if(requiresWhiteNoise&&!apps.some(a=>a.application==='com.ultrabar.whitenoise'))throw new Error('White Noise must be installed on CoreBAR before applying its widgets or actions');
      if (request.data.some(p => p.widget.some(w => w.type === 'APPS' && !apps.some(a => a.application === w.id && a.allowProfile)))) throw new Error('A profile app is no longer available on CoreBAR');
    }
    const archive=buildNativeWidgetAssets(fileFor(candidate)), previousArchive=buildNativeWidgetAssets(fileFor(state.applied));
    const previousAssets=await ownedAssets.load(state.assetApplied,previous,previousArchive,serialNo);
    const candidateAssets=restoring?previousAssets:await ownedAssets.prepare(request,archive,serialNo);
    const cleanup=moduleCleanupProfiles((restoring?recoveryFrom:previous).data,(candidateAssets?.request??request).data);
    const rollbackCleanup=restoring?cleanup:moduleCleanupProfiles(request.data,(previousAssets?.request??previous).data);
    const rulesForReload=await automation.review();
    const reloadModules=activate&&scoped&&rulesForReload.appliedRules.length===0&&rulesForReload.rules.length===0&&(moduleBindingsChanged((restoring?recoveryFrom:previous).data,request.data)||request.data.some(profile=>profile.module.length>0));
    if(librarySync&&(await readProfileSync(view)).deviceRevision!==input.deviceRevision)throw Error('Device profiles changed. Sync from device and review the changes again');
    if(!restoring&&hash(await readClosedNativeFile(workingCopy))!==input.revision)throw Error('Project changed while preparing deployment');
    const journal=devicePlan?{gatewayChanged:devicePlan.gatewayChanged,displays:[]}:previousDevicePlan;
    await save({ ...state, phase: 'applying',librarySync:restoring?state.librarySync:librarySync,profileWriteAttempted:restoring?state.profileWriteAttempted:false,recoveryProfileId,profileDevicePlan:journal??null, candidate:restoring?(state.candidate??candidate):candidate, lastFailure:null,
      candidateProfileId:restoring?state.candidateProfileId:selectedProfileId,candidateBindingsProfileId:targetBindingProfileId,
      assetCandidate:restoring?(state.assetCandidate??null):(candidateAssets?.id??null),
      moduleReloadRequired: state.moduleReloadRequired === true || moduleBindingsChanged((restoring?recoveryFrom:previous).data,request.data) });
    let skipAssetCleanup=restoringLibrary&&!restoreProfiles;
    try {
      if(restoring)await restoreDevicePlan(previousDevicePlan);
      else if(devicePlan){
        if(devicePlan.gatewayChanged)await sendProfileGateway(devicePlan.gateway,{device,serialNo,online:[...devicePlan.addedSerials,...devicePlan.displays.map(display=>display.next.serialNo.toLowerCase())],wait:gatewayWait});
        for(const display of devicePlan.displays){
          journal.displays.push({moduleId:display.moduleId,beforeRef:display.beforeRef});
          await save({...state,profileDevicePlan:journal});
          await sendProfileDisplay(display.next,{device,serialNo,transport:vivoTransport});
        }
      }
      if(restoreProfiles)await apply(request, serialNo, archive, cleanup,candidateAssets,displayProfileId,reloadModules,()=>save({...state,profileWriteAttempted:true}));
      await save({ ...state, applied: candidate, appliedProfileId:(restoringLibrary&&restoreProfiles&&recoveryProfileId?.startsWith('profile_')?Number(recoveryProfileId.slice(8)):librarySync&&!activate&&syncReview.activeProfileId?.startsWith('profile_')?Number(syncReview.activeProfileId.slice(8)):activate?selectedProfileId:state.appliedProfileId)??null,librarySync:false,profileWriteAttempted:false,recoveryProfileId:null,appliedBindingsProfileId:targetBindingProfileId??null,profileDevicePlan:null,
        appliedDisplayRefs:{...(state.appliedDisplayRefs??{}),...Object.fromEntries((devicePlan?.displays??[]).map(display=>[display.moduleId,{snapshot:candidate,profileId:selectedProfileId}]))}, phase: 'ready', candidate: null,candidateProfileId:null,candidateBindingsProfileId:null,
        ...(restoring?{}:{savedModuleMetadata:moduleMetadata(view.modules)}),
        assetApplied:candidateAssets?.id??null,assetCandidate:null,
        lastResult: restoring ? restoreProfiles?'Last saved profiles restored; labels verified after reconnect. Check widgets and modules on CoreBAR.':'Device updates restored. The device profile list was not written.' : activate?(librarySync?'Profile library synced and editing profile applied.':'Profile saved and applied.')+(!reloadModules&&request.data.some(profile=>profile.module.length>0)&&moduleBindingsChanged(previous.data,request.data)?' Return to Home once to refresh module actions without triggering an extra profile change.':''):(librarySync?'Profile library synced to CoreBAR. The active profile was not changed.':'Profile saved to CoreBAR. The active profile was not changed.') });
    } catch (error) {
      const deployment = {stage:error.stage??'profile-write',reason:error.message};
      try {
        await restoreDevicePlan(journal);
        const profilesWritten=state.profileWriteAttempted===true;
        skipAssetCleanup=(librarySync||restoringLibrary)&&!profilesWritten;
        if(!skipAssetCleanup)await apply(previous, serialNo, previousArchive, rollbackCleanup,previousAssets,recoveryProfileId,reloadModules);
        await save({ ...state, phase: 'ready',appliedProfileId:(librarySync||restoringLibrary)&&recoveryProfileId?.startsWith('profile_')?Number(recoveryProfileId.slice(8)):state.appliedProfileId,librarySync:false,profileWriteAttempted:false,recoveryProfileId:null,profileDevicePlan:null, candidate: null,candidateProfileId:null,candidateBindingsProfileId:null,assetCandidate:null, lastFailure:{deployment}, lastResult: `${deployment.reason} ${skipAssetCleanup?'The device profile list was not written.':'Last saved profiles restored and labels verified.'} Your local edits are retained.` });
      } catch (recoveryError) {
        await save({ ...state, phase: 'recovery-required', lastFailure:{deployment,recovery:{stage:recoveryError.stage,reason:recoveryError.message}}, lastResult: 'Deployment and recovery could not be verified. Reconnect CoreBAR and restore the last applied profiles.' });
      }
    }
    if(state.phase==='ready'&&!skipAssetCleanup){
      let assetCleanup;
      const activeAssets=state.assetApplied?[candidateAssets,previousAssets].find(entry=>entry?.id===state.assetApplied):null;
      try{assetCleanup=await ownedAssets.cleanup({serialNo,applied:activeAssets,candidate:null});}
      catch{assetCleanup={pending:1};}
      await save({...state,assetCleanup,lastResult:state.lastResult+(assetCleanup.pending?' Some owned image cleanup remains unverified; its private journal is retained.':'')});
    }
    return review();
  }
  function vivoDeploymentReview(){
    const journal=state.vivoDeployment;
    return journal?{phase:journal.phase,direction:journal.direction,moduleId:journal.moduleId,cacheVerified:journal.phase==='verification-required',canRecheck:journal.phase==='recovery-required'&&journal.uploadStarted===true,installedResourcesVerified:false,
      reason:journal.phase==='verification-required'?'Upload cache verified. Check the Vivo display, then confirm it or restore the previous display.':journal.uploadStarted?'Vivo upload is uncertain. Recheck its archive before confirming the display, or restore the previous display.':'Vivo deployment is uncertain. Restore its previous display before continuing.'}:null;
  }
  function gatewayDeploymentReview(){
    const journal=state.gatewayDeployment;
    if(!journal)return null;
    const inventoryMatched=journal.phase==='verification-required';
    return {phase:journal.phase,direction:journal.direction,verificationId:journal.verificationId,inventoryMatched,
      canRecheck:journal.phase==='recovery-required'&&!journal.profilesPending,exactReadbackAvailable:false,
      reason:inventoryMatched?'CoreBAR reports the expected module inventory. Test the connected modules on CoreBAR before confirming.':journal.profilesPending?gatewayProfilesRecoveryReason:'The expected module inventory could not be confirmed. Recheck the device or restore the previous gateway.'};
  }
  async function gatewayResult(status){
    const view=await review();
    return {status,revision:view.revision,gatewayLocal:view.gatewayLocal,gatewayDeployment:view.gatewayDeployment};
  }
  async function gatewayProfileChanges(journal,serialNo){
    const before=wireProfiles(fileFor(journal.before),bindingProfileId());
    const candidate=wireProfiles(fileFor(journal.candidate),bindingProfileId());
    if(isDeepStrictEqual(before,candidate))return null;
    const restoring=journal.direction==='restore',request=restoring?before:candidate;
    const archive=buildNativeWidgetAssets(fileFor(restoring?journal.before:journal.candidate));
    const assets=await ownedAssets.load(state.assetApplied,request,archive,serialNo);
    const cleanup=moduleCleanupProfiles((restoring?candidate:before).data,(assets?.request??request).data);
    return {before,request,archive,cleanup,assets};
  }
  async function gatewayDeployment(input,view){
    if(input.confirm!==true)throw Error('Confirm the gateway operation');
    if(!state.authorityConfirmed)throw Error('Confirm the complete current project before changing the gateway');
    if(state.vivoDeployment||!['ready','awaiting-verification'].includes(view.automation.phase))throw Error('Resolve Vivo and automation recovery before changing the gateway');
    const serialNo=nativeProjectIdentity(fileFor('baseline'));
    let journal=state.gatewayDeployment;
    if(input.operation==='apply-gateway'){
      await assertEditable();
      if(input.authorityConfirmed!==true)throw Error('Confirm the complete current project before changing the gateway');
      if(!view.gatewayLocal.deploymentAvailable)throw Error(view.gatewayLocal.reason??'No gateway changes are pending');
      const staging=`${workingCopy}.${randomUUID()}.gateway`,candidate=`snapshot-${randomUUID()}`;
      const before=state.applied;
      await verifyNativeBackup(snapshotPath(before));
      let staged;
      try{
        staged=await stageGatewayDeployment(workingCopy,fileFor(before),staging,async module=>{
          if(!await automation.moduleRemovalAllowed(module))throw Error('Confirm the complete automation baseline and remove applied rule references before changing the gateway');
        });
        await backupNativeProject(staging,snapshotPath(candidate));
      }finally{await unlink(staging).catch(()=>{});}
      const observed=await device.withSession(readGatewayInventory,{serialNo});
      if(!gatewayInventoryMatches(observed,staged.previous))throw Error('CoreBAR module inventory differs from the confirmed project. Import its current configuration first');
      journal={phase:'applying',direction:'apply',verificationId:randomUUID(),before,candidate,workingRevision:view.revision,
        previouslyOnline:[...observed].filter(([,online])=>online).map(([key])=>key),addedSerials:staged.addedSerials};
    }else{
      if(!journal||input.verificationId!==journal.verificationId)throw Error('Gateway recovery changed. Refresh the latest review');
      if(input.operation==='restore-gateway')journal={...journal,direction:'restore',phase:'applying',verificationId:randomUUID()};
    }
    if(input.operation==='apply-gateway'&&(hash(await readClosedNativeFile(workingCopy))!==journal.workingRevision||!await sourceCurrent()))throw Error('Project changed during gateway deployment. The recovery snapshots are retained');
    await verifyNativeBackup(snapshotPath(journal.before));
    await verifyNativeBackup(snapshotPath(journal.candidate));
    const target=journal.direction==='restore'?journal.before:journal.candidate;
    const gateway=previewNativeGateway(fileFor(target)).request;
    const serials=new Set(Object.values(gateway.data).flatMap(g=>g.endpoints.map(endpoint=>endpoint.serialNumber.toLowerCase())));
    const requiredOnline=[...journal.previouslyOnline.filter(key=>serials.has(key)),...(journal.direction==='apply'?journal.addedSerials:[])];
    if(input.operation==='verify-gateway'){
      if(journal.phase!=='verification-required'||input.modulesVerified!==true)throw Error('Test the connected modules on CoreBAR and confirm the result');
      if(!gatewayInventoryMatches(await device.withSession(readGatewayInventory,{serialNo}),gateway,requiredOnline))throw Error('CoreBAR no longer reports the expected module inventory');
      const targetModules=nativeModuleIdentities(fileFor(target));
      const added=new Set(journal.direction==='apply'?journal.addedSerials:[]);
      const unverified=new Set(state.vivoDisplayUnverified??[]);
      const vivoDisplayUnverified=targetModules.filter(module=>module.productId===268435459&&(unverified.has(module.id)||added.has(module.serialNo.toLowerCase()))).map(module=>module.id);
      const savedModuleMetadata=state.savedModuleMetadata?.filter(item=>targetModules.some(module=>module.id===item.id));
      if(savedModuleMetadata){
        const savedIds=new Set(savedModuleMetadata.map(item=>item.id));
        savedModuleMetadata.push(...moduleMetadata(nativeModuleSettings(fileFor(target))).filter(item=>!savedIds.has(item.id)));
      }
      await save({...state,applied:target,phase:'ready',gatewayDeployment:null,vivoDisplayUnverified,
        ...(savedModuleMetadata?{savedModuleMetadata}:{}),
        lastResult:journal.direction==='restore'?'Previous gateway inventory and connected modules confirmed. Local edits are retained.':'Gateway inventory and connected modules confirmed.'});
      return gatewayResult('gateway-verified');
    }
    let matched=false;
    if(input.operation==='recheck-gateway'){
      if(journal.phase!=='recovery-required')throw Error('No uncertain gateway deployment is available to recheck');
      if(journal.profilesPending)throw Error(gatewayProfilesRecoveryReason);
      matched=await device.withSession(session=>waitForGatewayInventory(session,gateway,requiredOnline,gatewayWait),{serialNo}).catch(()=>false);
    }else{
      const profiles=await gatewayProfileChanges(journal,serialNo);
      const applying=journal.direction==='apply';
      if(profiles&&applying&&!isDeepStrictEqual(await readLabels(serialNo),labelsFor(profiles.before))){
        throw Error('CoreBAR profile names differ from the last applied project. Import external changes first');
      }
      journal={...journal,profilesPending:profiles!==null};
      let started=false;
      async function start(){
        await save({...state,phase:'applying',gatewayDeployment:journal,lastResult:'Gateway deployment started.'});
        started=true;
      }
      async function applyProfiles(){
        if(!state.moduleReloadRequired)await save({...state,moduleReloadRequired:true});
        await apply(profiles.request,serialNo,profiles.archive,profiles.cleanup,profiles.assets);
        await save({...state,gatewayDeployment:{...journal,profilesPending:false}});
        journal=state.gatewayDeployment;
      }
      async function assertCurrent(){
        if(applying&&(hash(await readClosedNativeFile(workingCopy))!==journal.workingRevision||!await sourceCurrent())){
          throw Error('Project changed during gateway deployment. The recovery snapshots are retained');
        }
      }
      try{
        if(profiles&&applying){
          await assertCurrent();
          await start();
          await applyProfiles();
        }
        await device.withSession(async session=>{
          await assertCurrent();
          if(!started)await start();
          const response=await session.request(30300,gateway.data);
          if(response?.code!==200)throw Error('Gateway write was not acknowledged');
        },{serialNo});
        matched=await device.withSession(session=>waitForGatewayInventory(session,gateway,requiredOnline,gatewayWait),{serialNo});
        if(matched&&profiles&&!applying)await applyProfiles();
      }catch(error){
        if(!started)throw Error(error.message==='Project changed during gateway deployment. The recovery snapshots are retained'?error.message:'Could not open an authenticated CoreBAR session for the gateway operation');
      }
    }
    matched=matched&&!journal.profilesPending;
    await save({...state,phase:'recovery-required',gatewayDeployment:{...journal,phase:matched?'verification-required':'recovery-required'},
      lastResult:matched?'CoreBAR reports the expected inventory. Check the connected modules to confirm.':journal.profilesPending?gatewayProfilesRecoveryReason:gatewayRecoveryReason});
    return gatewayResult('gateway-deployment');
  }
  async function vivoDeployment(input){
    if(input.confirm!==true)throw Error('Confirm the Vivo display operation');
    if(state.gatewayDeployment)throw Error(gatewayRecoveryReason);
    if(!state.authorityConfirmed)throw Error('Confirm the complete current project baseline before deploying Vivo resources');
    if(!await sourceCurrent())throw Error('Source project changed. Import its current export before continuing');
    if((await automation.review()).phase!=='ready'||(await automation.review()).dirty)throw Error('Resolve automation changes before deploying Vivo resources');
    await verifyNativeBackup(snapshotPath(state.applied));
    let journal=state.vivoDeployment;
    if(input.operation==='recheck-vivo'){
      if(!journal||journal.phase!=='recovery-required'||journal.uploadStarted!==true)throw Error('No attempted Vivo upload is available to recheck');
      const target=journal.direction==='restore'?journal.before:journal.candidate;
      await verifyNativeBackup(snapshotPath(target));
      const payload=vivoDeploymentPayload(fileFor(target),journal.moduleId);
      const receipt=await device.withSession((_session,{host})=>vivoTransport.verify({host,serialNo:payload.serialNo,archive:payload.archive}),{serialNo:nativeProjectIdentity(fileFor('baseline'))});
      if(receipt?.cacheVerified!==true||receipt.sha256!==hash(payload.archive))throw Error('Vivo cache does not match the attempted upload');
      await save({...state,vivoDeployment:{...journal,phase:'verification-required'},lastResult:'Attempted Vivo archive matches the cache. Check the display before confirming; no upload was repeated.'});
      return {status:'vivo-deployment',revision:(await review()).revision,vivoDeployment:vivoDeploymentReview()};
    }
    if(input.operation==='verify-vivo'){
      if(!journal||journal.phase!=='verification-required'||input.displayVerified!==true)throw Error('Check the Vivo display and explicitly confirm its appearance');
      const target=journal.direction==='restore'?journal.before:journal.candidate;
      await verifyNativeBackup(snapshotPath(target));
      const bytes=await readClosedNativeFile(fileFor(target)),current=await readClosedNativeFile(workingCopy);
      if(hash(current)!==journal.workingRevision&&!isDeepStrictEqual(current,bytes))throw Error('Local project changed during Vivo verification; recovery snapshots are retained');
      const temporary=`${workingCopy}.${randomUUID()}.vivo-verified`;
      try{await writeFile(temporary,bytes,{mode:0o600,flag:'wx'});await rename(temporary,workingCopy);}finally{await unlink(temporary).catch(()=>{});}
      await save({...state,applied:target,phase:'ready',vivoDeployment:null,vivoDisplayUnverified:(state.vivoDisplayUnverified??[]).filter(id=>id!==journal.moduleId),lastResult:journal.direction==='restore'?'Previous Vivo display restored and confirmed.':'Vivo display applied and confirmed.'});
      const view=await review();return {status:'vivo-verified',revision:view.revision,vivoDeployment:null,vivoLocal:view.vivoLocal};
    }
    if(input.operation==='apply-vivo'){
      await assertEditable();if(journal)throw Error('Resolve the existing Vivo deployment first');
      const view=await review();
      if(view.gatewayLocal.pending||view.vivoLocal.modules.length!==1||view.vivoLocal.modules[0].id!==input.moduleId)throw Error('Save changes to exactly one existing Vivo display before applying');
      const staging=`${workingCopy}.${randomUUID()}.vivo-stage`,candidate=`snapshot-${randomUUID()}`;
      try{
        await stageVivoDeployment(workingCopy,fileFor(state.applied),input.moduleId,staging);
        await backupNativeProject(staging,snapshotPath(candidate));
      }finally{await unlink(staging).catch(()=>{});}
      journal={phase:'applying',direction:'apply',moduleId:input.moduleId,before:state.applied,candidate,workingRevision:view.revision};
    }else if(input.operation==='restore-vivo'){
      if(!journal||!['verification-required','recovery-required'].includes(journal.phase))throw Error('No Vivo deployment is available to restore');
      await verifyNativeBackup(snapshotPath(journal.before));await verifyNativeBackup(snapshotPath(journal.candidate));
      journal={...journal,direction:'restore',phase:'applying',uploadStarted:false};
    }else throw Error('Unsupported Vivo deployment operation');
    const target=journal.direction==='restore'?journal.before:journal.candidate;
    const payload=vivoDeploymentPayload(fileFor(target),journal.moduleId),previous=vivoDeploymentPayload(fileFor(journal.before),journal.moduleId);
    let started=false;
    try{
      await device.withSession(async(session,{host})=>{
        if(journal.direction==='apply'){
          const baselineReceipt=await vivoTransport.verify({host,serialNo:previous.serialNo,archive:previous.archive});
          if(baselineReceipt?.cacheVerified!==true||baselineReceipt.sha256!==hash(previous.archive))throw Error('Previous Vivo cache verification failed');
          if(hash(await readClosedNativeFile(workingCopy))!==journal.workingRevision)throw Error('Project changed before Vivo deployment');
        }
        await save({...state,phase:'applying',vivoDeployment:journal,lastResult:'Vivo display deployment started.'});started=true;
        const result=await session.request(30300,payload.gateway.data);if(result.code!==200)throw Error('Gateway write was not acknowledged');
        let online=false;const deadline=Date.now()+30000;
        const read={request:async(...args)=>{
          const remaining=deadline-Date.now();if(remaining<=0)throw Error('Vivo reconnect timed out');
          let timer;try{return await Promise.race([session.request(...args),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Vivo reconnect timed out')),remaining);})]);}finally{clearTimeout(timer);}
        }};
        for(let attempt=0;attempt<15&&Date.now()<deadline;attempt++){
          try{
            let inventory=await read.request(30730,[payload.serialNo]);
            const isOnline=reply=>reply.code===200&&Array.isArray(reply.data)&&reply.data.some(module=>module.serialNo?.toLowerCase()===payload.serialNo.toLowerCase()&&module.online===true);
            if(!isOnline(inventory)){
              // A read refreshes the CAN controller's stale online timestamp after reinitialization.
              await read.request(30200,{serialNo:payload.serialNo,deviceId:0,propertyId:8,extra:null});
              inventory=await read.request(30730,[payload.serialNo]);
            }
            if(isOnline(inventory)){
              const status=await readNativeVivoStatus(read,{serialNo:payload.serialNo,productId:268435459,id:journal.moduleId});
              if(status.complete){online=true;break;}
            }
          }catch{/* Gateway initialization may temporarily disconnect module reads. */}
          if(Date.now()<deadline)await vivoWait(Math.min(2000,deadline-Date.now()));
        }
        if(!online)throw Error('Vivo did not reconnect after the gateway change');
        journal={...journal,uploadStarted:true};
        await save({...state,vivoDeployment:journal});
        const receipt=await vivoTransport.upload({host,serialNo:payload.serialNo,archive:payload.archive});
        if(receipt?.accepted!==true||receipt.cacheVerified!==true||receipt.sha256!==hash(payload.archive))throw Error('Vivo upload cache was not verified');
      },{serialNo:nativeProjectIdentity(fileFor('baseline'))});
      await save({...state,phase:'recovery-required',vivoDeployment:{...journal,phase:'verification-required'},lastResult:'Vivo upload cache verified. Display verification is required.'});
    }catch{
      if(started)await save({...state,phase:'recovery-required',vivoDeployment:{...journal,phase:'recovery-required'},lastResult:'Vivo deployment was not confirmed. Restore the previous display; no automatic retry was attempted.'});
      else throw Error('The previous Vivo upload cache could not be verified. No device configuration changed.');
    }
    const view=await review();return {status:'vivo-deployment',revision:view.revision,vivoDeployment:vivoDeploymentReview(),vivoLocal:view.vivoLocal};
  }
  return {
    async profileSync() {return exclusive(async()=>readProfileSync(await review()));},
    async automation(action,input) {return exclusive(async()=>{
      const appliedFile=fileFor(state.applied),appliedProfiles=previewNativeProfiles(appliedFile).request;
      const gatewayLocal=gatewayLocalChanges(moduleSettings(workingCopy),moduleSettings(appliedFile));
      const removedIds=new Set(gatewayLocal.modules.filter(module=>module.change==='removed').map(module=>module.id));
      const removedSerials=nativeModuleIdentities(appliedFile).filter(module=>removedIds.has(module.id)).map(module=>module.serialNo);
      const profilesDirty=!isDeepStrictEqual(previewNativeProfiles(workingCopy).request,profilesWithoutModuleBindings(appliedProfiles,removedSerials))||vivoLocalChanges(gatewayLocal).pending||gatewayLocal.modules.some(module=>module.change!=='removed');
      let result;if(!action)result=await automation.review(input);else{await assertEditable();
        if(action==='deploy'){await automation.assertSavedReferences(appliedFile);const serialNo=nativeProjectIdentity(fileFor('baseline'));if(!isDeepStrictEqual(await readLabels(serialNo),labelsFor(appliedProfiles)))throw new Error('CoreBAR profiles changed. Import the current configuration first');}
        result=action==='refresh-devices'?await automation.refreshDevices(input):action==='refresh-actions'?await automation.refreshActions(input):action==='refresh-apps'?await automation.refreshApps(input):action==='confirm-baseline'?await automation.confirmBaseline(input):['deploy','restore','verify'].includes(action)?await automation[action](input):await automation.edit(action,input);
      }
      return {...result,configured:true,profilesDirty,sourceChanged:!(await sourceCurrent())};
    });},
    async previewAsset(input) { return exclusive(() => nativePreviewAsset(workingCopy,input)); },
    async checkpoint() { return exclusive(async () => {
      if ((await automation.review()).phase !== 'ready') throw new Error('Resolve automation recovery before switching');
      if (state.phase !== 'ready') throw new Error('Recovery is required before switching');
      return backupWorkingCopy();
    }); },
    async saveDraft(input) { return exclusive(async () => {
      await assertEditable();
      const view = await review();
      if (input.revision !== view.revision) throw Error('Project changed. Review the latest changes first');
      if (!view.project.profiles.some(profile => profile.id === input.profileId)) throw Error('Unknown profile to display');
      if (state.draftSavedRevision === input.revision && state.draftSnapshot) {
        await verifyNativeBackup(snapshotPath(state.draftSnapshot));
        return view;
      }
      const snapshot = `snapshot-${randomUUID()}`;
      const backup = await backupNativeProject(workingCopy, snapshotPath(snapshot));
      if (backup.sha256 !== input.revision) throw Error('Project changed while preparing deployment');
      await save({...state,draftSnapshot:snapshot,draftSavedRevision:input.revision});
      return review();
    }); },
    async saveProfile(input) { return exclusive(()=>deploy(input,false,{activate:false})); },
    async deviceIdentity() { return exclusive(()=>nativeProjectIdentity(fileFor('baseline'))); },
    async moduleIdentity(id) { return exclusive(()=>state.gatewayDeployment?undefined:nativeModuleIdentities(fileFor(state.applied)).find(m=>m.id===id)); },
    async modulePreparation(input) { return exclusive(async()=>{
      const view=await review();
      if(!input||input.operation===undefined){
        const preparation=reviewNativeModulePreparation(workingCopy,input?.profileId);
        const modules=preparation.modules.map(module=>{
          const current=view.modules.modules.find(item=>item.id===module.id);
          return {...module,connection:current?.connection,displayResourcesUnverified:current?.displayResourcesUnverified};
        });
        return {...preparation,modules,vivoLocal:view.vivoLocal,gatewayLocal:view.gatewayLocal,vivoDeployment:view.vivoDeployment,gatewayDeployment:view.gatewayDeployment};
      }
      if(input.revision!==view.revision)throw Error('Project changed. Refresh before editing');
      if(gatewayOperations.has(input.operation))return gatewayDeployment(input,view);
      if(['apply-vivo','restore-vivo','verify-vivo','recheck-vivo'].includes(input.operation))return vivoDeployment(input);
      if(['discover-wired','stop-discovery'].includes(input.operation)){
        moduleDiscoveryCache=null;
        await assertEditable();
        if((await automation.review()).phase!=='ready')throw Error('Resolve automation recovery before module discovery');
        const serialNo=nativeProjectIdentity(fileFor('baseline'));
        if(input.operation==='stop-discovery'){
          await device.withSession(session=>session.request(30101,null),{serialNo});
          return {status:'module-discovery',complete:true,stopped:true,modules:[],warning:'Module discovery stopped. No configuration changed.'};
        }
        return device.withSession(session=>discoverWiredModules(session,nativeModuleIdentities(workingCopy),{wait:discoveryWait,onComplete:discoveries=>{moduleDiscoveryCache={discoveries,revision:input.revision,fetchedAt:Date.now()};}}),{serialNo});
      }
      if(input.operation==='add-discovered-wired'){
        await assertEditable();
        if((await automation.review()).phase!=='ready')throw Error('Resolve automation recovery before adding modules');
        if(input.confirmLocal!==true)throw Error('Confirm adding discovered modules locally');
        const cache=moduleDiscoveryCache,age=cache?Date.now()-cache.fetchedAt:-1;
        if(!cache||cache.revision!==input.revision||age<0||age>=300000)throw Error('Scan connected modules again before adding them');
        if(!Array.isArray(input.identities)||!input.identities.length||input.identities.length>16||new Set(input.identities).size!==input.identities.length)throw Error('Choose discovered modules to add');
        const discoveries=input.identities.map(identity=>{
          const matches=cache.discoveries.filter(event=>hash(event.data.serialNumber).slice(0,12)===identity);
          if(matches.length!==1)throw Error('Choose a module from the latest scan');
          return matches[0];
        });
        await verifyNativeBackup(snapshotPath(state.applied));
        await backupNativeProject(workingCopy,snapshotPath(`snapshot-${randomUUID()}`));
        const original=await readClosedNativeFile(workingCopy),temporary=`${workingCopy}.${randomUUID()}.modules`;
        if(hash(original)!==input.revision)throw Error('Project changed. Refresh before editing');
        let result;
        try{
          await writeFile(temporary,original,{mode:0o600,flag:'wx'});
          result=addNativeWiredModules(temporary,{discoveries,profileId:input.profileId});
          await readClosedNativeFile(temporary);
          if(!isDeepStrictEqual(await readClosedNativeFile(workingCopy),original))throw Error('Project changed. Refresh before editing');
          await rename(temporary,workingCopy);
        }finally{await unlink(temporary).catch(()=>{});}
        moduleDiscoveryCache=null;
        const view=await review();
        return {status:'local-saved',operation:input.operation,deploymentAvailable:false,added:result.added,revision:view.revision,gatewayLocal:view.gatewayLocal,vivoLocal:view.vivoLocal};
      }
      if(input.operation==='status-vivo'){
        await assertEditable();
        if((await automation.review()).phase!=='ready')throw Error('Resolve automation recovery before reading Vivo status');
        const module=nativeModuleIdentities(workingCopy).find(module=>module.id===input.moduleId);
        const applied=nativeModuleIdentities(fileFor(state.applied)).find(module=>module.id===input.moduleId);
        if(!module||module.productId!==268435459||!isDeepStrictEqual(module,applied))throw Error('Choose an unchanged Vivo Cube identity from the applied project');
        const observed=await device.withSession(session=>readNativeVivoStatus(session,module),{serialNo:nativeProjectIdentity(fileFor('baseline'))});
        return {operation:'status-vivo',status:'device-status',moduleId:module.id,...observed};
      }
      if(input.saveLocal===true){
        await assertEditable();
        if((await automation.review()).phase!=='ready')throw Error('Resolve automation recovery before saving Vivo edits');
        await verifyNativeBackup(snapshotPath(state.applied));
        await backupNativeProject(workingCopy,snapshotPath(`snapshot-${randomUUID()}`));
        const result=await saveLocalVivoChanges(workingCopy,fileFor(state.applied),input);
        const view=await review();return {...result,revision:view.revision,vivoLocal:view.vivoLocal};
      }
      return prepareNativeModuleChange(workingCopy,input);
    }); },
    async modules() {
      if(busy)return deferredModuleStatus;
      await ensure();
      if(busy||state.phase!=='ready')return deferredModuleStatus;
      const identities=nativeModuleIdentities(workingCopy);const settings=moduleSettings(workingCopy);
      if(!identities.length)return settings;
      const serialNo=nativeProjectIdentity(fileFor('baseline'));
      try{const response=await device.readModuleStatus(identities.map(module=>module.serialNo),{serialNo});
        if(response===null)return deferredModuleStatus;
        if(response?.code!==200||!Array.isArray(response.data)||response.data.some(item=>typeof item?.serialNo!=='string'||typeof item.online!=='boolean'))throw new Error('Invalid module status');
        const states=new Map(response.data.map(item=>[item.serialNo.toLowerCase(),item.online]));
        const serials=new Map(identities.map(item=>[item.id,item.serialNo?.toLowerCase()]));
        return {...settings,modules:settings.modules.map(module=>({...module,online:states.get(serials.get(module.id))??false}))};
      }catch{return {...settings,modules:settings.modules.map(m=>({...m,online:null})),error:'Module connection status unavailable'};}
    },
    async refreshKnobTargets(input){return exclusive(async()=>{await assertEditable();if(input?.revision!==(await review()).revision)throw Error('Project changed. Refresh before editing');await loadKnobTargets();return review();});},
    async plugins() { if(!source)return []; return exclusive(()=>listNativePlugins(workingCopy)); },
    async importPlugin(bytes, revision, replace=false) { return exclusive(async()=>{
      await assertEditable(); if((await review()).revision!==revision)throw new Error('Project changed. Refresh before editing');
      (replace?updateNativePlugin:registerNativePlugin)(workingCopy,bytes);return review();
    }); },
    async allowedPluginUrls() { return exclusive(()=>appliedProfiles().data.flatMap(p=>p.widget).filter(w=>w.type==='PC_CONTROL'&&w.param?.output===10&&w.param?.payload?.action==='openBrowser').map(w=>w.param.payload.params?.url).filter(url=>{try{return new URL(url).protocol==='https:';}catch{return false;}})); },
    async allowedMacVolume(){if(!source)return false;return exclusive(async()=>state.phase==='ready'&&state.authorityConfirmed===true&&profilesAllowMacVolume(appliedProfiles().data));},
    async allowedPluginActions() { if(!source)return [];return exclusive(async()=>{if(state.phase!=='ready')return [];return uniqueHostActions([...hostActionsFromProfiles(appliedProfiles().data),...await automation.allowedHostActions()]);}); },
    async allowedMetricTypes() { return exclusive(()=>nativeMetricTypes(fileFor(state.applied))); },
    async review() { return exclusive(review); },
    async refreshSceneActions(input) { return exclusive(async()=>{
      await assertEditable();if((await review()).revision!==input.revision)throw new Error('Project changed. Refresh before editing');
      await loadSceneActionApps(input.capabilities??[]);return review();
    }); },
    async refreshIntegrations(input) { return exclusive(async()=>{
      if(input?.revision!==(await review()).revision)throw new Error('Project changed. Refresh before editing');
      await loadIntegrationCatalog();return review();
    }); },
    async selectProfile(input) { return exclusive(async()=>{
      const view=await review();
      if(input?.revision!==view.revision)throw new Error('Project changed. Refresh before editing');
      if(input.confirm!==true||view.dirty||state.phase!=='ready'||!['ready','awaiting-verification'].includes(view.automation.phase)||!state.authorityConfirmed)throw new Error('Apply or restore pending changes before switching profiles');
      await assertEditable();
      if(!Number.isSafeInteger(input.id)||!view.appliedProject.profiles.some(p=>p.id===input.id))throw new Error('Unknown applied profile');
      if(Number.isSafeInteger(state.appliedProfileId))return deploy({revision:input.revision,profileId:input.id,authorityConfirmed:true});
      const serialNo=nativeProjectIdentity(fileFor('baseline'));
      if(!isDeepStrictEqual(await readLabels(serialNo),labelsFor(previewNativeProfiles(fileFor(state.applied)).request)))throw new Error('CoreBAR profile names differ from the last applied project. Import external changes first');
      await device.withSession(session=>session.request(1103,`profile_${input.id}`),{serialNo});
      await save({...state,lastResult:'Profile switch acknowledged by CoreBAR. Check its screen; the default profile is unchanged.'});
      return review();
    }); },
    async confirmModuleReload(input) { return exclusive(async()=>{
      const view=await review();
      if(input?.revision!==view.revision)throw new Error('Project changed. Refresh before editing');
      if(input.confirm!==true||view.dirty||state.phase!=='ready')throw new Error('Apply or restore pending changes before confirming the module reload');
      await save({...state,moduleReloadRequired:false});return review();
    }); },
    async openApp(input) { return exclusive(()=>openAppConfiguration({device,serialNo:nativeProjectIdentity(fileFor('baseline')),packageName:input.application,openUrl,returnUrl:browserAppConfiguration})); },
    async appRemovalReview(packageName) { return exclusive(async()=>{
      await assertEditable();if(!await automation.appRemovalAllowed(packageName))return {allowed:false,reason:'Confirm the complete automation baseline and remove all app dependencies first'};if(!state.authorityConfirmed)return {allowed:false,reason:'Confirm the imported baseline first'};
      if(profileKnobIntegrationTargets(previewNativeProfiles(workingCopy).request.data).length||profileKnobIntegrationTargets(previewNativeProfiles(fileFor(state.applied)).request.data).length)return {allowed:false,reason:'Knob rotation targets do not identify their provider app. Remove and apply them before uninstalling an app.'};
      if(nativeIntegrationReferences(workingCopy).unresolvedIntegrationProvider||nativeIntegrationReferences(fileFor(state.applied)).unresolvedIntegrationProvider)return {allowed:false,reason:'Integration widgets do not identify their provider app. Remove and apply them before uninstalling an app.'};
      const references=[...nativeAppReferences(workingCopy,packageName),...nativeAppReferences(fileFor(state.applied),packageName)];
      if(references.length)return {allowed:false,reason:'Remove and apply app dependencies in profiles, modules or automation first'};
      const settings=await device.withSession(async session=>(await session.request(30740,{type:'BASE_SET',value:null})).data,{serialNo:nativeProjectIdentity(fileFor('baseline'))});
      if(!settings||typeof settings!=='object'||Array.isArray(settings)||typeof settings.featureEnabled!=='boolean'||!Number.isSafeInteger(settings.ver)||typeof settings.lockTime!=='string'||settings.packageName===packageName)return {allowed:false,reason:'App may be used by screensaver settings'};
      return {allowed:true};
    }); },
    async apps() { return exclusive(async () => (await installedApps()).map(({icon,...app}) => app)); },
    async confirmBaseline(input) { return exclusive(async () => {
      if (input?.baselineHash !== state.baselineHash || input.authorityConfirmed !== true) throw new Error('Confirm the current baseline');
      await assertEditable(); await save({ ...state, authorityConfirmed: true }); return review();
    }); },
    async edit(action, input) { return exclusive(async () => {
      await assertEditable();
      const view = await review();
      if (input?.revision !== view.revision) throw new Error('Project changed. Refresh before editing');
      if(['dot-profile','sense-profile','knob-binding','module-actions'].includes(action)&&!nativeProfileModuleIncluded(workingCopy,input.profileId,input.moduleId))throw Error('Add this module to the current profile before configuring its actions');
      if(['add-native','configure-native'].includes(action)&&input.params?.uid!==undefined){
        const profileId=action==='add-native'?input.profileId:view.project.profiles.find(profile=>profile.widgets.some(widget=>widget.id===input.id))?.id;
        if(!nativeProfileModuleIncluded(workingCopy,profileId,Number(input.params.uid)))throw Error('Add this module to the current profile before configuring its actions');
      }
      switch (action) {
        case 'configure-weather': configureNativeWeather(workingCopy,input); break;
        case 'add-shortcut-widget': addNativeShortcutWidget(workingCopy,input); break;
        case 'add-host-widget': addNativeHostWidget(workingCopy,input); break;
        case 'configure-host-widget': configureNativeHostWidget(workingCopy,input); break;
        case 'plugin-shortcut': setNativePluginShortcut(workingCopy,input.id,input.keys,input.buttonId); break;
        case 'configure-plugin-widget': {
          const {id,name,scale,shortcuts=[]}=input;
          if(!Array.isArray(shortcuts)||shortcuts.length>50)throw Error('Invalid widget shortcuts');
          const original=await readClosedNativeFile(workingCopy),temporary=`${workingCopy}.${randomUUID()}.widget`;
          if(hash(original)!==view.revision)throw Error('Project changed. Refresh before editing');
          try {
            await writeFile(temporary,original,{mode:0o600,flag:'wx'});
            if(name!==undefined)renameNativeWidget(temporary,id,name);
            if(scale!==undefined)setNativePluginScale(temporary,id,scale);
            for(const {buttonId,keys} of shortcuts)setNativePluginShortcut(temporary,id,keys,buttonId);
            await readClosedNativeFile(temporary);
            if(hash(await readClosedNativeFile(workingCopy))!==view.revision)throw Error('Project changed. Refresh before editing');
            await rename(temporary,workingCopy);
          } finally { await unlink(temporary).catch(()=>{}); }
          break;
        }
        case 'add-plugin-group': addNativePluginGroup(workingCopy,input); break;
        case 'sense-profile': setSenseCubeProfile(workingCopy,input); break;
        case 'add-scene-card': addNativeSceneCard(workingCopy,input,currentSceneActionCatalog()?.apps,currentSceneActionCatalog()?.capabilities); break;
        case 'configure-scene-card': configureNativeSceneCard(workingCopy,input,currentSceneActionCatalog()?.apps,currentSceneActionCatalog()?.capabilities); break;
        case 'add-integration-widget': addNativeIntegrationWidget(workingCopy,input,currentIntegrationCatalog()); break;
        case 'knob-binding': editKnobKey(workingCopy,input,currentKnobTargetCatalog()?.targets); break;
        case 'remove-plugin': if(input.confirm!==true)throw new Error('Confirm plugin removal');removeNativePlugin(workingCopy,input.identifier);break;
        case 'rename-module': renameNativeModule(workingCopy,input); break;
        case 'reorder-modules': reorderNativeModules(workingCopy,input);break;
        case 'remove-module': {
          if(input.profileId!==undefined){
            await backupWorkingCopy();
            if(hash(await readClosedNativeFile(workingCopy))!==view.revision)throw Error('Project changed. Refresh before editing');
            removeNativeProfileModule(workingCopy,input);
            break;
          }
          if(input.confirm!==true)throw Error('Confirm project-wide module removal');
          if(!['ready','awaiting-verification'].includes(view.automation.phase))throw Error('Resolve automation recovery before removing a module');
          const removal=view.moduleRemoval.find(module=>module.moduleId===input.moduleId);
          if(!removal?.allowed)throw Error(removal?.reason??'Choose a module in the current project');
          await backupWorkingCopy();
          if(hash(await readClosedNativeFile(workingCopy))!==view.revision)throw Error('Project changed. Refresh before editing');
          removeNativeModule(workingCopy,input);
          break;
        }
        case 'delete-profile': if(!view.profileDeletion.find(p=>p.id===input.id)?.allowed)throw new Error('Resolve profile dependencies before deleting');removeNativeProfile(workingCopy,input); break;
        case 'add-native': addNativeWidget(workingCopy,input); break;
        case 'configure-native': configureNativeWidget(workingCopy,input); break;
        case 'dot-profile': setDotKeyProfile(workingCopy,input); break;
        case 'create': await project.create(input.name); break;
        case 'rename': await project.rename(input.id, input.name); break;
        case 'profile-presentation': setNativeProfilePresentation(workingCopy,input); break;
        case 'module-actions': editNativeModuleActions(workingCopy,input,currentSceneActionCatalog()?.apps,currentSceneActionCatalog()?.capabilities); break;
        case 'default': if(!view.project.profiles.some(profile=>profile.id===input.id))throw Error('Unknown profile');await project.setDefault(input.id); break;
        case 'reorder': await project.reorder(input.profileId, input.ids); break;
        case 'widget-name': await project.renameWidget(input.id, input.name); break;
        case 'remove-widget': await project.removeWidget(input.profileId, input.id); break;
        case 'plugin-scale': setNativePluginScale(workingCopy,input.id,input.scale); break;
        case 'add-plugin': addNativePluginButton(workingCopy,input.profileId,input.identifier,input.buttonId); break;
        case 'add-app': {
          const app = (await installedApps()).find(app => app.application === input.application && app.supported);
          if (!app) throw new Error('App is unavailable or unsupported');
          await project.addApp(input.profileId, app); break;
        }
        case 'reset': {
          await verifyNativeBackup(snapshotPath('baseline'));
          await backupNativeProject(workingCopy, snapshotPath(`snapshot-${randomUUID()}`));
          const temporary = `${workingCopy}.${randomUUID()}.reset`;
          try {
            await writeFile(temporary, await readClosedNativeFile(fileFor('baseline')), {mode:0o600,flag:'wx'});
            await rename(temporary, workingCopy);
          } finally { await unlink(temporary).catch(() => {}); }
          await save({...state,savedModuleMetadata:moduleMetadata(nativeModuleSettings(workingCopy))});
          break;
        }
        default: throw new Error('Unsupported native edit');
      }
      return review();
    }); },
    async deploy(input) { return exclusive(() => deploy(input)); },
    async restore(input) { return exclusive(() => deploy(input, true)); },
    async export() { return exclusive(() => project.export()); },
  };
}
