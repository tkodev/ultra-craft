import {DatabaseSync} from 'node:sqlite';
import {parsePluginPack} from './native-plugin.mjs';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
function transaction(path,task){summarizeNativeProject(path);const db=new DatabaseSync(path);try{db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');try{const result=task(db);db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}}
export function updateNativePlugin(path,bytes){
 const {config}=parsePluginPack(bytes);
 return transaction(path,db=>{
  const rows=db.prepare("SELECT id,columns,data FROM json_store WHERE type='plugin' AND k1=?").all(config.identifier);if(rows.length!==1)throw Error('Choose one registered plugin to update');
  const row=rows[0],old=JSON.parse(row.columns),previous=JSON.parse(row.data);
  if(!Number.isSafeInteger(previous.versionCode)||config.versionCode<=previous.versionCode)throw Error('Choose a newer plugin version');
  const columns={...old,name:config.name,author:config.author,desc:config.description??'',icon:config.icon??'',versionCode:config.versionCode,versionName:config.versionName};
  db.prepare('UPDATE json_store SET columns=?,data=? WHERE id=?').run(JSON.stringify(columns),JSON.stringify(config),row.id);
  db.prepare("DELETE FROM file_store WHERE owner_id=? AND file_name='pack'").run(row.id);
  db.prepare('INSERT INTO file_store(owner_id,file_name,data) VALUES(?,?,?)').run(row.id,'pack',bytes);
  return {identifier:config.identifier,version:config.versionName};
 });
}
export function removeNativePlugin(path,identifier){
 if(typeof identifier!=='string'||!/^[A-Za-z0-9._-]{1,200}$/.test(identifier))throw Error('Invalid plugin identifier');
 return transaction(path,db=>{
  const rows=db.prepare('SELECT id,type,k1,columns,data FROM json_store').all(),matches=rows.filter(r=>r.type==='plugin'&&r.k1===identifier);if(matches.length!==1)throw Error('Choose one registered plugin to remove');
  const id=matches[0].id;if(rows.some(r=>r.id!==id&&[r.k1,r.columns,r.data].some(v=>typeof v==='string'&&v.includes(identifier))))throw Error('Remove this plugin’s local placements and references first');
  db.prepare("DELETE FROM file_store WHERE owner_id=? AND file_name='pack'").run(id);db.prepare("DELETE FROM json_store WHERE type='plugin' AND id=?").run(id);return {removed:true};
 });
}
