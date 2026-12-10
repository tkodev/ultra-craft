import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {addNativeShortcutWidget} from './native-shortcut-widget.mjs';
import {listNativePluginShortcuts,setNativePluginShortcut,setNativePluginScale} from './native-plugin.mjs';
import {previewNativeProfiles,summarizeNativeProject,removeNativeWidget,renameNativeWidget} from '@ultra-craft/corebar/native-project';
function fixture(t){const dir=mkdtempSync(join(tmpdir(),'ultra-shortcut-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'project.umpf'),db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile','true',JSON.stringify({name:'Home',preferred:true,showName:false,icon:''}),'{}',0);db.close();return path;}
function rows(path){const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT * FROM json_store ORDER BY id').all();}finally{db.close();}}
test('standalone USB shortcuts round-trip keys, name and size without a plugin or host listener',t=>{
 const path=fixture(t),baseline=rows(path),{id}=addNativeShortcutWidget(path,{profileId:1,name:'Spotlight',keys:[227,44]});
 assert.deepEqual(previewNativeProfiles(path).request.data[0].widget[0].param,{output:5,keys:[227,44]});
 assert.equal(listNativePluginShortcuts(path).widgets[0].editable,true);assert.equal(summarizeNativeProject(path).profiles[0].widgets[0].iconScale,50);
 const db=new DatabaseSync(path),original=JSON.parse(rows(path)[1].data);delete original.ultraCraft;original.opaque={retained:true};original.deploymentData.opaque='keep';db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(original),id);db.close();
 setNativePluginShortcut(path,id,[225,4]);setNativePluginScale(path,id,60);renameNativeWidget(path,id,'Letter');
 const data=JSON.parse(rows(path)[1].data),dto=previewNativeProfiles(path).request.data[0].widget[0];assert.deepEqual(dto.param,{output:5,keys:[225,4]});assert.equal(dto.name,'Letter');assert.equal(dto.iconScale,60);assert.equal(dto.id,original.deploymentData.id);assert.equal(dto.opaque,'keep');assert.deepEqual(data.opaque,{retained:true});assert.equal(data.ultraCraft,undefined);
 removeNativeWidget(path,1,id);assert.deepEqual(rows(path),baseline);
});
test('invalid and ambiguous shortcuts preserve the project, and a sixth slot is rejected',t=>{
 const path=fixture(t),input={profileId:1,name:'Shortcut',keys:[227,44]},before=rows(path);
 for(const patch of [{keys:[]},{keys:[227]},{keys:[4,4]},{keys:[65535]},{keys:[4,5,6,7,8,9,10]},{iconScale:24},{name:''},{profileId:99}]){assert.throws(()=>addNativeShortcutWidget(path,{...input,...patch}));assert.deepEqual(rows(path),before);}
 const {id}=addNativeShortcutWidget(path,input),db=new DatabaseSync(path),original=JSON.parse(rows(path)[1].data);
 for(const change of [d=>d.rawData={keys:[5]},d=>{d.pluginUuid='opaque-import';delete d.ultraCraft;},d=>d.extCmd='other',d=>d.deploymentData.id='mismatch',d=>d.deploymentData.param.extra=true,d=>d.name='Mismatch',d=>d.iconScale=100]){const data=structuredClone(original);change(data);db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id);const prior=rows(path);assert.equal(listNativePluginShortcuts(path).widgets[0].editable,false);assert.throws(()=>setNativePluginShortcut(path,id,[4]));assert.deepEqual(rows(path),prior);}
 db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(original),id);db.close();for(let i=0;i<4;i++)addNativeShortcutWidget(path,input);const full=rows(path);assert.throws(()=>addNativeShortcutWidget(path,input),/free slot/);assert.deepEqual(rows(path),full);
});
