import {DatabaseSync} from 'node:sqlite';
import {nativeProfileExcludedModuleIds,profileModuleExclusionField,summarizeNativeProject} from '@ultra-craft/corebar/native-project';

export {nativeProfileExcludedModuleIds,profileModuleExclusionField};

const isId = value => Number.isSafeInteger(value) && value > 0;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isAutomationRecord = type => type === 'auto' || type === 'automation';
export const profileModuleOrderField = 'ultraCraftModuleOrder';

export function assertNativeRecordDeletionOwnership(db) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  const foreignKeys = db.prepare('SELECT "table","from","to",on_delete FROM pragma_foreign_key_list(?)');
  for (const {name} of tables) {
    if (foreignKeys.all(name).some(key => ['json_store','file_store'].includes(key.table.toLowerCase())
        && !['NO ACTION','RESTRICT'].includes(key.on_delete)
        && !(name === 'file_store' && key.table.toLowerCase() === 'json_store'
          && key.from === 'owner_id' && key.to === 'id' && key.on_delete === 'CASCADE'))) {
      throw new Error('A native table has unsupported record ownership');
    }
  }
}

function open(path, readOnly = true) {
  summarizeNativeProject(path);
  const db = new DatabaseSync(path, {readOnly});
  db.exec('PRAGMA trusted_schema=OFF');
  return db;
}

function edit(path, operation) {
  const db = open(path, false);
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation(db);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}

function parseRecord(raw) {
  if (typeof raw !== 'string' || raw.length > 1048576) throw new Error('Invalid native module record');
  const value = JSON.parse(raw);
  if (!isObject(value)) throw new Error('Invalid native module record');
  return value;
}

// Desktop ModuleDetailsDialog changes the module bean's name field only.
// Pairing identity, gateway configuration, bindings and attachments stay intact.
export function renameNativeModule(path, {moduleId, name} = {}) {
  if (!isId(moduleId) || typeof name !== 'string'
      || !name.trim() || name.trim().length > 100 || /[\u0000-\u001f\u007f]/u.test(name)) {
    throw new Error('Choose a module and a name of 1–100 characters');
  }
  return edit(path, db => {
    const row = db.prepare("SELECT columns FROM json_store WHERE id=? AND type='module'").get(moduleId);
    if (!row) throw new Error('Unknown module');
    const columns = parseRecord(row.columns);
    if (!validIdentity(columns)) throw new Error('Module identity is unavailable');
    columns.name = name.trim();
    db.prepare("UPDATE json_store SET columns=? WHERE id=? AND type='module'").run(JSON.stringify(columns), moduleId);
    return {moduleId, name:columns.name};
  });
}

export function reorderNativeModules(path, {ids,profileId} = {}) {
  if (!Array.isArray(ids) || ![...ids].every(isId) || new Set(ids).size !== ids.length) {
    throw new Error('Invalid module order');
  }
  return edit(path, db => {
    const modules = db.prepare("SELECT id,sort_id FROM json_store WHERE type='module' ORDER BY sort_id,id").all();
    let excluded = new Set();
    if (profileId !== undefined) {
      const profile = isId(profileId) && db.prepare("SELECT data FROM json_store WHERE type='profile' AND id=?").get(profileId);
      if (!profile) throw new Error('Unknown profile');
      excluded = new Set(nativeProfileExcludedModuleIds(parseRecord(profile.data)));
    }
    const visible = new Set(modules.filter(row => !excluded.has(row.id)).map(row => row.id));
    if (visible.size !== ids.length || ids.some(id => !visible.has(id))) {
      throw new Error(profileId === undefined ? 'Module order must include every project module exactly once' : 'Module order must include every module in this profile exactly once');
    }
    let next = 0;
    const order = modules.map(row => excluded.has(row.id) ? row.id : ids[next++]);
    if (order.every((id,index) => id === modules[index].id)) return {ids:order,scope:'project'};
    const current = new Map(modules.map(row => [row.id,row.sort_id]));
    const update = db.prepare("UPDATE json_store SET sort_id=? WHERE type='module' AND id=?");
    order.forEach((id, index) => {
      if (current.get(id) !== index) update.run(index, id);
    });
    return {ids:order,scope:'project'};
  });
}

const knownTables = new Set(['json_store', 'file_store', 'property_store']);
const referenceField = /^(?:(?:(?:target|source|parent)?(?:module|device|endpoint|owner)|target|source|parent)(?:ref|uid|id)?s?|(?:ref|uid)s?|k[1-4])$/i;
const validIdentity = columns => typeof columns.sn === 'string' && columns.sn.length > 0
  && columns.sn.length <= 200 && isId(columns.productId);

