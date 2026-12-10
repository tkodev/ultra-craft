import {normalizePluginAction,pluginActionKey} from '../host-actions/plugin-actions.mjs';
export const hostActionCatalog=[
 {action:'openBrowser',label:'Open website',fields:[{key:'url',label:'HTTPS URL',maxLength:2048}]},
 {action:'inputText',label:'Type text',fields:[{key:'text',label:'Text (up to 20 characters)',maxLength:20}]},
 {action:'openFile',label:'Open file or folder',fields:[{key:'path',label:'Absolute Mac path',maxLength:4096}]},
 {action:'startApp',label:'Open Mac app',fields:[{key:'path',label:'Absolute path to a .app',maxLength:4096},{key:'launchMode',label:'Launch mode',type:'select',options:[{value:2,label:'Single instance (activate or open)'},{value:0,label:'New instance'}]}]},
 {action:'execCmd',label:'Run command',fields:[{key:'cmd',label:'Shell command (zsh)',maxLength:4096}]},
];
export function sceneHostPayload(action){
 if(action?.type!=='PC_CONTROL'||action.id!=='1'||action.values?.length!==1||action.values[0]?.id!=='1')return null;
 const value=action.values[0].value;
 if(!value||value.output!==10||Object.keys(value).some(key=>!['output','payload'].includes(key)))return null;
 return normalizePluginAction(value.payload);
}
export function hostActionsFromRules(rules){return rules.filter(rule=>rule.enabled===true).flatMap(rule=>(rule.actions??[]).map(sceneHostPayload).filter(Boolean));}
export function hostActionsFromProfiles(profiles){
 const result=[];
 const scenes=list=>{for(const scene of list)for(const action of scene?.actions??[]){const payload=sceneHostPayload(action);if(payload)result.push(payload);}};
 for(const profile of profiles){
  for(const widget of profile.widget??[]){
   if(widget.type==='PC_CONTROL'&&widget.param?.output===10){const payload=normalizePluginAction(widget.param.payload);if(payload)result.push(payload);}
   else if(widget.type==='SCENE'&&widget.param?.type==='ACTION')scenes([widget.param]);
  }
  for(const module of profile.module??[]){
   if(module.productId===268435457&&Array.isArray(module.config))scenes(module.config.flatMap(key=>[key.singleClick,key.doubleClick,key.longPress]));
   if(module.productId===268435460&&Array.isArray(module.config))scenes(module.config);
   if(module.productId===268435458){const button=module.config?.button;scenes([button?.singleClick,button?.doubleClick,button?.longPress]);}
  }
 }
 return uniqueHostActions(result);
}
export function uniqueHostActions(actions){return [...new Map(actions.map(action=>[pluginActionKey(action),action])).values()];}
