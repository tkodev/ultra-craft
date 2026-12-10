import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectPluginPack, setNativePluginScale, setNativePluginShortcut, listNativePluginShortcuts, addNativePluginGroup, listNativePluginGroups, buildNativeWidgetAssets, WEBSITE_PLUGIN_ID, parseWebsitePack, registerNativePlugin, listNativePlugins, addNativePluginButton } from './native-plugin.mjs';

function crc32(bytes) {let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return(crc^0xffffffff)>>>0;}
function zip(config, name='config.json') {
  const data=Buffer.from(JSON.stringify(config)), filename=Buffer.from(name);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt32LE(crc32(data),14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);
  const entry=Buffer.concat([local,filename,data]), central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,6);central.writeUInt32LE(crc32(data),16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(filename.length,28);
  const directory=Buffer.concat([central,filename]), end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(entry.length,16);return Buffer.concat([entry,directory,end]);
}
function config(){return {identifier:WEBSITE_PLUGIN_ID,name:'Website',versionCode:1,versionName:'v1.0.0',author:'Sanytron',button:[{id:'google',name:'Google',type:'PC_CONTROL',spanSize:1,icon:'https://example.com/icon.png',param:{output:10,payload:{action:'openBrowser',params:{url:'https://www.google.com'}}}}]};}

test('plugin ZIP validation rejects unsafe actions, destinations, paths, corruption, and expansion declarations',()=>{
  assert.equal(parseWebsitePack(zip(config())).config.name,'Website');
  for(const mutate of [c=>c.button[0].param.payload.action='execCmd',c=>c.button[0].param.payload.params.url='file:///etc/passwd',c=>c.button[0].param.payload.params.url='https://user:secret@example.com',c=>c.identifier='other',c=>c.button.push(c.button[0])]){
    const c=config();mutate(c);assert.throws(()=>parseWebsitePack(zip(c)),/Unsupported/);
  }
  assert.throws(()=>parseWebsitePack(zip(config(),'../config.json')),/path/);
  const broken=zip(config());broken[45]^=1;assert.throws(()=>parseWebsitePack(broken));
  const huge=zip(config()), directory=huge.readUInt32LE(huge.length-6);huge.writeUInt32LE(600000,directory+24);assert.throws(()=>parseWebsitePack(huge),/Unsupported/);
});

test('plugin registration and placement preserve imported records and store the original archive',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ultra-plugin-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER); CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,PRIMARY KEY(owner_id,file_name));');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,JSON.stringify({name:'Original',preferred:true}),'{}',0);
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(2,'module',null,'{}','{"unknown":"preserved"}',0);
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(3,'plugin','legacy',JSON.stringify({name:'Legacy Hotkeys'}),'{}',0);
  const original=db.prepare('SELECT * FROM json_store').all();db.close();
  const bytes=zip(config());registerNativePlugin(path,bytes);
  assert.throws(()=>registerNativePlugin(path,bytes),/already/);
  const plugins=listNativePlugins(path);assert.equal(plugins[0].supported,false);assert.equal(plugins[1].supported,true);
  assert.throws(()=>addNativePluginButton(path,99,WEBSITE_PLUGIN_ID,'google'),/Unknown profile/);
  const added=addNativePluginButton(path,1,WEBSITE_PLUGIN_ID,'google');assert.equal(added.name,'Google');
  assert.throws(()=>addNativePluginButton(path,1,WEBSITE_PLUGIN_ID,'google'),/already/);
  assert.throws(()=>setNativePluginScale(path,added.id,101),/Invalid/);
  setNativePluginScale(path,added.id,55);
  const verify=new DatabaseSync(path,{readOnly:true});
  assert.deepEqual(verify.prepare('SELECT * FROM json_store WHERE id<=3').all(),original);
  assert.deepEqual(Buffer.from(verify.prepare("SELECT data FROM file_store WHERE file_name='pack'").get().data),bytes);
  const row=verify.prepare('SELECT * FROM json_store WHERE id=?').get(added.id),columns=JSON.parse(row.columns),data=JSON.parse(row.data);
  assert.equal(data.iconScale,55);assert.equal(data.deploymentData.iconScale,55);assert.equal(columns.widgetType,'pcCtrl');assert.equal(data.typeId,'openBrowser');assert.notEqual(columns.uid,data.deploymentData.id);
  assert.deepEqual(data.deploymentData.param,config().button[0].param);assert.equal(data.pluginUuid,WEBSITE_PLUGIN_ID);verify.close();
});

