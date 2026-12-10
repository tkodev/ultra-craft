import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {addNativeWidget,configureNativeWidget,nativeWidgetCatalog,nativeProfileLayout} from '@ultra-craft/corebar/native-widget-catalog';
import {nativeMetricTypes} from '../metrics/native-metrics.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'ultra-craft-widgets-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'test.umpf'), db = new DatabaseSync(path);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,"columns" TEXT,data TEXT,sort_id INTEGER)');
  const insert = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  insert.run(1,'profile','',JSON.stringify({name:'Home'}),'{}',0);
  insert.run(8,'module','',JSON.stringify({productId:268435460,name:'Desk Cube'}),'{}',0);
  insert.run(9,'module','',JSON.stringify({productId:268435457,name:'Dot Key'}),'{}',1);
  db.close();
  return path;
}
function records(path) {
  const db = new DatabaseSync(path,{readOnly:true});
  try { return db.prepare("SELECT * FROM json_store WHERE type='profileCbWidget' ORDER BY sort_id,id").all().map(row => ({...row,columns:JSON.parse(row.columns),data:JSON.parse(row.data)})); }
  finally { db.close(); }
}
function updateRecord(path,id,data,columns) {
  const db = new DatabaseSync(path);
  try { db.prepare('UPDATE json_store SET data=?,columns=? WHERE id=?').run(JSON.stringify(data),JSON.stringify(columns),id); }
  finally { db.close(); }
}

test('PC Boot tiles require a matching module and preserve editor/deployment references when retargeted',t=>{
 const path=fixture(t);assert.deepEqual(nativeWidgetCatalog(path).find(d=>d.type==='PC_BOOT').fields[0].options,[]);
 for(const uid of ['8','9','99'])assert.throws(()=>addNativeWidget(path,{profileId:1,type:'PC_BOOT',params:{uid}}),/existing PC Boot/);
 const db=new DatabaseSync(path),put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');for(const id of [10,11])put.run(id,'module','',JSON.stringify({productId:268435461,name:`PC ${id}`}),'{"keep":true}',id);db.close();
 assert.deepEqual(nativeWidgetCatalog(path).find(d=>d.type==='PC_BOOT').fields[0].options,[{value:'10',label:'PC 10'},{value:'11',label:'PC 11'}]);
 addNativeWidget(path,{profileId:1,type:'PC_BOOT',params:{uid:'10'}});const card=records(path)[0];assert.equal(card.columns.widgetType,'module');assert.equal(card.data.typeId,'pcBootCard');assert.equal(card.data.extra,'');assert.equal(card.data.moduleUid,'10');assert.deepEqual(card.data.deploymentData,{id:card.columns.uid,type:'PC_BOOT',name:'',param:{uid:'10'}});assert.equal(nativeProfileLayout(path)[0].usedSlots,1);
 card.data.opaque={keep:true};card.data.deploymentData.param.opaque=true;updateRecord(path,card.id,card.data,card.columns);const view=configureNativeWidget(path,{id:card.id,params:{uid:'11'}});const updated=records(path)[0];assert.equal(updated.data.moduleUid,'11');assert.equal(updated.data.deploymentData.id,card.columns.uid);assert.deepEqual(updated.data.deploymentData.param,{uid:'11',opaque:true});assert.deepEqual(updated.data.opaque,{keep:true});assert.deepEqual(view.profiles[0].widgets[0].params,{uid:'11'});
 const before=records(path);assert.throws(()=>configureNativeWidget(path,{id:card.id,params:{uid:'8'}}),/existing PC Boot/);assert.deepEqual(records(path),before);
});

