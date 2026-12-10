import {DatabaseSync} from 'node:sqlite';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {assertNativeRecordDeletionOwnership} from '../hardware/native-module-lifecycle.mjs';
import {nativeVivoResourceRows,removeNativeVivoDisplay} from '../vivo/native-vivo-profile.mjs';

function open(path,readOnly = true) {
  summarizeNativeProject(path);
  const db = new DatabaseSync(path,{readOnly});
  db.exec('PRAGMA trusted_schema=OFF');
  return db;
}
function parseObject(raw) {
  if (typeof raw !== 'string' || raw.length > 1048576) throw new Error('Unsupported native record');
  const value = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Unsupported native record');
  return value;
}
function containsReference(value,id,field = '',depth = 0) {
  if (depth > 100) throw new Error('Native record nesting is too deep');
  const key = `profile_${id}`;
  if (typeof value === 'string') {
    if (new RegExp(`(^|[^A-Za-z0-9_])${key}($|[^A-Za-z0-9_])`,'u').test(value)) return true;
  }
  // Numeric IDs are interpreted only in explicit profile fields, never arbitrary values.
  const profileField = /^(?:(?:target|source|current|default|active|from|to)?profile(?:_?id|_?uid)?|profile_?ids)$/iu.test(field);
  if (profileField && (value === id || value === String(id))) return true;
  if (Array.isArray(value)) return value.some(item => containsReference(item,id,field,depth + 1));
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([name,item]) => name === key
      || (field === 'profiles' && name === String(id))
      || containsReference(name,id,'',depth + 1)
      || containsReference(item,id,name,depth + 1));
  }
  return false;
}
function review(db,ids,{ignoreAutomationReferences=false} = {}) {
  const deleting = new Set(ids);
  if (!ids.length || deleting.size !== ids.length || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    return {allowed:false,reason:'Invalid profile'};
  }
  const rows = db.prepare('SELECT * FROM json_store ORDER BY id').all();
  const profiles = rows.filter(row => row.type === 'profile');
  const removedProfiles = profiles.filter(row => deleting.has(row.id));
  if (removedProfiles.length !== ids.length) return {allowed:false,reason:'Unknown profile'};
  if (profiles.length <= ids.length) return {allowed:false,reason:'The last profile cannot be deleted'};
  for (const profile of removedProfiles) {
    const attrs = parseObject(profile.columns);
    if (attrs.preferred === true || profile.k1 === 'true') return {allowed:false,reason:'Choose another default profile before deleting this one'};
    if (attrs.preferred !== undefined && typeof attrs.preferred !== 'boolean') return {allowed:false,reason:'Unsupported default profile setting'};
  }
  const ownerIds = new Set(ids.map(String));
  const profileKeys = ids.map(id => `profile_${id}`);
  const moduleUpdates = [], vivoFiles = [];
  for (const row of rows) {
    if (deleting.has(row.id) || row.type === 'profileCbWidget' && ownerIds.has(row.k1)) continue;
    if (ignoreAutomationReferences && row.type === 'auto') continue;
    let columns,data;
    try { columns = parseObject(row.columns); data = parseObject(row.data); }
    catch { return {allowed:false,reason:'A retained native record has an unsupported configuration'}; }
    if (row.type === 'module') {
      let updated = false;
      if (Object.hasOwn(data,'profiles')) {
        if (!data.profiles || typeof data.profiles !== 'object' || Array.isArray(data.profiles)) {
          return {allowed:false,reason:'A module has an unsupported profile mapping'};
        }
        for (const profileKey of profileKeys) if (Object.hasOwn(data.profiles,profileKey)) {
          delete data.profiles[profileKey];
          updated = true;
        }
      }
      if (columns.productId === 268435459) {
        try {
          for (const id of ids) {
            const display = removeNativeVivoDisplay(data,id);
            updated ||= display.changed;
            for (const file of nativeVivoResourceRows(db,row.id,display.scopedPrefix)) vivoFiles.push({id:row.id,name:file.file_name});
          }
        } catch { return {allowed:false,reason:'A module has an unsupported Vivo profile display'}; }
      }
      if (updated) moduleUpdates.push({id:row.id,data});
    }
    if (ownerIds.has(row.k1)) return {allowed:false,reason:'Another native record is attached to this profile'};
    try {
      const scanned = {...row,columns,data};
      if (ids.some(id => containsReference(scanned,id))) return {allowed:false,reason:'Another native record references this profile; remove that reference first'};
    } catch { return {allowed:false,reason:'A retained native record cannot be safely checked for profile references'}; }
  }
  try { assertNativeRecordDeletionOwnership(db); }
  catch (error) { return {allowed:false,reason:error.message}; }
  return {allowed:true,reason:null,moduleUpdates,vivoFiles};
}
export function nativeProfileDeletionReview(path,id,options) {
  const db = open(path);
  try {
    const {allowed,reason} = review(db,[id],options);
    return {allowed,reason};
  } finally { db.close(); }
}

export function removeNativeProfilesInTransaction(db,ids,options) {
  const result = review(db,ids,options);
  if (!result.allowed) throw new Error(result.reason);
  const writeModule = db.prepare("UPDATE json_store SET data=? WHERE type='module' AND id=?");
  for (const module of result.moduleUpdates) writeModule.run(JSON.stringify(module.data),module.id);
  if (result.vivoFiles.length) {
    const removeVivoFile = db.prepare('DELETE FROM file_store WHERE owner_id=? AND file_name=?');
    for (const file of result.vivoFiles) removeVivoFile.run(file.id,file.name);
  }
  const removeWidgets = db.prepare("DELETE FROM json_store WHERE type='profileCbWidget' AND k1=?");
  const removeProfile = db.prepare("DELETE FROM json_store WHERE type='profile' AND id=?");
  for (const id of ids) {
    removeWidgets.run(String(id));
    removeProfile.run(id);
  }
}

export function removeNativeProfile(path,{id} = {},options) {
  const db = open(path,false);
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      removeNativeProfilesInTransaction(db,[id],options);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
  return summarizeNativeProject(path);
}
