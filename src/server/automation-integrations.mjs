const text=value=>typeof value==='string'&&value.length>0&&value.length<=256&&value.isWellFormed()&&!/[\p{Cc}]/u.test(value);
function choices(response,max){
 if(response?.code!==200||!Array.isArray(response.data)||response.data.length>max)throw Error('Integration trigger metadata unavailable');
 const seen=new Set();return response.data.map(item=>{if(item?.last!==true||!text(item.value)||!text(item.label)||seen.has(item.value))throw Error('Invalid integration trigger choices');seen.add(item.value);return {value:item.value,label:item.label};});
}
// LIGHT groups subtypes without matching registered handlers. Keep it excluded.
const categories=[
 {category:'SWITCH',property:'switch',values:['off','on']},
 {category:'AUDIO_PLAYER',property:'playState',values:['false','true']},
];
export async function readIntegrationTriggers(session,{ids}={}){
 const devices=[],seen=new Set();
 for(const contract of categories){
  for(const device of choices(await session.request(30701,contract.category),200)){
   if(seen.has(device.value))throw Error('Ambiguous integration trigger device');
   seen.add(device.value);devices.push({...device,...contract});
  }
 }
 const selected=ids?devices.filter(device=>ids.includes(device.value)):devices;
 if(ids&&new Set(ids).size!==selected.length)throw Error('An integration trigger device is no longer available');
 const result=[];
 for(const device of selected){
  const properties=choices(await session.request(30702,{id:device.value}),50);
  if(!properties.some(p=>p.value===device.property))continue;
  const options=choices(await session.request(30703,{id:device.value,property:device.property}),50);
  if(options.length!==2||!device.values.every(value=>options.some(o=>o.value===value)))continue;
  result.push({id:device.value,name:device.label,category:device.category,property:device.property,options:device.values.map(value=>options.find(o=>o.value===value))});
 }
 if(ids&&result.length!==new Set(ids).size)throw Error('An integration trigger property is no longer available');
 return result;
}
export function integrationTriggerSupported(trigger,devices){
 const p=trigger?.params;return trigger?.type==='DEVICE_STATE'&&p&&p.from!==p.to&&devices.some(d=>d.id===p.id&&d.property===p.property&&categories.some(c=>c.category===d.category&&c.property===d.property&&c.values.includes(p.from)&&c.values.includes(p.to))&&d.options.some(o=>o.value===p.from)&&d.options.some(o=>o.value===p.to));
}
