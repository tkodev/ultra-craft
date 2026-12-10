const branches={light:['LIGHT_HS_TEMP','LIGHT_HS','LIGHT_TEMP'],air:['AC'],fan:['FAN'],curtain:['CURTAIN'],audio_player:['AUDIO_PLAYER']};
export const integrationKnobTypes=Object.freeze(Object.values(branches).flat());
export const validKnobTargetId=id=>typeof id==='string'&&id.length>0&&id.length<=256&&/^[A-Za-z0-9_.:-]+$/u.test(id);
export async function readKnobTargets(session){
 const seen=new Set(),targets=[];
 for(const [branch,types]of Object.entries(branches)){
  const r=await session.request(1617,branch);
  if(r?.code!==200||!Array.isArray(r.data)||r.data.length>1000)throw Error('Knob target metadata unavailable');
  for(const item of r.data){
   if(item?.last!==true||!types.includes(item.type)||!validKnobTargetId(item.id)||/^(local|pc):/.test(item.id)||typeof item.name!=='string'||!item.name||item.name.length>200||/[\p{Cc}]/u.test(item.name)||seen.has(item.id))throw Error('Invalid Knob target metadata');
   seen.add(item.id);targets.push({id:item.id,type:item.type,name:item.name});
  }
 }
 return targets;
}
export function profileKnobIntegrationTargets(profiles){
 return profiles.flatMap(p=>p.module.filter(m=>m.productId===268435458).flatMap(m=>['clockwise','counterclockwise'].flatMap(key=>{
  const target=m.config?.[key];return target&&integrationKnobTypes.includes(target.type)?[{id:target.id,type:target.type}]:[];
 })));
}
