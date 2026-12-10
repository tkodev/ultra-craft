import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateSync} from 'node:zlib';
import {crc32} from '../workspace/native-assets.mjs';
import {createNativeWorkspace} from '../workspace/native-workspace.mjs';
import {saveLocalVivoChanges,reviewLocalVivoChanges} from './native-vivo-local.mjs';
import {editNativeVivoLayers} from './native-vivo-edit.mjs';

async function fixture(t,withButton=false){
 const directory=await mkdtemp(join(tmpdir(),'vivo-local-'));t.after(()=>rm(directory,{recursive:true,force:true}));const source=join(directory,'source.umpf'),db=new DatabaseSync(source);
 db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
 const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
 put.run(1,'profile',null,'{"name":"Home","preferred":true,"showName":false,"icon":""}','{}',0);put.run(2,'host',null,'{"sn":"fixture-host","token":"secret-token"}','{}',0);
 put.run(3,'module',null,JSON.stringify({name:'Vivo',sn:'0011223344556677',productId:268435459,gatewayType:'can',netId:3,workMode:0,extraConfig:null}),JSON.stringify({netConfig:{ssid:'private-ssid',password:'private-pass'},opaque:{keep:true},dataConfig:{layers:[{id:1,name:'Original',uniqueId:'original',default:true,widgets:[]}]},profiles:{}}),0);db.close();
 if(withButton){
  const png=await readFile(new URL('../../assets/host-action.png',import.meta.url));
  editNativeVivoLayers(source,3,[{operation:'save-button',layerId:1,name:'Bound button',iconScalePercent:50,iconPng:png.toString('base64')}]);
  const db=new DatabaseSync(source),data=moduleData(source),button=data.dataConfig.layers[0].widgets[0];
  const action={type:'CHANGE_PROFILE',id:'profile_1',values:[]};
  data.profiles={profile_1:{[button.uniqueId]:{click:{enabled:true,actionList:[{deployData:action}],promptText:'Home',promptEnabled:true,promptDialogBg:''}},deployConfig:[{keyCode:101,widgetType:1,singleClick:{actions:[action],name:'Home',show:true,icon:''}}]}};
  db.prepare('UPDATE json_store SET data=? WHERE id=3').run(JSON.stringify(data));db.close();
 }
 let sessions=0;const options={source,workingCopy:join(directory,'working.umpf'),directory:join(directory,'state'),device:{withSession(){sessions++;throw Error('Unexpected device session');}}};
 const workspace=createNativeWorkspace(options);let view=await workspace.review();view=await workspace.confirmBaseline({baselineHash:view.baselineHash,authorityConfirmed:true});
 return {source,directory,options,workspace,view,sessions:()=>sessions};
}
const change={operation:'add',name:'Local layer'};
const input=revision=>({revision,operation:'vivo',moduleId:3,layerChanges:[change],saveLocal:true,confirmLocal:true});
const moduleData=path=>{const db=new DatabaseSync(path,{readOnly:true});try{return JSON.parse(db.prepare("SELECT data FROM json_store WHERE type='module' AND id=3").get().data);}finally{db.close();}};

test('saved Vivo editing persists/export/restart without changing source or applied resources and blocks profile deployment',async t=>{
 const f=await fixture(t),before=await readFile(f.source),applied=join(f.options.directory,'baseline','baseline.umpf'),appliedBefore=await readFile(applied);
 const saved=await f.workspace.modulePreparation(input(f.view.revision));assert.equal(saved.status,'local-saved');assert.equal(saved.vivoLocal.pending,true);assert.equal(saved.deploymentAvailable,false);assert.notEqual(saved.revision,f.view.revision);assert.equal(f.sessions(),0);
 const view=await f.workspace.review();assert.equal(view.dirty,true);assert.equal(view.vivoLocal.pending,true);assert.deepEqual(view.vivoLocal.modules,[{id:3,name:'Vivo'}]);assert.equal(moduleData(f.options.workingCopy).dataConfig.layers.length,2);
 assert.deepEqual(await readFile(f.source),before);assert.deepEqual(await readFile(applied),appliedBefore);
 await assert.rejects(f.workspace.deploy({revision:view.revision,authorityConfirmed:true}),/Vivo changes are saved locally/);assert.equal(f.sessions(),0);
 const exported=await f.workspace.export(),exportPath=join(f.directory,'export.umpf');await writeFile(exportPath,exported);assert.equal(moduleData(exportPath).dataConfig.layers.length,2);
 const restarted=createNativeWorkspace(f.options);assert.equal((await restarted.review()).vivoLocal.pending,true);await assert.rejects(restarted.deploy({revision:view.revision,authorityConfirmed:true}),/Vivo changes/);assert.equal(f.sessions(),0);
 const inventory=await restarted.modulePreparation();assert.equal(inventory.vivoLocal.pending,true);assert.ok(!JSON.stringify(inventory.vivoLocal).includes('private-'));
});

