import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {readFileSync} from 'node:fs';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {nativeProfileLayout} from '@ultra-craft/corebar/native-widget-catalog';
import {normalizePluginAction} from '../host-actions/plugin-actions.mjs';
import {validateIconPng} from './native-assets.mjs';

import {hostActionCatalog as catalog} from './native-host-actions.mjs';

const defaultIcon=validateIconPng(readFileSync(new URL('../../assets/host-action.png',import.meta.url)));
const legacyIcon='resId://scene_widget_icon';
const iconPath=uid=>`file://image/${uid}.png`;
function iconFiles(db,id){return db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='file_store'").get()?db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='widget_icon'").all(id):[];}
function saveDefaultIcon(db,id,columns,data){
 db.exec("CREATE TABLE IF NOT EXISTS file_store(owner_id INTEGER,file_name TEXT NOT NULL,data BLOB,created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),PRIMARY KEY(owner_id,file_name))");
 const files=iconFiles(db,id);if(files.length>1)throw Error('Ambiguous host widget icon attachment');
 if(files.length)db.prepare("UPDATE file_store SET data=? WHERE owner_id=? AND file_name='widget_icon'").run(defaultIcon,id);
 else db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)').run(id,'widget_icon',defaultIcon);
 columns.icon=data.icon=data.deploymentData.icon=iconPath(columns.uid);data.iconName='Ultra Craft host action';
}

