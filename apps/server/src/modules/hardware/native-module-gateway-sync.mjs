import {DatabaseSync} from 'node:sqlite';
import {writeFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {readClosedNativeFile} from '@ultra-craft/corebar/native-file';
import {previewNativeGateway} from '../workspace/native-gateway.mjs';
import {removeNativeModule} from './native-module-lifecycle.mjs';
import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';

const vivoProduct=268435459;
const removableProfileBindings=new Set([268435457,268435458,268435460]); // Dot, Knob, Sense
const endpoints=request=>Object.values(request.data).flatMap(gateway=>gateway.endpoints);
const endpointIdentity=({name,...fields})=>fields;
const serial=endpoint=>endpoint.serialNumber.toLowerCase();
const moduleRow="SELECT * FROM json_store WHERE id=? AND type='module'";
const vivoRows="SELECT id,columns,data FROM json_store WHERE type='module'";
const customNetwork=config=>typeof config?.ssid==='string'&&config.ssid.length>0&&typeof config.password==='string'&&config.password.length>0;

export function nativeVivoConnections(path){
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    const result=new Map();
    for(const row of db.prepare(vivoRows).all()){
      const columns=JSON.parse(row.columns);
      if(columns.productId!==vivoProduct)continue;
      const config=JSON.parse(row.data)?.netConfig??columns.extraConfig?.netConfig;
      const ssid=config?.ssid,password=config?.password;
      const validSSID=typeof ssid==='string'&&ssid.length>0&&Buffer.byteLength(ssid)<=32&&!/[\u0000-\u001f\u007f]/u.test(ssid);
      const custom=validSSID&&customNetwork(config);
      const automatic=config==null||(typeof config==='object'&&!Array.isArray(config)&&[ssid,password].every(value=>value===undefined||typeof value==='string')&&(!ssid||!password));
      result.set(row.id,{mode:custom?'custom':automatic?'automatic':'unknown',ssid:custom&&ssid!==password?ssid:null});
    }
    return result;
  }finally{db.close();}
}

export function vivoGatewayBaselineAvailable(path){
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    return db.prepare(vivoRows).all().every(row=>{
      const columns=JSON.parse(row.columns);
      if(columns.productId!==vivoProduct)return true;
      const data=JSON.parse(row.data),network=data?.netConfig,gateway=columns.extraConfig;
      if(customNetwork(network)&&(!customNetwork(gateway?.netConfig)||network.ssid!==gateway.netConfig.ssid||network.password!==gateway.netConfig.password))return false;
      const layers=data?.dataConfig?.layers;
      return data?.dataConfig==null||gateway?.dataConfig!=null||Array.isArray(layers)&&layers.every(layer=>Array.isArray(layer?.widgets)&&layer.widgets.length===0);
    });
  }finally{db.close();}
}

function freshModule(row){
  const columns=JSON.parse(row.columns),data=JSON.parse(row.data);
  if(columns.productId!==vivoProduct)return isDeepStrictEqual(data,{});
  const layer=data?.dataConfig?.layers?.[0];
  return isDeepStrictEqual(data,{netConfig:{ssid:'',password:''},dataConfig:{layers:[{
    id:1,uniqueId:layer?.uniqueId,name:'Home',default:true,widgets:[],
  }]}})&&typeof layer?.uniqueId==='string'&&layer.uniqueId.length>0;
}

export function gatewayChangePlan(before,after){
  const previous=endpoints(before),next=endpoints(after),previousById=new Map(previous.map(item=>[item.uid,item])),nextById=new Map(next.map(item=>[item.uid,item]));
  const added=next.filter(item=>!previousById.has(item.uid)),removed=previous.filter(item=>!nextById.has(item.uid));
  const changed=next.filter(item=>previousById.has(item.uid)&&!isDeepStrictEqual(endpointIdentity(previousById.get(item.uid)),endpointIdentity(item)));
  const removedSerials=new Set(removed.map(serial));
  const unsupported=changed.length>0||added.some(item=>item.interfaceType!=='can'||item.extraConfig!==null||item.serialNumber!==item.serialNumber.toUpperCase()||removedSerials.has(serial(item)))||
    removed.some(item=>item.interfaceType!=='can');
  return {added,removed,changed,unsupported,mayConfigureWifi:[...previous,...next].some(item=>item.productId===vivoProduct)};
}

export function profilesWithoutModuleBindings(request,serialNumbers){
  const removed=new Set(serialNumbers.map(value=>value.toLowerCase()));
  return {...request,data:request.data.map(profile=>({...profile,
    module:profile.module.filter(module=>!removed.has(module.serialNo.toLowerCase())),
  }))};
}

