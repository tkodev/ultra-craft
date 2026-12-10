import { createHash, randomUUID } from 'node:crypto';
import { link, unlink, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { readClosedNativeFile } from '@ultra-craft/corebar/native-file';
import { nativeProjectIdentity, previewNativeProfiles } from '@ultra-craft/corebar/native-project';
import { nativeProfileExcludedModuleIds, profileModuleExclusionField } from '../hardware/native-module-lifecycle.mjs';
import { isNativeVivoResource, vivoProfileDisplays } from '../vivo/native-vivo-profile.mjs';
import { removeNativeProfilesInTransaction } from './native-profile-lifecycle.mjs';

const validId = id => Number.isSafeInteger(id) && id > 0;
const identifier = name => `"${name.replaceAll('"', '""')}"`;
const profileKey = id => `profile_${id}`;
const vivoPrefix = id => `ultra-craft/vivo/${profileKey(id)}/`;
const vivoScopedPath = /^ultra-craft\/vivo\/profile_[1-9][0-9]*\//u;
const profileKeyPattern = /^profile_[1-9][0-9]*$/u;

function object(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw Error('Unsupported profile configuration');
  return value;
}

function readRecords(db) {
  const records = db.prepare("SELECT * FROM json_store WHERE type IN ('profile','profileCbWidget','module') ORDER BY sort_id,id").all();
  const profiles = new Map(), widgets = new Map(), modules = new Map(), attachments = new Map();
  for (const row of records) {
    if (row.type === 'profile') profiles.set(row.id, row);
    if (row.type === 'module') modules.set(row.id, row);
    if (row.type === 'profileCbWidget') {
      if (!widgets.has(row.k1)) widgets.set(row.k1, []);
      widgets.get(row.k1).push(row);
    }
  }
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='file_store'").get()) {
    for (const row of db.prepare('SELECT * FROM file_store ORDER BY file_name,rowid').all()) {
      const id = Number(row.owner_id);
      if (!validId(id)) continue;
      if (!attachments.has(id)) attachments.set(id, []);
      attachments.get(id).push(row);
    }
  }
  return { profiles, widgets, modules, attachments };
}

function selectedModules(data, modules) {
  const excluded = new Set(nativeProfileExcludedModuleIds(data));
  return [...modules.keys()].filter(id => !excluded.has(id));
}

function stageModuleOrder(db, local) {
  const rows = db.prepare("SELECT id,sort_id FROM json_store WHERE type='module' ORDER BY sort_id,id").all();
  const present = new Set(rows.map(row => row.id));
  const order = [...local.modules.keys()].filter(id => present.has(id));
  let next = 0;
  const desired = rows.map(row => local.modules.has(row.id) ? order[next++] : row.id);
  if (desired.every((id,index) => id === rows[index].id)) return;
  const update = db.prepare("UPDATE json_store SET sort_id=? WHERE type='module' AND id=?");
  const positions = new Map(rows.map(row => [row.id,row.sort_id]));
  desired.forEach((id,index) => { if (positions.get(id) !== index) update.run(index,id); });
}

function fileStore(db) {
  db.exec("CREATE TABLE IF NOT EXISTS file_store(owner_id INTEGER,file_name TEXT NOT NULL,data BLOB,created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),PRIMARY KEY(owner_id,file_name))");
}

function insertRow(db, table, row, replace = false) {
  const entries = Object.entries(row);
  const names = entries.map(([key]) => identifier(key));
  const params = entries.map(() => '?');
  const updates = entries.filter(([key]) => key !== 'id').map(([key]) => `${identifier(key)}=excluded.${identifier(key)}`);
  const upsert = replace ? ` ON CONFLICT(id) DO UPDATE SET ${updates.join(',')}` : '';
  db.prepare(`INSERT INTO ${table}(${names.join(',')}) VALUES(${params.join(',')})${upsert}`).run(...entries.map(([,value]) => value));
}

function copyAttachments(db, ownerId, previous, next) {
  if (isDeepStrictEqual(previous,next)) return;
  fileStore(db);
  const remove = db.prepare('DELETE FROM file_store WHERE owner_id=? AND file_name IS ?');
  for (const row of previous) remove.run(ownerId,row.file_name);
  for (const row of next) insertRow(db,'file_store',row);
}

function localModuleData(source, previous, key) {
  const data = structuredClone(previous ?? source);
  for (const field of ['profiles',vivoProfileDisplays]) {
    const local = source?.[field] == null ? {} : object(source[field]);
    const mapping = data[field] == null ? {} : { ...object(data[field]) };
    if (!previous) {
      for (const other of Object.keys(mapping)) {
        if (other !== key && profileKeyPattern.test(other)) delete mapping[other];
      }
    }
    if (Object.hasOwn(local,key)) mapping[key] = local[key];
    else delete mapping[key];
    if (Object.keys(mapping).length || field === 'profiles' && data[field] != null) data[field] = mapping;
    else if (data[field] != null) delete data[field];
  }
  return data;
}

