import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {knobKeyBindings} from './native-knob-bindings.mjs';
import {senseCubeBindings} from './native-sense-bindings.mjs';
const DOT=268435457,KNOB=268435458,VIVO=268435459,SENSE=268435460,PC_BOOT=268435461;
const kinds=new Map([[DOT,'dot-key'],[KNOB,'knob-key'],[VIVO,'vivo-cube'],[SENSE,'sense-cube'],[PC_BOOT,'pc-boot-card']]);
function open(path){summarizeNativeProject(path);const db=new DatabaseSync(path);db.exec('PRAGMA trusted_schema=OFF');return db;}
const BUTTONS={button1:2,button2:1,button3:0};
const EVENTS={click:'singleClick',doubleClick:'doubleClick',longPress:'longPress'};
function profileValue(actions){
 const switches=Array.isArray(actions)?actions.filter(a=>a?.type==='CHANGE_PROFILE'):[];
 const values=Array.isArray(switches[0]?.values)?switches[0].values.filter(v=>v?.id==='1'):[];
 return switches?.length===1&&values?.length===1&&typeof values[0].value==='string'?values[0]:null;
}
function dotBinding(config,button='button1',event='click'){
 const keys=Array.isArray(config?.deployConfig)?config.deployConfig.filter(k=>k?.keyCode===BUTTONS[button]):[];
 const editor=config?.[button]?.[event];
 const deployed=profileValue(keys?.length===1?keys[0][EVENTS[event]]?.actions:null);
 const edited=profileValue(Array.isArray(editor?.actionList)?editor.actionList.map(a=>a?.deployData):null);
 return deployed&&edited&&deployed.value===edited.value&&editor.enabled!==false?{deployed,edited,editor}:null;
}
function dotTarget(config,button,event){return dotBinding(config,button,event)?.deployed.value??null;}
const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const EVENT_LABELS={click:'Click',doubleClick:'Double Click',longPress:'Long Press'};
function promptDefaults(button,event){return {enabled:true,promptDialogBg:'',promptEnabled:true,promptText:`Button${button.slice(-1)}-${EVENT_LABELS[event]}`};}
function deployedScene(editor){return {actions:editor.actionList.map(action=>structuredClone(action.deployData)),icon:editor.promptDialogBg,name:editor.promptText,show:editor.promptEnabled};}
function slotState(config,button,event,knownProfiles){
 const blocked=reason=>({state:'unsupported',enabled:null,targetProfile:null,canCreate:false,canEdit:false,canClear:false,canEnable:false,canDisable:false,reason});
 if(config!==undefined&&!isObject(config))return blocked('Unsupported module profile configuration');
 if(config?.deployConfig!==undefined&&!Array.isArray(config.deployConfig))return blocked('Unsupported deployment configuration');
 if(config?.[button]!==undefined&&!isObject(config[button]))return blocked('Unsupported button configuration');
 const keys=(config?.deployConfig??[]).filter(key=>key?.keyCode===BUTTONS[button]);
 if(keys.length>1||(config?.deployConfig??[]).some(key=>!isObject(key)))return blocked('Ambiguous deployment button');
 const editor=config?.[button]?.[event],scene=keys[0]?.[EVENTS[event]];
 if(editor!==undefined&&!isObject(editor)||scene!==undefined&&!isObject(scene))return blocked('Unsupported gesture configuration');
 if(editor?.enabled!==undefined&&typeof editor.enabled!=='boolean')return blocked('Unsupported gesture enabled state');
 if(editor?.promptText!==undefined&&typeof editor.promptText!=='string'||editor?.promptEnabled!==undefined&&typeof editor.promptEnabled!=='boolean'||editor?.promptDialogBg!==undefined&&typeof editor.promptDialogBg!=='string')return blocked('Unsupported gesture prompt');
 if(editor?.actionList!==undefined&&!Array.isArray(editor.actionList)||scene?.actions!==undefined&&!Array.isArray(scene.actions))return blocked('Unsupported gesture action list');
 const editorActions=editor?.actionList??[],actions=scene?.actions??[];
 if(!editorActions.length&&!actions.length){
  if(scene!==undefined&&Object.keys(scene).length)return blocked('Unsupported empty deployment scene; preserve its imported metadata');
  return {state:'empty',enabled:false,targetProfile:null,canCreate:true,canEdit:false,canClear:false,canEnable:false,canDisable:false,reason:null};
 }
 const enabled=editor?.enabled!==false,edited=profileValue(editorActions.map(action=>action?.deployData));
 const existing=dotBinding(config,button,event);
 const single=editorActions.length===1&&edited&&editorActions[0].deployData.values.length===1;
 const promptValid=typeof editor?.promptText==='string'&&typeof editor?.promptEnabled==='boolean'&&typeof editor?.promptDialogBg==='string';
 const sceneKnown=scene===undefined||Object.keys(scene).every(key=>['actions','name','show','icon'].includes(key));
 const consistent=single&&promptValid&&sceneKnown&&(enabled
  ? actions.length===1&&isDeepStrictEqual(actions[0],editorActions[0].deployData)
    &&scene.name===editor.promptText&&scene.show===editor.promptEnabled&&scene.icon===editor.promptDialogBg
  : scene===undefined);
 if(!consistent&&!existing)return blocked('Unsupported imported gesture or editor/deployment mismatch');
 return {state:consistent?(enabled?'enabled':'disabled'):'unsupported',enabled,
  targetProfile:edited?.value??null,canCreate:false,canEdit:Boolean(existing)||Boolean(consistent),
  canClear:Boolean(consistent),canEnable:Boolean(consistent&&!enabled&&knownProfiles.has(edited.value)),canDisable:Boolean(consistent&&enabled),
  reason:consistent?null:'Only the existing profile target can be edited; other actions and metadata are preserved'};
}
function dotBindings(config,knownProfiles){return Object.keys(BUTTONS).flatMap(button=>Object.keys(EVENTS).map(event=>({button,event,...slotState(config,button,event,knownProfiles)})));}
export function nativeModuleSettings(path){
 const db=open(path);try{
 const profiles=db.prepare("SELECT id,columns FROM json_store WHERE type='profile' ORDER BY sort_id,id").all().map(r=>({id:r.id,name:JSON.parse(r.columns).name}));
 const knownProfiles=new Set(profiles.map(profile=>`profile_${profile.id}`));
 const modules=db.prepare("SELECT id,columns,data FROM json_store WHERE type='module' ORDER BY sort_id,id").all().map(r=>{const c=JSON.parse(r.columns),d=JSON.parse(r.data);return {id:r.id,name:String(c.name||'Module'),kind:kinds.get(c.productId)??'unsupported',profiles:profiles.map(p=>{const config=!isObject(d)||d.profiles!==undefined&&!isObject(d.profiles)?null:d.profiles?.[`profile_${p.id}`];return {profileId:p.id,targetProfile:dotTarget(config),bindings:c.productId===DOT?dotBindings(config,knownProfiles):c.productId===SENSE?senseCubeBindings(config,knownProfiles):c.productId===KNOB?knobKeyBindings(config,knownProfiles):[]};})};});return {profiles,modules};
 }finally{db.close();}
}
export function nativeModuleIdentities(path){const db=open(path);try{return db.prepare("SELECT id,columns FROM json_store WHERE type='module'").all().map(r=>({id:r.id,serialNo:JSON.parse(r.columns).sn,productId:JSON.parse(r.columns).productId}));}finally{db.close();}}
function newProfileAction(profiles,targetProfileId){
 const target=profiles.find(profile=>profile.id===targetProfileId),value=`profile_${targetProfileId}`;
 return {configDesc:`[Corebar] Switch Profile -> ${target.name}`,
  deployData:{id:'profile',type:'CHANGE_PROFILE',values:[{id:'1',value}]},
  rawData:{components:[{id:'1',inputType:'STR',name:'',options:profiles.map(profile=>({label:profile.name,value:`profile_${profile.id}`})),uiType:'SELECT',unit:''}],id:'profile',last:true,name:'Switch Profile',objectName:'Corebar',type:'CHANGE_PROFILE',unit:''}};
}
function removeDeployedEvent(config,key,event){
 if(!key)return;
 delete key[EVENTS[event]];
 if(Object.keys(key).every(name=>name==='keyCode'))config.deployConfig=config.deployConfig.filter(item=>item!==key);
}
export function setDotKeyProfile(path,{moduleId,profileId,targetProfileId,button='button1',event='click',operation='set'}){
 if(!Object.hasOwn(BUTTONS,button)||!Object.hasOwn(EVENTS,event))throw new Error('Unsupported Dot Key gesture');
 if(!['set','create','clear','enable','disable'].includes(operation))throw new Error('Unsupported Dot Key operation');
 if(![moduleId,profileId].every(id=>Number.isSafeInteger(id)&&id>0)||(['set','create'].includes(operation)&&(!Number.isSafeInteger(targetProfileId)||targetProfileId<=0)))throw new Error('Invalid module profile');
 const db=open(path);try{
 db.exec('BEGIN IMMEDIATE');
 try{
 const row=db.prepare("SELECT columns,data FROM json_store WHERE type='module' AND id=?").get(moduleId);if(!row||JSON.parse(row.columns).productId!==DOT)throw new Error('Unsupported module');
 const profiles=db.prepare("SELECT id,columns FROM json_store WHERE type='profile' ORDER BY sort_id,id").all().map(profile=>({id:profile.id,name:JSON.parse(profile.columns).name}));
 if(!profiles.some(profile=>profile.id===profileId))throw new Error('Unknown source profile');
 const target=profiles.find(profile=>profile.id===targetProfileId);
 if(['set','create'].includes(operation)&&!target)throw new Error('Unknown target profile');
 const data=JSON.parse(row.data);if(!isObject(data)||data.profiles!==undefined&&!isObject(data.profiles))throw new Error('Unsupported module profile mapping');
 const config=data.profiles?.[`profile_${profileId}`],knownProfiles=new Set(profiles.map(profile=>`profile_${profile.id}`));
 const status=slotState(config,button,event,knownProfiles);
 const capability={set:'canEdit',create:'canCreate',clear:'canClear',enable:'canEnable',disable:'canDisable'}[operation];
 if(!status[capability])throw new Error(status.reason||'Unsupported Dot Key binding operation');
 if(operation==='create'){
  data.profiles??={};const current=data.profiles[`profile_${profileId}`]??={};current[button]??={};
  const editor=current[button][event]??={};
  for(const [key,value]of Object.entries(promptDefaults(button,event)))if(editor[key]===undefined)editor[key]=value;
  if(typeof editor.promptText!=='string'||typeof editor.promptEnabled!=='boolean'||typeof editor.promptDialogBg!=='string')throw new Error('Unsupported gesture prompt');
  editor.enabled=true;editor.actionList=[newProfileAction(profiles,targetProfileId)];current[button][event]=editor;
  current.deployConfig??=[];let key=current.deployConfig.find(key=>key.keyCode===BUTTONS[button]);
  if(!key){key={keyCode:BUTTONS[button]};current.deployConfig.push(key);}
  key[EVENTS[event]]={...key[EVENTS[event]],...deployedScene(editor)};
 }else if(operation==='set'){
 const editor=config[button][event],binding=dotBinding(config,button,event);
 const edit=editor.actionList.filter(a=>a?.deployData?.type==='CHANGE_PROFILE');
 if(edit?.length!==1)throw new Error('Unsupported Dot Key editor configuration');
 const targetId=`profile_${targetProfileId}`;
 if(binding)binding.deployed.value=targetId;
 const values=edit[0].deployData.values?.filter(v=>v.id==='1');if(values?.length!==1)throw new Error('Unsupported Dot Key editor configuration');values[0].value=targetId;
 edit[0].configDesc=`[Corebar] Switch Profile -> ${target.name}`;
 const component=edit[0].rawData?.components?.find(c=>c.id==='1');if(component){if(!Array.isArray(component.options))throw new Error('Unsupported Dot Key options');if(!component.options.some(o=>o.value===targetId))component.options.push({label:target.name,value:targetId});}
 }else{
  const editor=config[button][event];let key=config.deployConfig?.find(key=>key.keyCode===BUTTONS[button]);
  if(operation==='enable'){
   editor.enabled=true;config.deployConfig??=[];
   if(!key){key={keyCode:BUTTONS[button]};config.deployConfig.push(key);}
   key[EVENTS[event]]=deployedScene(editor);
  }else{
   if(operation==='disable')editor.enabled=false;
   else editor.actionList=[];
   removeDeployedEvent(config,key,event);
  }
 }
 db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),moduleId);
 db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
 }finally{db.close();}
}
