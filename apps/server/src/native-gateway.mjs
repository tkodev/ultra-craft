import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';

const products = new Map([
  [268435457, 'dot-key'], [268435458, 'knob-key'], [268435459, 'vivo-cube'],
  [268435460, 'sense-cube'], [268435461, 'pc-boot-card'],
]);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function columns(value) {
  if (typeof value === 'string') {
    if (value.length > 1048576) throw Error('Module record is too large');
    value = JSON.parse(value);
  }
  if (!object(value)) throw Error('Invalid module record');
  return value;
}
function endpointFields(value) {
  if (!['can', 'mesh'].includes(value.interfaceType)) throw Error('Unsupported module gateway');
  if (!products.has(value.productId)) throw Error('Unsupported gateway product');
  // This bounded implementation accepts the eight-byte serials used by the shipped products.
  if (typeof value.serialNumber !== 'string' || !/^[a-f\d]{16}$/i.test(value.serialNumber)) throw Error('Unsupported module serial format');
  if (![0, 1].includes(value.workMode)) throw Error('Unsupported module work mode');
  if (!Number.isSafeInteger(value.netId) || value.netId < 0 || value.netId > 2147483647) throw Error('Invalid module network address');
  const extraConfig = value.extraConfig === undefined ? null : value.extraConfig;
  let json;
  try { json = JSON.parse(JSON.stringify(extraConfig)); } catch { throw Error('Invalid module extra configuration'); }
  if (!isDeepStrictEqual(extraConfig, json)) throw Error('Module extra configuration must be lossless JSON');
  return {...value, extraConfig: json};
}

// Offline serializer only. Its result contains device identities; do not expose it in public review UI.
// Desktop ProjectHostUseCase::deployConfig sends this complete inventory, not an endpoint patch.
export function serializeGatewayModules(modules) {
  if (!Array.isArray(modules) || modules.length > 5000) throw Error('Invalid module inventory');
  const request = {act: 30300, data: {canGateway: {endpoints: []}, meshGateway: {endpoints: []}}};
  const ids = new Set(), serials = new Set(), addresses = new Set();
  for (const row of modules) {
    if (!Number.isSafeInteger(row?.id) || row.id <= 0 || ids.has(row.id)) throw Error('Invalid or duplicate module ID');
    const c = columns(row.columns);
    if (typeof c.name !== 'string' || c.name.length > 1000) throw Error('Invalid module name');
    const endpoint = endpointFields({interfaceType: c.gatewayType, uid: String(row.id), name: c.name,
      serialNumber: c.sn, workMode: c.workMode, productId: c.productId, netId: c.netId, extraConfig: c.extraConfig});
    const serial = endpoint.serialNumber.toLowerCase(), address = `${endpoint.interfaceType}:${endpoint.netId}`;
    if (serials.has(serial)) throw Error('Duplicate module serial');
    if (addresses.has(address)) throw Error('Duplicate module network address');
    ids.add(row.id); serials.add(serial); addresses.add(address);
    request.data[endpoint.interfaceType === 'can' ? 'canGateway' : 'meshGateway'].endpoints.push(endpoint);
  }
  return request;
}

export function previewNativeGateway(path) {
  summarizeNativeProject(path);
  const db = new DatabaseSync(path, {readOnly: true});
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    const rows = db.prepare("SELECT id,columns,sort_id FROM json_store WHERE type='module' ORDER BY sort_id,id").all();
    const request = serializeGatewayModules(rows);
    const endpoints = Object.values(request.data).flatMap(gateway => gateway.endpoints);
    return {request, review: {
      operation: 'replace-complete-gateway-inventory', deploymentAvailable: false,
      baselineSource: 'native-project', deviceReadbackAvailable: false,
      modules: endpoints.map(endpoint => ({id: Number(endpoint.uid), name: endpoint.name,
        kind: products.get(endpoint.productId), gateway: endpoint.interfaceType, address: endpoint.netId,
        workMode: endpoint.workMode, hasExtraConfig: endpoint.extraConfig !== null})),
      warnings: [
        'Use an owner-confirmed complete project as the baseline; this cannot detect device-only or offline endpoints missing from it.',
        'Gateway acknowledgement precedes asynchronous endpoint initialization. Inventory and physical behavior need separate validation.',
        ...(new Set(rows.map(row => row.sort_id)).size < rows.length ? ['Equal sort_id values have unspecified ordering in the desktop query.'] : []),
      ],
    }};
  } finally { db.close(); }
}

