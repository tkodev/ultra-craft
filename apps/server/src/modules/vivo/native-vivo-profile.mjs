import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {nativeProfileExcludedModuleIds} from '../hardware/native-module-lifecycle.mjs';

export const vivoProfileDisplays = 'ultraCraftProfileDisplays';
const resourcePath = /^widget\/[1-6]0[1-6]\/(?:rawIcon|unpressedIcon|pressedIcon)$/u;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function emptyNativeVivoDisplay() {
  return {layers:[{id:1,uniqueId:randomUUID(),name:'Home',default:true,widgets:[]}]};
}

export function isEmptyNativeVivoDisplay(config) {
  const uniqueId = config?.layers?.[0]?.uniqueId;
  return typeof uniqueId === 'string' && uniqueId.length > 0 && isDeepStrictEqual(config,
    {layers:[{id:1,uniqueId,name:'Home',default:true,widgets:[]}]});
}

export function nativeVivoProfileId(key) {
  const id = /^profile_[1-9]\d*$/u.test(key) ? Number(key.slice(8)) : null;
  return Number.isSafeInteger(id) ? id : null;
}

export function nativeVivoProfiles(data) {
  const profiles = data[vivoProfileDisplays];
  if (profiles === undefined) return {};
  if (!isObject(profiles)) throw new Error('Unsupported Vivo profile displays');
  return profiles;
}

export function nativeVivoDisplay(data, profileId) {
  if (profileId == null) return {dataConfig:data.dataConfig,attachmentPrefix:''};
  if (!Number.isSafeInteger(profileId) || profileId < 1) throw new Error('Choose a profile for this Vivo display');
  const profileKey = `profile_${profileId}`;
  const scopedPrefix = `ultra-craft/vivo/${profileKey}/`;
  const profiles = nativeVivoProfiles(data);
  if (!Object.hasOwn(profiles,profileKey)) return {profileKey,scopedPrefix,dataConfig:data.dataConfig,attachmentPrefix:''};
  const overlay = profiles[profileKey];
  if (!isObject(overlay)) throw new Error('Unsupported Vivo profile display');
  return {profileKey,scopedPrefix,overlay,dataConfig:overlay.dataConfig,attachmentPrefix:scopedPrefix};
}

export function assertNativeVivoProfile(db, profileId, moduleId) {
  if (profileId == null) return;
  if (!Number.isSafeInteger(profileId) || profileId < 1) throw new Error('Choose a profile for this Vivo display');
  const row = db.prepare("SELECT data FROM json_store WHERE type='profile' AND id=?").get(profileId);
  if (!row) throw new Error('Unknown profile');
  if (moduleId !== undefined && nativeProfileExcludedModuleIds(JSON.parse(row.data)).includes(moduleId)) {
    throw new Error('Add this module to the current profile before configuring its display');
  }
}

export function isNativeVivoResource(fileName, prefix = '') {
  return typeof fileName === 'string' && fileName.startsWith(prefix) && resourcePath.test(fileName.slice(prefix.length));
}

export function nativeVivoResourceRows(db, moduleId, prefix = '') {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='file_store'").get()) return [];
  return db.prepare('SELECT file_name,data FROM file_store WHERE owner_id=? ORDER BY file_name,rowid').all(moduleId)
    .filter(row => isNativeVivoResource(row.file_name,prefix));
}

export function removeNativeVivoDisplay(data, profileId) {
  const {profileKey,scopedPrefix,overlay} = nativeVivoDisplay(data,profileId);
  if (overlay) {
    const profiles = data[vivoProfileDisplays];
    delete profiles[profileKey];
    if (Object.keys(profiles).length === 0) delete data[vivoProfileDisplays];
  }
  return {scopedPrefix,changed:!!overlay};
}
