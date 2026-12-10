import {DatabaseSync} from 'node:sqlite';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {assertNativeRecordDeletionOwnership,nativeProfileExcludedModuleIds,profileModuleExclusionField as exclusionField,profileModuleOrderField as orderField} from './native-module-lifecycle.mjs';
import {nativeVivoResourceRows,removeNativeVivoDisplay} from '../vivo/native-vivo-profile.mjs';

const isId = value => Number.isSafeInteger(value) && value > 0;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const profileRows = "SELECT id,data FROM json_store WHERE type='profile'";
const moduleRows = "SELECT id,columns,data FROM json_store WHERE type='module'";
const moduleIds = "SELECT id FROM json_store WHERE type='module' ORDER BY sort_id,id";

function open(path, readOnly = true) {
  summarizeNativeProject(path);
  const db = new DatabaseSync(path, {readOnly});
  db.exec('PRAGMA trusted_schema=OFF');
  return db;
}

function parseRecord(raw) {
  try {
    if (typeof raw === 'string' && raw.length <= 1048576) {
      const value = JSON.parse(raw);
      if (isObject(value)) return value;
    }
  } catch { /* Invalid native JSON is reported without record contents. */ }
  throw new Error('Unsupported native profile module configuration');
}

function profileModuleOrder(data) {
  const order = data[orderField];
  if (order === undefined) return [];
  if (!Array.isArray(order) || !order.every(isId) || new Set(order).size !== order.length) {
    throw new Error('Unsupported profile module order');
  }
  return order;
}

function includedModuleIds(data, modules) {
  const excluded = new Set(nativeProfileExcludedModuleIds(data));
  const available = new Set(modules.map(module => module.id).filter(id => !excluded.has(id)));
  const order = profileModuleOrder(data).filter(id => available.delete(id));
  return [...order,...available];
}

export function nativeProfileModuleMembership(path) {
  const db = open(path);
  try {
    const modules = db.prepare(moduleIds).all();
    return db.prepare(`${profileRows} ORDER BY sort_id,id`).all().map(profile =>
      ({profileId:profile.id,moduleIds:includedModuleIds(parseRecord(profile.data),modules)}));
  } finally { db.close(); }
}

export function nativeProfileModuleOrders(path) {
  const db = open(path);
  try {
    return db.prepare(`${profileRows} ORDER BY id`).all().flatMap(profile => {
      const ids = profileModuleOrder(parseRecord(profile.data));
      return ids.length ? [{profileId:profile.id,moduleIds:ids}] : [];
    });
  } finally { db.close(); }
}

export function reorderNativeProfileModules(path, {profileId,ids} = {}) {
  if (!isId(profileId) || !Array.isArray(ids) || ![...ids].every(isId) || new Set(ids).size !== ids.length) {
    throw new Error('Invalid profile module order');
  }
  const db = open(path, false);
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const profile = db.prepare(`${profileRows} AND id=?`).get(profileId);
      if (!profile) throw new Error('Unknown profile');
      const data = parseRecord(profile.data);
      const available = includedModuleIds(data,db.prepare(moduleIds).all());
      if (ids.length !== available.length || ids.some(id => !available.includes(id))) {
        throw new Error('Module order must include every module in this profile exactly once');
      }
      if (ids.some((id,index) => available[index] !== id)) {
        data[orderField] = ids;
        db.prepare("UPDATE json_store SET data=? WHERE type='profile' AND id=?").run(JSON.stringify(data),profileId);
      }
      db.exec('COMMIT');
      return {profileId,ids,scope:'profile'};
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
}

export function nativeProfileModuleIncluded(path, profileId, moduleId) {
  if (!isId(profileId) || !isId(moduleId)) return false;
  const db = open(path);
  try {
    const profile = db.prepare(`${profileRows} AND id=?`).get(profileId);
    return !!profile && !!db.prepare(`${moduleRows} AND id=?`).get(moduleId)
      && !nativeProfileExcludedModuleIds(parseRecord(profile.data)).includes(moduleId);
  } finally { db.close(); }
}

