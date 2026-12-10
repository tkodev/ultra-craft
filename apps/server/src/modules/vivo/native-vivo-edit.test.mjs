import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {editNativeVivoLayers} from './native-vivo-edit.mjs';
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'vivo-edit-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'source.umpf'),db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');put.run(1,'profile',null,'{"name":"Home"}','{}',0);put.run(2,'module',null,'{"productId":268435459,"name":"Vivo"}',JSON.stringify({opaque:{retained:true},netConfig:{ssid:'private',password:'secret'},dataConfig:{foreign:true,layers:[{id:1,uniqueId:'first',name:'First',default:true,widgets:[]},{id:2,uniqueId:'second',name:'Second',default:false,widgets:[{id:201,uniqueId:'button201',name:'Button',type:1,icon:'widget/201/rawIcon',iconUnpressed:'widget/201/unpressedIcon',iconPressed:'widget/201/pressedIcon',iconScalePercent:80}]}]}}),0);db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(2,'widget/201/unpressedIcon',Buffer.from('unchanged'));return {path,db,read:()=>JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=2').get().data)};}
test('Vivo layer removal preserves surviving identities, unknown fields and network settings',async t=>{const f=await fixture(t);t.after(()=>f.db.close());const before=f.read();const result=editNativeVivoLayers(f.path,2,[{operation:'add',name:'New'},{operation:'default',layerId:3},{operation:'reorder',ids:[3,1,2]},{operation:'remove',layerId:2}]);assert.deepEqual(result.layers.map(l=>l.id),[3,1]);assert.equal(result.layers[0].default,true);assert.deepEqual(f.read().netConfig,before.netConfig);assert.deepEqual(f.read().opaque,before.opaque);assert.equal(f.read().dataConfig.foreign,true);assert.equal(f.read().dataConfig.layers[1].uniqueId,'first');assert.deepEqual(f.db.prepare('SELECT * FROM file_store').all(),[]);assert.ok(!JSON.stringify(result).includes('secret'));});
test('Vivo removal protects uniqueId, keyCode and opaque references transactionally',async t=>{const f=await fixture(t);t.after(()=>f.db.close());for(const reference of [{profiles:{Home:{button201:{click:{}}}}},{profiles:{Home:{deployConfig:[{keyCode:201}]}}},{future:{opaque:'prefix-button201-suffix'}},{future:{layerId:2}}]){const data={...f.read(),...reference};f.db.prepare('UPDATE json_store SET data=? WHERE id=2').run(JSON.stringify(data));const before=f.read();assert.throws(()=>editNativeVivoLayers(f.path,2,[{operation:'add',name:'Draft'},{operation:'remove',layerId:2}]),/bindings are ambiguous|unknown references/);assert.deepEqual(f.read(),before);}});
test('Vivo invalid edits roll back the whole sequence',async t=>{const f=await fixture(t);t.after(()=>f.db.close());for(const change of [{operation:'remove',layerId:1},{operation:'reorder',ids:[1,1]},{operation:'default',layerId:8},{operation:'add',name:''}]){const before=f.read();assert.throws(()=>editNativeVivoLayers(f.path,2,[{operation:'add',name:'Draft'},change]));assert.deepEqual(f.read(),before);}});

test('Vivo button order preserves their identities and assets',async t=>{
 const f=await fixture(t);t.after(()=>f.db.close());const before=f.read(),layer=before.dataConfig.layers[1];
 layer.widgets.push({...layer.widgets[0],id:202,uniqueId:'button202',name:'Second button',icon:'widget/202/rawIcon',iconUnpressed:'widget/202/unpressedIcon',iconPressed:'widget/202/pressedIcon'});
 f.db.prepare('UPDATE json_store SET data=? WHERE id=2').run(JSON.stringify(before));
 const files=f.db.prepare('SELECT * FROM file_store').all();
 assert.throws(()=>editNativeVivoLayers(f.path,2,[{operation:'reorder-buttons',layerId:2,ids:[202,202]}]),/preserve every Vivo button/);
 const result=editNativeVivoLayers(f.path,2,[{operation:'reorder-buttons',layerId:2,ids:[202,201]}]);
 assert.deepEqual(result.layers[1].widgets.map(widget=>widget.id),[202,201]);
 assert.deepEqual(f.read().dataConfig.layers[1].widgets,[...layer.widgets].reverse());
 assert.deepEqual(f.db.prepare('SELECT * FROM file_store').all(),files);
});

test('Vivo removal cleans matching bindings and images atomically, protecting unrelated references',async t=>{
 const f=await fixture(t);t.after(()=>f.db.close());
 const gesture={enabled:true,actionList:[{deployData:{type:'CHANGE_PROFILE',id:'profile_1',values:[]}}],promptText:'Home',promptEnabled:true,promptDialogBg:''};
 const data=f.read();data.profiles={profile_1:{button201:{click:gesture},deployConfig:[{keyCode:201,widgetType:1,singleClick:{actions:gesture.actionList.map(a=>a.deployData),name:'Home',show:true,icon:''}}],opaque:{keep:true}}};
 f.db.prepare('UPDATE json_store SET data=? WHERE id=2').run(JSON.stringify(data));
 f.db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(99,'widget/201/unpressedIcon',Buffer.from('other-owner'));
 f.db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(2,'future/keep',Buffer.from('other-attachment'));
 const before=f.read(),files=f.db.prepare('SELECT * FROM file_store').all();
 f.db.prepare('UPDATE json_store SET data=? WHERE id=1').run(JSON.stringify({future:{button:'button201'}}));
 assert.throws(()=>editNativeVivoLayers(f.path,2,[{operation:'remove',layerId:2}]),/unknown references/);
 assert.deepEqual(f.read(),before);assert.deepEqual(f.db.prepare('SELECT * FROM file_store').all(),files);
 f.db.prepare('UPDATE json_store SET data=? WHERE id=1').run('{}');
 assert.throws(()=>editNativeVivoLayers(f.path,2,[{operation:'remove',layerId:2},{operation:'default',layerId:9}]),/Unknown/);
 assert.deepEqual(f.read(),before);assert.deepEqual(f.db.prepare('SELECT * FROM file_store').all(),files);
 const result=editNativeVivoLayers(f.path,2,[{operation:'remove',layerId:2}]);
 assert.equal(result.bindingCleanup.buttons,1);assert.deepEqual(f.read().profiles,{profile_1:{deployConfig:[],opaque:{keep:true}}});
 assert.equal(f.read().dataConfig.layers.length,1);assert.deepEqual(f.read().netConfig,before.netConfig);
 assert.deepEqual(f.db.prepare('SELECT owner_id,file_name FROM file_store ORDER BY owner_id').all().map(r=>({...r})),[{owner_id:2,file_name:'future/keep'},{owner_id:99,file_name:'widget/201/unpressedIcon'}]);
});