test('Vivo discard restores only applied resources while preserving unrelated local edits',async t=>{
 const f=await fixture(t);const saved=await f.workspace.modulePreparation(input(f.view.revision));
 let view=await f.workspace.edit('rename',{revision:saved.revision,id:1,name:'Renamed locally'});view=await f.workspace.edit('rename-module',{revision:view.revision,moduleId:3,name:'Vivo label'});
 const discarded=await f.workspace.modulePreparation({revision:view.revision,operation:'vivo',moduleId:3,saveLocal:true,confirmLocal:true,discardLocal:true});
 assert.equal(discarded.status,'local-discarded');assert.equal(discarded.vivoLocal.pending,false);assert.deepEqual(moduleData(f.options.workingCopy),moduleData(f.source));
 const after=await f.workspace.review();assert.equal(after.project.profiles[0].name,'Renamed locally');assert.equal(after.modules.modules.find(module=>module.id===3).name,'Vivo label');assert.equal(after.dirty,true);assert.equal(f.sessions(),0);
});

test('stale, unconfirmed, invalid, recovery and source-change saves do not alter the working file',async t=>{
 const f=await fixture(t),before=await readFile(f.options.workingCopy);
 for(const attempted of [{...input('stale')},{...input(f.view.revision),confirmLocal:false},{...input(f.view.revision),layerChanges:[change,{operation:'default',layerId:99}]},{...input(f.view.revision),operation:'replace-wired'}]){
  await assert.rejects(f.workspace.modulePreparation(attempted));assert.deepEqual(await readFile(f.options.workingCopy),before);
 }
 // Even direct atomic-save calls require the content revision.
 await assert.rejects(saveLocalVivoChanges(f.options.workingCopy,f.source,input('old')),/changed/);assert.deepEqual(await readFile(f.options.workingCopy),before);
 const statePath=join(f.options.directory,'state.json'),state=JSON.parse(await readFile(statePath));await writeFile(statePath,JSON.stringify({...state,phase:'recovery-required'}));
 await assert.rejects(createNativeWorkspace(f.options).modulePreparation(input(f.view.revision)),/Restore/);assert.deepEqual(await readFile(f.options.workingCopy),before);await writeFile(statePath,JSON.stringify(state));
 const db=new DatabaseSync(f.source);db.prepare("UPDATE json_store SET columns=? WHERE id=1").run('{"name":"Changed","preferred":true,"showName":false,"icon":""}');db.close();
 await assert.rejects(f.workspace.modulePreparation(input(f.view.revision)),/Source project changed/);assert.deepEqual(await readFile(f.options.workingCopy),before);assert.equal(f.sessions(),0);
});

test('Vivo resource changes include attachment bytes and reject discard when bindings changed',async t=>{
 const f=await fixture(t);await f.workspace.modulePreparation(input(f.view.revision));const db=new DatabaseSync(f.options.workingCopy);
 db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(3,'widget/101/rawIcon',Buffer.from('edited'));
 const changed=moduleData(f.options.workingCopy);changed.profiles={'1':{unknownBinding:'keep'}};db.prepare('UPDATE json_store SET data=? WHERE id=3').run(JSON.stringify(changed));db.close();
 assert.equal(reviewLocalVivoChanges(f.options.workingCopy,f.source).pending,true);const view=await f.workspace.review(),before=await readFile(f.options.workingCopy);
 await assert.rejects(f.workspace.modulePreparation({revision:view.revision,operation:'vivo',moduleId:3,saveLocal:true,confirmLocal:true,discardLocal:true}),/binding changes/);assert.deepEqual(await readFile(f.options.workingCopy),before);
});


