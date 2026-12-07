import {isDeepStrictEqual} from 'node:util';

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const events={click:'singleClick',doubleClick:'doubleClick',longPress:'longPress'};
const fields=new Set(['enabled','actionList','promptText','promptEnabled','promptDialogBg']);
const unsupported=()=>Error('Vivo bindings are ambiguous or unsupported; preserve them and edit in UltraWorkspace');

// Desktop saveConfig maps widget uniqueId editors to keyCode/widgetType entries.
// Only remove matching pairs; never infer ownership from a numeric key alone.
export function removeVivoButtonBindings(input,widgets){
 if(input===undefined)return {profiles:undefined,buttons:0,profileCount:0};
 if(!object(input))throw unsupported();
 const profiles=structuredClone(input);let buttons=0,profileCount=0;
 for(const [profileId,config]of Object.entries(profiles)){
  if(!object(config))throw unsupported();
  let changed=false;
  for(const widget of widgets){
   const editor=Object.hasOwn(config,widget.uniqueId)?config[widget.uniqueId]:undefined;
   const entries=config.deployConfig;
   if(entries!==undefined&&(!Array.isArray(entries)||entries.some(entry=>!object(entry))))throw unsupported();
   const matches=(entries??[]).filter(entry=>String(entry.keyCode)===String(widget.id));
   if(editor===undefined&&!matches.length)continue;
   if(!/^profile_[1-9][0-9]*$/.test(profileId)||!object(editor)||Object.keys(editor).some(key=>!Object.hasOwn(events,key)))throw unsupported();
   const expected={keyCode:widget.id,widgetType:1};
   for(const [event,target]of Object.entries(events)){
    if(!Object.hasOwn(editor,event))continue;
    const value=editor[event];
    if(!object(value)||Object.keys(value).some(key=>!fields.has(key))||value.enabled!==undefined&&typeof value.enabled!=='boolean'
     ||!Array.isArray(value.actionList)||value.actionList.length>20||value.actionList.some(action=>!object(action)||!object(action.deployData))
     ||typeof value.promptText!=='string'||typeof value.promptEnabled!=='boolean'||typeof value.promptDialogBg!=='string')throw unsupported();
    if(value.enabled!==false&&value.actionList.length)expected[target]={actions:value.actionList.map(action=>action.deployData),name:value.promptText,show:value.promptEnabled,icon:value.promptDialogBg};
   }
   const active=Object.keys(expected).length>2;
   if(active?matches.length!==1||!isDeepStrictEqual(matches[0],expected):matches.length!==0)throw unsupported();
   delete config[widget.uniqueId];
   if(matches.length)config.deployConfig=entries.filter(entry=>entry!==matches[0]);
   buttons++;changed=true;
  }
  if(changed)profileCount++;
 }
 return {profiles,buttons,profileCount};
}