function widgetReferencesModule({profileId,moduleId,serialNo}) {
  const matches = value => value === moduleId || typeof value === 'string'
    && (value === String(moduleId) || value.toLowerCase() === serialNo);
  const scenePrefix = `profile_${profileId}:${moduleId}:`;
  const explicitReference = /^(?:(?:source|target|parent|owner)_?)?(?:module|endpoint)_?(?:uid|id|serial|serial_?no)$/iu;
  function scan(value, field = '', depth = 0) {
    if (depth > 100) throw new Error('Widget reference nesting is too deep');
    if (explicitReference.test(field) && matches(value)) return true;
    if (Array.isArray(value)) return value.some(item => scan(item, field, depth + 1));
    if (!isObject(value)) return false;
    if (value.id === 'local.scene' && value.type === 'SCENE' && Array.isArray(value.values)
        && value.values.some(item => item?.id === 'sid' && typeof item.value === 'string'
          && item.value.startsWith(scenePrefix))) return true;
    const type = value.type;
    if (typeof type === 'string' && (type === 'PC_BOOT' || /^SENSE_CUBE(?:_|$)/u.test(type))
        && matches(value.param?.uid)) return true;
    return Object.entries(value).some(([key,child]) => scan(child, key, depth + 1));
  }
  return scan;
}

function profileWidgets(db, profileId, references) {
  const rows = db.prepare("SELECT id,columns,data,sort_id FROM json_store WHERE type='profileCbWidget' AND k1=? ORDER BY sort_id,id")
    .all(String(profileId)).map(row => ({...row,columns:parseRecord(row.columns),data:parseRecord(row.data)}));
  const removed = [], retained = [];
  for (const row of rows) (references(row.columns) || references(row.data) ? removed : retained).push(row);
  return {removed,retained};
}

function widgetConfigReferences(removed, retained) {
  const identifiers = row => [row.columns.uid,row.data.deploymentData?.id].filter(id => typeof id === 'string' && id);
  const retainedKeys = new Set(retained.flatMap(identifiers));
  const removedKeys = new Set(removed.flatMap(row => [String(row.id),...identifiers(row).filter(id => !retainedKeys.has(id))]));
  return widget => [widget,widget?.id,widget?.uid,widget?.widgetId,widget?.widgetUid,widget?.deploymentData?.id]
    .some(value => (isId(value) || typeof value === 'string') && removedKeys.has(String(value)));
}

function selectedRecords(db, profileId, moduleId) {
  if (!isId(profileId) || !isId(moduleId)) throw new Error('Choose a profile and module');
  const profile = db.prepare(`${profileRows} AND id=?`).get(profileId);
  if (!profile) throw new Error('Unknown profile');
  const module = db.prepare(`${moduleRows} AND id=?`).get(moduleId);
  if (!module) throw new Error('Unknown module');
  const columns = parseRecord(module.columns);
  if (!isId(columns.productId) || typeof columns.sn !== 'string' || !columns.sn || columns.sn.length > 200) {
    throw new Error('Module identity is unavailable');
  }
  const profileData = parseRecord(profile.data);
  return {profileData, module, productId:columns.productId, serialNo:columns.sn, excluded:nativeProfileExcludedModuleIds(profileData)};
}

