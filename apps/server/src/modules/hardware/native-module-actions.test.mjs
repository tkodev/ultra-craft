import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nativeModuleActions,editNativeModuleActions} from './native-module-actions.mjs';
import {previewNativeProfiles} from '@ultra-craft/corebar/native-project';
import {editKnobKey} from './native-knob-bindings.mjs';
import {knobCleanupProfiles} from './knob-scene-cleanup.mjs';
import {senseCubeCleanupProfiles} from './sense-scene-cleanup.mjs';

async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'ultra-module-actions-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'p.umpf');const db=new DatabaseSync(path);
 db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
 for(const id of [1,2])put.run(id,'profile',String(id===1),JSON.stringify({name:`Profile ${id}`,preferred:id===1,icon:'',showName:false}),'{}',id);
 for(const [id,productId]of [[3,268435457],[4,268435460],[5,268435458]])put.run(id,'module',null,JSON.stringify({name:`Module ${id}`,productId,sn:`fixture-${id}`}),JSON.stringify({foreign:{keep:true}}),id);db.close();
 const read=id=>{const db=new DatabaseSync(path);try{return JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=?').get(id).data);}finally{db.close();}};
 const write=(id,data)=>{const db=new DatabaseSync(path);db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id);db.close();};
 return {path,read,write};
}
test('all Dot, Sense and Knob button slots support ordered actions, prompts, disable/enable and clearing while preserving siblings',async t=>{
 const {path,read}=await fixture(t);const slots=nativeModuleActions(path).filter(b=>b.profileId===1);assert.equal(slots.length,17);
 for(const slot of slots){const input={moduleId:slot.moduleId,profileId:1,event:slot.event,...(slot.button?{button:slot.button}:{})};
  editNativeModuleActions(path,{...input,actions:[{type:'DELAY',seconds:1},{type:'CHANGE_PROFILE',profileId:2}],promptText:'Two actions',promptEnabled:false});
  const find=()=>nativeModuleActions(path).find(b=>b.moduleId===slot.moduleId&&b.profileId===1&&b.event===slot.event&&b.button===slot.button);
  assert.equal(find().enabled,true);assert.deepEqual(find().actions.map(a=>a.type),['DELAY','CHANGE_PROFILE']);assert.equal(find().promptEnabled,false);
  const before=previewNativeProfiles(path).request.data;editNativeModuleActions(path,{...input,operation:'disable'});const after=previewNativeProfiles(path).request.data;
  assert.equal(find().enabled,false);if(slot.moduleId===4)assert.ok(senseCubeCleanupProfiles(before,after));if(slot.moduleId===5)assert.ok(knobCleanupProfiles(before,after));
  editNativeModuleActions(path,{...input,operation:'enable'});assert.deepEqual(previewNativeProfiles(path).request.data,before);
  editNativeModuleActions(path,{...input,operation:'clear'});assert.equal(find().empty,true);assert.deepEqual(read(slot.moduleId).foreign,{keep:true});
 }
});
test('source indexes preserve same-type opaque metadata and reject duplicate or invalid references atomically',async t=>{
 const {path,read,write}=await fixture(t),input={moduleId:3,profileId:1,button:'button2',event:'doubleClick'};
 editNativeModuleActions(path,{...input,actions:[{type:'DELAY',seconds:1},{type:'DELAY',seconds:2}]});let data=read(3);const config=data.profiles.profile_1;
 config.button2.doubleClick.actionList[0].opaque='first';config.button2.doubleClick.actionList[1].opaque='second';config.button3={foreign:'keep'};write(3,data);
 editNativeModuleActions(path,{...input,actions:[{type:'DELAY',seconds:3,sourceIndex:1},{type:'DELAY',seconds:4,sourceIndex:0}]});data=read(3);assert.deepEqual(data.profiles.profile_1.button2.doubleClick.actionList.map(a=>a.opaque),['second','first']);assert.equal(data.profiles.profile_1.button3.foreign,'keep');
 const before=await readFile(path);assert.throws(()=>editNativeModuleActions(path,{...input,actions:[{type:'DELAY',seconds:1,sourceIndex:0},{type:'DELAY',seconds:1,sourceIndex:0}]}),/source/);assert.deepEqual(await readFile(path),before);
 data.profiles.profile_1.deployConfig[0].doubleClick.extra='preserve';write(3,data);assert.equal(nativeModuleActions(path).find(b=>b.moduleId===3&&b.profileId===1&&b.event==='doubleClick'&&b.button==='button2').supported,false);assert.throws(()=>editNativeModuleActions(path,{...input,operation:'clear'}),/differ/);
});
test('app choices gate creation and re-enabling but unavailable apps remain removable',async t=>{
 const {path}=await fixture(t),input={moduleId:4,profileId:1,event:'mode3'},apps=[{value:'com.ultrabar.calculator',label:'Calculator'}];
 assert.throws(()=>editNativeModuleActions(path,{...input,actions:[{type:'ACTIVITY',package:apps[0].value}]}),/eligible/);
 editNativeModuleActions(path,{...input,actions:[{type:'ACTIVITY',package:apps[0].value}]},apps);editNativeModuleActions(path,{...input,operation:'disable'});
 assert.throws(()=>editNativeModuleActions(path,{...input,operation:'enable'}),/eligible/);editNativeModuleActions(path,{...input,operation:'enable'},apps);
 editNativeModuleActions(path,{...input,operation:'clear'});assert.ok(nativeModuleActions(path).find(b=>b.moduleId===4&&b.profileId===1&&b.event==='mode3').empty);
});

