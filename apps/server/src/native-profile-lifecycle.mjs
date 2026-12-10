import {DatabaseSync} from 'node:sqlite';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';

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
function review(db,id) {
  if (!Number.isSafeInteger(id) || id <= 0) return {allowed:false,reason:'Invalid profile'};
  const rows = db.prepare('SELECT * FROM json_store ORDER BY id').all();
  const profiles = rows.filter(row => row.type === 'profile');
  const profile = profiles.find(row => row.id === id);
  if (!profile) return {allowed:false,reason:'Unknown profile'};
  if (profiles.length < 2) return {allowed:false,reason:'The last profile cannot be deleted'};
  const attrs = parseObject(profile.columns);
  if (attrs.preferred === true || profile.k1 === 'true') return {allowed:false,reason:'Choose another default profile before deleting this one'};
  if (attrs.preferred !== undefined && typeof attrs.preferred !== 'boolean') return {allowed:false,reason:'Unsupported default profile setting'};
  const profileKey = `profile_${id}`, moduleUpdates = [];
  for (const row of rows) {
    if (row.id === id || (row.type === 'profileCbWidget' && row.k1 === String(id))) continue;
    let columns,data;
    try { columns = parseObject(row.columns); data = parseObject(row.data); }
    catch { return {allowed:false,reason:'A retained native record has an unsupported configuration'}; }
    if (row.type === 'module' && Object.hasOwn(data,'profiles')) {
      if (!data.profiles || typeof data.profiles !== 'object' || Array.isArray(data.profiles)) {
        return {allowed:false,reason:'A module has an unsupported profile mapping'};
      }
      if (Object.hasOwn(data.profiles,profileKey)) {
        // This exact top-level mapping is shared by the desktop module serializer.
        delete data.profiles[profileKey];
        moduleUpdates.push({id:row.id,data});
      }
    }
    if (row.k1 === String(id)) return {allowed:false,reason:'Another native record is attached to this profile'};
    try {
      const scanned = {...row,columns,data};
      if (containsReference(scanned,id)) return {allowed:false,reason:'Another native record references this profile; remove that reference first'};
    } catch { return {allowed:false,reason:'A retained native record cannot be safely checked for profile references'}; }
  }
  return {allowed:true,reason:null,moduleUpdates};
}
export function nativeProfileDeletionReview(path,id) {
  const db = open(path);
  try {
    const {allowed,reason} = review(db,id);
    return {allowed,reason};
  } finally { db.close(); }
}
export function removeNativeProfile(path,{id} = {}) {
  const db = open(path,false);
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = review(db,id);
      if (!result.allowed) throw new Error(result.reason);
      for (const module of result.moduleUpdates) db.prepare("UPDATE json_store SET data=? WHERE type='module' AND id=?")
        .run(JSON.stringify(module.data),module.id);
      // Attachments remain available for recovery; no module identities are deleted.
      db.prepare("DELETE FROM json_store WHERE type='profileCbWidget' AND k1=?").run(String(id));
      db.prepare("DELETE FROM json_store WHERE type='profile' AND id=?").run(id);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
  return summarizeNativeProject(path);
}