test('unsupported local icon placement leaves native profiles unchanged',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ultra-plugin-assets-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');const db=new DatabaseSync(path);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Original"}','{}',0);db.close();const c=config();c.button[0].icon='file://icon/a.png';registerNativePlugin(path,zip(c));
  assert.equal(listNativePlugins(path)[0].buttons[0].supported,false);
  assert.throws(()=>addNativePluginButton(path,1,WEBSITE_PLUGIN_ID,'google'),/local assets/);
  const check=new DatabaseSync(path,{readOnly:true});assert.equal(check.prepare("SELECT count(*) n FROM json_store WHERE type='profileCbWidget'").get().n,0);check.close();
});

test('reviewed Zoom and OBS packs retain local icons and native USB HID actions',async t=>{
  const {readFile}=await import('node:fs/promises');
  const {parsePluginPack,buildNativeWidgetAssets}=await import('./native-plugin.mjs');
  const {readBoundedZip}=await import('./native-assets.mjs');
  for(const name of ['zoom','obs']){
    const directory=await mkdtemp(join(tmpdir(),'ultra-hid-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');
    const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,PRIMARY KEY(owner_id,file_name));');
    db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Original"}','{}',0);db.close();
    const bytes=await readFile(new URL(`../../../../../vendor/sanytron/plugin-packs/${name}-v1.0.0.zip`,import.meta.url)),pack=parsePluginPack(bytes);
    registerNativePlugin(path,bytes);
    const plugin=listNativePlugins(path)[0];assert.equal(plugin.supported,true);assert.ok(plugin.buttons.every(b=>b.supported&&b.requiresUsb&&b.output===5));
    const button=pack.config.button.find(b=>b.icon.startsWith('file://'));
    const added=addNativePluginButton(path,1,pack.config.identifier,button.id);
    const check=new DatabaseSync(path),row=check.prepare('SELECT columns,data FROM json_store WHERE id=?').get(added.id),columns=JSON.parse(row.columns),data=JSON.parse(row.data);
    assert.equal(data.typeId,'hotKey');assert.equal(data.iconScale,50);assert.equal(data.deploymentData.icon,`file://image/${columns.uid}.png`);assert.deepEqual(data.deploymentData.param,button.param);
    const expected=pack.entries.get(button.icon.slice(7));assert.deepEqual(Buffer.from(check.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='widget_icon'").get(added.id).data),expected);
    const entries=readBoundedZip(buildNativeWidgetAssets(path));assert.deepEqual([...entries.keys()],[`image/${columns.uid}.png`]);assert.deepEqual(entries.values().next().value,expected);
    // Mutating bytes to another valid PNG must fail the retained SHA, not merely CRC.
    const replacement=[...pack.entries].find(([n,v])=>n.endsWith('.png')&&!v.equals(expected))[1];check.prepare("UPDATE file_store SET data=? WHERE owner_id=? AND file_name='widget_icon'").run(replacement,added.id);
    assert.throws(()=>buildNativeWidgetAssets(path),/integrity/);
    check.prepare("DELETE FROM file_store WHERE owner_id=? AND file_name='widget_icon'").run(added.id);assert.throws(()=>buildNativeWidgetAssets(path),/Missing/);check.close();
  }
});

test('HID capability inspection disables unknown modes, unsafe keys, and mixed host payloads',async()=>{
  const {readFile}=await import('node:fs/promises');const{parsePluginPack}=await import('./native-plugin.mjs');
  const original=JSON.parse(await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/zoom-v1.0.0.config.json',import.meta.url),'utf8'));
  for(const mutate of [b=>b.param.output=10,b=>b.param.keys=[-1],b=>b.param.keys=[4.5],b=>b.param.keys=[231],b=>b.param.keys=[],b=>b.param.keys=[4,4],b=>b.param.keys=[4,6,7,8,9,11,12],b=>b.param.payload={action:'execCmd'}]){
    const c=structuredClone(original);c.button=[c.button[0]];c.button[0].icon='https://example.com/icon.png';mutate(c.button[0]);assert.equal(parsePluginPack(zip(c)).config.button.length,1);assert.equal(inspectPluginPack(zip(c)).supported,false);
  }
});

test('widget asset preparation allows projects without files and rejects missing imported local icons',async t=>{
  const{buildNativeWidgetAssets}=await import('./native-plugin.mjs');
  const directory=await mkdtemp(join(tmpdir(),'ultra-no-assets-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Original"}','{}',0);
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(2,'profileCbWidget','1','{"uid":"imported"}','{"deploymentData":{"type":"TIME"}}',0);
  assert.equal(buildNativeWidgetAssets(path).length,22);
  db.prepare('UPDATE json_store SET data=? WHERE id=2').run(JSON.stringify({deploymentData:{type:'PC_CONTROL',icon:'file://image/imported.png'}}));
  assert.throws(()=>buildNativeWidgetAssets(path),/Missing/);
  db.exec('CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');assert.throws(()=>buildNativeWidgetAssets(path),/Missing/);db.close();
});

test('plugin placement respects five slots and refuses unknown widget widths',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ultra-plugin-capacity-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Original"}','{}',0);
  for(const [index,type] of ['TIME','SENSE_CUBE','SENSE_CUBE_AUDIO','SENSE_CUBE_RADAR'].entries())db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(index+2,'profileCbWidget','1','{}',JSON.stringify({deploymentData:{type}}),index);
  registerNativePlugin(path,zip(config()));assert.throws(()=>addNativePluginButton(path,1,WEBSITE_PLUGIN_ID,'google'),/free slot/);
  db.exec('DELETE FROM json_store WHERE id=5');db.prepare('UPDATE json_store SET data=? WHERE id=4').run('{"deploymentData":{"type":"FUTURE_WIDGET"}}');assert.throws(()=>addNativePluginButton(path,1,WEBSITE_PLUGIN_ID,'google'),/free slot/);
  db.prepare('UPDATE json_store SET data=? WHERE id=4').run('{"deploymentData":{"type":"SENSE_CUBE_AUDIO"}}');assert.equal(addNativePluginButton(path,1,WEBSITE_PLUGIN_ID,'google').name,'Google');db.close();
});

test('shortcut edits persist Command and Shift HID keys without changing templates, assets, identities or other placements',async t=>{
  const {readFile}=await import('node:fs/promises');const {parsePluginPack}=await import('./native-plugin.mjs');
  const directory=await mkdtemp(join(tmpdir(),'ultra-shortcuts-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,PRIMARY KEY(owner_id,file_name));');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Original","preferred":true}','{}',0);
  const bytes=await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/zoom-v1.0.0.zip',import.meta.url)),pack=parsePluginPack(bytes);registerNativePlugin(path,bytes);
  const first=addNativePluginButton(path,1,pack.config.identifier,pack.config.button[0].id);addNativePluginButton(path,1,pack.config.identifier,pack.config.button[1].id);
  const before=db.prepare('SELECT * FROM json_store ORDER BY id').all(),files=db.prepare('SELECT * FROM file_store ORDER BY owner_id,file_name').all();
  assert.equal(listNativePluginShortcuts(path).widgets.find(w=>w.id===first.id).editable,true);
  setNativePluginShortcut(path,first.id,[227,225,4]);
  const after=db.prepare('SELECT * FROM json_store ORDER BY id').all();
  const expected=structuredClone(before),changed=expected.find(r=>r.id===first.id),data=JSON.parse(changed.data);data.deploymentData.param.keys=[227,225,4];changed.data=JSON.stringify(data);
  assert.deepEqual(after.map(row=>({...row})),expected);assert.deepEqual(db.prepare('SELECT * FROM file_store ORDER BY owner_id,file_name').all(),files);db.close();
  const reopened=listNativePluginShortcuts(path).widgets.find(w=>w.id===first.id);assert.deepEqual(reopened.keys,[227,225,4]);assert.equal(reopened.label,'Left Command / Windows + Left Shift + A');
});

test('shortcut validation rejects malformed combinations and protects imported or mixed action records',async t=>{
  const {readFile}=await import('node:fs/promises');const {parsePluginPack}=await import('./native-plugin.mjs');
  const directory=await mkdtemp(join(tmpdir(),'ultra-shortcut-guards-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,PRIMARY KEY(owner_id,file_name));');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Original"}','{}',0);
  const bytes=await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/obs-v1.0.0.zip',import.meta.url)),pack=parsePluginPack(bytes);registerNativePlugin(path,bytes);const widget=addNativePluginButton(path,1,pack.config.identifier,pack.config.button[0].id);
  const original=db.prepare('SELECT data FROM json_store WHERE id=?').get(widget.id).data;
  for(const keys of [null,[],[227],[4,4],[4.5],['4'],[-1],[0],[232],[10129],[4,5,6,7,8,9,10]]){
    assert.throws(()=>setNativePluginShortcut(path,widget.id,keys),/distinct supported keys/);assert.equal(db.prepare('SELECT data FROM json_store WHERE id=?').get(widget.id).data,original);
  }
  for(const change of [d=>delete d.ultraCraft,d=>d.typeId='unknown',d=>d.rawData={},d=>d.deployData={},d=>d.value={},d=>d.deploymentData.param.payload={action:'execCmd'},d=>d.deploymentData.param.output=10]){
    const imported=JSON.parse(original);change(imported);const raw=JSON.stringify(imported);db.prepare('UPDATE json_store SET data=? WHERE id=?').run(raw,widget.id);
    assert.throws(()=>setNativePluginShortcut(path,widget.id,[227,4]),/unsupported or imported/);assert.equal(db.prepare('SELECT data FROM json_store WHERE id=?').get(widget.id).data,raw);
    assert.equal(listNativePluginShortcuts(path).widgets.some(w=>w.id===widget.id&&w.editable),false);
  }
  db.close();
});

test('plugin groups retain every button and image, use one slot, and edit only the selected child shortcut',async t=>{
  const {readFile}=await import('node:fs/promises');const {parsePluginPack}=await import('./native-plugin.mjs');const {readBoundedZip}=await import('./native-assets.mjs');const{nativeProfileLayout}=await import('@ultra-craft/corebar/native-widget-catalog');const{previewNativeProfiles}=await import('@ultra-craft/corebar/native-project');
  const directory=await mkdtemp(join(tmpdir(),'ultra-group-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,PRIMARY KEY(owner_id,file_name));');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Original","preferred":true,"showName":true,"icon":""}','{}',0);
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(2,'profileCbWidget','1','{}','{"deploymentData":{"id":"clock","type":"TIME"}}',0);
  const bytes=await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/zoom-v1.0.0.zip',import.meta.url)),pack=parsePluginPack(bytes);registerNativePlugin(path,bytes);
  const original=db.prepare('SELECT * FROM json_store ORDER BY id').all();const group=addNativePluginGroup(path,{profileId:1,identifier:pack.config.identifier,name:'Zoom controls'});
  const row=db.prepare('SELECT columns,data FROM json_store WHERE id=?').get(group.id),columns=JSON.parse(row.columns),data=JSON.parse(row.data);
  assert.equal(columns.widgetType,'pcCtrlGroup');assert.equal(data.deploymentData.type,'HOT_KEY_GROUP');assert.equal(data.deploymentData.name,'Zoom controls');
  assert.equal(nativeProfileLayout(path)[0].usedSlots,3);assert.equal(nativeProfileLayout(path)[0].unknownSize,false);
  const buttons=data.deploymentData.param.button;assert.equal(buttons.length,pack.config.button.length);
  const entries=readBoundedZip(buildNativeWidgetAssets(path));assert.equal(entries.size,buttons.length+1);
  for(const [index,button] of buttons.entries()){
    const vendor=pack.config.button[index];assert.deepEqual(button,{...vendor,icon:`file://image/${columns.uid}-group-${index}.png`,iconScale:40});assert.deepEqual(entries.get(button.icon.slice(7)),pack.entries.get(vendor.icon.slice(7)));
  }
  assert.deepEqual(previewNativeProfiles(path).request.data[0].widget[1],data.deploymentData);
  const view=listNativePluginGroups(path);assert.equal(view.catalog[0].buttonCount,buttons.length);assert.equal(view.widgets[0].editable,true);
  setNativePluginShortcut(path,group.id,[227,225,4],buttons[1].id);setNativePluginScale(path,group.id,60);
  const after=JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=?').get(group.id).data);const expected=structuredClone(data);expected.deploymentData.param.button[1].param.keys=[227,225,4];expected.iconScale=60;expected.deploymentData.iconScale=60;assert.deepEqual(after,expected);
  assert.deepEqual(db.prepare('SELECT * FROM json_store WHERE id<? ORDER BY id').all(group.id),original);
  assert.deepEqual([...readBoundedZip(buildNativeWidgetAssets(path))],[...entries]);
  assert.throws(()=>setNativePluginShortcut(path,group.id,[227,4],'unknown'),/Unknown group button/);
  assert.throws(()=>setNativePluginShortcut(path,group.id,[227,4]),/unsupported or imported/);
  db.close();
});

test('groups reject missing or mismatched assets and cannot exceed homescreen capacity',async t=>{
  const {readFile}=await import('node:fs/promises');const {parsePluginPack}=await import('./native-plugin.mjs');
  const directory=await mkdtemp(join(tmpdir(),'ultra-group-guards-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,PRIMARY KEY(owner_id,file_name));');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Original"}','{}',0);
  const bytes=await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/obs-v1.0.0.zip',import.meta.url)),pack=parsePluginPack(bytes);registerNativePlugin(path,bytes);const group=addNativePluginGroup(path,{profileId:1,identifier:pack.config.identifier});
  const original=db.prepare('SELECT data FROM json_store WHERE id=?').get(group.id).data;
  for(const mutate of [d=>d.ultraCraft.groupIcons[0].path='../bad.png',d=>d.deploymentData.param.button[0].icon='file://image/not-ours.png',d=>d.ultraCraft.groupIcons[0].sha256='bad',d=>d.ultraCraft.groupIcons.pop()]){
    const data=JSON.parse(original);mutate(data);db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),group.id);assert.throws(()=>buildNativeWidgetAssets(path),/Group icon|Invalid group/);
  }
  db.prepare('UPDATE json_store SET data=? WHERE id=?').run(original,group.id);db.prepare("DELETE FROM file_store WHERE owner_id=? AND file_name='group_icon_0'").run(group.id);assert.throws(()=>buildNativeWidgetAssets(path),/Missing group/);
  for(let i=0;i<4;i++)db.prepare('INSERT INTO json_store(type,k1,columns,data,sort_id) VALUES(?,?,?,?,?)').run('profileCbWidget','1','{}','{"deploymentData":{"type":"WORLD_TIME"}}',i+1);
  assert.throws(()=>addNativePluginGroup(path,{profileId:1,identifier:pack.config.identifier}),/free slot/);
  assert.throws(()=>addNativePluginGroup(path,{profileId:1,identifier:'../bad'}),/supported hotkey/);db.close();
});


test('actual additional marketplace packs support only unambiguous proven actions and assets',async t=>{
 const {readFile}=await import('node:fs/promises');const {parsePluginPack}=await import('./native-plugin.mjs');
 const expected={excel:[38,39],word:[36,36],photoshop:[19,23],'ai-website':[9,9],emoji:[64,64],windows:[25,25]};
 for(const [name,[supported,total]] of Object.entries(expected)){
  const directory=await mkdtemp(join(tmpdir(),'ultra-marketplace-pack-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'native.umpf');
  const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,PRIMARY KEY(owner_id,file_name));');db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Original"}','{}',0);
  const bytes=await readFile(new URL(`../../../../../vendor/sanytron/plugin-packs/${name}-v1.0.0.zip`,import.meta.url)),pack=parsePluginPack(bytes),support=inspectPluginPack(bytes);
  assert.equal(support.supportedButtons,supported,name);assert.equal(support.totalButtons,total,name);assert.equal(support.identifier,pack.config.identifier);assert.equal(support.versionName,pack.config.versionName);
  registerNativePlugin(path,bytes);const plugin=listNativePlugins(path)[0];assert.equal(plugin.buttons.filter(b=>b.supported).length,supported,name);
  const before=db.prepare('SELECT * FROM json_store').all();
  for(const button of plugin.buttons.filter(b=>!b.supported))assert.throws(()=>addNativePluginButton(path,1,plugin.identifier,button.id),/not supported|duplicated/);
  assert.deepEqual(db.prepare('SELECT * FROM json_store').all(),before);
  if(supported){
   const supportedIds=new Set(plugin.buttons.filter(b=>b.supported).map(b=>b.id));
   const button=pack.config.button.find(b=>supportedIds.has(b.id)&&b.icon.startsWith('file://')&&!b.icon.startsWith('file://icon/'))||pack.config.button.find(b=>supportedIds.has(b.id));
   const placed=addNativePluginButton(path,1,plugin.identifier,button.id),data=JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=?').get(placed.id).data);
   assert.deepEqual(data.deploymentData.param,button.param);buildNativeWidgetAssets(path);
   if(['word','windows'].includes(name)){const group=addNativePluginGroup(path,{profileId:1,identifier:plugin.identifier});assert.equal(JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=?').get(group.id).data).deploymentData.param.button.length,total);buildNativeWidgetAssets(path);}
   else assert.throws(()=>addNativePluginGroup(path,{profileId:1,identifier:plugin.identifier}),/every button/);
  }
  db.close();
 }
});
