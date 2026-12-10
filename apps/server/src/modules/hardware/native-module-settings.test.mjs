import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {nativeModuleSettings,setDotKeyProfile} from './native-module-settings.mjs';
async function emptyDotFixture(t,data={foreign:{keep:true}}){
 const dir=await mkdtemp(join(tmpdir(),'ultra-dot-create-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'p.umpf');
 const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
 put.run(1,'profile',null,'{"name":"Home","preferred":true}','{}',0);put.run(2,'profile',null,'{"name":"Second"}','{}',1);
 put.run(3,'module',null,'{"name":"Dot Key","productId":268435457}',JSON.stringify(data),0);put.run(4,'module',null,'{"name":"Sense","productId":268435460}','{"keep":true}',1);db.close();
 const read=()=>{const db=new DatabaseSync(path);try{return JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=3').get().data);}finally{db.close();}};
 const write=value=>{const db=new DatabaseSync(path);try{db.prepare('UPDATE json_store SET data=? WHERE id=3').run(JSON.stringify(value));}finally{db.close();}};
 const binding=(button,event)=>nativeModuleSettings(path).modules.find(module=>module.id===3).profiles.find(profile=>profile.profileId===1).bindings.find(binding=>binding.button===button&&binding.event===event);
 return {path,read,write,binding};
}
test('Dot Key target edits preserve other gestures, actions, modules and editor metadata',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ultra-dot-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'p.umpf');const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
 put.run(1,'profile',null,'{"name":"Home","preferred":true}','{}',0);put.run(2,'profile',null,'{"name":"Test"}','{}',1);
 const action={id:'profile',type:'CHANGE_PROFILE',values:[{id:'1',value:'profile_1',unknown:true}],extra:'keep'};
 const config={button1:{click:{enabled:true,extra:42,actionList:[{deployData:structuredClone(action),rawData:{components:[{id:'1',options:[{label:'Home',value:'profile_1',extra:true}]}]}}]}},deployConfig:[{keyCode:2,singleClick:{show:true,name:'Click',actions:[action,{type:'OTHER',opaque:1}]},doubleClick:{opaque:2}},{keyCode:3,singleClick:{opaque:3}}]};const data={profiles:{profile_1:config},unknown:'keep'};put.run(3,'module',null,'{"name":"Dot Key","productId":268435457}',JSON.stringify(data),0);db.close();
 assert.equal(nativeModuleSettings(path).modules[0].profiles[0].targetProfile,'profile_1');setDotKeyProfile(path,{moduleId:3,profileId:1,targetProfileId:2});assert.throws(()=>setDotKeyProfile(path,{moduleId:3,profileId:1,targetProfileId:99}),/Unknown/);
 const check=new DatabaseSync(path,{readOnly:true});const next=JSON.parse(check.prepare('SELECT data FROM json_store WHERE id=3').get().data);check.close();assert.equal(next.profiles.profile_1.deployConfig[0].singleClick.actions[0].values[0].value,'profile_2');assert.deepEqual(next.profiles.profile_1.deployConfig[0].doubleClick,config.deployConfig[0].doubleClick);assert.deepEqual(next.profiles.profile_1.deployConfig[1],config.deployConfig[1]);assert.equal(next.profiles.profile_1.button1.click.extra,42);assert.equal(next.profiles.profile_1.button1.click.actionList[0].rawData.components[0].options[0].extra,true);assert.equal(next.unknown,'keep');
});

test('all nine gestures create, disable, edit while disabled, enable and clear with native serialization',async t=>{
 const {path,read,binding}=await emptyDotFixture(t);
 const buttons={button1:2,button2:1,button3:0},events={click:['singleClick','Click'],doubleClick:['doubleClick','Double Click'],longPress:['longPress','Long Press']};
 for(const [button,keyCode]of Object.entries(buttons))for(const [event,[wireEvent,label]]of Object.entries(events)){
  const input={moduleId:3,profileId:1,button,event};
  assert.equal(binding(button,event).canCreate,true);
  setDotKeyProfile(path,{...input,operation:'create',targetProfileId:2});
  const created=read(),editor=created.profiles.profile_1[button][event];
  const prompt=`Button${button.slice(-1)}-${label}`;
  assert.deepEqual(editor,{enabled:true,promptDialogBg:'',promptEnabled:true,promptText:prompt,actionList:[{
   configDesc:'[Corebar] Switch Profile -> Second',deployData:{id:'profile',type:'CHANGE_PROFILE',values:[{id:'1',value:'profile_2'}]},
   rawData:{components:[{id:'1',inputType:'STR',name:'',options:[{label:'Home',value:'profile_1'},{label:'Second',value:'profile_2'}],uiType:'SELECT',unit:''}],id:'profile',last:true,name:'Switch Profile',objectName:'Corebar',type:'CHANGE_PROFILE',unit:''},
  }]});
  assert.deepEqual(created.profiles.profile_1.deployConfig.find(key=>key.keyCode===keyCode)[wireEvent],{actions:[{id:'profile',type:'CHANGE_PROFILE',values:[{id:'1',value:'profile_2'}]}],icon:'',name:prompt,show:true});
  assert.equal(binding(button,event).canDisable,true);
  setDotKeyProfile(path,{...input,operation:'disable'});
  const disabled=read();assert.equal(disabled.profiles.profile_1[button][event].enabled,false);assert.deepEqual(disabled.profiles.profile_1.deployConfig,[]);
  assert.equal(binding(button,event).canEnable,true);assert.equal(binding(button,event).targetProfile,'profile_2');
  setDotKeyProfile(path,{...input,operation:'set',targetProfileId:1});
  assert.equal(read().profiles.profile_1[button][event].enabled,false);assert.deepEqual(read().profiles.profile_1.deployConfig,[]);
  setDotKeyProfile(path,{...input,operation:'enable'});
  assert.equal(read().profiles.profile_1.deployConfig[0][wireEvent].actions[0].values[0].value,'profile_1');
  assert.equal(binding(button,event).canClear,true);
  setDotKeyProfile(path,{...input,operation:'clear'});
  assert.deepEqual(read().profiles.profile_1.deployConfig,[]);assert.deepEqual(read().profiles.profile_1[button][event].actionList,[]);
  assert.equal(read().profiles.profile_1[button][event].promptText,prompt);assert.equal(binding(button,event).canCreate,true);
 }
 assert.deepEqual(read().foreign,{keep:true});
});

test('creation preserves empty-gesture metadata, siblings and unknown key-level fields',async t=>{
 const initial={profiles:{profile_1:{foreign:'keep',button1:{click:{enabled:false,promptText:'Custom',promptEnabled:false,promptDialogBg:'asset.png',future:42,actionList:[]},doubleClick:{foreign:'keep'}},deployConfig:[{keyCode:2,foreign:'keep',doubleClick:{actions:[{type:'OTHER'}],unknown:true}}]}},foreign:42};
 const {path,read}=await emptyDotFixture(t,initial),input={moduleId:3,profileId:1,button:'button1',event:'click'};
 setDotKeyProfile(path,{...input,operation:'create',targetProfileId:2});
 const added=read();assert.deepEqual(added.profiles.profile_1.button1.doubleClick,initial.profiles.profile_1.button1.doubleClick);assert.deepEqual(added.profiles.profile_1.deployConfig[0].doubleClick,initial.profiles.profile_1.deployConfig[0].doubleClick);
 assert.equal(added.profiles.profile_1.button1.click.future,42);assert.equal(added.profiles.profile_1.deployConfig[0].singleClick.show,false);assert.equal(added.profiles.profile_1.deployConfig[0].singleClick.icon,'asset.png');
 setDotKeyProfile(path,{...input,operation:'disable'});setDotKeyProfile(path,{...input,operation:'enable'});setDotKeyProfile(path,{...input,operation:'clear'});
 const after=read();assert.equal(after.profiles.profile_1.button1.click.future,42);assert.equal(after.profiles.profile_1.button1.click.promptText,'Custom');assert.deepEqual(after.profiles.profile_1.deployConfig,initial.profiles.profile_1.deployConfig);
});

test('never creates over existing actions or clears/toggles multi-action, unknown or mismatched scenes',async t=>{
 for(const variant of ['multiple','unknown','mismatch','unknown-scene-field']){
  const {path,read,write,binding}=await emptyDotFixture(t),input={moduleId:3,profileId:1,button:'button2',event:'longPress'};
  setDotKeyProfile(path,{...input,operation:'create',targetProfileId:2});const modified=read(),editor=modified.profiles.profile_1.button2.longPress,scene=modified.profiles.profile_1.deployConfig[0].longPress;
  if(variant==='multiple'){editor.actionList.push({deployData:{type:'OTHER'}});scene.actions.push({type:'OTHER'});}
  if(variant==='unknown'){editor.actionList[0].deployData.type='OTHER';scene.actions[0].type='OTHER';}
  if(variant==='mismatch')scene.actions[0].values[0].value='profile_1';
  if(variant==='unknown-scene-field')scene.future={keep:true};
  write(modified);const before=read();
  assert.equal(binding('button2','longPress').canCreate,false);assert.equal(binding('button2','longPress').canClear,false);assert.equal(binding('button2','longPress').canDisable,false);
  for(const operation of ['create','clear','enable','disable'])assert.throws(()=>setDotKeyProfile(path,{...input,operation,targetProfileId:1}));
  assert.deepEqual(read(),before);
 }
});

test('validates source/target profiles, module kind and malformed mappings before fresh changes',async t=>{
 const {path,read,write,binding}=await emptyDotFixture(t),before=read();
 for(const input of [{moduleId:3,profileId:99,targetProfileId:2},{moduleId:3,profileId:1,targetProfileId:99},{moduleId:4,profileId:1,targetProfileId:2},{moduleId:99,profileId:1,targetProfileId:2}])assert.throws(()=>setDotKeyProfile(path,{...input,operation:'create'}));
 assert.deepEqual(read(),before);
 for(const malformed of [{profiles:[]},{profiles:{profile_1:[]}},{profiles:{profile_1:{deployConfig:{}}}},{profiles:{profile_1:{button1:{click:{promptEnabled:'yes'}}}}},{profiles:{profile_1:{deployConfig:[{keyCode:2,singleClick:{name:'Imported prompt',actions:[]}}]}}}]){
  write(malformed);assert.equal(binding('button1','click').canCreate,false);assert.throws(()=>setDotKeyProfile(path,{moduleId:3,profileId:1,targetProfileId:2,operation:'create'}));assert.deepEqual(read(),malformed);
 }
});

test('disabled gestures cannot enable a missing profile and can still be cleared safely',async t=>{
 const {path,read,write,binding}=await emptyDotFixture(t),input={moduleId:3,profileId:1,button:'button3',event:'doubleClick'};
 setDotKeyProfile(path,{...input,operation:'create',targetProfileId:2});setDotKeyProfile(path,{...input,operation:'disable'});
 const data=read();data.profiles.profile_1.button3.doubleClick.actionList[0].deployData.values[0].value='profile_99';write(data);
 assert.equal(binding('button3','doubleClick').canEnable,false);assert.throws(()=>setDotKeyProfile(path,{...input,operation:'enable'}));assert.deepEqual(read(),data);
 setDotKeyProfile(path,{...input,operation:'clear'});assert.equal(binding('button3','doubleClick').canCreate,true);
});

test('all nine imported Dot Key gestures edit only their matching button and event',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ultra-dot-gestures-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'p.umpf');
 const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
 put.run(1,'profile',null,'{"name":"Home","preferred":true}','{}',0);put.run(2,'profile',null,'{"name":"Test"}','{}',1);
 const config={deployConfig:[]};const buttons={button1:2,button2:1,button3:0},events={click:'singleClick',doubleClick:'doubleClick',longPress:'longPress'};
 for(const [button,keyCode]of Object.entries(buttons)){
  config[button]={};const key={keyCode};config.deployConfig.push(key);
  for(const [event,deployedEvent]of Object.entries(events)){
   const action={type:'CHANGE_PROFILE',values:[{id:'1',value:'profile_1'}]};
   config[button][event]={enabled:true,promptText:'Preserve me',actionList:[{deployData:structuredClone(action),extra:'preserve'}]};key[deployedEvent]={show:false,actions:[action,{type:'OTHER',opaque:true}]};
  }
 }
 const original={profiles:{profile_1:config},opaque:{unchanged:true}};put.run(3,'module',null,'{"name":"Dot Key","productId":268435457}',JSON.stringify(original),0);db.close();
 const read=()=>{const d=new DatabaseSync(path);try{return JSON.parse(d.prepare('SELECT data FROM json_store WHERE id=3').get().data);}finally{d.close();}};
 for(const [button,keyCode]of Object.entries(buttons))for(const [event,deployedEvent]of Object.entries(events)){
  const before=read(),expected=structuredClone(before);const e=expected.profiles.profile_1;
  e[button][event].actionList[0].deployData.values[0].value='profile_2';e[button][event].actionList[0].configDesc='[Corebar] Switch Profile -> Test';
  e.deployConfig.find(k=>k.keyCode===keyCode)[deployedEvent].actions[0].values[0].value='profile_2';
  setDotKeyProfile(path,{moduleId:3,profileId:1,targetProfileId:2,button,event});assert.deepEqual(read(),expected);
 }
 const bindings=nativeModuleSettings(path).modules[0].profiles[0].bindings;assert.equal(bindings.length,9);assert.ok(bindings.every(b=>b.targetProfile==='profile_2'));
 const before=read();assert.throws(()=>setDotKeyProfile(path,{moduleId:3,profileId:1,targetProfileId:2,button:'button4'}),/Unsupported/);assert.deepEqual(read(),before);
 const mismatch=read();mismatch.profiles.profile_1.button2.doubleClick.actionList[0].deployData.values[0].value='profile_1';const d=new DatabaseSync(path);d.prepare('UPDATE json_store SET data=? WHERE id=3').run(JSON.stringify(mismatch));d.close();
 assert.equal(nativeModuleSettings(path).modules[0].profiles[0].bindings.find(b=>b.button==='button2'&&b.event==='doubleClick').targetProfile,null);
 assert.throws(()=>setDotKeyProfile(path,{moduleId:3,profileId:1,targetProfileId:2,button:'button2',event:'doubleClick'}),/Unsupported/);assert.deepEqual(read(),mismatch);
});
