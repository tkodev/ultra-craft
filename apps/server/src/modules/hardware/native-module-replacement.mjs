import {DatabaseSync} from 'node:sqlite';
import {parseModuleDiscovery,serializeGatewayModules} from '../workspace/native-gateway.mjs';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';

const wiredProducts=new Set([268435457,268435458,268435460,268435461]);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

// Offline authoring only. Ordinary profile Apply is not a gateway deployment.
// Keep the returned private snapshots with the workspace recovery journal.
export function replaceNativeWiredModule(path,{moduleId,discovery}={}) {
  if(!Number.isSafeInteger(moduleId)||moduleId<=0)throw new Error('Choose a module to replace');
  const replacement=parseModuleDiscovery(discovery);
  if(replacement.interfaceType!=='can'||!wiredProducts.has(replacement.productId)||replacement.extraConfig!==null
      ||replacement.netId<1||replacement.netId>126)
    throw new Error('Replacement requires a supported wired module without extra configuration');
  summarizeNativeProject(path);const db=new DatabaseSync(path);
  try{
    db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
    try{
      const rows=db.prepare('SELECT id,type,k1,columns,data,sort_id FROM json_store ORDER BY sort_id,id').all();
      const selected=rows.find(row=>row.type==='module'&&row.id===moduleId);
      if(!selected)throw new Error('Unknown module');
      const original=JSON.parse(selected.columns);
      if(original.gatewayType!=='can'||original.productId!==replacement.productId||original.workMode!==replacement.workMode
          ||original.extraConfig!=null||typeof original.sn!=='string')throw new Error('Replacement product, mode or configuration does not match');
      const previousSerial=original.sn.toLowerCase(),nextSerial=replacement.serialNumber;
      if(previousSerial===nextSerial.toLowerCase())throw new Error('Choose a different physical module');
      const previousGateway=serializeGatewayModules(rows.filter(row=>row.type==='module'));
      const updates=[];
      for(const row of rows){
        const columns=JSON.parse(row.columns),data=JSON.parse(row.data);
        if(!object(columns)||!object(data))throw new Error('Unsupported native module reference record');
        let changed=false;
        function inspect(value,location,depth=0){
          if(depth>100)throw new Error('Module reference nesting is too deep');
          if(typeof value==='string'&&value.toLowerCase().includes(previousSerial)){
            const knownIdentity=row.id===moduleId&&location==='columns.sn';
            const knownProfile=row.type==='profile'&&/^data\.moduleConfigList\.\d+\.serialNo$/.test(location);
            if(value.toLowerCase()!==previousSerial||(!knownIdentity&&!knownProfile))throw new Error('An unsupported record refers to the old module serial');
            changed=true;return nextSerial;
          }
          if(Array.isArray(value))return value.map((item,index)=>inspect(item,`${location}.${index}`,depth+1));
          if(object(value))return Object.fromEntries(Object.entries(value).map(([key,child])=>[key,inspect(child,`${location}.${key}`,depth+1)]));
          return value;
        }
        const nextColumns=inspect(columns,'columns'),nextData=inspect(data,'data');
        if(row.id===moduleId){nextColumns.netId=replacement.netId;changed=true;}
        if(changed)updates.push({id:row.id,columns:JSON.stringify(nextColumns),data:JSON.stringify(nextData)});
      }
      const changes=new Map(updates.map(row=>[row.id,row]));
      const nextGateway=serializeGatewayModules(rows.filter(row=>row.type==='module').map(row=>({...row,...changes.get(row.id)})));
      for(const update of updates)db.prepare('UPDATE json_store SET columns=?,data=? WHERE id=?').run(update.columns,update.data,update.id);
      db.exec('COMMIT');
      return {moduleId,previousGateway,nextGateway,
        previousRecords:rows.filter(row=>changes.has(row.id)),nextRecords:updates,
        review:{operation:'replace-wired-module',moduleId,name:original.name,
        productId:original.productId,updatedRecords:updates.length,requiresGatewayDeployment:true,hardwareVerified:false}};
    }catch(error){db.exec('ROLLBACK');throw error;}
  }finally{db.close();}
}