// Start with the applied project so the topology and its bindings change together.
export async function stageGatewayDeployment(working,applied,staging,authorizeRemoval){
  const previous=previewNativeGateway(applied).request,planned=previewNativeGateway(working).request;
  const {added,removed,unsupported}=gatewayChangePlan(previous,planned);
  if(unsupported||(!added.length&&!removed.length))throw Error('Only fresh wired additions and wired removals can be applied here');
  if(!vivoGatewayBaselineAvailable(applied))throw Error('The applied project lacks recoverable Vivo gateway configuration');
  await writeFile(staging,await readClosedNativeFile(applied),{mode:0o600,flag:'wx'});
  for(const item of removed){
    const moduleId=Number(item.uid);
    await authorizeRemoval({moduleId,serialNo:item.serialNumber});
    try{removeNativeModule(staging,{moduleId,confirm:true},{ignoreAutomationReferences:true});}
    catch(error){
      if(error.message==='Remove the widget references to this module first'){
        throw Error('Reset local changes or import a saved project that includes this module. Remove and apply its widget references, then remove the module.');
      }
      throw Error('Clear and apply the module dependencies before removing it from CoreBAR');
    }
  }
  const current=new DatabaseSync(working,{readOnly:true}),candidate=new DatabaseSync(staging);
  try{
    candidate.exec('PRAGMA trusted_schema=OFF');
    const hasFiles=current.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='file_store'").get();
    for(const item of added){
      const row=current.prepare(moduleRow).get(Number(item.uid));
      if(!row||!freshModule(row)||(hasFiles&&current.prepare('SELECT 1 FROM file_store WHERE owner_id=? LIMIT 1').get(row.id)))throw Error('Connect newly added modules before editing their configuration');
      if(candidate.prepare('SELECT 1 FROM json_store WHERE id=?').get(row.id))throw Error('The new module ID overlaps an applied record');
      const fields=Object.keys(row),columns=fields.map(field=>`"${field.replaceAll('"','""')}"`).join(',');
      candidate.prepare(`INSERT INTO json_store(${columns}) VALUES(${fields.map(()=>'?').join(',')})`).run(...fields.map(field=>row[field]));
    }
  }finally{candidate.close();current.close();}
  const previousProfiles=previewNativeProfiles(applied).request;
  const removedSerials=removed.map(serial);
  if(previousProfiles.data.some(profile=>profile.module.some(module=>
    removedSerials.includes(module.serialNo.toLowerCase())&&!removableProfileBindings.has(module.productId)))){
    throw Error('Clear and apply the bindings for this module type before changing the gateway');
  }
  if(!isDeepStrictEqual(profilesWithoutModuleBindings(previousProfiles,removedSerials),previewNativeProfiles(staging).request)){
    throw Error('Clear and apply the module dependencies before removing it from CoreBAR');
  }
  const target=previewNativeGateway(staging).request;
  return {previous,target,addedSerials:added.map(serial)};
}

// Empty selection returns all instantiated endpoints, including registered offline modules.
export async function readGatewayInventory(session){
  const response=await session.request(30730,[]);
  if(response?.code!==200||!Array.isArray(response.data)||response.data.length>5000)throw Error('CoreBAR module inventory unavailable');
  const inventory=new Map();
  for(const item of response.data){
    if(typeof item?.serialNo!=='string'||!/^[a-f\d]{16}$/i.test(item.serialNo)||typeof item.online!=='boolean')throw Error('CoreBAR module inventory unavailable');
    const key=item.serialNo.toLowerCase();
    if(inventory.has(key))throw Error('CoreBAR module inventory unavailable');
    inventory.set(key,item.online);
  }
  return inventory;
}

export function gatewayInventoryMatches(inventory,request,online=[]){
  const expected=endpoints(request).map(serial);
  return inventory.size===expected.length&&expected.every(item=>inventory.has(item))&&online.every(item=>inventory.get(item)===true);
}

export async function waitForGatewayInventory(session,request,online,wait){
  // Runtime inventory can be stale while the supervisor rebuilds its endpoints.
  await wait(1500);
  const can=endpoints(request).filter(item=>item.interfaceType==='can'&&online.includes(serial(item)));
  for(let attempt=0;attempt<4;attempt++){
    try{
      const inventory=await readGatewayInventory(session);
      if(gatewayInventoryMatches(inventory,request,online))return true;
      const offline=can.filter(item=>inventory.get(serial(item))===false);
      // A controller uptime read refreshes stale CAN online state after initialization.
      await Promise.allSettled(offline.map(item=>session.request(30200,{serialNo:item.serialNumber,deviceId:0,propertyId:8,extra:null})));
    }catch{/* Reinitialization may temporarily interrupt readback. */}
    if(attempt<3)await wait(2000);
  }
  return false;
}
