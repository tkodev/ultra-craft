import {appendNativeProfileIcons} from './native-profile-presentation.mjs';
import {normalizePluginAction} from '../host-actions/plugin-actions.mjs';
import { DatabaseSync } from 'node:sqlite';
import { readBoundedZip, createBoundedZip, validateIconPng } from './native-assets.mjs';
import { randomUUID, createHash } from 'node:crypto';
import { summarizeNativeProject } from '@ultra-craft/corebar/native-project';
import { nativeProfileLayout } from '@ultra-craft/corebar/native-widget-catalog';
import { shortcutKeyCatalog, validShortcutKeys, shortcutLabel, isNativeShortcutWidget } from '@ultra-craft/corebar/native-shortcuts';

export const WEBSITE_PLUGIN_ID = 'jY9xS9aV4tK8fM9jT8zG0oA5wY7zC1lB';
const shortId = () => randomUUID().replaceAll('-', '').slice(0, 22);
const bounded = (v, limit) => typeof v === 'string' && v.length > 0 && v.length <= limit;
function webUrl(value, httpsOnly = true) {
  if (!bounded(value, 2048)) return false;
  try { const u = new URL(value); return (u.protocol === 'https:' || (!httpsOnly && u.protocol === 'http:')) && !u.username && !u.password; }
  catch { return false; }
}
export const ZOOM_PLUGIN_ID='zG0pN6aV1pF6yM5uX2qV0cH1cC0aK5gJ';
export const OBS_PLUGIN_ID='yN3uV9aO0eO7gT5yX0bP9tQ1jR5pQ3iJ';
const validPluginId=value=>typeof value==='string'&&/^[A-Za-z0-9._-]{1,200}$/.test(value);
export function parsePluginPack(input) {
  const bytes=Buffer.from(input),entries=readBoundedZip(bytes),json=entries.get('config.json');
  if(!json||json.length>65536) throw new Error('Missing or oversized plugin config');
  const config=JSON.parse(json.toString('utf8'));validatePluginConfig(config);
  return {config,bytes,entries};
}
export function parseWebsitePack(input) { const pack=parsePluginPack(input); if(pack.config.identifier!==WEBSITE_PLUGIN_ID||new Set(pack.config.button.map(b=>b.id)).size!==pack.config.button.length||pack.config.button.some(button=>actionReason(button))) throw new Error('Unsupported plugin button'); return pack; }
function iconBytes(button,entries) {
  if(webUrl(button.icon,false)) return null;
  if(!/^file:\/\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.png$/.test(button.icon)||button.icon.split('/').some(p=>p==='..')) throw new Error('Plugin button requires supported local assets');
  const bytes=entries?.get(button.icon.slice(7));
  if(!bytes) throw new Error('Plugin button requires missing local assets');
  return validateIconPng(bytes);
}
function validatePluginConfig(config) {
  if (!validPluginId(config?.identifier) || !bounded(config.name,200) || !Number.isSafeInteger(config.versionCode)
      || config.versionCode < 1 || !bounded(config.versionName, 100) || !bounded(config.author, 200)
      || !Array.isArray(config.button) || !config.button.length || config.button.length > 100) throw new Error('Unsupported plugin');
  for (const b of config.button) {
    if (!bounded(b.id, 100) || !bounded(b.name, 200) || !bounded(b.icon, 2048)
        || !bounded(b.type,100) || ![1, 2].includes(b.spanSize)) throw new Error('Unsupported plugin button');
  }
}
function actionReason(button) {
  if(button.type!=='PC_CONTROL')return 'This vendor button type is not supported';
  const param=button.param;
  if(param?.output===5)return Object.keys(param).some(key=>!['output','keys'].includes(key))||!validShortcutKeys(param.keys)?'This keyboard combination is not supported':'';
  if(param?.output===10){
    const payload=param.payload;
    return Object.keys(param).some(key=>!['output','payload'].includes(key))||!normalizePluginAction(payload)?'This host action or its parameters are not supported on this Mac':'';
  }
  return 'This output mode is not supported';
}
function buttonCapability(button,entries,buttons) {
  let reason=buttons.filter(item=>item.id===button.id).length!==1?'This button ID is duplicated in the vendor pack':actionReason(button);
  if(!reason)try{iconBytes(button,entries);}catch{reason='This button has missing or unsupported icon assets';}
  return {id:button.id,name:button.name,supported:!reason,reason,requiresUsb:button.param?.output===5,
    output:button.param?.output,keys:!reason&&button.param.output===5?[...button.param.keys]:[],hostAction:button.param?.output===10?button.param.payload?.action:undefined,url:!reason&&button.param.output===10&&button.param.payload.action==='openBrowser'?button.param.payload.params.url:''};
}
export function inspectPluginPack(bytes) {
  try {
    const {config,entries}=parsePluginPack(bytes),buttons=config.button.map(button=>buttonCapability(button,entries,config.button)),supportedButtons=buttons.filter(button=>button.supported).length;
    return {identifier:config.identifier,versionCode:config.versionCode,versionName:config.versionName,supported:supportedButtons>0,supportedButtons,totalButtons:buttons.length,reason:supportedButtons===buttons.length?'':supportedButtons?`${supportedButtons} of ${buttons.length} buttons are supported. Other buttons stay disabled.`:buttons[0]?.reason||'No supported buttons'};
  }catch{return {supported:false,supportedButtons:0,totalButtons:0,reason:'The plugin archive or configuration is not supported'};}
}
function open(path) {
  summarizeNativeProject(path); // Reuse native schema and trigger validation before writes.
  const db = new DatabaseSync(path); db.exec('PRAGMA trusted_schema=OFF'); return db;
}
export function registerNativePlugin(path, bytes) {
  const pack = parsePluginPack(bytes), {config} = pack, db = open(path);
  try {
    if (db.prepare("SELECT id FROM json_store WHERE type='plugin' AND k1=?").get(config.identifier)) throw new Error('Plugin already registered');
    db.exec('BEGIN IMMEDIATE');
    try {
      const columns = {name:config.name,author:config.author,desc:config.description ?? '',icon:config.icon ?? '',official:0,versionCode:config.versionCode,versionName:config.versionName};
      const inserted = db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('plugin',config.identifier,JSON.stringify(columns),JSON.stringify(config),2147483647);
      db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)').run(inserted.lastInsertRowid,'pack',pack.bytes);
      db.exec('COMMIT'); return {identifier:config.identifier,name:config.name,version:config.versionName};
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
}
export function listNativePlugins(path) {
  const db = open(path);
  try { return db.prepare("SELECT id,k1,columns,data FROM json_store WHERE type='plugin' ORDER BY id").all().map(row => {
    const config = JSON.parse(row.data), columns = JSON.parse(row.columns);
    let valid = false; try { validatePluginConfig(config); valid = config.identifier===row.k1; } catch { /* Preserve unsupported imported packs. */ }
    let entries; try { const pack=db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='pack'").get(row.id); if(pack) entries=parsePluginPack(pack.data).entries; } catch { valid=false; }
    const buttons=valid?config.button.map(button=>buttonCapability(button,entries,config.button)):[];
    return {identifier:row.k1,name:String(columns.name ?? ''),version:String(columns.versionName ?? ''),versionCode:Number.isSafeInteger(config.versionCode)?config.versionCode:null,supported:buttons.some(b=>b.supported),buttons};
  }); } finally { db.close(); }
}
export function addNativePluginButton(path, profileId, identifier, buttonId) {
  if (!Number.isSafeInteger(profileId) || !validPluginId(identifier) || !bounded(buttonId,100)) throw new Error('Invalid plugin placement');
  const db = open(path);
  try {
    if (!db.prepare("SELECT id FROM json_store WHERE type='profile' AND id=?").get(profileId)) throw new Error('Unknown profile');
    const layout=nativeProfileLayout(path).find(p=>p.profileId===profileId);
    if(!layout||layout.unknownSize||layout.usedSlots+1>layout.capacity) throw new Error('Profile has no verified free slot');
    const row = db.prepare("SELECT id,data FROM json_store WHERE type='plugin' AND k1=?").get(identifier);
    if (!row) throw new Error('Plugin is not registered');
    const config = JSON.parse(row.data); validatePluginConfig(config);
    const matches = config.button.filter(b => b.id === buttonId);
    if(matches.length>1)throw new Error('This button ID is duplicated in the vendor pack');
    const button=matches[0];
    if(!button) throw new Error('Unknown plugin button');
    const reason=actionReason(button);if(reason)throw new Error(reason);
    const stored=db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='pack'").get(row.id);
    const asset=iconBytes(button,stored?parsePluginPack(stored.data).entries:undefined);
    const widgets = db.prepare("SELECT data,sort_id FROM json_store WHERE type='profileCbWidget' AND k1=?").all(String(profileId));
    if (widgets.some(w => {const d=JSON.parse(w.data);return d.ultraCraft?.pluginButtonId===buttonId && d.pluginUuid===identifier;})) throw new Error('Plugin button already on profile');
    if (widgets.length >= 100) throw new Error('Profile widget limit reached');
    const order = widgets.length ? Math.max(...widgets.map(w=>w.sort_id))+1 : 0;
    if (!Number.isSafeInteger(order)) throw new Error('Invalid widget order');
    const uid=shortId(), scale=button.param.output===10?60:50, deployment={id:shortId(),type:'PC_CONTROL',name:button.name,icon:asset?`file://image/${uid}.png`:button.icon,iconScale:scale,param:button.param};
    const data={pluginUuid:identifier,name:button.name,icon:button.icon,iconScale:scale,typeId:button.param.output===5?'hotKey':button.param.payload.action,iconName:'',extCmd:'',deploymentData:deployment,ultraCraft:{created:true,pluginButtonId:buttonId,...(asset?{iconSha256:createHash('sha256').update(asset).digest('hex')}:{})}};
    db.exec('BEGIN IMMEDIATE');
    try {
    const result=db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('profileCbWidget',String(profileId),JSON.stringify({name:button.name,icon:'',uid,widgetType:'pcCtrl'}),JSON.stringify(data),order);
    if(asset) db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)').run(result.lastInsertRowid,'widget_icon',asset);
    db.exec('COMMIT');return {id:Number(result.lastInsertRowid),name:button.name};
    } catch(error){db.exec('ROLLBACK');throw error;}
  } finally { db.close(); }
}

export function addNativePluginGroup(path,{profileId,identifier,name}={}) {
  if(!Number.isSafeInteger(profileId)||!validPluginId(identifier))throw new Error('Choose a supported hotkey plugin group');
  if(name!==undefined&&(!bounded(name,100)||!name.trim()||/[\u0000-\u001f]/u.test(name)))throw new Error('Invalid group name');
  const db=open(path);
  try {
    if(!db.prepare("SELECT id FROM json_store WHERE type='profile' AND id=?").get(profileId))throw new Error('Unknown profile');
    const layout=nativeProfileLayout(path).find(p=>p.profileId===profileId);
    if(!layout||layout.unknownSize||!layout.canAdd)throw new Error('Profile has no verified free slot');
    const row=db.prepare("SELECT id,data FROM json_store WHERE type='plugin' AND k1=?").get(identifier);
    if(!row)throw new Error('Plugin is not registered');
    const config=JSON.parse(row.data);validatePluginConfig(config);
    if(config.button.length>50||new Set(config.button.map(b=>b.id)).size!==config.button.length||config.button.some(button=>actionReason(button)||button.param.output!==5))throw new Error('Groups require every button to use a supported USB shortcut');
    const stored=db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='pack'").get(row.id);
    if(!stored)throw new Error('Plugin archive is unavailable');
    const pack=parsePluginPack(stored.data),uid=shortId(),icons=[],files=[];
    const buttons=config.button.map((button,index)=>{
      const asset=iconBytes(button,pack.entries);
      if(!asset){icons.push(null);return {...structuredClone(button),iconScale:40};}
      const fileName=`group_icon_${index}`,assetPath=`image/${uid}-group-${index}.png`;
      icons.push({buttonId:button.id,fileName,path:assetPath,sha256:createHash('sha256').update(asset).digest('hex')});
      files.push({fileName,bytes:asset});
      return {...structuredClone(button),icon:`file://${assetPath}`,iconScale:40};
    });
    const label=name?.trim()||config.name,cover=files[0]?.bytes;
    const data={pluginUuid:identifier,name:label,icon:config.button[0].icon,iconScale:50,
      deploymentData:{id:shortId(),type:'HOT_KEY_GROUP',name:label,icon:cover?`file://image/${uid}.png`:buttons[0].icon,iconScale:50,param:{button:buttons}},
      ultraCraft:{created:true,pluginGroup:true,groupIcons:icons,...(cover?{iconSha256:createHash('sha256').update(cover).digest('hex')}:{})}};
    const rows=db.prepare("SELECT sort_id FROM json_store WHERE type='profileCbWidget' AND k1=?").all(String(profileId));
    const order=rows.length?Math.max(...rows.map(r=>r.sort_id))+1:0;
    if(!Number.isSafeInteger(order))throw new Error('Invalid widget order');
    db.exec('BEGIN IMMEDIATE');
    try {
      const inserted=db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('profileCbWidget',String(profileId),JSON.stringify({name:label,icon:'',uid,widgetType:'pcCtrlGroup'}),JSON.stringify(data),order);
      const statement=db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)');if(cover)statement.run(inserted.lastInsertRowid,'widget_icon',cover);
      for(const file of files)statement.run(inserted.lastInsertRowid,file.fileName,file.bytes);
      db.exec('COMMIT');return {id:Number(inserted.lastInsertRowid),name:label};
    }catch(error){db.exec('ROLLBACK');throw error;}
  }finally{db.close();}
}