// Call with occupied addresses for this gateway only. Wired discovery can prefer 126;
// the desktop fallback stops at 125. Mesh fallback is capped to the device's byte range.
export function allocateModuleAddress(interfaceType, occupied, preferred) {
  if (!['can', 'mesh'].includes(interfaceType) || !Array.isArray(occupied)
      || occupied.some(value => !Number.isSafeInteger(value) || value < 0)) throw Error('Invalid gateway address inventory');
  const used = new Set(occupied);
  if (Number.isSafeInteger(preferred) && preferred >= 1 && preferred <= 126 && !used.has(preferred)) return preferred;
  const start = interfaceType === 'can' ? 1 : 3, step = interfaceType === 'can' ? 1 : 2;
  const maximum = interfaceType === 'can' ? 125 : 255;
  for (let address = start; address <= maximum; address += step) if (!used.has(address)) return address;
  throw Error('No supported module network address is available');
}

export function parseModuleDiscovery(message) {
  if (message?.act !== 30102 || message.code !== 200 || !object(message.data)) throw Error('Invalid module discovery event');
  const {interfaceType, serialNumber, workMode, productId, netId, extraConfig} = message.data;
  return endpointFields({interfaceType, serialNumber, workMode, productId, netId, extraConfig});
}

export function parseModulePairingResult(message, expectedSerial) {
  if (typeof expectedSerial !== 'string' || !/^[a-f\d]{16}$/i.test(expectedSerial)
      || message?.act !== 30104 || message.code !== 200 || !object(message.data)
      || typeof message.data.serialNumber !== 'string'
      || message.data.serialNumber.toLowerCase() !== expectedSerial.toLowerCase()
      || !Number.isInteger(message.data.errorCode) || message.data.errorCode < 0 || message.data.errorCode > 255) {
    throw Error('Invalid or unrelated module pairing result');
  }
  return {paired: message.data.errorCode === 0, errorCode: message.data.errorCode};
}

// This is a known-reference inventory, not proof that an imported module is safe to delete.
export function reviewNativeModuleReferences(path, moduleId) {
  if (!Number.isSafeInteger(moduleId) || moduleId <= 0) throw Error('Invalid module ID');
  summarizeNativeProject(path);
  const db = new DatabaseSync(path, {readOnly: true});
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    const rows = db.prepare('SELECT id,type,k1,columns,data FROM json_store ORDER BY id').all();
    const module = rows.find(row => row.type === 'module' && row.id === moduleId);
    if (!module) throw Error('Unknown module');
    const uid = String(moduleId), serial = columns(module.columns).sn, references = [];
    function scan(value, row, location, depth = 0) {
      if (depth > 100) throw Error('Module reference nesting is too deep');
      if (!value || typeof value !== 'object') return;
      if (value.moduleUid === uid) references.push({recordId: row.id, recordType: row.type, field: `${location}.moduleUid`});
      if (value.type === 'DEVICE_STATE' && value.params?.id === uid) references.push({recordId: row.id, recordType: row.type, field: `${location}.params.id`});
      if (typeof value.type === 'string' && (value.type.startsWith('SENSE_CUBE') || value.type==='PC_BOOT') && value.param?.uid === uid) references.push({recordId: row.id, recordType: row.type, field: `${location}.param.uid`});
      for (const [key, child] of Object.entries(value)) scan(child, row, `${location}.${key}`, depth + 1);
    }
    for (const row of rows) {
      const value = columns(row.data);
      scan(value, row, 'data');
      if (row.type === 'profile' && Array.isArray(value.moduleConfigList)) {
        value.moduleConfigList.forEach((config, index) => {
          if (typeof serial === 'string' && config?.serialNo === serial) references.push({recordId: row.id,
            recordType: row.type, field: `data.moduleConfigList.${index}.serialNo`});
        });
      }
    }
    const data = columns(module.data), profiles = object(data.profiles) ? Object.keys(data.profiles) : [];
    const attachments = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='file_store'").get()
      ? db.prepare('SELECT count(*) AS count FROM file_store WHERE owner_id=?').get(moduleId).count : 0;
    return {moduleId, references, profileConfigurations: profiles, ownedAttachmentCount: attachments,
      coverage: 'known-widget-sensor-and-profile-module-references', removalAvailable: false, replacementAvailable: false,
      limitations: ['Unknown imported actions, plugin data, nested assets and product-specific configuration may contain additional references.']};
  } finally { db.close(); }
}