function removalInventory(db) {
  const rows = db.prepare('SELECT * FROM json_store ORDER BY sort_id,id').all().map(row => {
    try {
      return {...row,columns:parseRecord(row.columns),data:parseRecord(row.data)};
    } catch {
      return {...row,unreadable:true};
    }
  });
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  const hasTable = name => tables.some(table => table.name === name);
  try {
    const unknownRecords = tables.some(({name}) => !knownTables.has(name)
      && db.prepare(`SELECT 1 FROM "${name.replaceAll('"', '""')}" LIMIT 1`).get());
    const foreignKeys = db.prepare('SELECT "table","from","to" FROM pragma_foreign_key_list(?)');
    const unsupportedOwnership = tables.some(({name}) => knownTables.has(name)
      && foreignKeys.all(name).some(key => ['json_store','file_store'].includes(key.table.toLowerCase())
        && !(name === 'file_store' && key.table.toLowerCase() === 'json_store'
          && key.from === 'owner_id' && key.to === 'id')));
    const files = hasTable('file_store') ? db.prepare('SELECT owner_id,file_name FROM file_store').all() : [];
    const properties = hasTable('property_store') ? db.prepare('SELECT property_name,property_value FROM property_store').all() : [];
    return {rows, files, properties, unknownRecords, unsupportedOwnership};
  } catch {
    return {rows, files:[], properties:[], unknownRecords:true};
  }
}

