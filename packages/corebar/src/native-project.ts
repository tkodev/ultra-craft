import {isNativeShortcutWidget} from './native-shortcuts.ts';
import {nativeProfileLayout} from './native-widget-catalog.ts';
import {validAppPackage} from './app-package.ts';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, chmod, stat, readFile, writeFile, unlink, link } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readClosedNativeFile } from './native-file.ts';
import { hasErrorCode, isRecord } from './record.ts';

type NativeRow = {
  id: number;
  type: string;
  k1: string | null;
  columns: string;
  data: string;
  sort_id: number;
};

interface InstalledApp {
  application: unknown;
  allowProfile: unknown;
  appName: unknown;
  icon: unknown;
}

function openProject(path: string, readOnly = true) {
  const db = new DatabaseSync(path, { readOnly });
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    const table = db.prepare("SELECT type FROM sqlite_master WHERE name='json_store'").get();
    if (table?.type !== 'table') throw new Error('Unsupported native project schema');
    const normalize = (sql: string) => sql.toLowerCase().replace(/\s+/g, '');
    const timestampTrigger = (name: string, table: string, key: string) => normalize(`CREATE TRIGGER ${name} AFTER UPDATE ON ${table} FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at BEGIN UPDATE ${table} SET updated_at = strftime('%s','now') WHERE ${key}; END`);
    const allowedTriggers = new Map([
      ['trg_json_store_updated', timestampTrigger('trg_json_store_updated', 'json_store', 'id = OLD.id')],
      ['trg_file_store_updated', timestampTrigger('trg_file_store_updated', 'file_store', 'owner_id = OLD.owner_id AND file_name = OLD.file_name')],
      ['trg_property_store_updated', timestampTrigger('trg_property_store_updated', 'property_store', 'property_name = OLD.property_name')],
    ]);
    for (const entry of db.prepare("SELECT type,name,sql FROM sqlite_master WHERE type IN ('view','trigger')").all()) {
      if (entry.type !== 'trigger' || typeof entry.name !== 'string' || typeof entry.sql !== 'string'
          || allowedTriggers.get(entry.name) !== normalize(entry.sql)) throw new Error('Unsupported native project schema');
    }
    const fields = db.prepare('PRAGMA table_info(json_store)').all().map(row => row.name);
    if (!['id', 'type', 'k1', 'columns', 'data', 'sort_id'].every(name => fields.includes(name))) throw new Error('Unsupported native project schema');
    if (countRows(db) > 5000) throw new Error('Native project is too large');
    return db;
  } catch (error) { db.close(); throw error; }
}
function countRows(db: DatabaseSync, type?: string) {
  const row = type === undefined
    ? db.prepare('SELECT count(*) AS count FROM json_store').get()
    : db.prepare('SELECT count(*) AS count FROM json_store WHERE type=?').get(type);
  if (typeof row?.count !== 'number') throw new Error('Invalid native project record count');
  return row.count;
}
function object(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 1048576) throw new Error('Invalid native project record');
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data)) throw new Error('Invalid native project record');
  return data;
}
export function summarizeNativeProject(path: string) {
  const db = openProject(path);
  try {
    const rows = db.prepare('SELECT id,type,k1,"columns",data,sort_id FROM json_store ORDER BY sort_id,id').all() as NativeRow[];
    const profiles = rows.filter(row => row.type === 'profile').map(row => {
      const attributes = object(row.columns);
      return { id: row.id, name: String(attributes.name ?? '').slice(0, 100), preferred: attributes.preferred === true, showName:typeof attributes.showName==='boolean'?attributes.showName:null, hasIcon:typeof attributes.icon==='string'&&attributes.icon.length>0,
        widgets: rows.filter(widget => widget.type === 'profileCbWidget' && widget.k1 === String(row.id)).map(widget => {
          const attributes = object(widget.columns), config = object(widget.data);
          const deployment = isRecord(config.deploymentData) ? config.deploymentData : undefined;
          const param = isRecord(deployment?.param) ? deployment.param : undefined;
          const type = deployment?.type;
          if (type != null && typeof type !== 'string') throw new Error('Invalid native widget type');
          const nativeType = type ?? '';
          return { id: widget.id, name: String(attributes.name || config.name || '').slice(0, 100), kind: String(attributes.widgetType ?? ''), nativeType, order: widget.sort_id,
            application:nativeType==='APPS'?deployment?.id:undefined,
            params:nativeType==='WEATHER'?{lat:param?.lat,lon:param?.lon}:nativeType==='SOUNDSCAPE'?{id:param?.id}:nativeType==='WORLD_TIME'?{offset:param?.offset,timeZone:config.timeZone}:nativeType==='TIMER'?{time:param?.time}:(nativeType.startsWith('SENSE_CUBE')||nativeType==='PC_BOOT')?{uid:param?.uid}:undefined,
            iconScale: (config.pluginUuid && ['PC_CONTROL','HOT_KEY_GROUP'].includes(nativeType) || isNativeShortcutWidget(attributes,config)) ? deployment?.iconScale : undefined, removable: true, editableName: nativeType !== 'APPS' };
        }) };
    });
    return { format: 'umpf-sqlite' as const, profiles, moduleCount: rows.filter(row => row.type === 'module').length };
  } finally { db.close(); }
}