function stageProfile(db, local, saved, profileId) {
  const row = local.profiles.get(profileId);
  const previous = saved.profiles.get(profileId);
  const columns = object(JSON.parse(row.columns));
  columns.preferred = previous ? object(JSON.parse(previous.columns)).preferred : false;
  const profileData = object(JSON.parse(row.data));
  const included = new Set(selectedModules(profileData,local.modules));
  const removed = [...saved.modules.keys()].filter(id => !local.modules.has(id));
  if (removed.length) {
    profileData[profileModuleExclusionField] = [...new Set([...nativeProfileExcludedModuleIds(profileData),...removed])];
  }
  const sortId = previous?.sort_id ?? Math.max(-1,...[...saved.profiles.values()].map(profile => profile.sort_id)) + 1;
  if (!Number.isSafeInteger(sortId)) throw Error('Unsupported profile order');
  insertRow(db,'json_store',{...row,k1:previous ? previous.k1 : 'false',columns:JSON.stringify(columns),data:JSON.stringify(profileData),sort_id:sortId},!!previous);
  copyAttachments(db,profileId,saved.attachments.get(profileId)??[],local.attachments.get(profileId)??[]);

  const oldWidgets = saved.widgets.get(String(profileId)) ?? [];
  const nextWidgets = local.widgets.get(String(profileId)) ?? [];
  const previousIds = new Set(oldWidgets.map(widget => widget.id));
  const nextIds = new Set(nextWidgets.map(widget => widget.id));
  const removeWidget = db.prepare("DELETE FROM json_store WHERE id=? AND type='profileCbWidget' AND k1=?");
  for (const widget of oldWidgets.filter(widget => !nextIds.has(widget.id))) {
    copyAttachments(db,widget.id,saved.attachments.get(widget.id)??[],[]);
    removeWidget.run(widget.id,String(profileId));
  }
  for (const widget of nextWidgets) {
    insertRow(db,'json_store',widget,previousIds.has(widget.id));
    copyAttachments(db,widget.id,saved.attachments.get(widget.id)??[],local.attachments.get(widget.id)??[]);
  }

  const key = profileKey(profileId), prefix = vivoPrefix(profileId);
  const registered = [];
  const writeModule = db.prepare("UPDATE json_store SET data=? WHERE id=? AND type='module'");
  for (const id of new Set([...saved.modules.keys(),...included])) {
    const before = saved.modules.get(id);
    const after = included.has(id) ? local.modules.get(id) : undefined;
    const nextData = after ? object(JSON.parse(after.data)) : undefined;
    const previousData = before ? object(JSON.parse(before.data)) : undefined;
    const staged = localModuleData(nextData,previousData,key);
    if (!before) {
      insertRow(db,'json_store',{...after,data:JSON.stringify(staged)});
      registered.push(id);
      const attachments = (local.attachments.get(id)??[]).filter(file =>
        !vivoScopedPath.test(file.file_name) || isNativeVivoResource(file.file_name,prefix));
      copyAttachments(db,id,[],attachments);
      continue;
    }
    if (!isDeepStrictEqual(staged,previousData)) writeModule.run(JSON.stringify(staged),id);
    const resources = (records) => (records.attachments.get(id)??[]).filter(file => isNativeVivoResource(file.file_name,prefix));
    copyAttachments(db,id,resources(saved),after ? resources(local) : []);
  }
  if (registered.length) {
    const writeProfile = db.prepare("UPDATE json_store SET data=? WHERE id=? AND type='profile'");
    for (const profile of saved.profiles.values()) {
      if (profile.id === profileId || !local.profiles.has(profile.id)) continue;
      const data = object(JSON.parse(profile.data));
      const current = nativeProfileExcludedModuleIds(data);
      const excluded = [...new Set([...current,...registered])];
      if (excluded.length === current.length && excluded.every((id,index) => id === current[index])) continue;
      data[profileModuleExclusionField] = excluded;
      writeProfile.run(JSON.stringify(data),profile.id);
    }
  }
}

function defaultProfileIds(profiles) {
  return [...profiles.values()].filter(row => {
    const {preferred} = object(JSON.parse(row.columns));
    if (typeof preferred !== 'boolean') throw Error('Unsupported default profile setting');
    return preferred;
  }).map(row => row.id);
}