export function listNativePluginGroups(path) {
  const plugins=listNativePlugins(path),db=open(path);
  try {
    const catalog=plugins.filter(p=>p.supported&&p.buttons.length<=50&&p.buttons.every(b=>b.supported&&b.requiresUsb)).map(p=>({identifier:p.identifier,name:p.name,buttonCount:p.buttons.length}));
    const widgets=db.prepare("SELECT id,data FROM json_store WHERE type='profileCbWidget' ORDER BY id").all().flatMap(row=>{
      const data=JSON.parse(row.data);if(data.deploymentData?.type!=='HOT_KEY_GROUP')return [];
      const editable=editableGroup(data);
      return [{id:row.id,editable,buttons:editable?data.deploymentData.param.button.map(b=>({id:b.id,name:b.name,keys:[...b.param.keys],label:shortcutLabel(b.param.keys)})):[]}];
    });return {catalog,widgets};
  }finally{db.close();}
}

export function setNativePluginScale(path, id, scale) {
  if (!Number.isSafeInteger(id) || !Number.isInteger(scale) || scale < 25 || scale > 100) throw new Error('Invalid plugin icon scale');
  const db = open(path);
  try {
    const row = db.prepare("SELECT columns,data FROM json_store WHERE id=? AND type='profileCbWidget'").get(id);
    if (!row) throw new Error('Unknown plugin widget');
    const data = JSON.parse(row.data);
    if (!(validPluginId(data.pluginUuid) && ['PC_CONTROL','HOT_KEY_GROUP'].includes(data.deploymentData?.type)) && !isNativeShortcutWidget(JSON.parse(row.columns),data)) throw new Error('Unsupported plugin widget');
    data.iconScale = scale; data.deploymentData.iconScale = scale;
    db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data), id);
  } finally { db.close(); }
}