test('saved Vivo button images export and discard without touching applied attachments',async t=>{
 const f=await fixture(t),header=Buffer.alloc(13);header.writeUInt32BE(1);header.writeUInt32BE(1,4);header[8]=8;header[9]=6;
 const chunk=(type,data)=>{const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(type,4);data.copy(b,8);b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4);return b;};
 const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(Buffer.from([0,255,0,0,255]))),chunk('IEND',Buffer.alloc(0))]);
 const saved=await f.workspace.modulePreparation({...input(f.view.revision),layerChanges:[{operation:'save-button',layerId:1,name:'Red',iconScalePercent:50,iconPng:png.toString('base64')}]});
 const files=path=>{const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT file_name,data FROM file_store WHERE owner_id=3 ORDER BY file_name').all();}finally{db.close();}};
 const current=files(f.options.workingCopy);assert.deepEqual(current.map(file=>file.file_name),['widget/101/pressedIcon','widget/101/rawIcon','widget/101/unpressedIcon']);assert.deepEqual(Buffer.from(current[1].data),png);assert.equal(files(f.source).length,0);
 const exported=join(f.directory,'with-images.umpf');await writeFile(exported,await f.workspace.export());assert.deepEqual(files(exported),current);
 await f.workspace.modulePreparation({revision:saved.revision,operation:'vivo',moduleId:3,saveLocal:true,confirmLocal:true,discardLocal:true});assert.deepEqual(files(f.options.workingCopy),[]);assert.deepEqual(moduleData(f.options.workingCopy),moduleData(f.source));assert.equal(f.sessions(),0);
});

test('Vivo change review preserves imported null or malformed attachments without crashing the workspace',async t=>{
 const f=await fixture(t),db=new DatabaseSync(f.options.workingCopy);
 db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(3,'widget/101/rawIcon',null);
 db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(3,'widget/101/pressedIcon',17);db.close();
 const bytes=await readFile(f.options.workingCopy);
 assert.equal(reviewLocalVivoChanges(f.options.workingCopy,f.options.workingCopy).pending,false);
 assert.equal(reviewLocalVivoChanges(f.options.workingCopy,f.source).pending,true);
 assert.equal((await f.workspace.review()).vivoLocal.pending,true);
 assert.deepEqual(await readFile(f.options.workingCopy),bytes);
});

test('saved bound-button removal exports, blocks device Apply and discards back to exact bindings and images',async t=>{
 const f=await fixture(t,true),original=moduleData(f.source),sourceBytes=await readFile(f.source);
 const saved=await f.workspace.modulePreparation({...input(f.view.revision),layerChanges:[{operation:'remove-button',layerId:1,buttonId:101,removeBindings:true}]});
 assert.equal(saved.bindingCleanup.buttons,1);assert.equal(saved.vivoLocal.pending,true);
 assert.deepEqual(moduleData(f.options.workingCopy).profiles,{profile_1:{deployConfig:[]}});
 const view=await f.workspace.review();await assert.rejects(f.workspace.deploy({revision:view.revision,authorityConfirmed:true}),/Vivo changes/);
 const exported=join(f.directory,'removed.umpf');await writeFile(exported,await f.workspace.export());assert.deepEqual(moduleData(exported).profiles,{profile_1:{deployConfig:[]}});
 const restarted=createNativeWorkspace(f.options);await restarted.modulePreparation({revision:view.revision,operation:'vivo',moduleId:3,saveLocal:true,confirmLocal:true,discardLocal:true});
 assert.deepEqual(moduleData(f.options.workingCopy),original);assert.equal((await restarted.review()).dirty,false);assert.deepEqual(await readFile(f.source),sourceBytes);assert.equal(f.sessions(),0);
 const files=path=>{const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT * FROM file_store ORDER BY file_name').all();}finally{db.close();}};
 assert.deepEqual(files(f.options.workingCopy),files(f.source));
});

test('discarding Vivo removal refuses later unrelated binding edits without losing either change',async t=>{
 const f=await fixture(t,true);await f.workspace.modulePreparation({...input(f.view.revision),layerChanges:[{operation:'remove-button',layerId:1,buttonId:101,removeBindings:true}]});
 const db=new DatabaseSync(f.options.workingCopy),data=moduleData(f.options.workingCopy);data.profiles.profile_1.foreign={keep:true};db.prepare('UPDATE json_store SET data=? WHERE id=3').run(JSON.stringify(data));db.close();
 const view=await f.workspace.review(),before=await readFile(f.options.workingCopy);
 await assert.rejects(f.workspace.modulePreparation({revision:view.revision,operation:'vivo',moduleId:3,saveLocal:true,confirmLocal:true,discardLocal:true}),/binding changes/);
 assert.deepEqual(await readFile(f.options.workingCopy),before);assert.equal(f.sessions(),0);
});
