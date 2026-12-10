import {capabilityRequest,capabilityMatch,validateCapabilityParams} from '../marketplace/app-capabilities.mjs';
import {hostActionCatalog,sceneHostPayload} from '../workspace/native-host-actions.mjs';
import {normalizePluginAction} from '../host-actions/plugin-actions.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {integrationTriggerSupported} from './automation-integrations.mjs';
import {nativeWhiteNoiseSounds} from '@ultra-craft/corebar/native-widget-catalog';
import {nativeAutomationRuleReferencesModule,nativeProfileExcludedModuleIds} from '../hardware/native-module-lifecycle.mjs';

function open(path,readOnly=true){summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly});db.exec('PRAGMA trusted_schema=OFF');return db;}
function object(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}
function parse(raw){if(typeof raw!=='string'||raw.length>1048576)throw Error('Invalid automation record');const value=JSON.parse(raw);if(!object(value))throw Error('Invalid automation record');return value;}
function rows(db){return db.prepare("SELECT id,columns,data,sort_id FROM json_store WHERE type='auto' ORDER BY sort_id,id").all();}
function profiles(db){return db.prepare("SELECT id,columns FROM json_store WHERE type='profile' ORDER BY sort_id,id").all().map(r=>({id:r.id,name:String(parse(r.columns).name||'').slice(0,100)}));}
const SENSE_CUBE=268435460;
const SENSOR_PROPERTIES=[
 {id:'state',label:'Presence',options:[{value:'OCCUPIED',label:'Occupied'},{value:'UNOCCUPIED',label:'Unoccupied'}]},
 {id:'alsAlarm',label:'Light',options:[{value:'DIM',label:'Dim'},{value:'SOFT',label:'Soft'},{value:'BRIGHT',label:'Bright'}]},
 {id:'tempAlarm',label:'Temperature',options:[{value:'COOL',label:'Cool'},{value:'MILD',label:'Mild'},{value:'WARM',label:'Warm'}]},
];
function senseModules(db){return db.prepare("SELECT id,columns FROM json_store WHERE type='module' ORDER BY id").all().flatMap(row=>{const c=parse(row.columns);return c.productId===SENSE_CUBE&&Number.isSafeInteger(row.id)&&row.id>0?[{id:row.id,name:typeof c.name==='string'?c.name.slice(0,100):'Sense Cube',kind:'sense-cube'}]:[];});}
const validPackage=value=>typeof value==='string'&&value.length<=200&&/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(value);
function appTrigger(trigger,apps){const p=trigger.params;return trigger.type==='APP_STATE'&&validPackage(p.package)&&['true','false'].includes(p.in)&&apps.some(a=>a.value===p.package);}
function sensorTrigger(trigger,modules){const p=trigger.params,property=SENSOR_PROPERTIES.find(v=>v.id===p.property);return trigger.type==='DEVICE_STATE'&&typeof p.id==='string'&&modules.some(m=>String(m.id)===p.id)&&!!property&&property.options.some(o=>o.value===p.from)&&property.options.some(o=>o.value===p.to)&&p.from!==p.to;}
function buildTrigger(input,available,modules,apps,devices){
 const spec=input.trigger??{type:'PROFILE',fromProfileId:input.fromProfileId,toProfileId:input.toProfileId};
 if(!object(spec))throw Error('Unsupported automation trigger');
 if(spec.type==='PROFILE'){
  const from=available.find(p=>p.id===spec.fromProfileId),to=available.find(p=>p.id===spec.toProfileId);
  if(!from||!to)throw Error('Unknown trigger profile');if(from.id===to.id)throw Error('Automation source and destination profiles must differ');
  return {desc:`[From]:${from.name} [To]:${to.name}`,type:'PROFILE',params:{from:`profile_${from.id}`,to:`profile_${to.id}`}};
 }
 if(spec.type==='DEVICE_STATE'){
  const module=modules.find(m=>m.id===spec.moduleId);if(!module)throw Error('Unknown Sense Cube module');
  const property=SENSOR_PROPERTIES.find(p=>p.id===spec.property);if(!property)throw Error('Unsupported Sense Cube property');
  const from=property.options.find(o=>o.value===spec.from),to=property.options.find(o=>o.value===spec.to);if(!from||!to)throw Error('Unsupported Sense Cube transition value');if(from.value===to.value)throw Error('Sense Cube source and destination values must differ');
  return {desc:`[Trigger Device]:${module.name} [Attribute]:${property.label} [From]:${from.label} [To]:${to.label}`,type:'DEVICE_STATE',params:{id:String(module.id),property:property.id,from:from.value,to:to.value}};
 }
 if(spec.type==='INTEGRATION_STATE'){
  const device=devices.find(d=>d.id===spec.deviceId);
  const trigger={type:'DEVICE_STATE',params:{id:spec.deviceId,property:spec.property??device?.property,from:spec.from,to:spec.to}};
  if(!integrationTriggerSupported(trigger,devices))throw Error('Refresh integration devices and choose a supported state transition');
  return {desc:`[Trigger Device]:${device.name} [From]:${spec.from} [To]:${spec.to}`,...trigger};
 }
 if(spec.type==='APP_STATE'){
  const app=apps.find(a=>a.value===spec.package);if(!app||!validPackage(spec.package))throw Error('Refresh eligible CoreBAR apps before configuring this trigger');
  if(!['true','false'].includes(spec.in))throw Error('Choose foreground or background app state');
  return {desc:`[App]:${app.label} [State]:${spec.in==='true'?'Foreground':'Background'}`,type:'APP_STATE',params:{package:spec.package,in:spec.in}};
 }
 throw Error('Unsupported automation trigger');
}
function buildTriggers(input,available,modules,apps,previous,devices=[]){
 const multiple=input.triggers!==undefined;
 if(multiple&&input.trigger!==undefined)throw Error('Provide one trigger format');
 if(!multiple&&previous?.length>1)throw Error('Provide the complete trigger list');
 const specs=multiple?input.triggers:[input.trigger??{type:'PROFILE',fromProfileId:input.fromProfileId,toProfileId:input.toProfileId}];
 if(!Array.isArray(specs)||specs.length<1||specs.length>20)throw Error('Provide 1 to 20 automation triggers');
 const sources=new Set(),identities=new Set();
 return specs.map(spec=>{
  const next=buildTrigger({trigger:spec},available,modules,apps,devices),identity=JSON.stringify({type:next.type,params:next.params});
  if(identities.has(identity))throw Error('Automation triggers must be distinct');identities.add(identity);
  const source=multiple?spec.sourceIndex:previous?0:null;
  if(!previous){if(source!=null)throw Error('A new rule cannot reference existing triggers');return next;}
  if(source===null)return next;
  if(!Number.isInteger(source)||source<0||source>=previous.length||sources.has(source))throw Error('Invalid source trigger');sources.add(source);
  const old=previous[source],unknownParams={...old.params};for(const key of ['id','property','from','to','package','in'])delete unknownParams[key];
  return {...old,...next,params:{...unknownParams,...next.params}};
 });
}
function profileRef(value,known){if(typeof value!=='string'||!known.has(value))throw Error('Automation references an unknown profile');}
function check(row,known){
 const columns=parse(row.columns),data=parse(row.data),dto=data.deployData;
 if(!Number.isSafeInteger(row.id)||row.id<=0||!Number.isSafeInteger(row.sort_id)||typeof columns.uuid!=='string'||!columns.uuid||columns.uuid.length>200||typeof columns.name!=='string'||columns.name.length>200||typeof columns.enabled!=='boolean'||!object(dto)||dto.id!==columns.uuid||dto.name!==columns.name||dto.enabled!==columns.enabled||dto.type!=='AUTO')throw Error('Inconsistent automation identity or state');
 if(!Array.isArray(data.triggers)||!Array.isArray(data.actions)||!Array.isArray(dto.triggers)||!Array.isArray(dto.actions)||!data.triggers.every(t=>object(t)&&typeof t.type==='string'&&object(t.params))||!data.actions.every(a=>object(a)&&object(a.deployData)))throw Error('Unsupported automation structure');
 if(!isDeepStrictEqual(data.triggers.map(({type,params})=>({type,params})),dto.triggers)||!isDeepStrictEqual(data.actions.map(a=>a.deployData),dto.actions))throw Error('Inconsistent automation editor and deployment data');
 for(const t of dto.triggers)if(t.type==='PROFILE'){if(t.params.from!=null&&t.params.from!=='')profileRef(t.params.from,known);if(t.params.to!=null&&t.params.to!=='')profileRef(t.params.to,known);if(t.params.from&&t.params.from===t.params.to)throw Error('Automation source and destination profiles must differ');}
 for(const action of dto.actions)if(action.type==='CHANGE_PROFILE'){
  const values=Array.isArray(action.values)?action.values.filter(v=>v?.id==='1'):[];if(values.length!==1)throw Error('Invalid automation profile action');profileRef(values[0].value,known);
 }
 return {columns,data,dto};
}
function checkedRows(db){const list=rows(db),known=new Set(profiles(db).map(p=>`profile_${p.id}`)),uuids=new Set();return list.map(row=>{const value=check(row,known);if(uuids.has(value.columns.uuid))throw Error('Duplicate automation identity');uuids.add(value.columns.uuid);return {...row,...value};});}