test('native Mac telemetry cards retain the desktop pcCtrl metadata and fit one slot each',t=>{
 const path=fixture(t);assert.deepEqual(nativeMetricTypes(path),[]);for(const type of ['CPU','MEMORY','STORAGE','NETWORK'])addNativeWidget(path,{profileId:1,type});const cards=records(path);assert.equal(nativeProfileLayout(path)[0].usedSlots,4);assert.deepEqual(nativeMetricTypes(path),['CPU','MEMORY','STORAGE','NETWORK']);
 for(const card of cards){assert.equal(card.columns.widgetType,'pcCtrl');assert.equal(card.data.typeId,'cpuUsage');assert.equal(card.data.extCmd,card.data.deploymentData.type);assert.deepEqual(card.data.deploymentData,{id:card.columns.uid,type:card.data.extCmd,name:card.columns.name,icon:'',iconScale:50});assert.equal(card.data.iconScale,50);}
 const card=cards[0];card.data.future='retained';card.data.deploymentData.future='retained';updateRecord(path,card.id,card.data,card.columns);configureNativeWidget(path,{id:card.id,name:'Mac CPU'});let changed=records(path)[0];assert.equal(changed.data.name,'Mac CPU');assert.equal(changed.data.deploymentData.name,'Mac CPU');assert.equal(changed.data.future,'retained');assert.equal(changed.data.deploymentData.future,'retained');
 changed.data.extCmd='MEMORY';updateRecord(path,changed.id,changed.data,changed.columns);assert.throws(()=>configureNativeWidget(path,{id:changed.id,name:'Mismatch'}),/Inconsistent/);
});

test('catalog exposes only recovered authoring contracts and real Sense Cube choices',t => {
  const path = fixture(t), catalog = nativeWidgetCatalog(path);
  assert.deepEqual(catalog.map(item => item.type),['TIME','WORLD_TIME','WEATHER','TIMER','SOUNDSCAPE','PC_BOOT','SENSE_CUBE','SENSE_CUBE_TEMP','SENSE_CUBE_HUM','SENSE_CUBE_ALS','SENSE_CUBE_AUDIO','SENSE_CUBE_RADAR','CPU','MEMORY','STORAGE','NETWORK']);
  assert.equal(catalog[0].slots,2);
  for (const item of catalog.filter(item => item.type.startsWith('SENSE_CUBE'))) assert.deepEqual(item.fields[0].options,[{value:'8',label:'Desk Cube'}]);
  for (const type of ['PC_CONTROL','__proto__']) assert.throws(() => addNativeWidget(path,{profileId:1,type}),/Unsupported/);
  assert.equal(records(path).length,0);
});

test('White Noise uses the exact desktop catalog and preserves unknown sound parameters on edit',t => {
  const path = fixture(t), sound = nativeWidgetCatalog(path).find(item => item.type === 'SOUNDSCAPE');
  assert.equal(sound.fields[0].options.length,7);
  assert.deepEqual(sound.fields[0].options[1],{value:'sys.app.soundscape.2',label:"The Leviathan's Whisper"});
  assert.throws(() => addNativeWidget(path,{profileId:1,type:'SOUNDSCAPE',params:{id:'arbitrary'}}),/supported White Noise/);
  addNativeWidget(path,{profileId:1,type:'SOUNDSCAPE',params:{id:'sys.app.soundscape.2'}});
  const row = records(path)[0];
  assert.deepEqual(row.data,{typeId:'whiteNoise',soundId:'sys.app.soundscape.2',soundName:"The Leviathan's Whisper",deploymentData:{id:row.columns.uid,type:'SOUNDSCAPE',param:{id:'sys.app.soundscape.2'}}});
  row.data.deploymentData.param.future = true;
  updateRecord(path,row.id,row.data,row.columns);
  configureNativeWidget(path,{id:row.id,params:{id:'sys.app.soundscape.7'},name:'Rain'});
  const updated = records(path)[0];
  assert.equal(updated.data.soundId,'sys.app.soundscape.7');
  assert.equal(updated.data.soundName,'Serenade of Droplets');
  assert.equal(updated.columns.name,'Rain');
  assert.equal(updated.data.deploymentData.id,row.data.deploymentData.id);
  assert.deepEqual(updated.data.deploymentData.param,{id:'sys.app.soundscape.7',future:true});
});

