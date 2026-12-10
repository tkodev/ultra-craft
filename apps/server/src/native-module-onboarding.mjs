import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {allocateModuleAddress,parseModuleDiscovery,serializeGatewayModules} from './native-gateway.mjs';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';

const VIVO = 268435459;
const products = new Map([
  [268435457,{name:'Dot Key',kind:'dot-key'}],
  [268435458,{name:'Knob Key',kind:'knob-key'}],
  [VIVO,{name:'Vivo Cube',kind:'vivo-cube'}],
  [268435460,{name:'Sense Cube',kind:'sense-cube'}],
  [268435461,{name:'PC Boot Card',kind:'pc-boot-card'}],
]);

// Local authoring only. The caller must checkpoint and separately journal gateway deployment.
// Vivo registration can configure its Wi-Fi even without an explicit netConfig.
export function addNativeWiredModules(path, {discoveries} = {}) {
  if (!Array.isArray(discoveries) || discoveries.length < 1 || discoveries.length > 16) {
    throw new Error('Choose one to sixteen discovered modules');
  }
  const candidates = Array.from(discoveries, event => {
    const item = parseModuleDiscovery(event);
    if (item.interfaceType !== 'can' || !products.has(item.productId) || item.extraConfig !== null
        || item.netId < 1 || item.netId > 126) throw new Error('Unsupported wired module onboarding');
    // CoreBAR CAN join compares its uppercase wire serial with exact equality.
    return {...item,serialNumber:item.serialNumber.toUpperCase()};
  });
  summarizeNativeProject(path);
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
    try {
      const inventory = db.prepare("SELECT id,columns,sort_id FROM json_store WHERE type='module' ORDER BY sort_id,id");
      const before = inventory.all();
      const previousGateway = serializeGatewayModules(before);
      const occupied = previousGateway.data.canGateway.endpoints.map(endpoint => endpoint.netId);
      const added = [];
      const startOrder = before.length ? Math.max(...before.map(row => row.sort_id)) + 1 : 0;
      if (!Number.isSafeInteger(startOrder + candidates.length - 1) || startOrder < 0) throw new Error('Invalid module ordering');
      const insert = db.prepare("INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES('module',NULL,?,?,?)");
      for (const candidate of candidates) {
        const {productId,serialNumber,workMode,netId} = candidate;
        const {name,kind} = products.get(productId);
        const address = allocateModuleAddress('can', occupied, netId);
        occupied.push(address);
        const mayConfigureWifi = productId === VIVO;
        const columns = {name,sn:serialNumber,productId,gatewayType:'can',netId:address,workMode,extraConfig:null};
        const data = mayConfigureWifi
          ? {netConfig:{ssid:'',password:''},dataConfig:{layers:[{id:1,uniqueId:randomUUID(),name:'Home',default:true,widgets:[]}]}}
          : {};
        const id = Number(insert.run(JSON.stringify(columns), JSON.stringify(data), startOrder + added.length).lastInsertRowid);
        added.push({id,name,kind,address,mayConfigureWifi});
      }
      const nextGateway = serializeGatewayModules(inventory.all());
      db.exec('COMMIT');
      return {previousGateway,nextGateway,added,review:{
        operation:'add-wired-modules',status:'local-only',requiresGatewayDeployment:true,
        preservesExistingModules:true,hardwareVerified:false,modules:added,
        warning:added.some(module => module.mayConfigureWifi)
          ? 'Vivo registration may set the module Wi-Fi to CoreBAR hotspot credentials. Back up or explicitly accept that network setup before gateway deployment. Display resources are separate.'
          : 'Module records are saved locally. Gateway deployment and physical acceptance are still required.',
      }};
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}
