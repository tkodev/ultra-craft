import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {nativeProfileLayout} from '@ultra-craft/corebar/native-widget-catalog';

// ProfileManager.getDeviceNode category mapping, LineOS 1.0.9.9.
const CATEGORIES={light:['LIGHT','LIGHT_TEMP','LIGHT_HS','LIGHT_HS_TEMP'],switch:['SWITCH'],scene:['SCENE'],ac:['AC'],curtain:['CURTAIN','CURTAIN_SWITCH'],fan:['FAN'],temp:['TEMPERATURE_SENSOR'],humid:['HUMIDITY_SENSOR']};
export const INTEGRATION_WIDGET_TYPES=Object.freeze(Object.values(CATEGORIES).flat());
const catalogs=new WeakSet();
function object(v){return v!==null&&typeof v==='object'&&!Array.isArray(v);}
function text(v,max){return typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/u.test(v);}
function entityId(v){return text(v,256)&&/^[a-zA-Z0-9_.:-]+$/u.test(v);}
function open(path,readOnly=true){summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly});db.exec('PRAGMA trusted_schema=OFF');return db;}
function parse(value){if(typeof value!=='string'||value.length>1048576)throw Error('Invalid integration widget');const data=JSON.parse(value);if(!object(data))throw Error('Invalid integration widget');return data;}