function actionSummary(action,allowCapabilities=false){
 const capability=capabilityRequest(action);if(capability)return {type:'APP_CAPABILITY',supported:allowCapabilities,...capability};
 const host=sceneHostPayload(action);if(host)return {type:'PC_CONTROL',supported:true,payload:host};
 const type=typeof action?.type==='string'?action.type.slice(0,100):'Unknown';
 if(['BRIGHT','VOLUME'].includes(type)&&action.id==='corebar'&&Array.isArray(action.values)&&action.values.length===1){
  const component=type==='BRIGHT'?'corebar.bright':'corebar.volume',value=action.values[0];
  if(value?.id===component&&Number.isInteger(value.value)&&value.value>=1&&value.value<=100)return {type,supported:true,percent:value.value};
 }
 const values=Array.isArray(action?.values)?action.values.filter(v=>v?.id==='1'):[];
 if(type==='ACTIVITY'&&action.id==='activity'&&action.values?.length===1&&values.length===1&&validPackage(values[0].value))return {type,supported:true,package:values[0].value};
 if(type==='SOUND_SCAPE'&&action.id==='sound'&&action.values?.length===1&&values.length===1&&nativeWhiteNoiseSounds().some(sound=>sound.value===values[0].value))return {type,supported:true,soundId:values[0].value};
 if(values.length===1&&type==='DELAY'&&Number.isInteger(values[0].value)&&values[0].value>=1&&values[0].value<=300)return {type,supported:true,seconds:values[0].value};
 if(values.length===1&&type==='CHANGE_PROFILE'&&/^profile_[1-9][0-9]*$/.test(values[0].value))return {type,supported:true,profileId:Number(values[0].value.slice(8))};
 return {type,supported:false};
}
function triggerSummary(trigger,modules,apps,devices){
 const type=trigger.type.slice(0,100),p=trigger.params;
 if(type==='PROFILE')return {type,supported:true,from:p.from??null,to:p.to??null};
 if(sensorTrigger(trigger,modules))return {type,supported:true,moduleId:Number(p.id),property:p.property,from:p.from,to:p.to};
 if(integrationTriggerSupported(trigger,devices))return {type:'INTEGRATION_STATE',supported:true,deviceId:p.id,property:p.property,from:p.from,to:p.to};
 if(type==='APP_STATE'&&validPackage(p.package)&&['true','false'].includes(p.in))return {type,supported:appTrigger(trigger,apps),package:p.package,in:p.in};
 return {type,supported:false};
}
function configurable(dto,modules,apps,actionApps=[],devices=[],capabilities=[]){return dto.triggers.length>=1&&dto.triggers.length<=20&&dto.triggers.every(trigger=>trigger.type==='PROFILE'||sensorTrigger(trigger,modules)||appTrigger(trigger,apps)||integrationTriggerSupported(trigger,devices))&&dto.actions.every(a=>(a.type!=='APP_CAPABILITY'||!!capabilityMatch(capabilities,actionSummary(a,true)))&&actionSummary(a,true).supported&&(a.type!=='ACTIVITY'||actionApps.some(app=>app.value===actionSummary(a,true).package)));}
function mergeAction(previous,next){
 if(!previous)return next;
 const old=previous.rawData||{},components=next.rawData.components.map(c=>{
  const was=Array.isArray(old.components)?old.components.find(v=>v.id===c.id):null;
  const merged={...was,...c};if(c.options)merged.options=c.options.map(o=>({...was?.options?.find?.(v=>v.value===o.value),...o}));return merged;
 });
 return {...previous,...next,deployData:{...previous.deployData,...next.deployData,values:next.deployData.values.map(v=>({...previous.deployData.values.find(old=>old.id===v.id),...v}))},rawData:{...old,...next.rawData,components}};
}
export function nativeAutomations(path,{apps=[],actionApps=[],devices=[],capabilities=[]}={}){
 const db=open(path);try{
  const availableModules=senseModules(db),availableProfiles=profiles(db),known=new Set(availableProfiles.map(p=>`profile_${p.id}`));const list=rows(db);const uuids=new Map();
  for(const r of list){try{const uuid=parse(r.columns).uuid;uuids.set(uuid,(uuids.get(uuid)||0)+1);}catch{}}
  const rules=list.map(row=>{let columns={};try{columns=parse(row.columns);}catch{}let issue='';let checked;
   try{checked=check(row,known);if(uuids.get(columns.uuid)!==1)throw Error('Duplicate automation identity');}catch(error){issue=error instanceof SyntaxError?'Invalid automation record':error.message;}
   return {id:row.id,name:typeof columns.name==='string'?columns.name.slice(0,200):'',enabled:typeof columns.enabled==='boolean'?columns.enabled:null,order:row.sort_id,editable:!issue,issue,triggerTypes:checked?.dto.triggers.map(t=>t.type.slice(0,100))||[],actionTypes:checked?.dto.actions.map(a=>typeof a.type==='string'?a.type.slice(0,100):'Unknown')||[],triggers:checked?.dto.triggers.map(t=>triggerSummary(t,availableModules,apps,devices))||[],actions:checked?.dto.actions.map(action=>actionSummary(action,true))||[],configurable:!issue&&!!checked&&configurable(checked.dto,availableModules,apps,actionApps,devices,capabilities)};
  });
  return {rules,profiles:availableProfiles,actionCatalog:{capabilities:structuredClone(capabilities),hostActions:structuredClone(hostActionCatalog),sounds:nativeWhiteNoiseSounds(),apps:actionApps.filter(a=>validPackage(a.value)&&typeof a.label==='string').map(a=>({value:a.value,label:a.label.slice(0,200)}))},triggerCatalog:{devices:structuredClone(devices),types:[{type:'PROFILE',label:'Profile changes'},{type:'DEVICE_STATE',label:'Sense Cube changes'},{type:'APP_STATE',label:'CoreBAR app state'},...(devices.length?[{type:'INTEGRATION_STATE',label:'Integration state changes'}]:[])],modules:availableModules,properties:structuredClone(SENSOR_PROPERTIES),apps:apps.filter(a=>validPackage(a.value)&&typeof a.label==='string').map(a=>({value:a.value,label:a.label.slice(0,200)}))},creationSupported:true,deploymentAvailable:false};
 }finally{db.close();}
}

