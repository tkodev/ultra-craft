// Strict host-action contracts recovered from vendor packs and desktop handlers.
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
export function validPluginText(text){return typeof text==='string'&&text.length>0&&text.length<=20&&text.isWellFormed()&&!/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text);}
const path=value=>typeof value==='string'&&value.startsWith('/')&&!value.startsWith('//')&&value.length<=4096&&value.isWellFormed()&&!/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
export function normalizePluginAction(payload){
 if(!exact(payload,['action','params']))return null;
 if(payload.action==='inputText'&&exact(payload.params,['text'])&&validPluginText(payload.params.text))return {action:'inputText',params:{text:payload.params.text}};
 if(payload.action==='openFile'&&exact(payload.params,['path'])&&path(payload.params.path))return {action:'openFile',params:{path:payload.params.path}};
 if(payload.action==='startApp'&&exact(payload.params,['path','launchMode'])&&path(payload.params.path)&&payload.params.path.endsWith('.app')&&[0,2].includes(payload.params.launchMode))return {action:'startApp',params:{path:payload.params.path,launchMode:payload.params.launchMode}};
 if(payload.action==='execCmd'&&exact(payload.params,['cmd'])&&typeof payload.params.cmd==='string'&&payload.params.cmd.trim()&&payload.params.cmd.length<=4096&&payload.params.cmd.isWellFormed()&&!/[\p{Cc}\p{Zl}\p{Zp}]/u.test(payload.params.cmd))return {action:'execCmd',params:{cmd:payload.params.cmd}};
 if(payload.action==='openBrowser'&&exact(payload.params,['url'])&&typeof payload.params.url==='string'&&payload.params.url.length<=2048){try{const url=new URL(payload.params.url);if(url.protocol==='https:'&&!url.username&&!url.password)return {action:'openBrowser',params:{url:payload.params.url}};}catch{}}
 return null;
}
export const pluginActionKey=payload=>{const action=normalizePluginAction(payload);return action?JSON.stringify(action):null;};