function open(path,readOnly=true){summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly});db.exec('PRAGMA trusted_schema=OFF');return db;}
function name(value){if(typeof value!=='string'||!value.trim()||value.length>100||/[\p{Cc}]/u.test(value))throw Error('Enter a widget name of 1 to 100 characters');return value.trim();}
function scale(value){if(!Number.isInteger(value)||value<25||value>100)throw Error('Icon size must be 25 to 100 percent');return value;}
function action(value){const normalized=normalizePluginAction(value);if(!normalized)throw Error('Unsupported Mac action or parameters');return normalized;}
function check(row,db){
 const columns=JSON.parse(row.columns),data=JSON.parse(row.data),dto=data.deploymentData;
 if(columns.widgetType!=='pcCtrl'||data.pluginUuid||!dto||dto.type!=='PC_CONTROL'||dto.param?.output!==10||Object.keys(dto.param).some(key=>!['output','payload'].includes(key))||typeof columns.uid!=='string'||dto.id!==columns.uid||data.typeId!==dto.param.payload?.action||data.extCmd!==undefined&&data.extCmd!==''||data.name!==columns.name||dto.name!==columns.name||data.iconScale!==dto.iconScale||['rawData','deployData','value','values'].some(key=>Object.hasOwn(data,key)))throw Error('This imported host widget is preserved but not editable');
 const payload=action(dto.param.payload);if(!isDeepStrictEqual(payload,dto.param.payload))throw Error('Inconsistent host action');name(columns.name);
 const files=iconFiles(db,row.id);
 const repairIcon=data.ultraCraft?.created===true&&data.ultraCraft?.hostWidget===true&&!Object.hasOwn(data.ultraCraft,'iconSha256')&&data.iconName===''
  &&/^[A-Za-z0-9_-]{1,100}$/.test(columns.uid)&&data.icon===legacyIcon&&['',legacyIcon].includes(columns.icon)
  &&[legacyIcon,iconPath(columns.uid)].includes(dto.icon)&&files.length<=1&&(!files.length||files[0].data===null);
 if(files.length>1)throw Error('Ambiguous host widget icon attachment');
 if(files[0]?.data!==undefined&&files[0].data!==null)validateIconPng(files[0].data);
 if(typeof dto.icon==='string'&&dto.icon.startsWith('file://')&&!repairIcon
   &&(dto.icon!==iconPath(columns.uid)||!files[0]?.data))throw Error('Missing or inconsistent host widget icon attachment');
 if(data.iconScale!==0||!repairIcon)scale(data.iconScale);
 return {columns,data,dto,payload,repairIcon,iconScale:repairIcon&&data.iconScale===0?50:data.iconScale};
}
export function listNativeHostWidgets(path){
 const db=open(path);try{
  const widgets=db.prepare("SELECT id,k1,columns,data FROM json_store WHERE type='profileCbWidget' ORDER BY sort_id,id").all().flatMap(row=>{
   const data=JSON.parse(row.data);if(data.deploymentData?.type!=='PC_CONTROL'||data.deploymentData.param?.output!==10)return [];
   let checked,reason='';try{checked=check(row,db);}catch(error){reason=error.message;}
   // Imported payloads must match the complete known editor/deployment contract.
   return [{id:row.id,profileId:Number(row.k1),editable:!!checked,reason,...(checked?{name:checked.columns.name,iconScale:checked.iconScale,payload:checked.payload,iconRepairNeeded:checked.repairIcon}:{})}];
  });return {catalog:structuredClone(catalog),widgets};
 }finally{db.close();}
}
export function addNativeHostWidget(path,{profileId,name:label,payload,iconScale=50}={}){
 if(!Number.isSafeInteger(profileId)||profileId<=0)throw Error('Invalid profile');label=name(label);payload=action(payload);iconScale=scale(iconScale);
 const db=open(path,false);try{db.exec('BEGIN IMMEDIATE');try{
  if(!db.prepare("SELECT id FROM json_store WHERE type='profile' AND id=?").get(profileId))throw Error('Unknown profile');
  const layout=nativeProfileLayout(path).find(p=>p.profileId===profileId);if(!layout||layout.unknownSize||!layout.canAdd)throw Error('Profile has no verified free slot');
  const uid=randomUUID().replaceAll('-','').slice(0,16),icon=iconPath(uid);
  const columns={uid,name:label,icon,widgetType:'pcCtrl'},data={name:label,typeId:payload.action,icon,iconName:'Ultra Craft host action',extCmd:'',iconScale,ultraCraft:{created:true,hostWidget:true},deploymentData:{id:uid,type:'PC_CONTROL',name:label,icon,iconScale,param:{output:10,payload}}};
  const previous=db.prepare("SELECT sort_id FROM json_store WHERE type='profileCbWidget' AND k1=?").all(String(profileId)),order=previous.length?Math.max(...previous.map(r=>r.sort_id))+1:0;if(!Number.isSafeInteger(order))throw Error('Invalid widget order');
  const result=db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('profileCbWidget',String(profileId),JSON.stringify(columns),JSON.stringify(data),order);
  saveDefaultIcon(db,Number(result.lastInsertRowid),columns,data);
  db.exec('COMMIT');return {id:Number(result.lastInsertRowid),name:label};
 }catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}
}
export function configureNativeHostWidget(path,{id,name:label,payload,iconScale}={}){
 if(!Number.isSafeInteger(id)||id<=0)throw Error('Invalid widget');if(label!==undefined)label=name(label);if(payload!==undefined)payload=action(payload);if(iconScale!==undefined)iconScale=scale(iconScale);
 const db=open(path,false);try{db.exec('BEGIN IMMEDIATE');try{
  const row=db.prepare("SELECT id,columns,data FROM json_store WHERE type='profileCbWidget' AND id=?").get(id);if(!row)throw Error('Unknown widget');
  const checked=check(row,db),{columns,data,dto}=checked;
  if(checked.repairIcon){saveDefaultIcon(db,id,columns,data);if(data.iconScale===0)data.iconScale=dto.iconScale=checked.iconScale;}
  if(label!==undefined)columns.name=data.name=dto.name=label;
  if(payload!==undefined){data.typeId=payload.action;dto.param.payload=payload;}
  if(iconScale!==undefined)data.iconScale=dto.iconScale=iconScale;
  db.prepare('UPDATE json_store SET columns=?,data=? WHERE id=?').run(JSON.stringify(columns),JSON.stringify(data),id);
  db.exec('COMMIT');return {id,name:columns.name};
 }catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}
}