// Preview preserves complete DTOs; it makes no claim about the device's current rule list.
export function previewNativeAutomation(path){const db=open(path);try{return checkedRows(db).map(r=>r.dto);}finally{db.close();}}

export function automationReferencesProfile(rule,profileId){
 const key=new RegExp(`(^|[^A-Za-z0-9_])profile_${profileId}($|[^A-Za-z0-9_])`,'u');
 return key.test(JSON.stringify(rule));
}

export function nativeAutomationProfileConflicts(appliedPath,path,{profileId,authorityConfirmed,retainsOtherProfiles=false}={}){
 const project=open(path);
 try{
  const currentProfiles=new Set(profiles(project).map(profile=>profile.id));
  const currentModules=project.prepare("SELECT id,columns FROM json_store WHERE type='module'").all();
  const selected=profileId==null?null:project.prepare("SELECT data FROM json_store WHERE type='profile' AND id=?").get(profileId);
  if(profileId!=null&&!selected)throw Error('Unknown profile');
  const excluded=new Set(selected?nativeProfileExcludedModuleIds(parse(selected.data)):[]);
  const applied=open(appliedPath);
  try{
   const currentModulesById=new Map(currentModules.map(module=>[module.id,module]));
   const previousModules=applied.prepare("SELECT id,columns FROM json_store WHERE type='module'").all();
   const missingModules=new Map(previousModules.filter(module=>!currentModulesById.has(module.id)).map(module=>[module.id,module]));
   for(const id of excluded)missingModules.set(id,currentModulesById.get(id)??missingModules.get(id));
   const missingProfiles=retainsOtherProfiles?[]:profiles(applied).filter(profile=>!currentProfiles.has(profile.id));
   if(!missingModules.size&&!missingProfiles.length)return [];
   if(!authorityConfirmed)throw Error('Open Automations and confirm the complete device rule baseline before applying this profile.');
   if(applied.prepare("SELECT 1 FROM json_store WHERE type='automation' LIMIT 1").get())throw Error('Device automation rules could not be checked. Open Automations and review the current rules.');
   const rules=checkedRows(applied);
   if(!rules.length)return [];
   const modules=[...missingModules].map(([moduleId,row])=>{
    if(!row)throw Error('Device automation rules could not be checked. Open Automations and review the current rules.');
    const columns=parse(row.columns);
    return {moduleId,serialNo:columns.sn,name:typeof columns.name==='string'?columns.name.slice(0,100):''};
   });
   return rules.flatMap(rule=>{
    const appliedRule={columns:'{}',data:JSON.stringify(rule.dto)};
    const module=modules.find(identity=>nativeAutomationRuleReferencesModule(appliedRule,identity));
    const profile=missingProfiles.find(item=>automationReferencesProfile(rule.dto,item.id));
    if(!module&&!profile)return [];
    const reason=module
     ? `Uses ${module.name||'a module'} that is removed from this profile.`
     : `References the removed profile ${profile.name||profile.id}.`;
    return [{ruleId:rule.id,name:rule.columns.name,reason}];
   });
  }finally{applied.close();}
 }finally{project.close();}
}