test('creates the recovered four-widget baseline and prevents overflowing five slots',t => {
  const path = fixture(t);
  for (const type of ['TIME','SENSE_CUBE','SENSE_CUBE_AUDIO','SENSE_CUBE_RADAR']) addNativeWidget(path,{profileId:1,type,params:type === 'TIME' ? {} : {uid:'8'}});
  const rows = records(path);
  assert.equal(rows.length,4);
  assert.deepEqual(rows.map(row => row.sort_id),[0,1,2,3]);
  assert.notEqual(rows[0].columns.uid,rows[0].data.deploymentData.id);
  assert.deepEqual(Object.keys(rows[0].data.deploymentData).sort(),['id','type']);
  assert.equal(rows[1].data.typeId,'senseCubeTempAndHu');
  assert.equal(rows[1].data.icon,':/profile/image/icon_md_sense_cube_temp_hu.png');
  assert.equal(rows[1].data.moduleUid,'8');
  assert.deepEqual(rows[1].data.deploymentData.param,{uid:'8'});
  assert.deepEqual(nativeProfileLayout(path),[{profileId:1,usedSlots:5,capacity:5,unknownSize:false,canAdd:false}]);
  assert.throws(() => addNativeWidget(path,{profileId:1,type:'TIMER',params:{time:'0:1:0'}}),/five widget slots/);
  assert.deepEqual(records(path),rows);
});

test('new widgets preserve desktop world-clock and timer editor/deployment fields',t => {
  const path = fixture(t);
  addNativeWidget(path,{profileId:1,type:'WORLD_TIME',name:'Tokyo',params:{offset:'GMT+9:00',timeZone:'Tokyo'}});
  addNativeWidget(path,{profileId:1,type:'TIMER',name:'Tea',params:{time:'00:03:05'}});
  const [world,timer] = records(path);
  assert.equal(world.columns.name,'Tokyo');
  assert.equal(world.data.timeZone,'Tokyo');
  assert.equal(world.data.offset,'GMT+9:00');
  assert.deepEqual(world.data.deploymentData.param,{offset:'GMT+9:00'});
  assert.equal(world.data.deploymentData.name,'Tokyo');
  assert.equal(timer.data.typeId,'timer');
  assert.equal(timer.data.name,'Tea');
  assert.deepEqual([timer.data.hour,timer.data.min,timer.data.sec],[0,3,5]);
  assert.deepEqual(timer.data.deploymentData.param,{time:'0:3:5'});
});

test('edits preserve identities, unknown fields, scene bindings, and unrelated rows',t => {
  const path = fixture(t);
  addNativeWidget(path,{profileId:1,type:'TIMER',params:{time:'0:1:0'}});
  addNativeWidget(path,{profileId:1,type:'TIME'});
  const [before,clock] = records(path);
  before.columns.future = {value:1};
  before.data.future = {value:2};
  before.data.deploymentData.icon = 'native.png';
  before.data.deploymentData.param.startSceneId = 'scene_10';
  updateRecord(path,before.id,before.data,before.columns);
  configureNativeWidget(path,{id:before.id,name:'Coffee',params:{time:'0:4:0'}});
  const [after,untouched] = records(path);
  assert.equal(after.data.deploymentData.id,before.data.deploymentData.id);
  assert.equal(after.columns.uid,before.columns.uid);
  assert.equal(after.sort_id,before.sort_id);
  assert.deepEqual(after.columns.future,{value:1});
  assert.deepEqual(after.data.future,{value:2});
  assert.equal(after.data.deploymentData.icon,'native.png');
  assert.deepEqual(after.data.deploymentData.param,{time:'0:4:0',startSceneId:'scene_10'});
  assert.equal(after.data.name,'Coffee');
  assert.deepEqual(untouched,clock);
  configureNativeWidget(path,{id:before.id,name:'Coffee timer'});
  assert.equal(records(path)[0].data.deploymentData.param.time,'0:4:0');
});