test('Knob sequences preserve rotation targets, sibling gestures and imported metadata',async t=>{
 const {path,read,write}=await fixture(t),input={moduleId:5,profileId:1,event:'click'};
 editKnobKey(path,{moduleId:5,profileId:1,control:'rotation',event:'turnRight',operation:'create',target:'local:volume'});
 editKnobKey(path,{moduleId:5,profileId:1,control:'button',event:'doubleClick',operation:'create',targetProfileId:2});
 const baseline=read(5);
 editNativeModuleActions(path,{...input,actions:[{type:'DELAY',seconds:2},{type:'CHANGE_PROFILE',profileId:2}],promptText:'Knob sequence'});
 let data=read(5);assert.deepEqual(data.profiles.profile_1.knob,baseline.profiles.profile_1.knob);
 assert.deepEqual(data.profiles.profile_1.deployConfig.clockwise,baseline.profiles.profile_1.deployConfig.clockwise);
 assert.deepEqual(data.profiles.profile_1.deployConfig.button.doubleClick,baseline.profiles.profile_1.deployConfig.button.doubleClick);
 editNativeModuleActions(path,{...input,operation:'disable'});editNativeModuleActions(path,{...input,operation:'clear'});
 data=read(5);assert.deepEqual(data.profiles.profile_1.deployConfig,baseline.profiles.profile_1.deployConfig);
 data.profiles.profile_1.deployConfig.button.keyCode=9;write(5,data);const before=await readFile(path);
 assert.throws(()=>editNativeModuleActions(path,{...input,actions:[{type:'DELAY',seconds:1}]}),/Knob Key button/);assert.deepEqual(await readFile(path),before);
});

test('Mac actions serialize, edit and disable across Dot, Sense and Knob without retaining obsolete command parameters',async t=>{
 const {path}=await fixture(t),payload={action:'execCmd',params:{cmd:'printf safe'}};
 for(const input of [{moduleId:3,button:'button2',event:'doubleClick'},{moduleId:4,event:'mode1'},{moduleId:5,event:'click'}]){
  editNativeModuleActions(path,{...input,profileId:1,actions:[{type:'PC_CONTROL',payload}]});
  let binding=nativeModuleActions(path).find(b=>b.moduleId===input.moduleId&&b.profileId===1&&b.event===input.event&&(!input.button||b.button===input.button));assert.deepEqual(binding.actions[0].payload,payload);
  editNativeModuleActions(path,{...input,profileId:1,actions:[{type:'PC_CONTROL',payload:{action:'openFile',params:{path:'/tmp/a'}},sourceIndex:0}]});
  assert.equal(JSON.stringify(previewNativeProfiles(path).request).includes('printf safe'),false);
  editNativeModuleActions(path,{...input,profileId:1,operation:'disable'});assert.equal(JSON.stringify(previewNativeProfiles(path).request).includes('/tmp/a'),false);
 }
});

test('Dot Sense and Knob capability gestures require catalog and preserve disable/enable cleanup',async t=>{
 const {path,read}=await fixture(t),capabilities=[{packageName:'com.example.player',actionId:'play',appName:'Player',name:'Play',parameters:[]}],action={type:'APP_CAPABILITY',packageName:'com.example.player',actionId:'play',params:{}};
 for(const slot of [{moduleId:3,button:'button1',event:'click'},{moduleId:4,event:'mode1'},{moduleId:5,event:'click'}]){
  const input={...slot,profileId:1};assert.throws(()=>editNativeModuleActions(path,{...input,actions:[action]}),/Refresh app capabilities/);editNativeModuleActions(path,{...input,actions:[action]},[],capabilities);
  const find=c=>nativeModuleActions(path,[],c).find(b=>b.moduleId===slot.moduleId&&b.profileId===1&&b.event===slot.event&&b.button===slot.button);assert.equal(find([]).supported,false);assert.equal(find(capabilities).enabled,true);assert.deepEqual(find(capabilities).actions[0].params,{});
  editNativeModuleActions(path,{...input,operation:'disable'},[],capabilities);assert.equal(find(capabilities).enabled,false);editNativeModuleActions(path,{...input,operation:'enable'},[],capabilities);assert.equal(find(capabilities).enabled,true);editNativeModuleActions(path,{...input,operation:'clear'},[],capabilities);assert.equal(find(capabilities).empty,true);assert.deepEqual(read(slot.moduleId).foreign,{keep:true});
 }
});
