import {capabilityMatch,validateCapabilityParams} from '../marketplace/app-capabilities.mjs';
import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {buildNativeAction,summarizeNativeAction,mergeNativeAction} from '../automation/native-automation.mjs';
import {senseCubeTapEvents} from './native-sense-bindings.mjs';

const DOT=268435457,KNOB=268435458,SENSE=268435460;
const buttons={button1:2,button2:1,button3:0},events={click:'singleClick',doubleClick:'doubleClick',longPress:'longPress'};
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const slots=product=>product===DOT?Object.keys(buttons).flatMap(button=>Object.keys(events).map(event=>({button,event}))):product===KNOB?Object.keys(events).map(event=>({event})):product===SENSE?senseCubeTapEvents.map(({event,mode})=>({event,mode})):[];
function inspect(config,product,slot,capabilities=[]){
  if(config!==undefined&&!object(config))throw Error('Unsupported module action configuration');
  let scene;
  const container=product===DOT?slot.button:product===KNOB?'button':'tap';
  if(config?.[container]!==undefined&&!object(config[container]))throw Error('Unsupported gesture editor');
  const editor=config?.[container]?.[slot.event];
  if(product===KNOB){
    const deploy=config?.deployConfig;
    if(deploy!==undefined&&!(Array.isArray(deploy)&&deploy.length===0)&&!object(deploy))throw Error('Unsupported Knob Key deployment');
    const button=deploy?.button;
    if(button!==undefined&&(!object(button)||button.keyCode!==0))throw Error('Unsupported Knob Key button');
    scene=button?.[events[slot.event]];
  }else{
    if(config?.deployConfig!==undefined&&!Array.isArray(config.deployConfig))throw Error('Unsupported module action configuration');
    const list=config?.deployConfig??[];if(list.some(item=>!object(item)))throw Error('Unsupported module action configuration');
    const matches=list.filter(item=>product===DOT?item.keyCode===buttons[slot.button]:item.mode===slot.mode);
    if(matches.length>1)throw Error('Ambiguous module action slot');
    scene=product===DOT?matches[0]?.[events[slot.event]]:matches[0];
  }
  if(editor!==undefined&&!object(editor)||scene!==undefined&&!object(scene))throw Error('Unsupported gesture editor');
  if(editor?.actionList!==undefined&&!Array.isArray(editor.actionList))throw Error('Unsupported gesture actions');
  if(editor?.enabled!==undefined&&typeof editor.enabled!=='boolean'||editor?.promptText!==undefined&&typeof editor.promptText!=='string'||editor?.promptEnabled!==undefined&&typeof editor.promptEnabled!=='boolean'||editor?.promptDialogBg!==undefined&&typeof editor.promptDialogBg!=='string')throw Error('Unsupported gesture prompt');
  const actions=editor?.actionList??[];
  if(!actions.length){if(scene!==undefined)throw Error('Preserve the imported empty scene');return {editor,actions:[],summaries:[],enabled:false,empty:true};}
  if(actions.length>20||actions.some(a=>!object(a)||!object(a.deployData)))throw Error('Unsupported gesture actions');
  const summaries=actions.map(a=>summarizeNativeAction(a.deployData,true));if(summaries.some(a=>!a.supported||a.type==='APP_CAPABILITY'&&!capabilityMatch(capabilities,a)))throw Error('This gesture has unsupported actions');
  if(typeof editor.promptText!=='string'||typeof editor.promptEnabled!=='boolean'||typeof editor.promptDialogBg!=='string')throw Error('Unsupported gesture prompt');
  const enabled=editor.enabled!==false,expected=sceneFor(editor,product,slot);
  if(enabled?!isDeepStrictEqual(scene,expected):scene!==undefined)throw Error('Gesture editor and deployment differ; imported data is preserved');
  return {editor,actions,summaries,enabled,empty:false};
}
function sceneFor(editor,product,slot){return {...(product===SENSE?{mode:slot.mode}:{}),actions:editor.actionList.map(a=>structuredClone(a.deployData)),name:editor.promptText,show:editor.promptEnabled,icon:editor.promptDialogBg};}
function open(path){summarizeNativeProject(path);const db=new DatabaseSync(path);db.exec('PRAGMA trusted_schema=OFF');return db;}
function profiles(db){return db.prepare("SELECT id,columns FROM json_store WHERE type='profile' ORDER BY sort_id,id").all().map(r=>({id:r.id,name:JSON.parse(r.columns).name}));}
function eligible(summaries,available,apps,capabilities=[]){if(summaries.some(a=>{if(a.type!=='APP_CAPABILITY')return false;try{validateCapabilityParams(capabilityMatch(capabilities,a),a.params);return false;}catch{return true;}}))return false;return summaries.every(a=>a.type!=='CHANGE_PROFILE'||available.some(p=>p.id===a.profileId))&&summaries.every(a=>a.type!=='ACTIVITY'||apps.some(app=>app.value===a.package));}
export function nativeModuleActions(path,apps=[],capabilities=[]){
  const db=open(path);try{
    const available=profiles(db),bindings=[];
    for(const row of db.prepare("SELECT id,columns,data FROM json_store WHERE type='module'").all()){
      const product=JSON.parse(row.columns).productId,data=JSON.parse(row.data);
      for(const profile of available)for(const slot of slots(product)){
        const identity={moduleId:row.id,profileId:profile.id,...slot};
        try{
          if(!object(data)||data.profiles!==undefined&&!object(data.profiles))throw Error('Unsupported module profile mapping');
          const found=inspect(data.profiles?.[`profile_${profile.id}`],product,slot,capabilities);
          bindings.push({...identity,supported:true,enabled:found.enabled,empty:found.empty,eligible:eligible(found.summaries,available,apps,capabilities),promptText:found.editor?.promptText??'',promptEnabled:found.editor?.promptEnabled??true,actions:found.summaries.map((a,sourceIndex)=>({...a,sourceIndex}))});
        }catch(error){bindings.push({...identity,supported:false,reason:error.message,actions:[]});}
      }
    }return bindings;
  }finally{db.close();}
}
export function editNativeModuleActions(path,input={},apps=[],capabilities=[]){
  const {moduleId,profileId,button,event,operation='save'}=input;
  if(![moduleId,profileId].every(id=>Number.isSafeInteger(id)&&id>0)||!['save','enable','disable','clear'].includes(operation))throw Error('Invalid module action operation');
  const db=open(path);try{db.exec('BEGIN IMMEDIATE');try{
    const row=db.prepare("SELECT columns,data FROM json_store WHERE type='module' AND id=?").get(moduleId);if(!row)throw Error('Unknown module');
    const product=JSON.parse(row.columns).productId,slot=slots(product).find(s=>s.event===event&&(product!==DOT||s.button===button));if(!slot||product!==DOT&&button!==undefined)throw Error('Unsupported module action slot');
    const available=profiles(db);if(!available.some(p=>p.id===profileId))throw Error('Unknown source profile');
    const data=JSON.parse(row.data);if(!object(data)||data.profiles!==undefined&&!object(data.profiles))throw Error('Unsupported module profile mapping');
    const key=`profile_${profileId}`,found=inspect(data.profiles?.[key],product,slot,capabilities);
    if(operation!=='save'&&found.empty)throw Error('No module actions configured');
    data.profiles??={};const config=data.profiles[key]??={},container=product===DOT?button:product===KNOB?'button':'tap';config[container]??={};
    const editor=config[container][event]??={enabled:true,promptText:product===SENSE?`Tap-${event}`:`${button??'Button'}-${event}`,promptEnabled:true,promptDialogBg:''};
    if(operation==='save'){
      if(!Array.isArray(input.actions)||input.actions.length<1||input.actions.length>20)throw Error('Provide 1 to 20 module actions');
      const used=new Set();editor.actionList=input.actions.map(action=>{
        const next=buildNativeAction(action,available,apps,capabilities),index=action.sourceIndex;
        if(index===null||index===undefined&&found.empty)return next;
        if(!Number.isInteger(index)||index<0||index>=found.actions.length||used.has(index))throw Error('Invalid source module action');used.add(index);
        const previous=found.actions[index];return previous.deployData.type===next.deployData.type?mergeNativeAction(previous,next):next;
      });
      if(input.promptText!==undefined){if(typeof input.promptText!=='string'||input.promptText.length>100||/[\u0000-\u001f]/u.test(input.promptText))throw Error('Invalid gesture prompt');editor.promptText=input.promptText;}
      if(input.promptEnabled!==undefined){if(typeof input.promptEnabled!=='boolean')throw Error('Invalid gesture prompt');editor.promptEnabled=input.promptEnabled;}
      editor.promptText??=product===SENSE?`Tap-${event}`:`${button??'Button'}-${event}`;editor.promptEnabled??=true;editor.promptDialogBg??='';editor.enabled=found.empty?true:found.enabled;
    }else if(operation==='clear')editor.actionList=[];
    else{if(operation==='enable'&&!eligible(found.summaries,available,apps,capabilities))throw Error('Refresh eligible actions and resolve profile references before enabling');editor.enabled=operation==='enable';}
    config.deployConfig??=[];
    const active=editor.enabled!==false&&editor.actionList.length>0;
    if(product===DOT){let key=config.deployConfig.find(item=>item.keyCode===buttons[button]);if(active){if(!key){key={keyCode:buttons[button]};config.deployConfig.push(key);}key[events[event]]=sceneFor(editor,product,slot);}else if(key){delete key[events[event]];if(Object.keys(key).length===1)config.deployConfig=config.deployConfig.filter(item=>item!==key);}}
    else if(product===KNOB){
      if(Array.isArray(config.deployConfig))config.deployConfig={};
      if(active){config.deployConfig.button??={keyCode:0};config.deployConfig.button[events[event]]=sceneFor(editor,product,slot);}
      else if(config.deployConfig.button){delete config.deployConfig.button[events[event]];if(Object.keys(config.deployConfig.button).length===1)delete config.deployConfig.button;}
      if(Object.keys(config.deployConfig).length===0)config.deployConfig=[];
    }
    else{const index=config.deployConfig.findIndex(item=>item.mode===slot.mode);if(!active)config.deployConfig=config.deployConfig.filter(item=>item.mode!==slot.mode);else if(index<0)config.deployConfig.push(sceneFor(editor,product,slot));else config.deployConfig[index]=sceneFor(editor,product,slot);}
    db.prepare("UPDATE json_store SET data=? WHERE type='module' AND id=?").run(JSON.stringify(data),moduleId);db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}
}
