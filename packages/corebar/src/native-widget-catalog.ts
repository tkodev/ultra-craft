import {worldClockPresets} from './constants/world-clock.ts';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {nativeProfileExcludedModuleIds,summarizeNativeProject} from './native-project.ts';
import {isRecord} from './record.ts';

const CAPACITY = 5, SENSE_CUBE_PRODUCT = 268435460, PC_BOOT_PRODUCT = 268435461;

interface WidgetField {
  key: string;
  label: string;
  type: 'text' | 'select';
  required: boolean;
  default?: string;
  options?: { value: string; label: string }[];
}

interface WidgetDefinition {
  type: string;
  name: string;
  typeId: string;
  slots: number;
  fields: WidgetField[];
  moduleProduct?: number;
  hostMetric?: boolean;
  extra?: string;
  icon?: string;
}

interface WidgetOptions {
  params?: Record<string, unknown>;
  name?: string;
}

type ValidatedParams =
  | { kind: 'none' }
  | { kind: 'sound'; id: string; label: string }
  | { kind: 'module'; uid: string }
  | { kind: 'world-time'; offset: string; timeZone: string }
  | { kind: 'weather'; lat: string; lon: string }
  | { kind: 'timer'; time: string };

type WidgetRow = { id: number; columns: string; data: string; sort_id: number };

// Desktop :/file/white_noise_sound_list.json, loaded by WhiteNoiseEditor::loadSoundList.
const SOUNDS = [
  'Moonlit Serenade', "The Leviathan's Whisper", 'Hearth’s Lullaby', 'Dusktide',
  'HissBubble', 'Sonata of Sunrise', 'Serenade of Droplets',
].map((label,index) => ({value:`sys.app.soundscape.${index + 1}`,label}));
export function nativeWhiteNoiseSounds(){return structuredClone(SOUNDS);}
// Desktop CoreBarCardBasic* / CoreBarCardMDSceneCube serializers, arm64 1.0.1.0.
// LineOS 1.0.9.9 layout roots: TIME 542dp; these other cards 261dp.
const DEFINITIONS: WidgetDefinition[] = [
  {type:'TIME', name:'Clock', typeId:'clock', slots:2, fields:[]},
  {type:'WORLD_TIME', name:'World Clock', typeId:'worldClock', slots:1, fields:[
    {key:'offset', label:'UTC offset (GMT+H:MM)', type:'text', required:true, default:'GMT+0:00'},
    {key:'timeZone', label:'Timezone label', type:'text', required:false, default:'UTC'},
  ]},
  {type:'WEATHER', name:'Weather', typeId:'accuWeather', slots:1, fields:[
    {key:'lat',label:'Latitude (−90 to 90)',type:'text',required:true},
    {key:'lon',label:'Longitude (−180 to 180)',type:'text',required:true},
  ]},
  {type:'TIMER', name:'Timer', typeId:'timer', slots:1, fields:[
    {key:'time', label:'Duration (H:M:S)', type:'text', required:true, default:'0:1:0'},
  ]},
  {type:'SOUNDSCAPE', name:'White Noise', typeId:'whiteNoise', slots:1, fields:[
    {key:'id',label:'Sound',type:'select',required:true,default:SOUNDS[0].value,options:SOUNDS},
  ]},
  {type:'PC_BOOT',typeId:'pcBootCard',name:'PC Boot',slots:1,moduleProduct:PC_BOOT_PRODUCT,extra:'',icon:':/profile/image/icon_md_pc_boot_card.png',fields:[{key:'uid',label:'PC Boot module',type:'select',required:true}]},
  ...[
    ['SENSE_CUBE','senseCubeTempAndHu','Temp & Humidity','temp_hu'],
    ['SENSE_CUBE_TEMP','senseCubeTemp','Temp','temp'],
    ['SENSE_CUBE_HUM','senseCubeHum','Humidity','hum'],
    ['SENSE_CUBE_ALS','senseCubeAls','ALS','als'],
    ['SENSE_CUBE_AUDIO','senseCubeSound','Sound','sound_level'],
    ['SENSE_CUBE_RADAR','senseCubeRadar','Presence','radar'],
  ].map(([type,typeId,label,icon]) => ({type,typeId,name:`Sense Cube ${label} Sensor`,slots:1,moduleProduct:SENSE_CUBE_PRODUCT,
    icon:`:/profile/image/icon_md_sense_cube_${icon}.png`, fields:[{key:'uid',label:'Sense Cube',type:'select' as const,required:true}]})),
  ...[['CPU','CPU Usage','cpu'],['MEMORY','Memory Usage','memory'],['STORAGE','Storage Usage','hard_disk'],['NETWORK','Network Speed','network_speed']]
    .map(([type,name,icon])=>({type,typeId:'cpuUsage',name,slots:1,hostMetric:true,icon:`:/profile/image/icon_pc_${icon}.png`,fields:[]})),
];
const BY_TYPE = new Map(DEFINITIONS.map(def => [def.type,def]));
const SIZES = new Map<string, number>([...DEFINITIONS.map(def => [def.type,def.slots] as const), ['APPS',1], ['PC_CONTROL',1], ['HOT_KEY_GROUP',1], ['SCENE',1],
  ...['LIGHT','LIGHT_TEMP','LIGHT_HS','LIGHT_HS_TEMP','SWITCH','AC','CURTAIN','CURTAIN_SWITCH','FAN','TEMPERATURE_SENSOR','HUMIDITY_SENSOR'].map(type=>[type,1] as const)]);

