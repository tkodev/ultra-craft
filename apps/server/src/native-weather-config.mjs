import {DatabaseSync} from 'node:sqlite';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';

const reason='Weather settings can be saved for export. Applying them is unavailable until the previous device key and units can be verified and restored.';
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function parse(value){try{const result=JSON.parse(value);if(!object(result))throw Error();return result;}catch{throw Error('Weather integration record is invalid');}}
function key(value){if(typeof value!=='string'||value.length>512||/\s|[\u0000-\u001f\u007f]/u.test(value))throw Error('Weather API key must be a token of at most 512 characters');return value;}
function read(db){
 const rows=db.prepare("SELECT id,columns,data FROM json_store WHERE type='integration'").all().filter(row=>parse(row.columns).integType==='accuWeather');
 if(rows.length>1)throw Error('Multiple Weather integrations require reconciliation');
 if(!rows.length)return {row:null,columns:{integType:'accuWeather'},data:{},apiKey:'',fahrenheit:false};
 const row=rows[0],columns=parse(row.columns),data=parse(row.data),deploy=data.deployData;
 if(!object(deploy)||deploy.packageName!=='com.ultrabar.weather'||!object(deploy.config)
  ||typeof data.isUnitFahrenheit!=='boolean'||typeof deploy.config.metric!=='boolean'
  ||deploy.config.metric===data.isUnitFahrenheit||typeof data.needToDeploy!=='boolean'
  ||key(data.apiKey)!==key(deploy.config.apiKey))throw Error('Weather integration fields disagree');
 return {row,columns,data,apiKey:data.apiKey,fahrenheit:data.isUnitFahrenheit};
}
export function reviewNativeWeatherConfig(path){
 summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly:true});
 try{db.exec('PRAGMA trusted_schema=OFF');const saved=read(db);return {available:true,configured:!!saved.apiKey,recordPresent:!!saved.row,isUnitFahrenheit:saved.fahrenheit,localOnly:true,deviceStatus:'not-verified',applyAvailable:false,reason};}
 catch{return {available:false,localOnly:true,deviceStatus:'not-verified',applyAvailable:false,reason:'Imported Weather fields are inconsistent or unsupported. They are preserved; reconcile them in the source project before editing.'};}
 finally{db.close();}
}
export function configureNativeWeather(path,input={}){
 if(input.confirmLocal!==true||typeof input.isUnitFahrenheit!=='boolean'||input.clearKey!==undefined&&typeof input.clearKey!=='boolean')throw Error('Confirm saving Weather settings locally');
 if(input.apiKey!==undefined&&!key(input.apiKey))throw Error('Use the explicit local-key removal option');
 if(input.clearKey&&input.apiKey!==undefined)throw Error('Choose either a replacement Weather key or clearing the local key');
 summarizeNativeProject(path);const db=new DatabaseSync(path);
 try{db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
  try{
   const saved=read(db),apiKey=input.clearKey?'':input.apiKey===undefined?saved.apiKey:key(input.apiKey);
   const data={...saved.data,apiKey,isUnitFahrenheit:input.isUnitFahrenheit,needToDeploy:!!apiKey,
    deployData:{...saved.data.deployData,packageName:'com.ultrabar.weather',config:{...saved.data.deployData?.config,apiKey,metric:!input.isUnitFahrenheit}}};
   if(saved.row)db.prepare("UPDATE json_store SET data=? WHERE id=? AND type='integration'").run(JSON.stringify(data),saved.row.id);
   else db.prepare('INSERT INTO json_store(id,type,k1,columns,data,sort_id) VALUES(?,?,?,?,?,?)').run(db.prepare('SELECT COALESCE(MAX(id),0)+1 AS id FROM json_store').get().id,'integration',null,JSON.stringify(saved.columns),JSON.stringify(data),0);
   db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
 }finally{db.close();}
 return reviewNativeWeatherConfig(path);
}
