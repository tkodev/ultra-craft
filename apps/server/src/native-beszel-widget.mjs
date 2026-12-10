import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {nativeProfileLayout} from '@ultra-craft/corebar/native-widget-catalog';
import {validateIconPng} from './native-assets.mjs';
import {renderBeszelTile} from '@ultra-craft/metrics/beszel-tile';

const iconPath=uid=>`file://image/${uid}.png`;
function selection({systemId,sensor,name}={}){
 if(typeof systemId!=='string'||!/^[A-Za-z0-9]{1,64}$/.test(systemId))throw Error('Choose a valid Beszel system');
 if(typeof sensor!=='string'||!sensor.trim()||sensor.length>200||/[\p{Cc}]/u.test(sensor))throw Error('Choose a temperature sensor');
 if(typeof name!=='string'||!name.trim()||name.length>100||/[\p{Cc}]/u.test(name))throw Error('Enter a widget name of 1 to 100 characters');
 return {systemId,sensor,name:name.trim()};
}
function open(path,readOnly=true){summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly});db.exec('PRAGMA trusted_schema=OFF');return db;}
function checked(row,db){
 const columns=JSON.parse(row.columns),data=JSON.parse(row.data),meta=selection(data.ultraCraft?.beszel),uid=columns.uid;
 if(typeof uid!=='string'||!/^[a-f0-9]{16}$/.test(uid)||columns.widgetType!=='beszelTelemetry'||columns.name!==meta.name||columns.icon!==iconPath(uid)
  ||!isDeepStrictEqual(Object.keys(columns).sort(),['icon','name','uid','widgetType'])
  ||!isDeepStrictEqual(Object.keys(data).sort(),['deploymentData','ultraCraft'])
  ||!isDeepStrictEqual(data.ultraCraft,{created:true,beszel:meta})
  ||!isDeepStrictEqual(data.deploymentData,{id:uid,type:'PC_CONTROL',name:'',icon:iconPath(uid),iconScale:92,param:{output:0}}))throw Error('Imported Beszel widget is preserved but unsupported');
 const files=db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='widget_icon'").all(row.id);
 if(files.length!==1)throw Error('Missing or ambiguous Beszel widget image');validateIconPng(files[0].data);
 if(!Number.isSafeInteger(Number(row.k1))||Number(row.k1)<1)throw Error('Invalid Beszel widget profile');
 return {id:row.id,profileId:Number(row.k1),editable:true,uid,icon:iconPath(uid),...meta};
}
export function listNativeBeszelWidgets(path){
 const db=open(path);try{return db.prepare("SELECT id,k1,columns,data FROM json_store WHERE type='profileCbWidget' ORDER BY sort_id,id").all().flatMap(row=>{
  const columns=JSON.parse(row.columns),data=JSON.parse(row.data);if(columns.widgetType!=='beszelTelemetry'&&!data.ultraCraft?.beszel)return [];
  try{return [checked(row,db)];}catch{return [{id:row.id,profileId:Number(row.k1),editable:false,reason:'Imported Beszel widget is preserved but unsupported'}];}
 });}finally{db.close();}
}
export function addNativeBeszelWidget(path,{profileId,...input}={}){
 if(!Number.isSafeInteger(profileId)||profileId<1)throw Error('Choose a valid profile');
 const meta=selection(input),png=validateIconPng(renderBeszelTile(meta)),db=open(path,false);
 try{db.exec('BEGIN IMMEDIATE');try{
  if(!db.prepare("SELECT 1 FROM json_store WHERE id=? AND type='profile'").get(profileId))throw Error('Unknown profile');
  const layout=nativeProfileLayout(path).find(profile=>profile.profileId===profileId);if(!layout||layout.unknownSize||!layout.canAdd)throw Error('Profile has no verified free slot');
  const uid=randomUUID().replaceAll('-','').slice(0,16),columns={uid,name:meta.name,icon:iconPath(uid),widgetType:'beszelTelemetry'},data={ultraCraft:{created:true,beszel:meta},deploymentData:{id:uid,type:'PC_CONTROL',name:'',icon:iconPath(uid),iconScale:92,param:{output:0}}};
  const orders=db.prepare("SELECT sort_id FROM json_store WHERE type='profileCbWidget' AND k1=?").all(String(profileId)),sort=orders.length?Math.max(...orders.map(row=>row.sort_id))+1:0;if(!Number.isSafeInteger(sort))throw Error('Invalid widget ordering');
  const id=Number(db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('profileCbWidget',String(profileId),JSON.stringify(columns),JSON.stringify(data),sort).lastInsertRowid);
  db.exec("CREATE TABLE IF NOT EXISTS file_store(owner_id INTEGER,file_name TEXT NOT NULL,data BLOB,created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),PRIMARY KEY(owner_id,file_name))");
  db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)').run(id,'widget_icon',png);
  db.exec('COMMIT');return {id,profileId,editable:true,uid,icon:iconPath(uid),...meta};
 }catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}
}