function editableShortcut(data) {
  const param=data.deploymentData?.param;
  // Imported desktop editors may retain another action representation. Preserve
  // those until its synchronization contract is recovered.
  return validPluginId(data.pluginUuid)
    && data.ultraCraft?.created===true && data.typeId==='hotKey'
    && !['rawData','deployData','value','values'].some(key=>Object.hasOwn(data,key))
    && data.deploymentData?.type==='PC_CONTROL' && param?.output===5
    && Object.keys(param).every(key=>['output','keys'].includes(key))
    && validShortcutKeys(param.keys);
}

function editableGroup(data) {
  const buttons=data.deploymentData?.param?.button;
  return validPluginId(data.pluginUuid)&&data.ultraCraft?.created===true&&data.ultraCraft.pluginGroup===true
    && data.deploymentData?.type==='HOT_KEY_GROUP'&&data.deploymentData.param&&Object.keys(data.deploymentData.param).every(key=>key==='button')
    && Array.isArray(buttons)&&buttons.length>0&&buttons.length<=50&&new Set(buttons.map(b=>b.id)).size===buttons.length
    && buttons.every(b=>bounded(b.id,100)&&bounded(b.name,200)&&b.type==='PC_CONTROL'&&[1,2].includes(b.spanSize)
      && b.param?.output===5&&Object.keys(b.param).every(key=>['output','keys'].includes(key))&&validShortcutKeys(b.param.keys));
}

