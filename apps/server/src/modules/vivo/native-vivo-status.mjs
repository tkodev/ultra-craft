const vivoProductId=268435459,proxyDeviceId=256;
const integer=(value,max=0xffffffff)=>Number.isSafeInteger(value)&&value>=0&&value<=max;
const properties=[
 ['firmwareName',1,value=>typeof value==='string'&&value.length>0&&value.length<=100&&!/[\u0000-\u001f\u007f]/u.test(value)],
 ['firmwareCode',2,value=>integer(value)],
 ['runtimeSeconds',3,value=>integer(value)],
 ['screenState',4,value=>integer(value,255)],
 ['wifiState',6,value=>integer(value,255)],
 ['selection',9,value=>integer(value)],
];

// The Vivo main proxy forwards these reads to the peripheral. Deliberately omit
// property 7 (network credentials), all writes, upgrade commands and raw output.
export async function readNativeVivoStatus(session,{productId,serialNo}={}){
 if(productId!==vivoProductId||typeof serialNo!=='string'||!/^[0-9a-f]{16}$/i.test(serialNo)||/^0{16}$/.test(serialNo))throw Error('Choose a Vivo Cube with a valid saved identity');
 const fields=Object.fromEntries(properties.map(([name])=>[name,{available:false}]));
 for(const [name,propertyId,valid]of properties){
  let reply;
  try{reply=await session.request(30200,{serialNo,deviceId:proxyDeviceId,propertyId,extra:null});}
  catch{break;} // A failed transport/read is not a reason to queue more timeouts.
  const data=reply?.data;
  if(reply?.code!==200||data?.serialNo!==serialNo||data?.deviceId!==proxyDeviceId||data?.propertyId!==propertyId||!valid(data?.result))continue;
  fields[name]={available:true,value:name==='selection'?{layerId:data.result>>>16,widgetId:data.result&0xffff}:data.result};
 }
 return {readOnly:true,available:Object.values(fields).some(field=>field.available),complete:Object.values(fields).every(field=>field.available),fields,
  limits:'Observed status only. Screen and Wi-Fi states are raw firmware values. This does not verify layer definitions, images, gateway configuration or update completion.'};
}
