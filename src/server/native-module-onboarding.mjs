import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {parseModuleDiscovery,serializeGatewayModules} from './native-gateway.mjs';
import {summarizeNativeProject} from './native-project.mjs';

const names=new Map([[268435458,'Knob Key'],[268435459,'Vivo Cube']]);
// Local authoring only. The caller must checkpoint and separately journal gateway deployment.
// Vivo registration can configure its Wi-Fi even without an explicit netConfig.
export function addNativeWiredModules(path,{discoveries}={}){
 if(!Array.isArray(discoveries)||discoveries.length<1||discoveries.length>16)throw Error('Choose one to sixteen discovered modules');
 const candidates=discoveries.map(event=>{
  const item=parseModuleDiscovery(event);
  if(item.interfaceType!=='can'||!names.has(item.productId)||item.extraConfig!==null||item.netId<1||item.netId>126)throw Error('Unsupported wired module onboarding');
  // CoreBAR CAN join compares its uppercase wire serial with exact equality.
  return {...item,serialNumber:item.serialNumber.toUpperCase()};
 });
 summarizeNativeProject(path);const db=new DatabaseSync(path);
 try{
  db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
  try{
   const before=db.prepare("SELECT id,columns,sort_id FROM json_store WHERE type='module' ORDER BY sort_id,id").all();
   const previousGateway=serializeGatewayModules(before),added=[];
   let sort=before.length?Math.max(...before.map(row=>row.sort_id))+1:0;
   if(!Number.isSafeInteger(sort)||sort<0)throw Error('Invalid module ordering');
   for(const candidate of candidates){
    const name=names.get(candidate.productId),columns={name,sn:candidate.serialNumber,productId:candidate.productId,gatewayType:'can',netId:candidate.netId,workMode:candidate.workMode,extraConfig:null};
    // Empty actions leave every existing profile unchanged. The empty Vivo layer is
    // an editable local starting point, never evidence of installed resources.
    const data=candidate.productId===268435459?{netConfig:{ssid:'',password:''},dataConfig:{layers:[{id:1,uniqueId:randomUUID(),name:'Home',default:true,widgets:[]}]}}:{};
    const id=Number(db.prepare("INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES('module',NULL,?,?,?)").run(JSON.stringify(columns),JSON.stringify(data),sort++).lastInsertRowid);
    added.push({id,name,kind:candidate.productId===268435459?'vivo-cube':'knob-key',address:candidate.netId,mayConfigureWifi:candidate.productId===268435459});
   }
   const after=db.prepare("SELECT id,columns,sort_id FROM json_store WHERE type='module' ORDER BY sort_id,id").all();
   // Verifies identities and addresses against ALL retained modules, including offline ones.
   const nextGateway=serializeGatewayModules(after);
   db.exec('COMMIT');
   return {previousGateway,nextGateway,added,review:{operation:'add-wired-modules',status:'local-only',requiresGatewayDeployment:true,preservesExistingModules:true,hardwareVerified:false,modules:added,
    warning:added.some(m=>m.mayConfigureWifi)?'Vivo registration may set the module Wi-Fi to CoreBAR hotspot credentials. Back up or explicitly accept that network setup before gateway deployment. Display resources are separate.':'Module records are saved locally. Gateway deployment and physical acceptance are still required.'}};
  }catch(error){db.exec('ROLLBACK');throw error;}
 }finally{db.close();}
}