test('rejects malformed parameters, missing modules, and unsupported row types without mutation',t => {
  const path = fixture(t);
  for (const params of [{uid:'9'},{uid:'999'},{uid:8},{uid:'8',extra:true}]) assert.throws(() => addNativeWidget(path,{profileId:1,type:'SENSE_CUBE',params}));
  for (const time of ['0:0:0','-1:0:0','1:60:0','1:0:60','100:0:0','5','1:2:3:4']) assert.throws(() => addNativeWidget(path,{profileId:1,type:'TIMER',params:{time}}),/duration/);
  for (const offset of ['UTC','GMT+15:00','GMT+14:01','GMT-5:60','GMT+5.5']) assert.throws(() => addNativeWidget(path,{profileId:1,type:'WORLD_TIME',params:{offset}}),/offset/);
  assert.throws(() => addNativeWidget(path,{profileId:99,type:'TIME'}),/Unknown profile/);
  assert.throws(() => addNativeWidget(path,{profileId:1,type:'TIME',params:{unknown:true}}),/Unsupported/);
  assert.equal(records(path).length,0);
  addNativeWidget(path,{profileId:1,type:'TIMER',params:{time:'0:1:0'}});
  const before = records(path);
  assert.throws(() => configureNativeWidget(path,{id:before[0].id,params:{time:'bad'}}),/duration/);
  assert.deepEqual(records(path),before);
});

test('unknown size blocks addition while proven app and HID cards count one slot',t => {
  const path = fixture(t);
  addNativeWidget(path,{profileId:1,type:'TIME'});
  const row = records(path)[0];
  for (const type of ['APPS','PC_CONTROL','SOUNDSCAPE']) {
    row.data.deploymentData.type = type;
    updateRecord(path,row.id,row.data,row.columns);
    assert.equal(nativeProfileLayout(path)[0].usedSlots,1);
  }
  row.data.deploymentData.type = 'FUTURE_WIDGET';
  updateRecord(path,row.id,row.data,row.columns);
  assert.equal(nativeProfileLayout(path)[0].unknownSize,true);
  assert.throws(() => addNativeWidget(path,{profileId:1,type:'TIME'}),/unknown size/);
  assert.throws(() => configureNativeWidget(path,{id:row.id,name:'New'}),/Unsupported/);
});

test('native schema guard rejects unexpected triggers before any write',t => {
  const path = fixture(t), db = new DatabaseSync(path);
  db.exec("CREATE TRIGGER unexpected AFTER INSERT ON json_store BEGIN DELETE FROM json_store WHERE id=8; END");
  db.close();
  assert.throws(() => addNativeWidget(path,{profileId:1,type:'TIME'}),/Unsupported native project schema/);
  assert.throws(() => nativeWidgetCatalog(path),/Unsupported native project schema/);
});

test('Weather location edits preserve native identities and do not modify provider credentials',t => {
  const path=fixture(t),db=new DatabaseSync(path);
  const integration={apiKey:'fixture-key-not-a-real-credential',needToDeploy:true,isUnitFahrenheit:true,deployData:{packageName:'com.ultrabar.weather',config:{apiKey:'fixture-key-not-a-real-credential',metric:false}}};
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(20,'integration','',JSON.stringify({integType:'accuWeather'}),JSON.stringify(integration),0);db.close();
  const created=addNativeWidget(path,{profileId:1,type:'WEATHER',params:{lat:'43.65',lon:'-79.38'}}),row=records(path)[0];
  assert.deepEqual(row.data,{typeId:'accuWeather',latitude:'43.65',longitude:'-79.38',deploymentData:{id:row.columns.uid,type:'WEATHER',param:{lat:'43.65',lon:'-79.38'}}});
  assert.equal(row.columns.widgetType,'basic');assert.equal(nativeProfileLayout(path)[0].usedSlots,1);
  assert.deepEqual(created.profiles[0].widgets[0].params,{lat:'43.65',lon:'-79.38'});
  assert.equal(JSON.stringify(created).includes(integration.apiKey),false);
  row.data.future={keep:true};row.data.deploymentData.param.future='preserved';updateRecord(path,row.id,row.data,row.columns);
  const changed=configureNativeWidget(path,{id:row.id,params:{lat:'-33.86',lon:'151.20'},name:'Sydney'}),after=records(path)[0];
  assert.equal(after.data.latitude,'-33.86');assert.equal(after.data.longitude,'151.20');
  assert.equal(after.data.deploymentData.id,row.data.deploymentData.id);assert.deepEqual(after.data.future,{keep:true});
  assert.deepEqual(after.data.deploymentData.param,{lat:'-33.86',lon:'151.20',future:'preserved'});
  assert.deepEqual(changed.profiles[0].widgets[0].params,{lat:'-33.86',lon:'151.20'});
  assert.equal(after.columns.name,'Sydney');assert.equal(after.data.deploymentData.name,undefined);
  const read=new DatabaseSync(path,{readOnly:true});try{assert.deepEqual(JSON.parse(read.prepare("SELECT data FROM json_store WHERE id=20").get().data),integration);}finally{read.close();}
});

