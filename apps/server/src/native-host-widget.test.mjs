import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {addNativeHostWidget,configureNativeHostWidget,listNativeHostWidgets} from './native-host-widget.mjs';
import {previewNativeProfiles,removeNativeWidget} from '@ultra-craft/corebar/native-project';
import {nativeProfileLayout} from '@ultra-craft/corebar/native-widget-catalog';
import {buildNativeWidgetAssets} from './native-plugin.mjs';
import {readBoundedZip,validateIconPng} from './native-assets.mjs';
function fixture(t){const dir=mkdtempSync(join(tmpdir(),'ultra-host-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'project.umpf'),db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');put.run(1,'profile','true',JSON.stringify({name:'Home',preferred:true,showName:false,icon:''}),'{}',0);put.run(2,'module',null,JSON.stringify({name:'Dot',productId:268435457}),JSON.stringify({profiles:{},extra:'preserved'}),0);db.close();return path;}
function rows(path){const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT * FROM json_store ORDER BY id').all();}finally{db.close();}}
test('host tiles serialize native PC_CONTROL, preserve unrelated data and use one slot',t=>{
 const path=fixture(t),baseline=rows(path),payload={action:'startApp',params:{path:'/Applications/Notes.app',launchMode:2}};
 const {id}=addNativeHostWidget(path,{profileId:1,name:'Notes',payload}),view=listNativeHostWidgets(path);
 assert.equal(view.catalog.length,5);assert.deepEqual(view.widgets[0].payload,payload);assert.equal(view.widgets[0].editable,true);assert.equal(nativeProfileLayout(path)[0].usedSlots,1);
 let dto=previewNativeProfiles(path).request.data[0].widget[0];assert.deepEqual(dto.param,{output:10,payload});assert.equal(dto.type,'PC_CONTROL');assert.equal(dto.icon,`file://image/${dto.id}.png`);const originalId=dto.id;
 const db=new DatabaseSync(path),row=rows(path).find(r=>r.id===id),data=JSON.parse(row.data);data.extra='preserve';data.deploymentData.extra='retain';db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id);db.close();
 configureNativeHostWidget(path,{id,name:'File',iconScale:60,payload:{action:'openFile',params:{path:'/tmp/a.txt'}}});dto=previewNativeProfiles(path).request.data[0].widget[0];assert.equal(dto.id,originalId);assert.equal(dto.extra,'retain');assert.equal(dto.name,'File');assert.equal(dto.iconScale,60);assert.equal(JSON.parse(rows(path).find(r=>r.id===id).data).extra,'preserve');
 assert.deepEqual(rows(path).filter(r=>r.id!==id),baseline);removeNativeWidget(path,1,id);assert.deepEqual(rows(path),baseline);
});
test('invalid host edits and opaque imports remain unchanged, and capacity is enforced',t=>{
 const path=fixture(t),payload={action:'execCmd',params:{cmd:'printf safe'}},before=rows(path);
 for(const input of [{profileId:99,name:'A',payload},{profileId:1,name:'',payload},{profileId:1,name:'A',payload:{action:'execCmd',params:{cmd:''}}},{profileId:1,name:'A',payload,iconScale:101}]){assert.throws(()=>addNativeHostWidget(path,input));assert.deepEqual(rows(path),before);}
 const {id}=addNativeHostWidget(path,{profileId:1,name:'Command',payload}),db=new DatabaseSync(path),row=rows(path).find(r=>r.id===id),original=JSON.parse(row.data);
 for(const change of [data=>data.extCmd="unknown",data=>data.typeId='other',data=>data.deploymentData.param.extra=true,data=>data.rawData={opaque:true}]){const data=structuredClone(original);change(data);db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id);const unchanged=rows(path);assert.equal(listNativeHostWidgets(path).widgets[0].editable,false);assert.equal(listNativeHostWidgets(path).widgets[0].payload,undefined);assert.throws(()=>configureNativeHostWidget(path,{id,name:'Changed'}));assert.deepEqual(rows(path),unchanged);}
 db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(original),id);db.close();for(let i=0;i<4;i++)addNativeHostWidget(path,{profileId:1,name:'A',payload});const full=rows(path);assert.throws(()=>addNativeHostWidget(path,{profileId:1,name:'A',payload}),/free slot/);assert.deepEqual(rows(path),full);
});


test('recognized desktop host imports hydrate from deployment parameters without a private marker and preserve opaque siblings',t=>{
 const path=fixture(t),payload={action:'openFile',params:{path:'/tmp/example.txt'}},{id}=addNativeHostWidget(path,{profileId:1,name:'Imported file',payload}),db=new DatabaseSync(path);let data=JSON.parse(rows(path).find(r=>r.id===id).data);assert.equal(data.typeId,'openFile');delete data.ultraCraft;data.extra={keep:true};db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id);
 assert.equal(listNativeHostWidgets(path).widgets[0].editable,true);assert.deepEqual(listNativeHostWidgets(path).widgets[0].payload,payload);configureNativeHostWidget(path,{id,payload:{action:'startApp',params:{path:'/Applications/Notes.app',launchMode:2}}});data=JSON.parse(rows(path).find(r=>r.id===id).data);assert.equal(data.typeId,'startApp');assert.deepEqual(data.extra,{keep:true});assert.equal(data.ultraCraft,undefined);
 data.pluginUuid='preserved-template';db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id);assert.equal(listNativeHostWidgets(path).widgets[0].editable,false);db.close();
});
test('the internal desktop editor class name is not accepted as a persisted file tile type',t=>{
 const path=fixture(t),payload={action:'openFile',params:{path:'/tmp/example.txt'}},{id}=addNativeHostWidget(path,{profileId:1,name:'File',payload}),db=new DatabaseSync(path);const data=JSON.parse(rows(path).find(r=>r.id===id).data);data.typeId='openFileOrFolder';db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id);assert.equal(listNativeHostWidgets(path).widgets[0].editable,false);db.close();
});


