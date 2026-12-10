import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {mkdtemp,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {addNativeBeszelWidget,listNativeBeszelWidgets} from './native-beszel-widget.mjs';
import {previewNativeProfiles,removeNativeWidget} from '@ultra-craft/corebar/native-project';import {nativeProfileLayout} from '@ultra-craft/corebar/native-widget-catalog';
import {buildNativeWidgetAssets} from './native-plugin.mjs';import {readBoundedZip,validateIconPng} from './native-assets.mjs';
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'beszel-widget-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'project.umpf'),db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Home","preferred":true,"showName":false,"icon":""}','{}',0);db.close();return path;}
const selection={profileId:1,systemId:'abcd1234',sensor:'coretemp_package_id_0',name:'Server'};
const rows=path=>{const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT * FROM json_store ORDER BY id').all();}finally{db.close();}};
test('combined Beszel tile occupies one slot, exports a portable placeholder image and has a no-op tap',async t=>{
 const path=await fixture(t),before=rows(path),widget=addNativeBeszelWidget(path,selection),listed=listNativeBeszelWidgets(path);
 assert.deepEqual(listed,[widget]);assert.equal(nativeProfileLayout(path)[0].usedSlots,1);
 const row=rows(path).find(row=>row.id===widget.id),columns=JSON.parse(row.columns),data=JSON.parse(row.data);
 assert.equal(columns.widgetType,'beszelTelemetry');assert.equal(columns.name,'Server');assert.deepEqual(data.ultraCraft,{created:true,beszel:{systemId:selection.systemId,sensor:selection.sensor,name:'Server'}});
 assert.deepEqual(previewNativeProfiles(path).request.data[0].widget,[{id:widget.uid,type:'PC_CONTROL',name:'',icon:widget.icon,iconScale:92,param:{output:0}}]);
 const archive=readBoundedZip(buildNativeWidgetAssets(path));const png=archive.get(`image/${widget.uid}.png`);assert.ok(png);validateIconPng(png);
 removeNativeWidget(path,1,widget.id);assert.deepEqual(rows(path),before);assert.deepEqual(listNativeBeszelWidgets(path),[]);
});
test('invalid selections and full profiles cannot mutate existing widgets',async t=>{
 const path=await fixture(t),before=rows(path);
 for(const change of [{profileId:99},{profileId:0},{systemId:'bad/path'},{systemId:'x'.repeat(65)},{sensor:''},{sensor:'cpu\n'},{name:''}]){assert.throws(()=>addNativeBeszelWidget(path,{...selection,...change}));assert.deepEqual(rows(path),before);}
 for(let i=0;i<5;i++)addNativeBeszelWidget(path,{...selection,name:`Server ${i}`});const full=rows(path);assert.throws(()=>addNativeBeszelWidget(path,selection),/free slot/);assert.deepEqual(rows(path),full);
});
test('imported or modified Beszel records remain unchanged and never become eligible for live updates',async t=>{
 const path=await fixture(t),widget=addNativeBeszelWidget(path,selection),db=new DatabaseSync(path),original=JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=?').get(widget.id).data);
 try{for(const change of [data=>data.deploymentData.name='unexpected title',data=>data.deploymentData.param.output=10,data=>data.deploymentData.param.payload={action:'execCmd',params:{cmd:'private'}},data=>delete data.ultraCraft.created,data=>data.ultraCraft.beszel.secret='private',data=>data.unknown=true]){
  const data=structuredClone(original);change(data);db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),widget.id);const before=rows(path),result=listNativeBeszelWidgets(path);
  assert.equal(result[0].editable,false);assert.equal(result[0].systemId,undefined);assert.ok(!JSON.stringify(result).includes('private'));assert.deepEqual(rows(path),before);
 }}finally{db.close();}
});
