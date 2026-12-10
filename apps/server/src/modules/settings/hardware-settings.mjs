import {join} from 'node:path';
import {createCorebarSettings} from './corebar-settings.mjs';
import {createSenseCubeSettings} from './sense-cube-settings.mjs';
import {createCorebarMaintenance} from './corebar-maintenance.mjs';
export function createHardwareSettings({device,workspace,directory,operationStatus=async()=>({active:true}),stateStore}){
 let bar;
 const corebar=async()=>bar??=(createCorebarSettings({device,directory:join(directory,'screensaver'),stateStore,serialNo:await workspace.deviceIdentity()}));
 const sense=createSenseCubeSettings({device,directory:join(directory,'sense'),stateStore,resolveModule:id=>workspace.moduleIdentity(id)});
 const maintenance=createCorebarMaintenance({device,workspace,directory:join(directory,'maintenance'),operationStatus,stateStore});
 return {
  async review(){
   const project=await workspace.review(),inventory=await workspace.modules();
   const screensaver=await(await corebar()).review();const sensitivities=[];
   for(const m of inventory.modules.filter(m=>m.kind==='sense-cube')){try{sensitivities.push({...await sense.inspect({moduleId:m.id,serialNo:await workspace.deviceIdentity()}),available:true});}catch{sensitivities.push({moduleId:m.id,available:false,reason:'Cannot read sensitivity. Check the module connection.'});}}
   return {project,inventory,screensaver,sensitivities,backups:await sense.listBackups(),maintenance:await maintenance.review()};
  },
  async change(action,input){
   if(input.confirm!==true)throw new Error('Confirm the hardware write');
   if(action==='restart'){
    const screensaver=await(await corebar()).review(),backups=await sense.listBackups();
    if(screensaver.phase!=='ready'||backups.some(b=>['applying','uncertain','recovery-required'].includes(b.state)))throw Error('Resolve hardware recovery before restarting');
    return maintenance.restart(input);
   }
   if(action==='screensaver')return(await corebar()).apply({revision:input.revision,featureEnabled:input.featureEnabled,lockTime:input.lockTime});
   if(action==='restore-screensaver')return(await corebar()).restore({revision:input.revision});
   if(action==='sensitivity')return sense.apply({moduleId:input.moduleId,serialNo:await workspace.deviceIdentity(),value:input.value,expectedRevision:input.expectedRevision});
   if(action==='restore-sensitivity')return sense.restore({backupId:input.backupId});
   throw new Error('Unsupported settings action');
  },
 };
}
