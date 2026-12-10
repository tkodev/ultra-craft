import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {planVivoLayerAssets} from './native-vivo-layers.mjs';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {prepareVivoButtonImages} from './native-vivo-button-image.mjs';
import {removeVivoButtonBindings} from './native-vivo-binding-cleanup.mjs';
import {assertNativeVivoProfile,nativeVivoDisplay,nativeVivoResourceRows,vivoProfileDisplays} from './native-vivo-profile.mjs';

function name(value){
 if(typeof value!=='string'||!value.trim()||value.length>100||/[\u0000-\u001f]/u.test(value))throw Error('Invalid Vivo name');
 return value.trim();
}

function protectReferences(db,moduleId,remaining,removed,layerId,profileId){
 const identities=new Set(removed.flatMap(value=>[value.uniqueId,...(value.type===1?[value.icon,value.iconUnpressed,value.iconPressed]:[])])),ids=new Set(removed.filter(value=>value.type===1).map(value=>String(value.id)));
 const hasReference=(value,depth=0)=>{
  if(depth>100)throw Error('Vivo reference nesting is too deep');
  if(typeof value==='string')return [...identities].some(id=>value.includes(id))||ids.has(value);
  if(typeof value==='number')return ids.has(String(value));
  return value&&typeof value==='object'&&Object.entries(value).some(([key,child])=>identities.has(key)||ids.has(key)||(layerId!==undefined&&key==='layerId'&&String(child)===String(layerId))||hasReference(child,depth+1));
 };
 const others=db.prepare('SELECT id,type,k1,columns,data FROM json_store WHERE id<>?').all(moduleId);
 if(hasReference(remaining)||others.some(row=>{
  if(profileId!=null&&(row.type==='profile'&&row.id!==profileId||row.type==='profileCbWidget'&&row.k1!==String(profileId)))return false;
  const columns=JSON.parse(row.columns);
  if(profileId!=null&&row.type==='auto'&&Number.isSafeInteger(columns.profileId)&&columns.profileId!==profileId)return false;
  return hasReference(columns)||hasReference(JSON.parse(row.data));
 }))throw Error('Layer buttons have bindings or unknown references; remove those in UltraWorkspace first');
}

