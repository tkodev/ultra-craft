import {isIP} from 'node:net';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
import {validAppPackage} from '@ultra-craft/corebar/app-package';
export {validAppPackage} from '@ultra-craft/corebar/app-package';
export function appConfigurationUrl(app,host){
 if(isIP(host)!==4||app?.config!==true||!Number.isInteger(app.port)||app.port<1||app.port>65535||typeof app.sessionToken!=='string'||!app.sessionToken||app.sessionToken.length>4096)throw Error('App configuration is unavailable');
 const url=new URL(`http://${host}:${app.port}/`);url.searchParams.set('sessionToken',app.sessionToken);return url.href;
}
export async function checkAppConfiguration(url,fetchImpl=fetch){
 try {
  const response=await fetchImpl(url,{redirect:'manual',signal:AbortSignal.timeout(4000)});
  await response.body?.cancel();
  if(response.status<200||response.status>=400)throw Error();
 } catch { throw Error('The app configuration service is not responding. CoreBAR advertises configuration access, but its HTTP service is unavailable.'); }
}
export async function openAppConfiguration({device,serialNo,packageName,returnUrl=false,openUrl=url=>exec('/usr/bin/open',[url],{timeout:10000}),fetchImpl=fetch}){
 if(!validAppPackage(packageName))throw Error('Invalid app package');
 const url=await device.withSession(async(session,{host})=>{
  const data=(await session.request(1000,null)).data;if(!Array.isArray(data))throw Error('App configuration unavailable');
  return appConfigurationUrl(data.find(a=>a.application===packageName),host);
 },{serialNo});
 await checkAppConfiguration(url,fetchImpl);
 if(returnUrl)return {url};
 try{await openUrl(url);}catch{throw Error('Cannot open app configuration in the default browser');}
 return {opened:true};
}