// This is deliberately not a recursive arbitrary-node walker. Only the eight
// shipped IoT categories and their direct, typed leaves are admitted.
export function normalizeIntegrationCatalog(branches,{origin}={}){
 let base;try{base=new URL(origin);}catch{throw Error('Invalid integration catalog origin');}
 if(!['http:','https:'].includes(base.protocol)||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('Invalid integration catalog origin');
 if(!Array.isArray(branches)||branches.length>8)throw Error('Invalid integration catalog');
 const entities=[],seen=new Set(),parents=new Set();let count=0;
 for(const branch of branches){
  if(!object(branch)||typeof branch.parent!=='string'||!branch.parent.startsWith('sys.widget.iot.'))throw Error('Invalid integration category');
  const category=branch.parent.slice('sys.widget.iot.'.length),types=CATEGORIES[category];
  if(!types||parents.has(category)||!Array.isArray(branch.data)||branch.data.length>2000||branch.code!==undefined&&branch.code!==200||branch.act!==undefined&&branch.act!==1002)throw Error('Invalid integration category');
  parents.add(category);count+=branch.data.length;if(count>4000)throw Error('Integration catalog is too large');
  for(const leaf of branch.data){
   if(!object(leaf)||leaf.last!==true||!types.includes(leaf.type))continue;
   if(!entityId(leaf.id)||!text(leaf.name,200)||!text(leaf.icon,2048)||seen.has(leaf.id))throw Error('Invalid integration entity');
   let icon;try{icon=new URL(leaf.icon);}catch{throw Error('Invalid integration entity icon');}
   if(icon.origin!==base.origin||icon.username||icon.password||icon.pathname!=='/widget/icon'||icon.hash||icon.searchParams.get('id')!==leaf.id||icon.searchParams.get('type')!==leaf.type||icon.searchParams.get('scheme')!=='20'||[...icon.searchParams.keys()].length!==3)throw Error('Invalid integration entity icon');
   seen.add(leaf.id);entities.push(Object.freeze({id:leaf.id,name:leaf.name,type:leaf.type,category,slots:1,readOnly:['TEMPERATURE_SENSOR','HUMIDITY_SENSOR'].includes(leaf.type),iconUrl:icon.href}));
  }
 }
 const result=Object.freeze({entities:Object.freeze(entities)});catalogs.add(result);return result;
}
function requireCatalog(catalog){if(!catalogs.has(catalog))throw Error('Refresh the integration catalog before choosing an entity');return catalog.entities;}
export function integrationEntityStatus(catalog,response){
 const entities=requireCatalog(catalog);
 if(response?.code!==200||response.act!==1300||!Array.isArray(response.data)||response.data.length>10000)throw Error('Integration status unavailable');
 const rows=new Map(),duplicates=new Set();
 for(const row of response.data){
  if(!object(row)||!entityId(row.id))continue;
  if(rows.has(row.id))duplicates.add(row.id);
  rows.set(row.id,row);
 }
 return new Map(entities.map(entity=>{
  const row=rows.get(entity.id),status={online:null,reading:null,unit:null};
  if(row&&!duplicates.has(entity.id)&&row.deviceType===entity.type&&typeof row.online==='boolean'){
   status.online=row.online;
   const key={TEMPERATURE_SENSOR:'temperature',HUMIDITY_SENSOR:'humidity'}[entity.type];
   const value=key?row.attr?.[key]?.value:undefined,unit=row.attr?.unit_of_measurement?.value;
   if(row.online&&typeof value==='number'&&Number.isFinite(value)){
    status.reading=value;status.unit=text(unit,20)?unit:null;
   }
  }
  return [entity.id,status];
 }));
}
function integrationRows(db){return db.prepare("SELECT id,k1,columns,data FROM json_store WHERE type='profileCbWidget' ORDER BY sort_id,id").all().flatMap(row=>{const columns=parse(row.columns),data=parse(row.data),dto=data.deploymentData;const integration=columns.widgetType==='homeAssistant'||INTEGRATION_WIDGET_TYPES.includes(dto?.type)&&(dto.type!=='SCENE'||dto.param?.type==='HA_SCENE');return integration?[{...row,columns,data}]:[];});}
export function listNativeIntegrationWidgets(path){const db=open(path);try{return integrationRows(db).map(row=>({id:row.id,profileId:Number(row.k1),entityId:entityId(row.data.id)?row.data.id:null,type:INTEGRATION_WIDGET_TYPES.includes(row.data.type)?row.data.type:null,name:text(row.columns.name,200)?row.columns.name:''}));}finally{db.close();}}
export function nativeIntegrationReferences(path){const widgets=listNativeIntegrationWidgets(path);return {widgets,unresolvedIntegrationProvider:widgets.length>0};}
export function assertNativeIntegrationEligibility(path,catalog){
 const entities=requireCatalog(catalog),db=open(path);try{for(const row of integrationRows(db)){
  const data=row.data,dto=data.deploymentData,entity=entities.find(item=>item.id===data.id&&item.type===data.type);
  if(!entity||!object(dto)||dto.id!==entity.id||dto.type!==entity.type||entity.type==='SCENE'&&dto.param?.type!=='HA_SCENE')throw Error('An integration widget is unavailable or its configuration is unsupported; refresh the catalog and review the profile');
 }}finally{db.close();}return true;
}
export function addNativeIntegrationWidget(path,{profileId,entityId:selection}={},catalog){
 const entity=requireCatalog(catalog).find(item=>item.id===selection);if(!entity)throw Error('Choose an available integration entity');
 if(!Number.isSafeInteger(profileId)||profileId<=0)throw Error('Invalid profile');
 const db=open(path,false);try{db.exec('BEGIN IMMEDIATE');try{
  if(!db.prepare("SELECT id FROM json_store WHERE type='profile' AND id=?").get(profileId))throw Error('Unknown profile');
  const layout=nativeProfileLayout(path).find(p=>p.profileId===profileId);if(!layout||!layout.canAdd||layout.unknownSize)throw Error('Profile has no verified free slot');
  const uid=randomUUID().replaceAll('-','').slice(0,16),columns={uid,name:entity.name,icon:'',widgetType:'homeAssistant'};
  const deploymentData={id:entity.id,type:entity.type};
  if(entity.type==='SCENE')deploymentData.param={type:'HA_SCENE'};
  const data={id:entity.id,type:entity.type,name:entity.name,iconUrl:entity.iconUrl,deploymentData};
  const orders=db.prepare("SELECT sort_id FROM json_store WHERE type='profileCbWidget' AND k1=?").all(String(profileId));const order=orders.length?Math.max(...orders.map(row=>row.sort_id))+1:0;if(!Number.isSafeInteger(order))throw Error('Invalid widget order');
  const result=db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('profileCbWidget',String(profileId),JSON.stringify(columns),JSON.stringify(data),order);
  db.exec('COMMIT');return {id:Number(result.lastInsertRowid),name:entity.name};
 }catch(error){db.exec('ROLLBACK');throw error;}}finally{db.close();}
}