export function nativeProjectIdentity(path: string) {
  const db = openProject(path);
  try {
    const rows = db.prepare("SELECT \"columns\" FROM json_store WHERE type='host'").all();
    if (rows.length !== 1) throw new Error('Expected one native host');
    const host = object(rows[0].columns);
    if (typeof host.sn !== 'string' || !host.sn) throw new Error('Missing native host identity');
    return host.sn;
  } finally { db.close(); }
}

export function removeNativeWidget(path: string, profileId: number, id: number) {
  if (!Number.isSafeInteger(profileId) || !Number.isSafeInteger(id)) throw new Error('Invalid widget');
  const db = openProject(path, false);
  try {
    const row = db.prepare("SELECT data FROM json_store WHERE id=? AND type='profileCbWidget' AND k1=?").get(id, String(profileId));
    if (!row) throw new Error('Unknown widget');
    // Keep module bindings and attachments for recovery; remove only this placement.
    db.prepare("DELETE FROM json_store WHERE id=? AND type='profileCbWidget' AND k1=?").run(id, String(profileId));
  } finally { db.close(); }
}

export function addNativeAppWidget(path: string, profileId: number, app: InstalledApp) {
  if (!Number.isSafeInteger(profileId) || !validAppPackage(app?.application)
      || app.allowProfile !== true || typeof app.appName !== 'string' || !app.appName || app.appName.length > 200
      || typeof app.icon !== 'string' || app.icon.length > 2048) throw new Error('Unsupported installed app');
  const db = openProject(path, false);
  try {
    if (!db.prepare("SELECT id FROM json_store WHERE type='profile' AND id=?").get(profileId)) throw new Error('Unknown profile');
    const widgets = db.prepare("SELECT data,sort_id FROM json_store WHERE type='profileCbWidget' AND k1=?").all(String(profileId)) as Pick<NativeRow, 'data' | 'sort_id'>[];
    if (widgets.some(w => {
      const { deploymentData } = object(w.data);
      return isRecord(deploymentData) && deploymentData.id === app.application;
    })) throw new Error('This app is already on the profile');
    const layout=nativeProfileLayout(path).find(p=>p.profileId===profileId);
    if(layout?.unknownSize)throw new Error('Cannot add a widget while the profile contains a widget of unknown size');
    if(!layout?.canAdd)throw new Error('The CoreBAR homescreen supports five widget slots; Clock uses two');
    const order = widgets.length ? Math.max(...widgets.map(w => w.sort_id)) + 1 : 0;
    if (!Number.isSafeInteger(order)) throw new Error('Invalid widget order');
    db.prepare('INSERT INTO json_store(type,k1,"columns",data,sort_id) VALUES(?,?,?,?,?)').run('profileCbWidget', String(profileId),
      JSON.stringify({name:'',icon:'',widgetType:'app',uid:randomUUID().replaceAll('-','').slice(0,16)}),
      JSON.stringify({name:app.appName,iconUrl:app.icon,package:app.application,type:'APPS',deploymentData:{id:app.application,type:'APPS'},ultraCraft:{created:true}}),order);
  } finally { db.close(); }
}
// Static desktop-serializer reconstruction. This is not a deployment or restore API.
export function previewNativeProfiles(path: string) {
  const db = openProject(path);
  try {
    const rows = db.prepare('SELECT id,type,k1,"columns",data,sort_id FROM json_store ORDER BY sort_id ASC').all() as NativeRow[];
    const profiles = rows.filter(row => row.type === 'profile');
    const widgets = rows.filter(row => row.type === 'profileCbWidget');
    const modules = rows.filter(row => row.type === 'module');
    const profileIds = new Set(profiles.map(row => String(row.id)));
    if (!profiles.length || widgets.some(row => row.k1 === null || !profileIds.has(row.k1))) throw new Error('Incomplete native profile relationships');
    const warnings: string[] = [];
    const ordered = (list: NativeRow[]) => {
      const positions = new Set<number>();
      for (const row of list) {
        if (!Number.isSafeInteger(row.id) || row.id <= 0 || !Number.isSafeInteger(row.sort_id)) throw new Error('Invalid native record order or ID');
        if (positions.has(row.sort_id) && !warnings.includes('Equal sort_id values have unspecified ordering in the official query.')) {
          warnings.push('Equal sort_id values have unspecified ordering in the official query.');
        }
        positions.add(row.sort_id);
      }
      return list;
    };
    const data = ordered(profiles).map(row => {
      const attributes = object(row.columns);
      if (typeof attributes.name !== 'string' || typeof attributes.icon !== 'string'
          || typeof attributes.preferred !== 'boolean' || typeof attributes.showName !== 'boolean') {
        throw new Error('Unsupported native profile attributes');
      }
      const id = `profile_${row.id}`;
      return {
        id, name: attributes.name, showName: attributes.showName, icon: attributes.icon,
        iconScale: 100, default: attributes.preferred,
        widget: ordered(widgets.filter(widget => widget.k1 === String(row.id))).map(widget => {
          const deployment = object(widget.data).deploymentData;
          if (!isRecord(deployment)) throw new Error('Missing native widget deployment data');
          return deployment;
        }),
        module: ordered(modules).flatMap(module => {
          const { profiles } = object(module.data);
          const binding = isRecord(profiles) ? profiles[id] : undefined;
          const config = isRecord(binding) ? binding.deployConfig : undefined;
          if (config == null) return [];
          if (typeof config !== 'object') throw new Error('Unsupported native module configuration');
          if (!Object.keys(config).length) return [];
          const attributes = object(module.columns);
          if (typeof attributes.productId !== 'number' || !Number.isSafeInteger(attributes.productId) || typeof attributes.sn !== 'string' || !attributes.sn) {
            throw new Error('Unsupported native module identity');
          }
          return [{ productId: attributes.productId, serialNo: attributes.sn, config }];
        }),
      };
    });
    return {
      format: 'ultra-craft-profile-preview' as const, version: 1, deploymentReady: false, restorableBackup: false, warnings,
      limitations: ['Matched one desktop-generated baseline payload; other project schemas remain unverified.',
        'Gateway configuration, integrations, automation, and file uploads are excluded.',
        'Device readback, external changes, and physical restore are not verified.'],
      request: { act: 1108, data },
    };
  } finally { db.close(); }
}