function findReference(moduleId, serial) {
  const moduleKey = new RegExp(`(^|[^a-z0-9_])(?:module|endpoint)[_:/-]${moduleId}(?=$|[^a-z0-9_])`, 'iu');
  const moduleScene = new RegExp(`(^|[^a-z0-9_])profile_[1-9][0-9]*:${moduleId}:`, 'iu');
  const matchesId = value => value === moduleId || value === String(moduleId);
  function scan(value, field = '', depth = 0) {
    if (depth > 100) throw new Error('Module reference nesting is too deep');
    const byId = referenceField.test(field.replace(/[_-]/gu, ''));
    if (byId && matchesId(value)) return true;
    if (typeof value === 'string') {
      if (value.toLowerCase().includes(serial) || moduleKey.test(value) || moduleScene.test(value)) return true;
      if (!/^\s*[\[{]/u.test(value) || value.length > 1048576) return false;
      let nested;
      try { nested = JSON.parse(value); } catch { return false; }
      return scan(nested, field, depth + 1);
    }
    if (Array.isArray(value)) return value.some(item => scan(item, field, depth + 1));
    if (!isObject(value)) return false;
    if (value.type === 'DEVICE_STATE' && matchesId(value.params?.id)) return true;
    return Object.entries(value).some(([key, child]) => (byId && matchesId(key))
      || scan(key, '', depth + 1) || scan(child, key, depth + 1));
  }
  return scan;
}

function recordReferencesModule(row, data, referencesModule) {
  return referencesModule(row.columns) || referencesModule(data)
    || ['k1','k2','k3','k4'].some(field => referencesModule(row[field], field));
}

function moduleReferenceMatcher({moduleId, serialNo} = {}) {
  if (!isId(moduleId) || typeof serialNo !== 'string' || !serialNo || serialNo.length > 200) {
    throw new Error('Module identity is unavailable');
  }
  return findReference(moduleId, serialNo.toLowerCase());
}

export function nativeAutomationRuleReferencesModule(row, identity) {
  return recordReferencesModule({...row, columns:parseRecord(row.columns)}, parseRecord(row.data),
    moduleReferenceMatcher(identity));
}

export function nativeAutomationModuleReferences(path, identity) {
  const referencesModule = moduleReferenceMatcher(identity);
  const db = open(path);
  try {
    return db.prepare("SELECT * FROM json_store WHERE type IN ('auto','automation')").all().some(row => {
      try {
        return recordReferencesModule({...row,columns:parseRecord(row.columns)}, parseRecord(row.data), referencesModule);
      } catch {
        return true;
      }
    });
  } finally {
    db.close();
  }
}

function planRemoval({rows, files, properties, unknownRecords, unsupportedOwnership}, moduleId, {ignoreAutomationReferences = false} = {}) {
  const profileIds = new Set();
  const review = {moduleId, allowed:false, reason:null, scope:'project', profileIds:[], ownedAttachmentCount:0};
  const result = {review, profileUpdates:[]};
  const blocked = reason => { review.reason = reason; return result; };
  if (!isId(moduleId)) return blocked('Invalid module');
  const module = rows.find(row => row.type === 'module' && row.id === moduleId);
  if (!module) return blocked('Unknown module');
  const ownsFile = file => file.owner_id === moduleId || file.owner_id === String(moduleId);
  review.ownedAttachmentCount = files.filter(ownsFile).length;
  if (module.unreadable || !validIdentity(module.columns)) return blocked('Module identity or configuration is unavailable');
  if (unknownRecords) return blocked('An unsupported native table may contain module references');
  if (unsupportedOwnership) return blocked('A native table has unsupported module ownership');
  const serial = module.columns.sn.toLowerCase();
  const referencesModule = findReference(moduleId, serial);
  try {
    if (files.some(file => !ownsFile(file) && referencesModule(file.file_name))
        || properties.some(property => referencesModule(property.property_name)
          || referencesModule(property.property_value, property.property_name))) {
      return blocked('A project attachment or property references this module');
    }
    if (module.data.profiles !== undefined && !isObject(module.data.profiles)) {
      return blocked('The module has an unsupported profile mapping');
    }
    for (const row of rows) {
      if (row.id === moduleId || (ignoreAutomationReferences && isAutomationRecord(row.type))) continue;
      if (row.unreadable) return blocked('A retained native record has an unsupported configuration');
      let {data} = row;
      if (row.type === 'profile') {
        if (Object.hasOwn(module.data.profiles ?? {}, `profile_${row.id}`)) profileIds.add(row.id);
        if (data.moduleConfigList != null && !Array.isArray(data.moduleConfigList)) {
          return blocked('A profile has an unsupported module mapping');
        }
        if (Array.isArray(data.moduleConfigList)) {
          // The desktop profile bean owns these entries by exact module serial.
          const moduleConfigList = data.moduleConfigList.filter(config =>
            typeof config?.serialNo !== 'string' || config.serialNo.toLowerCase() !== serial);
          if (moduleConfigList.length !== data.moduleConfigList.length) {
            data = {...data,moduleConfigList};
            profileIds.add(row.id);
          }
        }
        if (Array.isArray(data[profileModuleExclusionField]) && data[profileModuleExclusionField].includes(moduleId)) {
          const excluded = data[profileModuleExclusionField].filter(id => id !== moduleId);
          data = {...data};
          if (excluded.length) data[profileModuleExclusionField] = excluded;
          else delete data[profileModuleExclusionField];
        }
        if (Array.isArray(data[profileModuleOrderField]) && data[profileModuleOrderField].includes(moduleId)) {
          const order = data[profileModuleOrderField].filter(id => id !== moduleId);
          data = {...data};
          if (order.length) data[profileModuleOrderField] = order;
          else delete data[profileModuleOrderField];
        }
        if (data !== row.data) result.profileUpdates.push({id:row.id,data});
      }
      if (recordReferencesModule(row, data, referencesModule)) {
        if (row.type === 'profileCbWidget') return blocked('Remove the widget references to this module first');
        if (isAutomationRecord(row.type)) return blocked('Remove the automation references to this module first');
        return blocked('Another native record references this module');
      }
    }
  } catch {
    return blocked('A retained native record cannot be safely checked for module references');
  }
  review.allowed = true;
  review.profileIds = [...profileIds];
  return result;
}

export function nativeModuleRemovalReviews(path) {
  const db = open(path);
  try {
    const inventory = removalInventory(db);
    return inventory.rows.filter(row => row.type === 'module').map(row => planRemoval(inventory, row.id).review);
  } finally {
    db.close();
  }
}

export function reviewNativeModuleRemoval(path, moduleId, {ignoreAutomationReferences = false} = {}) {
  const db = open(path);
  try {
    return planRemoval(removalInventory(db), moduleId, {ignoreAutomationReferences}).review;
  } finally {
    db.close();
  }
}

export function removeNativeModule(path, {moduleId, confirm} = {}, {ignoreAutomationReferences = false} = {}) {
  if (confirm !== true) throw new Error('Confirm removing the module from this project');
  return edit(path, db => {
    const inventory = removalInventory(db);
    const {review, profileUpdates} = planRemoval(inventory, moduleId, {ignoreAutomationReferences});
    if (!review.allowed) throw new Error(review.reason);
    const updateProfile = db.prepare("UPDATE json_store SET data=? WHERE type='profile' AND id=?");
    for (const profile of profileUpdates) updateProfile.run(JSON.stringify(profile.data), profile.id);
    if (review.ownedAttachmentCount) db.prepare('DELETE FROM file_store WHERE owner_id=?').run(moduleId);
    db.prepare("DELETE FROM json_store WHERE type='module' AND id=?").run(moduleId);
    return {...review,removed:true};
  });
}