test('Weather coordinates reject malformed values and provider fields without mutating the project',t => {
  const path=fixture(t);
  for(const params of [{lat:'91',lon:'0'},{lat:'0',lon:'181'},{lat:'NaN',lon:'0'},{lat:12,lon:'0'},{lat:'',lon:''},{lat:'0x10',lon:'0'},{lat:'1e2',lon:'0'},{lat:'0',lon:'0',apiKey:'no'}]){
    assert.throws(()=>addNativeWidget(path,{profileId:1,type:'WEATHER',params}));assert.equal(records(path).length,0);
  }
  addNativeWidget(path,{profileId:1,type:'WEATHER',params:{lat:'-90',lon:'180'}});
  const before=records(path);assert.throws(()=>configureNativeWidget(path,{id:before[0].id,params:{lon:'-181'}}),/longitude/);assert.deepEqual(records(path),before);
  configureNativeWidget(path,{id:before[0].id,params:{lat:'0',lon:'0'}});assert.deepEqual(records(path)[0].data.deploymentData.param,{lat:'0',lon:'0'});
});

test('World Clock offers validated vendor presets including fractional offsets without replacing custom locations',t=>{
 const path=fixture(t),catalog=nativeWidgetCatalog(path),world=catalog.find(row=>row.type==='WORLD_TIME');
 assert.equal(world.presets.length,284);assert.equal(new Set(world.presets.map(p=>p.timeZone)).size,284);
 assert.ok(world.presets.every(p=>/^GMT[+-]\d{1,2}:[0-5]\d$/u.test(p.offset)));
 assert.ok(world.presets.some(p=>p.offset==='GMT+5:45'));
 assert.equal(world.presets.some(p=>p.timeZone.startsWith('Ho Chi Minh - ')||p.timeZone.startsWith('Quito - ')),false);
 const fractional=world.presets.find(p=>p.offset==='GMT+5:45');addNativeWidget(path,{profileId:1,type:'WORLD_TIME',params:fractional});assert.deepEqual(records(path)[0].data.deploymentData.param,{offset:'GMT+5:45'});
 fractional.offset='broken';assert.equal(nativeWidgetCatalog(path).find(d=>d.type==='WORLD_TIME').presets.some(p=>p.offset==='broken'),false);
 const row=records(path)[0];configureNativeWidget(path,{id:row.id,params:{offset:'GMT+12:45',timeZone:'Custom island'}});assert.equal(records(path)[0].data.timeZone,'Custom island');
});

test('World Clock preserves exact vendor labels needed by desktop combo-box matching',t=>{
 const path=fixture(t),preset=nativeWidgetCatalog(path).find(item=>item.type==='WORLD_TIME').presets.find(item=>item.timeZone==='New Delhi - India ');
 assert.ok(preset);addNativeWidget(path,{profileId:1,type:'WORLD_TIME',params:{offset:preset.offset,timeZone:preset.timeZone.trim()}});
 const row=records(path)[0];assert.equal(row.data.timeZone,preset.timeZone);configureNativeWidget(path,{id:row.id,name:'Renamed'});assert.equal(records(path)[0].data.timeZone,preset.timeZone);
 configureNativeWidget(path,{id:row.id,params:{offset:'GMT+4:00',timeZone:'  Custom location  '}});assert.equal(records(path)[0].data.timeZone,'Custom location');assert.equal(records(path)[0].data.deploymentData.param.offset,'GMT+4:00');
});