export function renameNativeProfile(path: string, id: number, name: string) {
  if (!Number.isSafeInteger(id) || typeof name !== 'string' || !name.trim() || name.length > 100) throw new Error('Invalid profile name');
  const db = openProject(path, false);
  try {
    const row = db.prepare('SELECT "columns" FROM json_store WHERE id=? AND type=?').get(id, 'profile');
    if (!row) throw new Error('Unknown native profile');
    const attributes = object(row.columns); attributes.name = name.trim();
    db.prepare('UPDATE json_store SET "columns"=? WHERE id=? AND type=?').run(JSON.stringify(attributes), id, 'profile');
  } finally { db.close(); }
}

export function reorderNativeWidgets(path: string, profileId: number, ids: number[]) {
  if (!Number.isSafeInteger(profileId) || !Array.isArray(ids) || !ids.every(Number.isSafeInteger) || new Set(ids).size !== ids.length) throw new Error('Invalid widget order');
  const db = openProject(path, false);
  try {
    const current = db.prepare('SELECT id FROM json_store WHERE type=? AND k1=?').all('profileCbWidget', String(profileId)).map(row => row.id);
    if (current.length !== ids.length || current.some(id => typeof id !== 'number' || !ids.includes(id))) throw new Error('Widget order must preserve every native widget');
    db.exec('BEGIN IMMEDIATE');
    try {
      const update = db.prepare('UPDATE json_store SET sort_id=? WHERE id=? AND type=? AND k1=?');
      ids.forEach((id, index) => update.run(index, id, 'profileCbWidget', String(profileId)));
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
}
export function renameNativeWidget(path: string, id: number, name: string) {
  if (!Number.isSafeInteger(id) || typeof name !== 'string' || !name.trim() || name.length > 100) throw new Error('Invalid widget name');
  const db = openProject(path, false);
  try {
    const row = db.prepare('SELECT "columns",data FROM json_store WHERE id=? AND type=?').get(id, 'profileCbWidget');
    if (!row) throw new Error('Unknown native widget');
    const attributes = object(row.columns), data = object(row.data);
    const deployment = isRecord(data.deploymentData) ? data.deploymentData : undefined;
    if (deployment?.type === 'APPS') throw new Error('App labels are provided by the installed app');
    attributes.name = name.trim(); data.name = name.trim();
    if (deployment) deployment.name = name.trim();
    db.prepare('UPDATE json_store SET "columns"=?,data=? WHERE id=? AND type=?').run(JSON.stringify(attributes), JSON.stringify(data), id, 'profileCbWidget');
  } finally { db.close(); }
}

export const profileModuleExclusionField = 'ultraCraftExcludedModuleIds';

export function nativeProfileExcludedModuleIds(data: Record<string, unknown>): number[] {
  const ids = data[profileModuleExclusionField];
  if (ids === undefined) return [];
  if (!Array.isArray(ids) || !ids.every((id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0)) {
    throw new Error('Unsupported profile module membership');
  }
  return ids;
}

export function createNativeProfile(path: string, name: string) {
  if (typeof name !== 'string' || !name.trim() || name.length > 100) throw new Error('Invalid profile name');
  const db = openProject(path, false);
  try {
    const count = countRows(db, 'profile');
    if (count >= 50) throw new Error('Native profile limit reached');
    const preferred = count === 0;
    const excluded = db.prepare("SELECT id FROM json_store WHERE type='module'").all().map(row => row.id);
    db.prepare('INSERT INTO json_store(type,k1,"columns",data,sort_id) VALUES(?,?,?,?,?)').run('profile', String(preferred),
      JSON.stringify({ name: name.trim(), icon: '', preferred, showName: true }),
      JSON.stringify({ moduleConfigList: [], widgetConfigList: [], [profileModuleExclusionField]: excluded }), count);
  } finally { db.close(); }
}
export function setNativeDefaultProfile(path: string, id: number) {
  if (!Number.isSafeInteger(id)) throw new Error('Invalid native profile ID');
  const db = openProject(path, false);
  try {
    const rows = db.prepare('SELECT id,"columns" FROM json_store WHERE type=?').all('profile');
    if (!rows.some(row => row.id === id)) throw new Error('Unknown native profile');
    db.exec('BEGIN IMMEDIATE');
    try {
      const update = db.prepare('UPDATE json_store SET k1=?,"columns"=? WHERE id=? AND type=?');
      for (const row of rows) {
        const attributes = object(row.columns); attributes.preferred = row.id === id;
        update.run(String(attributes.preferred), JSON.stringify(attributes), row.id, 'profile');
      }
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
}

export function createNativeProject(source: string | null | undefined, workingCopy: string) {
  let initializing: Promise<void> | null = null;
  const ensure = async () => {
    if (!source) throw new Error('Configure NATIVE_PROJECT_FILE first');
    if (!initializing) initializing = (async () => {
      await mkdir(dirname(workingCopy), { recursive: true, mode: 0o700 });
      const exists = await stat(workingCopy).catch((error: unknown) => { if (!hasErrorCode(error, 'ENOENT')) throw error; });
      if (!exists) {
        const bytes = await readClosedNativeFile(source);
        const temporary = `${workingCopy}.${randomUUID()}.import`;
        try {
          await writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 });
          summarizeNativeProject(temporary);
          // Publish only a complete, validated copy, without replacing an existing editor.
          try { await link(temporary, workingCopy); }
          catch (error) { if (!hasErrorCode(error, 'EEXIST')) throw error; }
        } finally { await unlink(temporary).catch(() => {}); }
      }
      await chmod(workingCopy, 0o600);
      summarizeNativeProject(workingCopy);
    })().catch(error => { initializing = null; throw error; });
    return initializing;
  };
  return {
    async path() { await ensure(); return workingCopy; },
    async summary() { await ensure(); return summarizeNativeProject(workingCopy); },
    async create(name: string) { await ensure(); createNativeProfile(workingCopy, name); return summarizeNativeProject(workingCopy); },
    async setDefault(id: number) { await ensure(); setNativeDefaultProfile(workingCopy, id); return summarizeNativeProject(workingCopy); },
    async rename(id: number, name: string) { await ensure(); renameNativeProfile(workingCopy, id, name); return summarizeNativeProject(workingCopy); },
    async reorder(profileId: number, ids: number[]) { await ensure(); reorderNativeWidgets(workingCopy, profileId, ids); return summarizeNativeProject(workingCopy); },
    async renameWidget(id: number, name: string) { await ensure(); renameNativeWidget(workingCopy, id, name); return summarizeNativeProject(workingCopy); },
    async removeWidget(profileId: number, id: number) { await ensure(); removeNativeWidget(workingCopy, profileId, id); return summarizeNativeProject(workingCopy); },
    async addApp(profileId: number, app: InstalledApp) { await ensure(); addNativeAppWidget(workingCopy, profileId, app); return summarizeNativeProject(workingCopy); },
    async export() {
      await ensure();
      const temporary = `${workingCopy}.${randomUUID()}.export`;
      try {
        await writeFile(temporary, await readClosedNativeFile(workingCopy), { flag: 'wx', mode: 0o600 });
        const db = openProject(temporary, false);
        try {
          for (const row of db.prepare('SELECT id,"columns" FROM json_store WHERE type=?').all('host')) {
            const attributes = object(row.columns); attributes.token = '';
            db.prepare('UPDATE json_store SET "columns"=? WHERE id=?').run(JSON.stringify(attributes), row.id);
          }
          // Erase old credential bytes from free pages in the downloadable copy.
          db.exec('VACUUM');
        } finally { db.close(); }
        return await readFile(temporary);
      } finally { await unlink(temporary).catch(() => {}); }
    },
  };
}

// Conservative reference scan: unknown references block removal rather than being discarded.
export function nativeAppReferences(path: string, packageName: string){
 if(!validAppPackage(packageName))throw new Error('Invalid app package');const db=openProject(path);
 function soundReference(value: unknown,depth=0): boolean{
  if(depth>100)throw new Error('Native action nesting is too deep');
  if(!value||typeof value!=='object')return false;
  if(isRecord(value) && (value.type === 'SOUND_SCAPE' || value.type === 'SOUNDSCAPE'))return true;
  return Object.values(value).some(child=>soundReference(child,depth+1));
 }
 try{return (db.prepare('SELECT type,columns,data FROM json_store').all() as Pick<NativeRow, 'type' | 'columns' | 'data'>[]).filter(row=>
  [row.columns,row.data].some(value=>typeof value==='string'&&value.includes(packageName))
  ||packageName==='com.ultrabar.whitenoise'&&soundReference(JSON.parse(row.data))
 ).map(row=>row.type);}finally{db.close();}
}