export function listNativePluginShortcuts(path) {
  const db=open(path);
  try {
    const widgets=db.prepare("SELECT id,columns,data FROM json_store WHERE type='profileCbWidget' ORDER BY id").all().flatMap(row=>{
      const data=JSON.parse(row.data);
      if(data.deploymentData?.type!=='PC_CONTROL'||data.deploymentData.param?.output!==5)return [];
      const editable=editableShortcut(data)||isNativeShortcutWidget(JSON.parse(row.columns),data),keys=editable?[...data.deploymentData.param.keys]:[];
      return [{id:row.id,editable,keys,label:shortcutLabel(keys),...(!editable?{reason:'This imported or unsupported shortcut is preserved. Add a new USB shortcut tile to customize its keys.'}:{})}];
    });
    return {catalog:shortcutKeyCatalog,widgets};
  } finally {db.close();}
}

export function setNativePluginShortcut(path,id,keys,buttonId) {
  if(!Number.isSafeInteger(id)||!validShortcutKeys(keys))throw new Error('Choose one to six distinct supported keys, including a non-modifier key');
  const db=open(path);
  try {
    const row=db.prepare("SELECT columns,data FROM json_store WHERE id=? AND type='profileCbWidget'").get(id);
    if(!row)throw new Error('Unknown plugin widget');
    const data=JSON.parse(row.data);
    if(buttonId!==undefined){
      if(!editableGroup(data)||!bounded(buttonId,100))throw new Error('This shortcut has an unsupported or imported action configuration');
      const button=data.deploymentData.param.button.find(b=>b.id===buttonId);
      if(!button)throw new Error('Unknown group button');
      button.param.keys=[...keys];
    }else{
      if(!editableShortcut(data)&&!isNativeShortcutWidget(JSON.parse(row.columns),data))throw new Error('This shortcut has an unsupported or imported action configuration');
      data.deploymentData.param.keys=[...keys];
    }
    db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id);
  } finally {db.close();}
}

