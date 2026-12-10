import {capabilityMatch} from '../marketplace/app-capabilities.mjs';
import {hostActionCatalog} from './native-host-actions.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {nativeProfileLayout,nativeWhiteNoiseSounds} from '@ultra-craft/corebar/native-widget-catalog';
import {buildNativeAction,summarizeNativeAction,mergeNativeAction} from '../automation/native-automation.mjs';

// LineOS resolves this shipped drawable through GlideExtend's resId:// loader.
const DEFAULT_ICON='resId://scene_widget_icon';
const ACTIONS=[
 {type:'PC_CONTROL',label:'Mac action',fields:[{key:'payload',label:'Mac action',type:'host',options:hostActionCatalog}]},
 {type:'DELAY',label:'Delay',fields:[{key:'seconds',label:'Seconds',type:'number',min:1,max:300,default:1}]},
 {type:'CHANGE_PROFILE',label:'Switch profile',fields:[{key:'profileId',label:'Target profile',type:'profile'}]},
 {type:'BRIGHT',label:'CoreBAR brightness',fields:[{key:'percent',label:'Percent',type:'number',min:1,max:100,default:50}]},
 {type:'VOLUME',label:'CoreBAR volume',fields:[{key:'percent',label:'Percent',type:'number',min:1,max:100,default:50}]},
 {type:'SOUND_SCAPE',label:'Play White Noise',fields:[{key:'soundId',label:'Sound',type:'select',default:nativeWhiteNoiseSounds()[0].value,options:nativeWhiteNoiseSounds()}]},
];
function open(path,readOnly=true){summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly});db.exec('PRAGMA trusted_schema=OFF');return db;}
function object(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}
function parse(raw){if(typeof raw!=='string'||raw.length>1048576)throw Error('Invalid multi-action widget');const data=JSON.parse(raw);if(!object(data))throw Error('Invalid multi-action widget');return data;}
function label(value){if(typeof value!=='string'||!value.trim()||value.length>100||/[\u0000-\u001f]/u.test(value))throw Error('Enter a multi-action name of 1 to 100 characters');return value.trim();}
function scale(value){if(!Number.isInteger(value)||value<25||value>100)throw Error('Multi-action icon size must be 25 to 100 percent');return value;}
function profiles(db){return db.prepare("SELECT id,columns FROM json_store WHERE type='profile' ORDER BY sort_id,id").all().map(row=>({id:row.id,name:String(parse(row.columns).name||'').slice(0,100)}));}
function check(row,available,actionApps=[],capabilities=[]){
 const columns=parse(row.columns),data=parse(row.data),dto=data.deploymentData;
 if(columns.widgetType!=='multiAction'||data.typeId!=='multiAction'||!object(dto)||dto.type!=='SCENE'||dto.param?.type!=='ACTION'||typeof columns.uid!=='string'||!columns.uid||dto.id!==columns.uid||columns.name!==dto.name||data.name!==columns.name||data.iconScale!==dto.iconScale)throw Error('This imported scene card is preserved but not editable');
 label(columns.name);scale(data.iconScale);
 if(!Array.isArray(data.actionList)||data.actionList.length<1||data.actionList.length>20||!data.actionList.every(action=>object(action)&&object(action.deployData))||!isDeepStrictEqual(data.actionList.map(a=>a.deployData),dto.param.actions))throw Error('Inconsistent multi-action editor and deployment data');
 const summaries=data.actionList.map(action=>summarizeNativeAction(action.deployData,true));
 if(summaries.some(action=>action.type==='APP_CAPABILITY'&&!capabilityMatch(capabilities,action)))throw Error('Read eligible app capabilities before editing this card');
 if(summaries.some(action=>action.type==='ACTIVITY'&&!actionApps.some(app=>app.value===action.package)))throw Error('Read eligible app actions before editing this card');
 if(summaries.some(action=>!action.supported||action.type==='CHANGE_PROFILE'&&!available.some(p=>p.id===action.profileId)))throw Error('This scene card contains unsupported or unavailable actions');
 return {columns,data,dto,summaries};
}
function actionList(inputs,available,previous,actionApps=[],capabilities=[]){
 if(!Array.isArray(inputs)||inputs.length<1||inputs.length>20)throw Error('Provide 1 to 20 card actions');
 const used=new Set();return inputs.map(input=>{
  const next=buildNativeAction(input,available,actionApps,capabilities);
  if(!previous){if(input.sourceIndex!=null)throw Error('A new card cannot reference existing actions');return next;}
  if(input.sourceIndex===null)return next;
  if(!Number.isInteger(input.sourceIndex)||input.sourceIndex<0||input.sourceIndex>=previous.length||used.has(input.sourceIndex))throw Error('Invalid source card action');
  used.add(input.sourceIndex);const old=previous[input.sourceIndex];
  // A different action type starts a new action rather than carrying incompatible parameters.
  if(old.deployData.type!==next.deployData.type)return next;
  return mergeNativeAction(old,next);
 });
}
export function listNativeSceneCards(path,actionApps=[],capabilities=[]){
 const db=open(path);try{
  const available=profiles(db),widgets=[];
  for(const row of db.prepare("SELECT id,k1,columns,data FROM json_store WHERE type='profileCbWidget' ORDER BY sort_id,id").all()){
   const data=parse(row.data);if(data.deploymentData?.type!=='SCENE')continue;
   const columns=parse(row.columns);let checked,reason='';try{checked=check(row,available,actionApps,capabilities);}catch(error){reason=error.message;}
   widgets.push({id:row.id,profileId:Number(row.k1),name:typeof columns.name==='string'?columns.name.slice(0,100):'',iconScale:checked?.data.iconScale??null,editable:!!checked,reason,actions:checked?checked.summaries.map((action,sourceIndex)=>({...action,sourceIndex})):[]});
  }
  return {actions:[...structuredClone(ACTIONS),...(capabilities.length?[{type:'APP_CAPABILITY',label:'App capability',capabilities:structuredClone(capabilities),fields:[]}]:[]),...(actionApps.length?[{type:'ACTIVITY',label:'Open CoreBAR app',fields:[{key:'package',label:'App',type:'select',default:actionApps[0].value,options:structuredClone(actionApps)}]}]:[])],widgets};
 }finally{db.close();}
}
export function addNativeSceneCard(path,{profileId,name='Multi-Action',actions,iconScale=50}={},actionApps=[],capabilities=[]){
 if(!Number.isSafeInteger(profileId)||profileId<=0)throw Error('Invalid profile');name=label(name);iconScale=scale(iconScale);
 const db=open(path,false);try{db.exec('BEGIN IMMEDIATE');try{
  const available=profiles(db);if(!available.some(p=>p.id===profileId))throw Error('Unknown profile');
  const layout=nativeProfileLayout(path).find(p=>p.profileId===profileId);if(!layout||layout.unknownSize||!layout.canAdd)throw Error('Profile has no verified free slot');
  const actionItems=actionList(actions,available,undefined,actionApps,capabilities),uid=randomUUID().replaceAll('-','').slice(0,16);
  const columns={uid,name,icon:'',widgetType:'multiAction'},data={typeId:'multiAction',name,iconScale,actionList:actionItems,deploymentData:{id:uid,type:'SCENE',name,icon:DEFAULT_ICON,iconScale,param:{type:'ACTION',actions:actionItems.map(action=>action.deployData)}}};
  const previous=db.prepare("SELECT sort_id FROM json_store WHERE type='profileCbWidget' AND k1=?").all(String(profileId)),order=previous.length?Math.max(...previous.map(r=>r.sort_id))+1:0;if(!Number.isSafeInteger(order))throw Error('Invalid widget order');
  const inserted=db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('profileCbWidget',String(profileId),JSON.stringify(columns),JSON.stringify(data),order);
  db.exec('COMMIT');return {id:Number(inserted.lastInsertRowid),name};
 }catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}
}
export function configureNativeSceneCard(path,{id,name,actions,iconScale}={},actionApps=[],capabilities=[]){
 if(!Number.isSafeInteger(id)||id<=0)throw Error('Invalid widget');if(name!==undefined)name=label(name);if(iconScale!==undefined)iconScale=scale(iconScale);
 const db=open(path,false);try{db.exec('BEGIN IMMEDIATE');try{
  const row=db.prepare("SELECT id,columns,data FROM json_store WHERE type='profileCbWidget' AND id=?").get(id);if(!row)throw Error('Unknown widget');
  const available=profiles(db),{columns,data,dto}=check(row,available,actionApps,capabilities);
  if(actions!==undefined){data.actionList=actionList(actions,available,data.actionList,actionApps,capabilities);dto.param.actions=data.actionList.map(action=>action.deployData);}
  if(name!==undefined)columns.name=data.name=dto.name=name;
  if(iconScale!==undefined)data.iconScale=dto.iconScale=iconScale;
  db.prepare("UPDATE json_store SET columns=?,data=? WHERE type='profileCbWidget' AND id=?").run(JSON.stringify(columns),JSON.stringify(data),id);
  db.exec('COMMIT');return {id,name:columns.name};
 }catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}
}