function removalPlan(db, {profileId,moduleId,profileData,module,productId,serialNo}) {
  const moduleData = parseRecord(module.data);
  if (moduleData.profiles !== undefined && !isObject(moduleData.profiles)) {
    throw new Error('The module has an unsupported profile mapping');
  }
  if (profileData.moduleConfigList != null && !Array.isArray(profileData.moduleConfigList)) {
    throw new Error('The profile has an unsupported module mapping');
  }
  const profileKey = `profile_${profileId}`, serial = serialNo.toLowerCase();
  const hasBinding = Object.hasOwn(moduleData.profiles ?? {}, profileKey);
  if (hasBinding) delete moduleData.profiles[profileKey];
  const vivo = productId === 268435459 ? removeNativeVivoDisplay(moduleData,profileId) : null;
  const vivoFiles = vivo?.scopedPrefix ? nativeVivoResourceRows(db,moduleId,vivo.scopedPrefix).map(file => file.file_name) : [];
  const moduleConfigList = profileData.moduleConfigList?.filter(config =>
    typeof config?.serialNo !== 'string' || config.serialNo.toLowerCase() !== serial);
  const references = widgetReferencesModule({profileId,moduleId,serialNo:serial});
  const {removed,retained} = profileWidgets(db, profileId, references);
  const referencesRemovedWidget = widgetConfigReferences(removed,retained);
  const widgetConfigList = Array.isArray(profileData.widgetConfigList)
    ? profileData.widgetConfigList.filter(config => !references(config) && !referencesRemovedWidget(config)) : undefined;
  const removedWidgetIds = removed.map(widget => widget.id);
  if (removedWidgetIds.length || vivoFiles.length) assertNativeRecordDeletionOwnership(db);
  const hasFiles = removedWidgetIds.length && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='file_store'").get();
  const countFiles = hasFiles && db.prepare('SELECT count(*) AS count FROM file_store WHERE owner_id=?');
  const ownedAttachmentCount = vivoFiles.length + (countFiles ? removedWidgetIds.reduce((count,id) => count + countFiles.get(id).count, 0) : 0);
  return {moduleData,moduleChanged:hasBinding||vivo?.changed,moduleConfigList,widgetConfigList,removedWidgetIds,retainedWidgets:retained,vivoFiles,ownedAttachmentCount};
}

function reviewRemoval(db, profileId, moduleId) {
  const review = {profileId,moduleId,scope:'profile',allowed:false,reason:null,removedWidgetIds:[],removedAutomationIds:[],ownedAttachmentCount:0};
  try {
    const records = selectedRecords(db, profileId, moduleId);
    if (records.excluded.includes(moduleId)) return {...review,reason:'Module is already outside this profile'};
    const {removedWidgetIds,ownedAttachmentCount} = removalPlan(db, {profileId,moduleId,...records});
    return {...review,allowed:true,removedWidgetIds,ownedAttachmentCount};
  } catch (error) { return {...review,reason:error.message}; }
}

export function reviewNativeProfileModuleRemoval(path, profileId, moduleId) {
  const db = open(path);
  try { return reviewRemoval(db, profileId, moduleId); }
  finally { db.close(); }
}

export function nativeProfileModuleRemovalReviews(path) {
  const db = open(path);
  try {
    const profiles = db.prepare("SELECT id FROM json_store WHERE type='profile' ORDER BY sort_id,id").all();
    const modules = db.prepare("SELECT id FROM json_store WHERE type='module' ORDER BY sort_id,id").all();
    return profiles.flatMap(profile => modules.map(module => reviewRemoval(db, profile.id, module.id)));
  } finally { db.close(); }
}