// Rebuild only retained widget assets. Incremental upload never deletes device files.
export function buildNativeWidgetAssets(path) {
  const db=open(path),entries=new Map();
  try {
    const hasFiles=Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='file_store'").get());
    for(const row of db.prepare("SELECT id,columns,data FROM json_store WHERE type='profileCbWidget'").all()){
      const columns=JSON.parse(row.columns),data=JSON.parse(row.data),icon=data.deploymentData?.icon;
      if(data.deploymentData?.type==='HOT_KEY_GROUP'&&data.ultraCraft?.pluginGroup===true){
        if(!editableGroup(data))throw new Error('Group assets require a supported retained group');
        const manifest=data.ultraCraft.groupIcons,buttons=data.deploymentData.param.button;
        if(!Array.isArray(manifest)||manifest.length!==buttons.length||!/^[A-Za-z0-9_-]{1,100}$/.test(columns.uid))throw new Error('Invalid group icon manifest');
        for(const [index,button] of buttons.entries()){
          const asset=manifest[index],name=`image/${columns.uid}-group-${index}.png`;
          if(asset===null&&webUrl(button.icon,false))continue;
          if(asset?.buttonId!==button.id||asset.fileName!==`group_icon_${index}`||asset.path!==name||button.icon!==`file://${name}`)throw new Error('Group icon path does not match its button');
          const attachment=hasFiles?db.prepare('SELECT data FROM file_store WHERE owner_id=? AND file_name=?').get(row.id,asset.fileName):null;
          if(!attachment)throw new Error('Missing group icon attachment');
          const bytes=validateIconPng(attachment.data);
          if(createHash('sha256').update(bytes).digest('hex')!==asset.sha256)throw new Error('Group icon integrity mismatch');
          if(entries.has(name))throw new Error('Duplicate widget icon UID');entries.set(name,bytes);
        }
      }else if(data.deploymentData?.type==='HOT_KEY_GROUP'&&Array.isArray(data.deploymentData.param?.button)&&data.deploymentData.param.button.some(b=>typeof b?.icon==='string'&&b.icon.startsWith('file://'))){
        throw new Error('Imported group icon attachments require a recovered asset mapping');
      }
      const attachment=hasFiles?db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='widget_icon'").get(row.id):null;
      if(!attachment){if(data.ultraCraft?.iconSha256||typeof icon==='string'&&icon.startsWith('file://')) throw new Error('Missing widget icon attachment');continue;}
      if(typeof columns.uid!=='string'||!(/^[A-Za-z0-9_-]{1,100}$/).test(columns.uid)) throw new Error('Invalid widget icon UID');
      const name=`image/${columns.uid}.png`,bytes=validateIconPng(attachment.data);
      if(typeof icon==='string'&&icon.startsWith('file://')&&icon!==`file://${name}`) throw new Error('Widget icon path does not match its UID');
      if(data.ultraCraft?.iconSha256 && (icon!==`file://${name}`||createHash('sha256').update(bytes).digest('hex')!==data.ultraCraft.iconSha256)) throw new Error('Widget icon integrity mismatch');
      if(entries.has(name)) throw new Error('Duplicate widget icon UID');
      entries.set(name,bytes);
    }
    appendNativeProfileIcons(db,entries,hasFiles);
    return createBoundedZip(entries);
  } finally {db.close();}
}
