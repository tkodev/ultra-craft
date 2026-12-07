import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

export function profilesAllowMacVolume(profiles) {
  return Array.isArray(profiles)&&profiles.some(profile=>profile.module?.some(module=>
    module.productId===268435458&&['clockwise','counterclockwise'].some(direction=>{
      const target=module.config?.[direction];return target?.id==='pc:volume'&&target.type==='PC_VOLUME';
    })));
}

export function normalizeVolumeRequest(message) {
  const data=message?.data;
  if(message?.act!==1000000||typeof message.id!=='string'||!message.id||message.id.length>200||message.code!==undefined
    ||!data||Object.keys(data).some(key=>!['type','payload'].includes(key)))return null;
  if(data.type==='GET_VOLUME'&&data.payload==null)return {action:'GET_VOLUME'};
  if(data.type==='SET_VOLUME'&&Number.isInteger(data.payload)&&data.payload>=0&&data.payload<=100)return {action:'SET_VOLUME',percent:data.payload};
  return null;
}

export function createMacVolume({run=promisify(execFile),platform=process.platform}={}) {
  return async request=>{
    if(platform!=='darwin'||!['GET_VOLUME','SET_VOLUME'].includes(request?.action))throw Error('Mac volume control unavailable');
    const options={timeout:3000,maxBuffer:1024};
    if(request.action==='SET_VOLUME'){
      if(!Number.isInteger(request.percent)||request.percent<0||request.percent>100)throw Error('Invalid volume');
      await run('/usr/bin/osascript',['-e',`set volume output volume ${request.percent}`],options);
      return request.percent;
    }
    const {stdout}=await run('/usr/bin/osascript',['-e','output volume of (get volume settings)'],options),raw=stdout.trim();
    if(!/^\d{1,3}$/.test(raw)||Number(raw)>100)throw Error('Mac volume reading unavailable');
    return Number(raw);
  };
}
