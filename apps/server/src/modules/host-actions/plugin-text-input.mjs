import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';import {validPluginText} from './plugin-actions.mjs';
const executable=fileURLToPath(new URL('../../../../../artifacts/runtime/ultra-craft-text-input',import.meta.url));
export const textPermissionMessage='Text entry requires macOS Accessibility access for Ultra Craft’s text-input helper or the app launching Ultra Craft. Grant access in System Settings, then enable text entry again.';
export function createNativeTextInput({spawnImpl=spawn,platform=process.platform,path=executable}={}){
 function run(text){
  if(platform!=='darwin')return Promise.reject(Error('Text entry is supported only on macOS'));
  if(text!==undefined&&!validPluginText(text))return Promise.reject(Error('Unsupported text-entry payload'));
  return new Promise((resolve,reject)=>{
   const child=spawnImpl(path,text===undefined?['--check']:[],{stdio:['pipe','ignore','ignore']});let settled=false;
   const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve();};
   const timer=setTimeout(()=>{child.kill();finish(Error('Text-entry helper timed out'));},5000);timer.unref?.();
   child.once('error',()=>finish(Error('Build the text-entry helper with node scripts/build-host-text.mjs before enabling text entry.')));
   child.once('close',code=>finish(code===0?null:Error(code===77?textPermissionMessage:'Text-entry helper could not post the configured text.')));
   child.stdin.on('error',()=>finish(Error('Text-entry helper could not receive its input.')));child.stdin.end(text??'','utf8');
  });
 }
 return {check:()=>run(),input:text=>run(text)};
}