function name(value){if(typeof value!=='string'||!value.trim()||value.length>200)throw Error('Enter an automation name of 1 to 200 characters');return value;}
function selectedId(value){if(!Number.isSafeInteger(value)||value<=0)throw Error('Invalid automation ID');return value;}
function buildAction(input,available,actionApps=[],capabilities=[]){
 if(!object(input))throw Error('Invalid automation action');
 if(input.type==='APP_CAPABILITY'){
  const capability=capabilityMatch(capabilities,input),params=validateCapabilityParams(capability,input.params);
  return {configDesc:`[${capability.appName}] ${capability.name}`,deployData:{id:'capability',type:'APP_CAPABILITY',values:[{id:'1',value:JSON.stringify({packageName:capability.packageName,actionId:capability.actionId,params})}]},rawData:{id:'capability',type:'APP_CAPABILITY',last:true,name:'App capability',objectName:'App',components:[{id:'1',inputType:'STR',uiType:'SELECT',name:'App',options:[{value:capability.packageName,label:capability.appName}]}]}};
 }
 if(input.type==='PC_CONTROL'){
  const payload=normalizePluginAction(input.payload);if(!payload)throw Error('Unsupported Mac action or parameters');
  return {configDesc:`[Mac] ${hostActionCatalog.find(item=>item.action===payload.action).label}`,deployData:{id:'1',type:'PC_CONTROL',values:[{id:'1',value:{output:10,payload}}]},rawData:{id:'1',type:'PC_CONTROL',last:true,name:'PC control',objectName:'Corebar',components:[]}};
 }
 if(input.type==='ACTIVITY'){
  const app=actionApps.find(option=>option.value===input.package);if(!app||!validPackage(input.package))throw Error('Refresh eligible app actions before configuring this action');
  return {configDesc:`[App] Start app -> ${app.label}`,deployData:{id:'activity',type:'ACTIVITY',values:[{id:'1',value:app.value}]},rawData:{id:'activity',type:'ACTIVITY',last:true,name:'Start app',objectName:'App',unit:'',components:[{id:'1',inputType:'STR',uiType:'SELECT',name:'',unit:'',options:actionApps.map(({value,label})=>({value,label}))}]}};
 }
 if(input.type==='SOUND_SCAPE'){
  const options=nativeWhiteNoiseSounds(),sound=options.find(option=>option.value===input.soundId);if(!sound)throw Error('Choose a supported White Noise sound');
  return {configDesc:`[White Noise] -> ${sound.label}`,deployData:{id:'sound',type:'SOUND_SCAPE',values:[{id:'1',value:sound.value}]},rawData:{id:'sound',type:'SOUND_SCAPE',last:true,name:'White Noise',objectName:'White Noise',components:[{id:'1',inputType:'STR',uiType:'SELECT',name:'',unit:'',options}]}};
 }
 if(['BRIGHT','VOLUME'].includes(input.type)){
  if(!Number.isInteger(input.percent)||input.percent<1||input.percent>100)throw Error('CoreBAR brightness and volume must be 1 to 100 percent');
  const label=input.type==='BRIGHT'?'Screen brightness':'Volume',component=input.type==='BRIGHT'?'corebar.bright':'corebar.volume';
  return {configDesc:`[Corebar] ${label} -> ${input.percent}`,deployData:{id:'corebar',type:input.type,values:[{id:component,value:input.percent}]},rawData:{components:[{id:component,inputType:'INT',max:100,min:1,name:'',uiType:'SEEKBAR'}],id:'corebar',last:true,name:label,objectName:'Corebar',type:input.type}};
 }
 if(input.type==='DELAY'){
  if(!Number.isInteger(input.seconds)||input.seconds<1||input.seconds>300)throw Error('Delay must be 1 to 300 seconds');
  return {configDesc:`[Delay] -> ${input.seconds} second`,deployData:{id:'sc.delay',type:'DELAY',values:[{id:'1',value:input.seconds}]},rawData:{components:[{id:'1',inputType:'INT',max:300,min:1,name:'',uiType:'INPUT',unit:'second'}],id:'sc.delay',last:true,name:'Delay',objectName:'',type:'DELAY',unit:''}};
 }
 if(input.type==='CHANGE_PROFILE'){
  const profile=available.find(p=>p.id===input.profileId);if(!profile)throw Error('Unknown action profile');
  return {configDesc:`[Corebar] Switch Profile -> ${profile.name}`,deployData:{id:'profile',type:'CHANGE_PROFILE',values:[{id:'1',value:`profile_${profile.id}`}]},rawData:{components:[{id:'1',inputType:'STR',name:'',options:available.map(p=>({label:p.name,value:`profile_${p.id}`})),uiType:'SELECT',unit:''}],id:'profile',last:true,name:'Switch Profile',objectName:'Corebar',type:'CHANGE_PROFILE',unit:''}};
 }
 throw Error('Unsupported automation action');
}
export {buildAction as buildNativeAction,actionSummary as summarizeNativeAction,mergeAction as mergeNativeAction};
// Fresh 1205/sc.other metadata proves both provider availability and the sound
// ID. Installed APK presence alone does not prove a playable provider catalog.
export function validateNativeSoundOptions(response){
 if(response?.code!==200||!Array.isArray(response.data)||response.data.length>1000)throw Error('White Noise action choices are unavailable');
 const actions=response.data.filter(action=>action?.id==='sound'&&action.type==='SOUND_SCAPE');
 if(actions.length!==1||actions[0].last!==true||!Array.isArray(actions[0].components)||actions[0].components.length!==1)throw Error('White Noise action choices are unavailable');
 const component=actions[0].components[0];if(component?.id!=='1'||component.inputType!=='STR'||component.uiType!=='SELECT'||!Array.isArray(component.options)||component.options.length>1000)throw Error('White Noise action choices are unavailable');
 const known=new Set(nativeWhiteNoiseSounds().map(sound=>sound.value)),seen=new Set();
 for(const option of component.options){if(!object(option)||typeof option.value!=='string'||option.value.length>256||seen.has(option.value))throw Error('Invalid White Noise action choices');seen.add(option.value);}
 return [...seen].filter(value=>known.has(value));
}
export function validateNativeActivityOptions(response){
 if(response?.code!==200||!Array.isArray(response.data)||response.data.length>1000)throw Error('App action metadata unavailable');
 const actions=response.data.filter(action=>action?.id==='activity'&&action.type==='ACTIVITY');
 if(actions.length!==1||actions[0].last!==true||!Array.isArray(actions[0].components)||actions[0].components.length!==1)throw Error('App action metadata unavailable');
 const component=actions[0].components[0];if(component?.id!=='1'||component.inputType!=='STR'||component.uiType!=='SELECT'||!Array.isArray(component.options)||component.options.length>2000)throw Error('App action metadata unavailable');
 const seen=new Set();return component.options.map(option=>{
  if(!object(option)||!validPackage(option.value)||typeof option.label!=='string'||option.label.length>200||/[\u0000-\u001f\u007f]/u.test(option.label)||seen.has(option.value))throw Error('App action metadata unavailable');
  seen.add(option.value);return {value:option.value,label:option.label};
 });
}
export function editNativeAutomation(path,action,input={},{apps=[],actionApps=[],devices=[],capabilities=[]}={}){
 if(!object(input)||!['add','update','rename','toggle','reorder','remove'].includes(action))throw Error('Unsupported automation edit');
 const db=open(path,false);let id;
 try{
  db.exec('BEGIN IMMEDIATE');
  const list=rows(db);
  if(action==='remove'){
   id=selectedId(input.id);if(!list.some(r=>r.id===id))throw Error('Unknown automation');
   db.prepare("DELETE FROM json_store WHERE type='auto' AND id=?").run(id);
  }else if(action==='reorder'){
   if(!Array.isArray(input.ids)||input.ids.length!==list.length||new Set(input.ids).size!==list.length||input.ids.some(id=>!Number.isSafeInteger(id)||!list.some(r=>r.id===id)))throw Error('Reorder must include every automation exactly once');
   const update=db.prepare("UPDATE json_store SET sort_id=? WHERE type='auto' AND id=?");input.ids.forEach((id,index)=>update.run(index,id));
  }else if(action==='add'){
   const existing=checkedRows(db),available=profiles(db),triggers=buildTriggers(input,available,senseModules(db),apps,undefined,devices);
   const ruleName=name(input.name);if(input.enabled!==undefined&&typeof input.enabled!=='boolean')throw Error('Invalid automation enabled state');
   if(!Array.isArray(input.actions)||input.actions.length<1||input.actions.length>100)throw Error('Provide 1 to 100 automation actions');
   const actions=input.actions.map(a=>buildAction(a,available,actionApps,capabilities));let uuid;do{uuid=randomBytes(16).toString('base64url');}while(existing.some(r=>r.columns.uuid===uuid));
   const enabled=input.enabled??false,columns={uuid,icon:'',name:ruleName,enabled};
   const data={triggers,actions,deployData:{id:uuid,name:ruleName,enabled,show:false,type:'AUTO',triggers:triggers.map(({type,params})=>({type,params:structuredClone(params)})),actions:actions.map(a=>a.deployData)}};
   const order=list.length?Math.max(...list.map(r=>r.sort_id))+1:0;if(!Number.isSafeInteger(order))throw Error('Invalid automation order');
   id=Number(db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('auto',null,JSON.stringify(columns),JSON.stringify(data),order).lastInsertRowid);
  }else{
   id=selectedId(input.id);const row=checkedRows(db).find(r=>r.id===id);if(!row)throw Error('Unknown automation');
   if(action==='update'){
    if(!configurable(row.dto,senseModules(db),apps,actionApps,devices,capabilities))throw Error('This automation configuration is preserved but not editable');
    const available=profiles(db),triggers=buildTriggers(input,available,senseModules(db),apps,row.data.triggers,devices);
    if(!Array.isArray(input.actions)||input.actions.length<1||input.actions.length>100)throw Error('Provide 1 to 100 automation actions');
    const unused=[...row.data.actions];const actions=input.actions.map(a=>{const next=buildAction(a,available,actionApps,capabilities),index=unused.findIndex(old=>old.deployData.type===next.deployData.type);return mergeAction(index<0?null:unused.splice(index,1)[0],next);});
    row.data.triggers=triggers;row.data.actions=actions;row.dto.triggers=triggers.map(({type,params})=>({type,params:structuredClone(params)}));row.dto.actions=actions.map(a=>a.deployData);
   }
   if(action==='rename')row.columns.name=row.dto.name=name(input.name);
   if(action==='toggle'){if(typeof input.enabled!=='boolean')throw Error('Invalid automation enabled state');row.columns.enabled=row.dto.enabled=input.enabled;}
   db.prepare("UPDATE json_store SET columns=?,data=? WHERE type='auto' AND id=?").run(JSON.stringify(row.columns),JSON.stringify(row.data),id);
  }
  db.exec('COMMIT');return {id:id??null};
 }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}finally{db.close();}
}

export function nativeIntegrationTriggers(path){const db=open(path);try{const modules=new Set(senseModules(db).map(m=>String(m.id)));return checkedRows(db).flatMap(r=>r.dto.triggers).filter(t=>t.type==='DEVICE_STATE'&&!modules.has(t.params.id));}finally{db.close();}}