function object(value: unknown) {
  if (!isRecord(value)) throw new Error('Invalid widget configuration');
  return value;
}
function readObject(raw: unknown) {
  if (typeof raw !== 'string') throw new Error('Invalid widget configuration');
  return object(JSON.parse(raw));
}
function open(path: string, readOnly = true) {
  summarizeNativeProject(path);
  const db = new DatabaseSync(path,{readOnly});
  db.exec('PRAGMA trusted_schema=OFF');
  return db;
}
function modules(db: DatabaseSync, productId = SENSE_CUBE_PRODUCT) {
  return db.prepare("SELECT id,columns FROM json_store WHERE type='module' ORDER BY id").all().flatMap(row => {
    const attrs = readObject(row.columns);
    return attrs.productId === productId ? [{value:String(row.id),label:String(attrs.name || (productId===PC_BOOT_PRODUCT?'PC Boot':'Sense Cube'))}] : [];
  });
}
export function nativeWidgetCatalog(path: string) {
  const db = open(path);
  try {
    return DEFINITIONS.map(def => ({type:def.type,name:def.name,slots:def.slots,...(def.type==='WORLD_TIME'?{presets:structuredClone(worldClockPresets)}:{}),
      fields:def.fields.map(field => ({...field,...(field.key === 'uid' ? {options:modules(db,def.moduleProduct)} : {})}))}));
  } finally { db.close(); }
}
function rowsForProfile(db: DatabaseSync, profileId: number) {
  return db.prepare("SELECT id,columns,data,sort_id FROM json_store WHERE type='profileCbWidget' AND k1=? ORDER BY sort_id,id").all(String(profileId)) as WidgetRow[];
}
function layout(rows: WidgetRow[]) {
  let usedSlots = 0, unknownSize = false;
  for (const row of rows) {
    const { deploymentData } = readObject(row.data);
    const slots = isRecord(deploymentData) && typeof deploymentData.type === 'string'
      ? SIZES.get(deploymentData.type) : undefined;
    if (slots === undefined) unknownSize = true;
    else usedSlots += slots;
  }
  return {usedSlots,capacity:CAPACITY,unknownSize,canAdd:!unknownSize && usedSlots < CAPACITY};
}
export function nativeProfileLayout(path: string) {
  const db = open(path);
  try {
    return (db.prepare("SELECT id FROM json_store WHERE type='profile' ORDER BY sort_id,id").all() as Pick<WidgetRow, 'id'>[])
      .map(row => ({profileId:row.id,...layout(rowsForProfile(db,row.id))}));
  } finally { db.close(); }
}
function validatedName(name: unknown) {
  if (typeof name !== 'string' || name.length > 100 || /[\u0000-\u001f]/u.test(name)) throw new Error('Invalid widget name');
  return name.trim();
}
function validateParams(db: DatabaseSync, profileId: number, def: WidgetDefinition, params: Record<string, unknown>, current: Record<string, unknown> = {}): ValidatedParams {
  object(params);
  const allowed = new Set(def.fields.map(field => field.key));
  if (Object.keys(params).some(key => !allowed.has(key))) throw new Error('Unsupported widget parameter');
  const values = {...current,...params};
  if (def.type === 'SOUNDSCAPE') {
    const sound = SOUNDS.find(sound => sound.value === values.id);
    if (!sound) throw new Error('Choose a supported White Noise sound');
    return {kind:'sound',id:sound.value,label:sound.label};
  }
  if (def.moduleProduct) {
    if (typeof values.uid !== 'string' || !modules(db,def.moduleProduct).some(module => module.value === values.uid)) throw new Error(`Choose an existing ${def.type==='PC_BOOT'?'PC Boot':'Sense Cube'} module`);
    const profile = db.prepare("SELECT data FROM json_store WHERE type='profile' AND id=?").get(profileId);
    if (!profile) throw new Error('Unknown profile');
    if (nativeProfileExcludedModuleIds(readObject(profile.data)).includes(Number(values.uid))) throw new Error('Add this module to the current profile before using it in a widget');
    return {kind:'module',uid:values.uid};
  }
  if (def.type === 'WORLD_TIME') {
    const { offset } = values;
    const match = typeof offset === 'string' ? /^GMT([+-])(\d{1,2}):([0-5]\d)$/u.exec(offset) : null;
    if (typeof offset !== 'string' || !match || Number(match[2]) > 14 || (Number(match[2]) === 14 && Number(match[3]) !== 0)) throw new Error('Invalid UTC offset; use GMT+H:MM or GMT-H:MM');
    const timeZone = values.timeZone ?? offset;
    if (typeof timeZone !== 'string' || !timeZone.trim() || timeZone.length > 100 || /[\u0000-\u001f]/u.test(timeZone)) throw new Error('Invalid timezone label');
    // The desktop uses an exact combo-box data match, including vendor spaces.
    const presets=worldClockPresets.filter(preset=>preset.timeZone.trim()===timeZone.trim()&&preset.offset===offset);
    return {kind:'world-time',offset,timeZone:presets.length===1?presets[0].timeZone:timeZone.trim()};
  }
  if (def.type === 'WEATHER') {
    function coordinate(key: 'lat' | 'lon', limit: number) {
      const value = values[key];
      if (typeof value !== 'string' || value.length > 32 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/u.test(value.trim()) || !Number.isFinite(Number(value)) || Math.abs(Number(value)) > limit) throw new Error(`Invalid Weather ${key === 'lat' ? 'latitude' : 'longitude'}`);
      return value.trim();
    }
    return {kind:'weather',lat:coordinate('lat',90),lon:coordinate('lon',180)};
  }
  if (def.type === 'TIMER') {
    const match = typeof values.time === 'string' && /^(\d{1,2}):([0-5]?\d):([0-5]?\d)$/u.exec(values.time);
    if (!match || !match.slice(1).some(value => Number(value) > 0)) throw new Error('Invalid timer duration; use H:M:S (up to 99:59:59)');
    return {kind:'timer',time:match.slice(1).map(Number).join(':')};
  }
  return {kind:'none'};
}
function applyParams(def: WidgetDefinition, data: Record<string, unknown>, deployment: Record<string, unknown>, values: ValidatedParams) {
  if (def.type === 'TIME') return;
  const param = deployment.param === undefined ? {} : object(deployment.param);
  if (values.kind === 'sound') {
    data.soundId = values.id;
    data.soundName = values.label;
    deployment.param = {...param,id:values.id};
  } else if (values.kind === 'module') {
    data.moduleUid = values.uid;
    deployment.param = {...param,uid:values.uid};
  } else if (values.kind === 'world-time') {
    data.timeZone = values.timeZone;
    data.offset = values.offset;
    deployment.param = {...param,offset:values.offset};
  } else if (values.kind === 'weather') {
    data.latitude = values.lat;
    data.longitude = values.lon;
    deployment.param = {...param,lat:values.lat,lon:values.lon};
  } else if (values.kind === 'timer') {
    [data.hour,data.min,data.sec] = values.time.split(':').map(Number);
    deployment.param = {...param,time:values.time};
  }
}
function currentParams(def: WidgetDefinition, data: Record<string, unknown>, deployment: Record<string, unknown>) {
  const param = isRecord(deployment.param) ? deployment.param : {};
  if (def.type === 'WORLD_TIME') return {offset:param.offset,timeZone:data.timeZone};
  if (def.type === 'TIMER') return {time:param.time};
  if (def.type === 'WEATHER') return {lat:param.lat,lon:param.lon};
  if (def.type === 'SOUNDSCAPE') return {id:param.id};
  if (def.moduleProduct) return {uid:param.uid};
  return {};
}
function transaction(path: string, edit: (db: DatabaseSync) => void) {
  const db = open(path,false);
  try {
    db.exec('BEGIN IMMEDIATE');
    try { edit(db); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
  return summarizeNativeProject(path);
}
export function addNativeWidget(path: string, {profileId,type,params = {},name}: WidgetOptions & { profileId?: number; type?: string } = {}) {
  const def = type === undefined ? undefined : BY_TYPE.get(type);
  if (!def) throw new Error('Unsupported native widget type');
  if (profileId === undefined || !Number.isSafeInteger(profileId) || profileId <= 0) throw new Error('Invalid profile');
  const label = name === undefined ? def.name : validatedName(name);
  return transaction(path,db => {
    if (!db.prepare("SELECT id FROM json_store WHERE type='profile' AND id=?").get(profileId)) throw new Error('Unknown profile');
    const rows = rowsForProfile(db,profileId), currentLayout = layout(rows);
    if (currentLayout.unknownSize) throw new Error('Cannot add a widget while the profile contains a widget of unknown size');
    if (currentLayout.usedSlots + def.slots > CAPACITY) throw new Error('The CoreBAR homescreen supports five widget slots; Clock uses two');
    const values = validateParams(db,profileId,def,params);
    const uid = randomUUID().replaceAll('-','').slice(0,16);
    const attrs = {icon:'',name:label,uid,widgetType:def.hostMetric?'pcCtrl':def.icon ? 'module' : 'basic'};
    const deployment: Record<string, unknown> = {id:def.type === 'TIME' ? randomUUID().replaceAll('-','').slice(0,16) : uid,type};
    const data: Record<string, unknown> = {typeId:def.typeId,deploymentData:deployment};
    if (def.icon) Object.assign(data,{...(def.hostMetric?{extCmd:type,iconScale:50}:{extra:def.extra??type}),icon:def.icon,name:label});
    if (!['TIME','SOUNDSCAPE','WEATHER'].includes(def.type)) deployment.name = def.hostMetric?label:def.icon ? '' : label;
    if(def.hostMetric)Object.assign(deployment,{icon:'',iconScale:50});
    if (def.type === 'TIMER') data.name = label;
    applyParams(def,data,deployment,values);
    const order = rows.length ? Math.max(...rows.map(row => row.sort_id)) + 1 : 0;
    if (!Number.isSafeInteger(order)) throw new Error('Invalid widget order');
    db.prepare('INSERT INTO json_store(type,k1,"columns",data,sort_id) VALUES(?,?,?,?,?)')
      .run('profileCbWidget',String(profileId),JSON.stringify(attrs),JSON.stringify(data),order);
  });
}
export function configureNativeWidget(path: string, {id,params = {},name}: WidgetOptions & { id?: number } = {}) {
  if (id === undefined || !Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid widget');
  if (name !== undefined) name = validatedName(name);
  return transaction(path,db => {
    const row = db.prepare("SELECT k1,columns,data FROM json_store WHERE type='profileCbWidget' AND id=?").get(id);
    if (!row) throw new Error('Unknown widget');
    const attrs = readObject(row.columns), data = readObject(row.data);
    const deployment = data.deploymentData;
    const def = isRecord(deployment) && typeof deployment.type === 'string' ? BY_TYPE.get(deployment.type) : undefined;
    if (!def || data.typeId !== def.typeId) throw new Error('Unsupported native widget configuration');
    if(def.hostMetric&&(attrs.widgetType!=='pcCtrl'||data.extCmd!==def.type))throw new Error('Inconsistent native host metrics widget');
    if (!isRecord(deployment) || typeof deployment.id !== 'string' || !deployment.id) throw new Error('Missing native widget identity');
    const values = validateParams(db,Number(row.k1),def,params,currentParams(def,data,deployment));
    applyParams(def,data,deployment,values);
    if (name !== undefined) {
      attrs.name = name;
      if (def.icon || def.type === 'TIMER') data.name = name;
      if (def.hostMetric || def.type === 'WORLD_TIME' || def.type === 'TIMER') deployment.name = name;
    }
    db.prepare('UPDATE json_store SET "columns"=?,data=? WHERE id=?').run(JSON.stringify(attrs),JSON.stringify(data),id);
  });
}
