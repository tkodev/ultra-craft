import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {previewNativeGateway} from './native-gateway.mjs';
import {nativeProfileModuleMembership} from '../hardware/profile-module-scope.mjs';
import {vivoDeploymentPayload} from '../vivo/native-vivo-deployment.mjs';
import {nativeVivoLayerReview} from '../vivo/native-vivo-layers.mjs';
import {gatewayChangePlan,waitForGatewayInventory} from '../hardware/native-module-gateway-sync.mjs';

const vivoProduct=268435459;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const endpoints=gateway=>Object.values(gateway.data).flatMap(value=>value.endpoints);
const sameVivo=(endpoint,display)=>endpoint.serialNumber.toLowerCase()===display.serialNo.toLowerCase();
const customNetwork=config=>typeof config?.ssid==='string'&&config.ssid.length>0&&typeof config?.password==='string'&&config.password.length>0;

function readDisplayRef(ref,moduleId,fileFor){
  if(typeof ref?.snapshot!=='string'||typeof fileFor!=='function')throw Error('A saved Vivo display reference is unavailable.');
  return vivoDeploymentPayload(fileFor(ref.snapshot),moduleId,ref.profileId??undefined);
}

function setDisplayDescriptor(endpoint,display){
  const descriptor=endpoints(display.gateway).find(item=>item.uid===endpoint.uid).extraConfig;
  endpoint.extraConfig={...endpoint.extraConfig,...descriptor};
}

export function profileGateway(path,displayRefs={},fileFor){
  const gateway=previewNativeGateway(path).request;
  for(const endpoint of endpoints(gateway)){
    if(endpoint.productId!==vivoProduct||!Object.hasOwn(displayRefs,endpoint.uid))continue;
    const display=readDisplayRef(displayRefs[endpoint.uid],Number(endpoint.uid),fileFor);
    if(sameVivo(endpoint,display))setDisplayDescriptor(endpoint,display);
  }
  return gateway;
}

function recoverableVivoGateway(path,gateway){
  const displays=endpoints(gateway).filter(endpoint=>endpoint.productId===vivoProduct);
  if(!displays.length)return true;
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    db.exec('PRAGMA trusted_schema=OFF');
    const read=db.prepare("SELECT data FROM json_store WHERE type='module' AND id=?");
    return displays.every(({uid,extraConfig})=>{
      const row=read.get(Number(uid));
      if(!row)return false;
      const data=JSON.parse(row.data),network=data?.netConfig,savedNetwork=extraConfig?.netConfig;
      if(customNetwork(network)&&(!customNetwork(savedNetwork)||network.ssid!==savedNetwork.ssid||network.password!==savedNetwork.password))return false;
      const layers=data?.dataConfig?.layers;
      return data?.dataConfig==null||extraConfig?.dataConfig!=null||Array.isArray(layers)&&layers.every(layer=>Array.isArray(layer?.widgets)&&layer.widgets.length===0);
    });
  }finally{db.close();}
}

/** Plan device writes from sealed snapshots; inactive saves leave Vivo screens alone. */
export function planProfileDevices({candidate,previous,profileId,activate,displayRefs={},fileFor,previousSnapshot}){
  const beforeGateway=profileGateway(previous,displayRefs,fileFor);
  const previousById=new Map(endpoints(beforeGateway).map(endpoint=>[endpoint.uid,endpoint]));
  const retainedRefs=Object.fromEntries(Object.entries(displayRefs).filter(([uid])=>previousById.has(uid)));
  const gateway=profileGateway(candidate,retainedRefs,fileFor);
  const topology=gatewayChangePlan(beforeGateway,gateway);
  if(topology.unsupported)throw Error('These module connection changes are not supported. Check the device settings.');
  const membership=nativeProfileModuleMembership(candidate).find(profile=>profile.profileId===profileId);
  if(!membership)throw Error('Unknown profile to display');
  const included=new Set(membership.moduleIds.map(String));
  const displays=[];
  if(activate)for(const endpoint of endpoints(gateway).filter(item=>item.productId===vivoProduct&&included.has(item.uid))){
    const moduleId=Number(endpoint.uid);
    if(!previousById.has(endpoint.uid)){
      const layout=nativeVivoLayerReview(candidate,profileId).find(item=>item.moduleId===moduleId);
      if(layout?.supported&&layout.layers.length===1&&layout.layers[0].id===1&&layout.layers[0].widgets.length===0)continue;
      throw Error('Save the new Vivo connection before applying its display.');
    }
    const next=vivoDeploymentPayload(candidate,moduleId,profileId);
    let beforeRef=retainedRefs[endpoint.uid];
    let before=beforeRef&&readDisplayRef(beforeRef,moduleId,fileFor);
    if(!before||!sameVivo(endpoint,before)){
      beforeRef={snapshot:previousSnapshot,profileId:null};
      before=vivoDeploymentPayload(previous,moduleId);
    }
    if(next.archive.equals(before.archive))continue;
    displays.push({moduleId,beforeRef,next,before});
    setDisplayDescriptor(endpoint,next);
  }
  const gatewayChanged=!isDeepStrictEqual(beforeGateway,gateway);
  if(gatewayChanged&&!recoverableVivoGateway(previous,beforeGateway))throw Error('The applied project lacks recoverable Vivo gateway configuration');
  return {gateway,beforeGateway,gatewayChanged,displays,
    addedSerials:topology.added.map(module=>module.serialNumber.toLowerCase())};
}

export async function verifyProfileDisplayBaseline(plan,{device,serialNo,transport}){
  for(const display of plan.displays){
    const receipt=await device.withSession((_session,{host})=>transport.verify({host,serialNo:display.before.serialNo,archive:display.before.archive}),{serialNo});
    if(receipt?.cacheVerified!==true||receipt.sha256!==sha(display.before.archive))throw Error('The saved Vivo display does not match the device. Check its recovery settings before applying.');
  }
}

export async function sendProfileGateway(gateway,{device,serialNo,online=[],wait}){
  await device.withSession(async session=>{
    const response=await session.request(30300,gateway.data);
    if(response?.code!==200)throw Error('Module connections were not acknowledged.');
  },{serialNo});
  const matched=await device.withSession(session=>waitForGatewayInventory(session,gateway,online,wait),{serialNo});
  if(!matched)throw Error('Module connections could not be verified.');
}

export async function sendProfileDisplay(payload,{device,serialNo,transport}){
  const receipt=await device.withSession((_session,{host})=>transport.upload({host,serialNo:payload.serialNo,archive:payload.archive}),{serialNo});
  if(receipt?.accepted!==true||receipt.cacheVerified!==true||receipt.sha256!==sha(payload.archive))throw Error('The Vivo display upload could not be verified.');
}
