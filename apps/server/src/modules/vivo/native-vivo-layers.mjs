import {DatabaseSync} from 'node:sqlite';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {assertNativeVivoProfile,nativeVivoDisplay} from './native-vivo-profile.mjs';
const VIVO=268435459;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const label=value=>typeof value==='string'&&value.length>0&&value.length<=100&&!/[\u0000-\u001f]/u.test(value);
const uid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
const inRange=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
export const vivoLayerLimit=6,vivoWidgetsPerLayer=6;

// This is only the recovered layer projection and image conversion plan. It is
// not a complete module update. Offline archive preparation is separate from
// firmware acceptance, profile bindings, upload transport and recovery.
export function planVivoLayerAssets(dataConfig){
 if(!object(dataConfig)||!Array.isArray(dataConfig.layers)||dataConfig.layers.length<1||dataConfig.layers.length>vivoLayerLimit)throw Error('Unsupported Vivo Cube layer configuration');
 const layerIds=new Set(),uniqueIds=new Set(),resources=[];
 let defaultLayer;
 const layers=dataConfig.layers.map(layer=>{
  if(!object(layer)||!inRange(layer.id,1,6)||layerIds.has(layer.id)||!uid(layer.uniqueId)||uniqueIds.has(layer.uniqueId)||!label(layer.name)||typeof layer.default!=='boolean'||!Array.isArray(layer.widgets)||layer.widgets.length>vivoWidgetsPerLayer)throw Error('Unsupported or ambiguous Vivo Cube layer');
  layerIds.add(layer.id);uniqueIds.add(layer.uniqueId);
  if(layer.default){if(defaultLayer!==undefined)throw Error('Ambiguous Vivo Cube default layer');defaultLayer=layer.id;}
  const widgetIds=new Set();
  const items=layer.widgets.map(widget=>{
   if(!object(widget)||widget.type!==1||!inRange(widget.id,layer.id*100+1,layer.id*100+6)||widgetIds.has(widget.id)||!uid(widget.uniqueId)||uniqueIds.has(widget.uniqueId)||!label(widget.name))throw Error('Unsupported or ambiguous Vivo Cube widget');
   widgetIds.add(widget.id);uniqueIds.add(widget.uniqueId);
   const prefix=`widget/${widget.id}/`;
   if(widget.icon!==`${prefix}rawIcon`||widget.iconUnpressed!==`${prefix}unpressedIcon`||widget.iconPressed!==`${prefix}pressedIcon`||!inRange(widget.iconScalePercent,1,100))throw Error('Unsupported Vivo Cube image mapping');
   resources.push({widgetId:widget.id,unpressed:{attachment:widget.iconUnpressed,destination:`com_res${widget.id}/default.bin`},pressed:{attachment:widget.iconPressed,destination:`com_res${widget.id}/pressed.bin`}});
   return {type:widget.type,id:widget.id};
  });
  return {id:layer.id,items};
 });
 if(defaultLayer===undefined)throw Error('Vivo Cube has no explicit default layer');
 return {config:{layers,defaultLayer},resources,deployable:false};
}

export function nativeVivoLayerReview(path,profileId){
 summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly:true});
 try{assertNativeVivoProfile(db,profileId);return db.prepare("SELECT id,columns,data FROM json_store WHERE type='module' ORDER BY id").all().flatMap(row=>{
  const columns=JSON.parse(row.columns);if(columns.productId!==VIVO)return [];
  const data=JSON.parse(row.data);let layers=[],supported=false,reason;
  try{const {dataConfig}=nativeVivoDisplay(data,profileId);planVivoLayerAssets(dataConfig);layers=dataConfig.layers.map(layer=>({id:layer.id,name:layer.name,default:layer.default,widgets:layer.widgets.map(widget=>({id:widget.id,name:widget.name,type:widget.type,iconScalePercent:widget.iconScalePercent}))}));supported=true;}
  catch{reason='Imported Vivo Cube layers or image mappings are incomplete or unsupported; preserved unchanged.';}
  return [{moduleId:row.id,name:String(columns.name||'Vivo Cube'),supported,layers,editable:supported,localOnly:true,applyAvailable:false,hardwareVerified:false,reason:reason||'Layers and button images can be saved locally and exported. Applying requires a verified previous archive and a separate display check.'}];
 });}finally{db.close();}
}
