import {DatabaseSync} from 'node:sqlite';
import {allocateModuleAddress,parseModuleDiscovery,serializeGatewayModules} from '../workspace/native-gateway.mjs';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {nativeProfileExcludedModuleIds,profileModuleExclusionField} from './native-module-lifecycle.mjs';
import {emptyNativeVivoDisplay,isEmptyNativeVivoDisplay,nativeVivoProfiles,vivoProfileDisplays} from '../vivo/native-vivo-profile.mjs';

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
export function addNativeWiredModules(path, {discoveries,profileId} = {}) {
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
  if (new Set(candidates.map(item => item.serialNumber)).size !== candidates.length) throw new Error('Choose distinct discovered modules');
  summarizeNativeProject(path);
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
    try {
      const profiles = profileId === undefined ? [] : db.prepare("SELECT id,data FROM json_store WHERE type='profile'").all().map(profile => {
        const data = JSON.parse(profile.data);
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Unsupported profile module membership');
        return {id:profile.id,data,excluded:nativeProfileExcludedModuleIds(data)};
      });
      const selected = profiles.find(profile => profile.id === profileId);
      if (profileId !== undefined && !selected) throw new Error('Unknown profile');
      const inventory = db.prepare("SELECT id,columns,data,sort_id FROM json_store WHERE type='module' ORDER BY sort_id,id");
      const before = inventory.all();
      const previousGateway = serializeGatewayModules(before);
      const known = new Map(before.map(row => {
        const columns = JSON.parse(row.columns);
        return [columns.sn.toUpperCase(),{...row,columns}];
      }));
      const occupied = previousGateway.data.canGateway.endpoints.map(endpoint => endpoint.netId);
      const added = [];
      const newIds = [];
      const startOrder = before.length ? Math.max(...before.map(row => row.sort_id)) + 1 : 0;
      if (!Number.isSafeInteger(startOrder + candidates.length - 1) || startOrder < 0) throw new Error('Invalid module ordering');
      const insert = db.prepare("INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES('module',NULL,?,?,?)");
      for (const candidate of candidates) {
        const {productId,serialNumber,workMode,netId} = candidate;
        const {name,kind} = products.get(productId);
        const existing = known.get(serialNumber);
        if (existing) {
          if (!selected?.excluded.includes(existing.id)) throw new Error('This module is already in the profile or project');
          if (existing.columns.productId !== productId || existing.columns.gatewayType !== 'can') throw new Error('The scanned module does not match the project identity');
          if (productId === VIVO) {
            const data = JSON.parse(existing.data);
            const displays = nativeVivoProfiles(data), key = `profile_${profileId}`;
            if (!isEmptyNativeVivoDisplay(data.dataConfig) || Object.hasOwn(displays,key)) {
              data[vivoProfileDisplays] = {...displays,[key]:{dataConfig:emptyNativeVivoDisplay()}};
              db.prepare("UPDATE json_store SET data=? WHERE type='module' AND id=?").run(JSON.stringify(data),existing.id);
            }
          }
          added.push({id:existing.id,name:existing.columns.name||name,kind,address:existing.columns.netId,mayConfigureWifi:false});
          continue;
        }
        const address = allocateModuleAddress('can', occupied, netId);
        occupied.push(address);
        const mayConfigureWifi = productId === VIVO;
        const columns = {name,sn:serialNumber,productId,gatewayType:'can',netId:address,workMode,extraConfig:null};
        const data = mayConfigureWifi
          ? {netConfig:{ssid:'',password:''},dataConfig:emptyNativeVivoDisplay()}
          : {};
        const id = Number(insert.run(JSON.stringify(columns), JSON.stringify(data), startOrder + newIds.length).lastInsertRowid);
        newIds.push(id);
        added.push({id,name,kind,address,mayConfigureWifi});
      }
      const nextGateway = serializeGatewayModules(inventory.all());
      if (profiles.length) {
        const addedIds = new Set(added.map(module => module.id));
        const update = db.prepare("UPDATE json_store SET data=? WHERE type='profile' AND id=?");
        for (const {id,data,excluded:current} of profiles) {
          const excluded = id === profileId ? current.filter(id => !addedIds.has(id)) : [...new Set([...current,...newIds])];
          if (excluded.length === current.length && excluded.every((id,index) => id === current[index])) continue;
          if (excluded.length) data[profileModuleExclusionField] = excluded;
          else delete data[profileModuleExclusionField];
          update.run(JSON.stringify(data),id);
        }
      }
      db.exec('COMMIT');
      return {previousGateway,nextGateway,added,review:{
        operation:'add-wired-modules',status:'local-only',requiresGatewayDeployment:newIds.length>0,
        preservesExistingModules:true,hardwareVerified:false,modules:added,
        warning:added.some(module => module.mayConfigureWifi)
          ? 'Vivo registration may set the module Wi-Fi to CoreBAR hotspot credentials. Back up or explicitly accept that network setup before gateway deployment. Display resources are separate.'
          : newIds.length ? 'Module records are saved locally. Gateway deployment and physical acceptance are still required.' : 'The modules were added to the profile draft.',
      }};
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}