test('new host tiles carry the PNG and local icon fields used by desktop load/save and native asset export',t=>{
 const path=fixture(t),{id}=addNativeHostWidget(path,{profileId:1,name:'Text',payload:{action:'inputText',params:{text:'Hello'}}});
 const row=rows(path).find(r=>r.id===id),columns=JSON.parse(row.columns),data=JSON.parse(row.data),db=new DatabaseSync(path);
 const stored=db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='widget_icon'").get(id);db.close();
 const png=validateIconPng(stored.data);assert.equal(png.readUInt32BE(16),128);assert.equal(png.readUInt32BE(20),128);
 assert.equal(columns.icon,data.icon);assert.equal(data.icon,data.deploymentData.icon);assert.equal(data.icon,`file://image/${columns.uid}.png`);assert.equal(data.iconScale,50);
 const assets=readBoundedZip(buildNativeWidgetAssets(path));assert.deepEqual(assets.get(`image/${columns.uid}.png`),png);
 configureNativeHostWidget(path,{id,name:'Renamed'});const updated=new DatabaseSync(path,{readOnly:true});assert.deepEqual(Buffer.from(updated.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='widget_icon'").get(id).data),png);updated.close();
});

test('known missing Ultra Craft icons repair on explicit save, including desktop zero-scale damage',t=>{
 const path=fixture(t),{id}=addNativeHostWidget(path,{profileId:1,name:'Text',payload:{action:'inputText',params:{text:'Hello'}}}),db=new DatabaseSync(path);
 const row=rows(path).find(r=>r.id===id),columns=JSON.parse(row.columns),data=JSON.parse(row.data);columns.icon=data.icon='resId://scene_widget_icon';data.iconName='';data.iconScale=data.deploymentData.iconScale=0;data.future={keep:true};
 db.prepare('UPDATE json_store SET columns=?,data=? WHERE id=?').run(JSON.stringify(columns),JSON.stringify(data),id);db.prepare("UPDATE file_store SET data=NULL WHERE owner_id=? AND file_name='widget_icon'").run(id);
 const before=rows(path),view=listNativeHostWidgets(path).widgets[0];assert.equal(view.editable,true);assert.equal(view.iconRepairNeeded,true);assert.equal(view.iconScale,50);assert.deepEqual(rows(path),before);
 configureNativeHostWidget(path,{id,name:'Repaired',iconScale:60});const fixed=JSON.parse(rows(path).find(r=>r.id===id).data);assert.equal(fixed.iconScale,60);assert.equal(fixed.deploymentData.iconScale,60);assert.equal(fixed.icon,fixed.deploymentData.icon);assert.deepEqual(fixed.future,{keep:true});assert.equal(fixed.deploymentData.id,columns.uid);assert.ok(validateIconPng(db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='widget_icon'").get(id).data));assert.equal(listNativeHostWidgets(path).widgets[0].iconRepairNeeded,false);db.close();
});

test('icon repair does not excuse unknown editor fields, conflicting scale, foreign paths or custom-image damage',t=>{
 const path=fixture(t),{id}=addNativeHostWidget(path,{profileId:1,name:'Text',payload:{action:'inputText',params:{text:'Hello'}}}),db=new DatabaseSync(path);
 const row=rows(path).find(r=>r.id===id),columns=JSON.parse(row.columns),base=JSON.parse(row.data);columns.icon=base.icon='resId://scene_widget_icon';base.iconScale=base.deploymentData.iconScale=0;db.prepare("UPDATE file_store SET data=NULL WHERE owner_id=? AND file_name='widget_icon'").run(id);
 for(const mutate of [d=>delete d.ultraCraft,d=>d.extCmd='unknown',d=>d.iconScale=1,d=>d.deploymentData.iconScale=50,d=>d.deploymentData.icon='file://image/foreign.png',d=>d.icon='custom.png',d=>d.typeId='unknown',d=>d.deploymentData.param.extra=true]){
  const data=structuredClone(base);mutate(data);db.prepare('UPDATE json_store SET columns=?,data=? WHERE id=?').run(JSON.stringify(columns),JSON.stringify(data),id);const before=rows(path);assert.equal(listNativeHostWidgets(path).widgets[0].editable,false);assert.throws(()=>configureNativeHostWidget(path,{id,name:'No'}));assert.deepEqual(rows(path),before);assert.equal(db.prepare("SELECT data FROM file_store WHERE owner_id=? AND file_name='widget_icon'").get(id).data,null);
 }db.close();
});