function setStagedDefault(db, profileId) {
  const profiles = db.prepare("SELECT id,k1,columns FROM json_store WHERE type='profile'").all();
  const update = db.prepare("UPDATE json_store SET k1=?,columns=? WHERE type='profile' AND id=?");
  for (const row of profiles) {
    const columns = object(JSON.parse(row.columns));
    const preferred = row.id === profileId;
    if (columns.preferred === preferred && (row.k1 === 'true') === preferred) continue;
    columns.preferred = preferred;
    update.run(String(preferred),JSON.stringify(columns),row.id);
  }
}

export async function stageSelectedProfile(current, applied, profileId, output) {
  if (!validId(profileId)) throw Error('Unknown profile');
  const currentBytes = await readClosedNativeFile(current);
  const appliedBytes = await readClosedNativeFile(applied);
  if (nativeProjectIdentity(current) !== nativeProjectIdentity(applied)) throw Error('Profile project belongs to another device');
  const temporary = `${output}.${randomUUID()}.stage`;
  await writeFile(temporary,appliedBytes,{mode:0o600,flag:'wx'});
  try {
    const source = new DatabaseSync(current,{readOnly:true}), target = new DatabaseSync(temporary);
    let deletedProfileIds;
    try {
      source.exec('PRAGMA trusted_schema=OFF');
      target.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE');
      const local = readRecords(source), saved = readRecords(target);
      if (!local.profiles.has(profileId)) throw Error('Unknown profile');
      const localDefaults = defaultProfileIds(local.profiles);
      if (localDefaults.length !== 1) throw Error('Choose exactly one default profile');
      const [defaultId] = localDefaults;
      if (defaultId !== profileId && !saved.profiles.has(defaultId)) throw Error('Save the new default profile before changing the startup profile');
      stageProfile(target,local,saved,profileId);
      stageModuleOrder(target,local);
      const beforeDefaults = defaultProfileIds(saved.profiles);
      if (beforeDefaults.length !== 1 || beforeDefaults[0] !== defaultId) setStagedDefault(target,defaultId);
      deletedProfileIds = [...saved.profiles.keys()].filter(id => !local.profiles.has(id));
      if (deletedProfileIds.length) {
        // Active automation rules are checked separately from the old project snapshot.
        removeNativeProfilesInTransaction(target,deletedProfileIds,{ignoreAutomationReferences:true});
      }
      if (target.prepare('PRAGMA foreign_key_check').all().length) throw Error('Profile references missing native records');
      target.exec('COMMIT');
    } finally {
      target.close();
      source.close();
    }
    previewNativeProfiles(temporary);
    await readClosedNativeFile(temporary);
    if (!(await readClosedNativeFile(current)).equals(currentBytes) || !(await readClosedNativeFile(applied)).equals(appliedBytes)) {
      throw Error('Project changed while preparing deployment');
    }
    await link(temporary,output);
    return {sourceRevision:createHash('sha256').update(currentBytes).digest('hex'),deletedProfileIds};
  } finally {
    await unlink(temporary);
  }
}

function comparable(row) {
  const { created_at, updated_at, ...record } = row;
  return record;
}

function compareProfile(records,id) {
  const profile = records.profiles.get(id);
  const data = profile ? object(JSON.parse(profile.data)) : {};
  const modules = profile ? selectedModules(data,records.modules) : [];
  const widgets = (records.widgets.get(String(id))??[]).map(row => ({
    record:comparable(row), files:(records.attachments.get(row.id)??[]).map(comparable),
  }));
  const key = profileKey(id), prefix = vivoPrefix(id);
  const bindings = modules.flatMap(moduleId => {
    const {data} = records.modules.get(moduleId);
    const config = object(JSON.parse(data));
    const binding = config.profiles?.[key], display = config[vivoProfileDisplays]?.[key];
    const files = (records.attachments.get(moduleId)??[]).filter(row => isNativeVivoResource(row.file_name,prefix)).map(comparable);
    return binding === undefined && display === undefined && !files.length ? [] : [{moduleId,binding,display,files}];
  }).sort((a,b) => a.moduleId-b.moduleId);
  return {widgets,modules,bindings};
}

function inspect(path) {
  const db = new DatabaseSync(path,{readOnly:true});
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    return readRecords(db);
  } finally { db.close(); }
}

export function profileChanges(current,applied) {
  const local = inspect(current), saved = inspect(applied);
  return [...local.profiles.keys()].map(profileId => {
    const next = compareProfile(local,profileId), previous = compareProfile(saved,profileId);
    return {
      profileId,
      widgetsChanged:!isDeepStrictEqual(next.widgets,previous.widgets),
      modulesChanged:!isDeepStrictEqual(next.modules,previous.modules),
      bindingsChanged:!isDeepStrictEqual(next.bindings,previous.bindings),
    };
  });
}