// Used only on disposable preparation copies. Never invokes the module transport.
export function editNativeVivoLayers(path,moduleId,changes,profileId){
 if(!Number.isSafeInteger(moduleId)||moduleId<=0||!Array.isArray(changes)||changes.length>50)throw Error('Invalid Vivo layer changes');
 summarizeNativeProject(path);const db=new DatabaseSync(path);
 try{
  db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
  try{
   const row=db.prepare("SELECT columns,data FROM json_store WHERE type='module' AND id=?").get(moduleId);
   if(!row||JSON.parse(row.columns).productId!==268435459)throw Error('Unknown Vivo Cube module');
   assertNativeVivoProfile(db,profileId,moduleId);
   const original=JSON.parse(row.data),display=nativeVivoDisplay(original,profileId);
   const data=display.profileKey?{...original,dataConfig:structuredClone(display.dataConfig)}:original;
   const prefix=display.scopedPrefix??'';
   if(display.profileKey){
    delete data[vivoProfileDisplays];
    const profiles=original.profiles;
    if(profiles!==undefined&&(!profiles||typeof profiles!=='object'||Array.isArray(profiles)))throw Error('Unsupported Vivo profile bindings');
    data.profiles=profiles&&Object.hasOwn(profiles,display.profileKey)?{[display.profileKey]:profiles[display.profileKey]}:undefined;
    if(changes.length&&!display.overlay){
     if(nativeVivoResourceRows(db,moduleId,prefix).length)throw Error('Vivo profile image attachments are ambiguous');
     const resources=nativeVivoResourceRows(db,moduleId);
     if(resources.length){
      const insert=db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)');
      for(const file of resources)insert.run(moduleId,prefix+file.file_name,file.data);
     }
    }
   }
   planVivoLayerAssets(data.dataConfig);let buttonPreview;
   const bindingCleanup={buttons:0,profileCount:0};
   const clearBindings=widgets=>{
    const result=removeVivoButtonBindings(data.profiles,widgets);
    if(result.profiles!==undefined)data.profiles=result.profiles;
    bindingCleanup.buttons+=result.buttons;bindingCleanup.profileCount+=result.profileCount;
   };
   const removeImages=widgets=>{for(const widget of widgets)for(const path of [widget.icon,widget.iconUnpressed,widget.iconPressed])db.prepare('DELETE FROM file_store WHERE owner_id=? AND file_name=?').run(moduleId,prefix+path);};
   for(const change of changes){
    buttonPreview=undefined;
    if(!change||typeof change!=='object'||Array.isArray(change))throw Error('Invalid Vivo layer change');
    const layers=data.dataConfig.layers,layer=layers.find(layer=>layer.id===change.layerId);
    if(change.operation==='add'){
     const id=[1,2,3,4,5,6].find(id=>!layers.some(layer=>layer.id===id));
     if(!id)throw Error('Vivo Cube supports at most six layers');
     layers.push({id,uniqueId:randomUUID(),name:name(change.name),default:false,widgets:[]});
    }else if(change.operation==='save-button'){
     if(!layer)throw Error('Unknown Vivo layer');
     const existing=change.buttonId===undefined?null:layer.widgets.find(widget=>widget.id===change.buttonId);
     if(change.buttonId!==undefined&&!existing)throw Error('Unknown Vivo button');
     const id=existing?.id??[1,2,3,4,5,6].map(slot=>layer.id*100+slot).find(id=>!layer.widgets.some(widget=>widget.id===id));
     if(!id)throw Error('Vivo Cube supports at most six buttons per layer');
     const buttonPrefix=`widget/${id}/`,paths=['rawIcon','unpressedIcon','pressedIcon'].map(key=>buttonPrefix+key);
     const matches=paths.map(path=>db.prepare('SELECT data FROM file_store WHERE owner_id=? AND file_name=?').all(moduleId,prefix+path));
     if(matches.some(rows=>rows.length>1)||(!existing&&matches.some(rows=>rows.length)))throw Error('Vivo image attachments are ambiguous or the button slot has retained assets');
     let raw;
     if(change.iconPng!==undefined){
      if(typeof change.iconPng!=='string'||change.iconPng.length>699052||!change.iconPng.length||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(change.iconPng))throw Error('Invalid Vivo PNG image');
      raw=Buffer.from(change.iconPng,'base64');
     }else{if(!existing||matches[0].length!==1)throw Error('Choose a PNG image for this button');raw=matches[0][0].data;}
     const images=prepareVivoButtonImages(raw,change.iconScalePercent),widget={...existing,id,uniqueId:existing?.uniqueId??randomUUID(),name:name(change.name),type:1,
      icon:paths[0],iconUnpressed:paths[1],iconPressed:paths[2],iconScalePercent:change.iconScalePercent};
     if(!existing)protectReferences(db,moduleId,data,[widget],undefined,profileId);
     buttonPreview={name:widget.name,normal:images.unpressed.toString('base64'),pressed:images.pressed.toString('base64')};
     for(const [index,bytes]of [images.raw,images.unpressed,images.pressed].entries()){
      if(matches[index].length)db.prepare('UPDATE file_store SET data=? WHERE owner_id=? AND file_name=?').run(bytes,moduleId,prefix+paths[index]);
      else db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)').run(moduleId,prefix+paths[index],bytes);
     }
     if(existing)layer.widgets[layer.widgets.indexOf(existing)]=widget;else layer.widgets.push(widget);
    }else if(change.operation==='remove-button'){
     const widget=layer?.widgets.find(widget=>widget.id===change.buttonId);if(!widget)throw Error('Unknown Vivo button');
     clearBindings([widget]);
     const remaining=structuredClone(data);remaining.dataConfig.layers.find(value=>value.id===layer.id).widgets=layer.widgets.filter(value=>value!==widget);
     protectReferences(db,moduleId,remaining,[widget],undefined,profileId);layer.widgets=layer.widgets.filter(value=>value!==widget);
     removeImages([widget]);
    }else if(change.operation==='default'){
     if(!layer)throw Error('Unknown Vivo layer');for(const value of layers)value.default=value===layer;
    }else if(change.operation==='reorder-buttons'){
     if(!layer)throw Error('Unknown Vivo layer');
     const ids=change.ids,widgets=layer.widgets;
     if(!Array.isArray(ids)||ids.length!==widgets.length||new Set(ids).size!==ids.length||ids.some(id=>!widgets.some(widget=>widget.id===id)))throw Error('Button order must preserve every Vivo button');
     layer.widgets=ids.map(id=>widgets.find(widget=>widget.id===id));
    }else if(change.operation==='reorder'){
     const ids=change.ids;if(!Array.isArray(ids)||ids.length!==layers.length||new Set(ids).size!==ids.length||ids.some(id=>!layers.some(layer=>layer.id===id)))throw Error('Layer order must preserve every layer');
     data.dataConfig.layers=ids.map(id=>layers.find(layer=>layer.id===id));
    }else if(change.operation==='remove'){
     if(!layer||layers.length===1)throw Error('Keep at least one Vivo layer');
     if(layer.default)throw Error('Choose another default before removing this layer');
     clearBindings(layer.widgets);
     const remaining={...data,dataConfig:{...data.dataConfig,layers:layers.filter(value=>value!==layer)}};
     protectReferences(db,moduleId,remaining,[layer,...layer.widgets],layer.id,profileId);
     data.dataConfig.layers=layers.filter(value=>value!==layer);
     removeImages(layer.widgets);
    }else throw Error('Unsupported Vivo layer change');
    planVivoLayerAssets(data.dataConfig);
   }
   if(changes.length){
    if(display.profileKey){
     original[vivoProfileDisplays]??={};
     original[vivoProfileDisplays][display.profileKey]={...display.overlay,dataConfig:data.dataConfig};
     if(original.profiles&&data.profiles)original.profiles[display.profileKey]=data.profiles[display.profileKey];
    }
    db.prepare("UPDATE json_store SET data=? WHERE id=? AND type='module'").run(JSON.stringify(original),moduleId);
   }
   db.exec('COMMIT');
   return {layers:data.dataConfig.layers.map(({id,name,default:preferred,widgets})=>({id,name,default:preferred,widgets:widgets.map(({id,name,iconScalePercent})=>({id,name,iconScalePercent}))})),buttonPreview,bindingCleanup,hardwareVerified:false};
  }catch(error){db.exec('ROLLBACK');throw error;}
 }finally{db.close();}
}