export function setNativeProfileModuleIncluded(path, {profileId,moduleId,included,confirm} = {}) {
  if (typeof included !== 'boolean') throw new Error('Choose whether to include this module');
  if (!included && confirm !== true) throw new Error('Confirm removing the module from this profile');
  const db = open(path, false);
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const records = selectedRecords(db, profileId, moduleId);
      const {profileData,serialNo,excluded} = records;
      const result = {profileId,moduleId,included,serialNo,removedWidgetIds:[],removedAutomationIds:[],ownedAttachmentCount:0};
      const writeProfile = db.prepare("UPDATE json_store SET data=? WHERE type='profile' AND id=?");
      if (included) {
        if (excluded.includes(moduleId)) {
          const remaining = excluded.filter(id => id !== moduleId);
          if (remaining.length) profileData[exclusionField] = remaining;
          else delete profileData[exclusionField];
          writeProfile.run(JSON.stringify(profileData), profileId);
        }
      } else {
        const plan = removalPlan(db, {profileId,moduleId,...records});
        const membershipChanged = !excluded.includes(moduleId);
        if (membershipChanged) profileData[exclusionField] = [...excluded,moduleId];
        const order = profileModuleOrder(profileData);
        const orderChanged = order.includes(moduleId);
        if (orderChanged) {
          const remaining = order.filter(id => id !== moduleId);
          if (remaining.length) profileData[orderField] = remaining;
          else delete profileData[orderField];
        }
        const moduleConfigChanged = plan.moduleConfigList?.length !== profileData.moduleConfigList?.length;
        if (moduleConfigChanged) profileData.moduleConfigList = plan.moduleConfigList;
        const widgetConfigChanged = plan.widgetConfigList && plan.widgetConfigList.length !== profileData.widgetConfigList.length;
        if (widgetConfigChanged) profileData.widgetConfigList = plan.widgetConfigList;
        if (membershipChanged || orderChanged || moduleConfigChanged || widgetConfigChanged) writeProfile.run(JSON.stringify(profileData), profileId);
        if (plan.moduleChanged) db.prepare("UPDATE json_store SET data=? WHERE type='module' AND id=?")
          .run(JSON.stringify(plan.moduleData), moduleId);
        if (plan.ownedAttachmentCount) {
          const removeFile = db.prepare('DELETE FROM file_store WHERE owner_id=?');
          for (const id of plan.removedWidgetIds) removeFile.run(id);
          const removeVivoFile = db.prepare('DELETE FROM file_store WHERE owner_id=? AND file_name=?');
          for (const file of plan.vivoFiles) removeVivoFile.run(moduleId,file);
        }
        if (plan.removedWidgetIds.length) {
          const removeWidget = db.prepare("DELETE FROM json_store WHERE type='profileCbWidget' AND k1=? AND id=?");
          for (const id of plan.removedWidgetIds) removeWidget.run(String(profileId), id);
          const reorder = db.prepare("UPDATE json_store SET sort_id=? WHERE type='profileCbWidget' AND k1=? AND id=?");
          plan.retainedWidgets.forEach((widget,index) => {
            if (widget.sort_id !== index) reorder.run(index, String(profileId), widget.id);
          });
        }
        result.removedWidgetIds = plan.removedWidgetIds;
        result.ownedAttachmentCount = plan.ownedAttachmentCount;
      }
      db.exec('COMMIT');
      return result;
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
}

export function filterProfileBindings(request, selectedProfileId, {path} = {}) {
  const id = typeof selectedProfileId === 'string' && /^profile_[1-9]\d*$/u.test(selectedProfileId)
    ? Number(selectedProfileId.slice(8)) : selectedProfileId;
  const selected = `profile_${id}`;
  if (!isId(id) || !request.data.some(profile => profile.id === selected)) throw new Error('Unknown profile to display');
  const excludedSerials = new Set();
  const serialOrder = new Map();
  if (path) {
    const db = open(path);
    try {
      const profile = db.prepare(`${profileRows} AND id=?`).get(id);
      if (!profile) throw new Error('Unknown profile to display');
      const data = parseRecord(profile.data);
      const excluded = new Set(nativeProfileExcludedModuleIds(data));
      const order = new Map(profileModuleOrder(data).map((id,index) => [id,index]));
      if (excluded.size || order.size) {
        for (const row of db.prepare(moduleRows).all()) {
          if (!excluded.has(row.id) && !order.has(row.id)) continue;
          const {sn} = parseRecord(row.columns);
          if (typeof sn !== 'string' || !sn) throw new Error('Module identity is unavailable');
          if (excluded.has(row.id)) excludedSerials.add(sn.toLowerCase());
          if (order.has(row.id)) serialOrder.set(sn.toLowerCase(),order.get(row.id));
        }
      }
    } finally { db.close(); }
  }
  return {...request,data:request.data.map(profile => {
    const modules = profile.id === selected ? profile.module.filter(module => !excludedSerials.has(module.serialNo.toLowerCase())) : [];
    if (serialOrder.size) {
      const position = module => serialOrder.get(module.serialNo.toLowerCase())??Number.MAX_SAFE_INTEGER;
      modules.sort((a,b) => position(a)-position(b));
    }
    return {...profile,module:modules};
  })};
}
