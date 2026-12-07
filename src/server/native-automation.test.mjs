import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nativeAutomations,previewNativeAutomation,editNativeAutomation,validateNativeSoundOptions,validateNativeActivityOptions} from './native-automation.mjs';

// Retained desktop sensor rule, with a synthetic UUID and no serial numbers.
const sensorRule={columns:{enabled:true,icon:'',name:'',uuid:'fixture-sensor-rule'},data:{
 actions:[{configDesc:'[Delay] -> 300 second',deployData:{id:'sc.delay',type:'DELAY',values:[{id:'1',value:300}]},rawData:{components:[{id:'1',inputType:'INT',max:300,min:1,name:'',uiType:'INPUT',unit:'second'}],id:'sc.delay',last:true,name:'Delay',objectName:'',type:'DELAY',unit:''}}],
 triggers:[{desc:'[Trigger Device]:Sense Cube [Attribute]:Light Sensor [From]:Dim [To]:Bright',params:{from:'DIM',id:'8',property:'alsAlarm',to:'BRIGHT'},type:'DEVICE_STATE'}],
 deployData:{actions:[{id:'sc.delay',type:'DELAY',values:[{id:'1',value:300}]}],enabled:true,id:'fixture-sensor-rule',name:'',show:false,triggers:[{params:{from:'DIM',id:'8',property:'alsAlarm',to:'BRIGHT'},type:'DEVICE_STATE'}],type:'AUTO'}
}};
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'ultra-auto-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'project.umpf');const db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');put.run(1,'profile',null,'{"name":"Home"}','{}',0);put.run(2,'profile',null,'{"name":"Work"}','{}',1);put.run(8,'module',null,'{"name":"Sense Cube"}','{"preserved":true}',0);put.run(17,'auto',null,JSON.stringify(sensorRule.columns),JSON.stringify(sensorRule.data),2147483647);db.close();return path;}
function read(path){const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT * FROM json_store ORDER BY id').all();}finally{db.close();}}
function mutate(path,change){const db=new DatabaseSync(path);try{change(db);}finally{db.close();}}
const addition={name:'Work transition',fromProfileId:1,toProfileId:2,actions:[{type:'DELAY',seconds:2},{type:'CHANGE_PROFILE',profileId:1}]};

test('audio-player triggers serialize playState booleans as strings and reject switch values',async t=>{
 const path=await fixture(t),devices=[{id:'player',name:'Player',category:'AUDIO_PLAYER',property:'playState',options:[{value:'false',label:'Paused'},{value:'true',label:'Playing'}]}],input={name:'Playback',trigger:{type:'INTEGRATION_STATE',deviceId:'player',from:'false',to:'true'},actions:[{type:'DELAY',seconds:1}]};
 editNativeAutomation(path,'add',input,{devices});const rule=nativeAutomations(path,{devices}).rules.find(r=>r.name==='Playback');assert.equal(rule.configurable,true);assert.deepEqual(previewNativeAutomation(path).find(r=>r.name==='Playback').triggers,[{type:'DEVICE_STATE',params:{id:'player',property:'playState',from:'false',to:'true'}}]);
 const before=read(path);for(const patch of [{property:'switch'},{from:'off'},{to:true}])assert.throws(()=>editNativeAutomation(path,'update',{...input,id:rule.id,trigger:{...input.trigger,...patch}},{devices}),/supported state/);assert.deepEqual(read(path),before);
});

test('integration triggers use the native device schema and require fresh advertised choices for authoring',async t=>{
 const path=await fixture(t),devices=[{id:'switch-a',name:'Test switch',category:'SWITCH',property:'switch',options:[{value:'off',label:'Off'},{value:'on',label:'On'}]}],input={name:'Switch rule',trigger:{type:'INTEGRATION_STATE',deviceId:'switch-a',from:'off',to:'on'},actions:[{type:'DELAY',seconds:1}]};const before=read(path);
 assert.throws(()=>editNativeAutomation(path,'add',input),/Refresh integration/);assert.deepEqual(read(path),before);editNativeAutomation(path,'add',input,{devices});let rule=nativeAutomations(path,{devices}).rules.find(r=>r.name===input.name);assert.equal(rule.configurable,true);assert.deepEqual(rule.triggers,[{type:'INTEGRATION_STATE',supported:true,deviceId:'switch-a',property:'switch',from:'off',to:'on'}]);
 assert.deepEqual(previewNativeAutomation(path).find(r=>r.name===input.name).triggers,[{type:'DEVICE_STATE',params:{id:'switch-a',property:'switch',from:'off',to:'on'}}]);assert.equal(nativeAutomations(path).rules.find(r=>r.id===rule.id).configurable,false);
 const unchanged=read(path);assert.throws(()=>editNativeAutomation(path,'update',{...input,id:rule.id,trigger:{...input.trigger,to:'off'}},{devices}),/supported state/);assert.deepEqual(read(path),unchanged);
 editNativeAutomation(path,'update',{...input,id:rule.id,trigger:{...input.trigger,from:'on',to:'off'}},{devices});rule=nativeAutomations(path,{devices}).rules.find(r=>r.id===rule.id);assert.equal(rule.triggers[0].from,'on');assert.deepEqual(read(path).filter(r=>r.id!==rule.id),before);
});

test('app launch actions use a separate validated native activity selector',async t=>{
 const path=await fixture(t),options={actionApps:[{label:'Calculator',value:'com.ultrabar.calculator'}]},input={...addition,actions:[{type:'ACTIVITY',package:'com.ultrabar.calculator'}]};const before=read(path);assert.throws(()=>editNativeAutomation(path,'add',input,{apps:options.actionApps}),/Refresh eligible app actions/);assert.deepEqual(read(path),before);
 editNativeAutomation(path,'add',input,options);const rule=nativeAutomations(path,options).rules.find(r=>r.name===addition.name);assert.equal(rule.configurable,true);assert.deepEqual(rule.actions,[{type:'ACTIVITY',supported:true,package:'com.ultrabar.calculator'}]);assert.equal(nativeAutomations(path).rules.find(r=>r.id===rule.id).configurable,false);const data=JSON.parse(read(path).find(r=>r.id===rule.id).data);assert.deepEqual(data.deployData.actions,[{id:'activity',type:'ACTIVITY',values:[{id:'1',value:'com.ultrabar.calculator'}]}]);assert.deepEqual(data.actions[0].rawData.components[0].options,options.actionApps);
 assert.throws(()=>editNativeAutomation(path,'update',{...input,id:rule.id,actions:[{type:'ACTIVITY',package:'com.example.fabricated'}]},options),/eligible app actions/);
 const response={code:200,data:[{id:'activity',type:'ACTIVITY',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[{...options.actionApps[0],token:'private'}]}]}]};assert.deepEqual(validateNativeActivityOptions(response),options.actionApps);
 for(const edit of [r=>r.data[0].components[0].options[0].value='https://example.test',r=>r.data[0].components[0].options[0].label='bad\nname',r=>r.data[0].components[0].options.push(r.data[0].components[0].options[0]),r=>r.data[0].components[0].id='2']){const invalid=structuredClone(response);edit(invalid);assert.throws(()=>validateNativeActivityOptions(invalid),/metadata unavailable/);}
});

test('White Noise actions use the native play contract and preserve imported sound metadata',async t=>{
 const path=await fixture(t),actions=[{type:'SOUND_SCAPE',soundId:'sys.app.soundscape.2'}];editNativeAutomation(path,'add',{...addition,actions});let view=nativeAutomations(path),rule=view.rules.find(r=>r.name===addition.name),row=read(path).find(r=>r.id===rule.id),data=JSON.parse(row.data);
 assert.deepEqual(data.actions[0].deployData,{id:'sound',type:'SOUND_SCAPE',values:[{id:'1',value:'sys.app.soundscape.2'}]});assert.equal(data.actions[0].rawData.components[0].options.length,7);assert.equal(view.actionCatalog.sounds.length,7);assert.deepEqual(rule.actions,[{type:'SOUND_SCAPE',supported:true,soundId:'sys.app.soundscape.2'}]);
 data.actions[0].future='preserved';data.actions[0].rawData.components[0].future='component';mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),rule.id));editNativeAutomation(path,'update',{...addition,id:rule.id,actions:[{type:'SOUND_SCAPE',soundId:'sys.app.soundscape.7'}]});data=JSON.parse(read(path).find(r=>r.id===rule.id).data);assert.equal(data.actions[0].future,'preserved');assert.equal(data.actions[0].rawData.components[0].future,'component');assert.equal(data.deployData.actions[0].values[0].value,'sys.app.soundscape.7');
 const before=read(path);assert.throws(()=>editNativeAutomation(path,'update',{...addition,id:rule.id,actions:[{type:'SOUND_SCAPE',soundId:'custom-sound'}]}),/supported White Noise/);assert.deepEqual(read(path),before);
});

test('White Noise availability requires exact native SELECT metadata',()=>{
 const response={code:200,data:[{id:'sound',type:'SOUND_SCAPE',last:true,components:[{id:'1',inputType:'STR',uiType:'SELECT',options:[{label:'Example',value:'sys.app.soundscape.1'},{label:'Future',value:'unknown'}]}]}]};assert.deepEqual(validateNativeSoundOptions(response),['sys.app.soundscape.1']);
 for(const edit of [r=>r.code=500,r=>r.data=[],r=>r.data.push(r.data[0]),r=>r.data[0].components[0].inputType='INT',r=>r.data[0].components[0].options.push(r.data[0].components[0].options[0]),r=>r.data[0].last=false]){const invalid=structuredClone(response);edit(invalid);assert.throws(()=>validateNativeSoundOptions(invalid));}
});

test('local authoring creates native editor records, stable identities, and ordered DTOs',async t=>{
 const path=await fixture(t),before=read(path);const initial=nativeAutomations(path);assert.equal(initial.deploymentAvailable,false);assert.equal(initial.rules[0].editable,true);assert.equal(JSON.stringify(initial).includes('rawData'),false);assert.deepEqual(initial.rules[0].triggers,[{type:'DEVICE_STATE',supported:false}]);
 const {id}=editNativeAutomation(path,'add',addition);const after=read(path);assert.deepEqual(after.filter(r=>r.id!==id),before);
 const added=JSON.parse(after.find(r=>r.id===id).data),columns=JSON.parse(after.find(r=>r.id===id).columns);
 assert.match(columns.uuid,/^[\w-]{22}$/);assert.equal(added.deployData.id,columns.uuid);assert.equal(columns.enabled,false);assert.equal(added.deployData.enabled,false);
 assert.deepEqual(added.deployData.triggers,[{type:'PROFILE',params:{from:'profile_1',to:'profile_2'}}]);assert.deepEqual(added.actions.map(a=>a.deployData),added.deployData.actions);
 assert.equal(added.actions[0].rawData.components[0].max,300);assert.deepEqual(added.actions[1].rawData.components[0].options,[{label:'Home',value:'profile_1'},{label:'Work',value:'profile_2'}]);
 editNativeAutomation(path,'rename',{id,name:'Renamed'});editNativeAutomation(path,'toggle',{id,enabled:true});editNativeAutomation(path,'reorder',{ids:[id,17]});
 const preview=previewNativeAutomation(path);assert.equal(preview[0].id,columns.uuid);assert.equal(preview[0].name,'Renamed');assert.equal(preview[0].enabled,true);assert.deepEqual(preview[1],sensorRule.data.deployData);
 editNativeAutomation(path,'remove',{id});assert.deepEqual(previewNativeAutomation(path),[sensorRule.data.deployData]);
});

test('opaque rule lifecycle preserves unsupported fields and only removes the selected record',async t=>{
 const path=await fixture(t);const opaque=structuredClone(sensorRule);opaque.columns.uuid='opaque-rule';opaque.data.deployData.id='opaque-rule';opaque.columns.custom='keep';opaque.data.triggers[0].type='FUTURE_TRIGGER';opaque.data.triggers[0].private='keep';opaque.data.deployData.triggers[0].type='FUTURE_TRIGGER';opaque.data.deployData.future={secret:'preserve'};opaque.data.deployData.conditions=[{type:'UNKNOWN',params:{test:42}}];opaque.data.unknown=[1,2];
 mutate(path,db=>db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(18,'auto',null,JSON.stringify(opaque.columns),JSON.stringify(opaque.data),0));
 const before=read(path);editNativeAutomation(path,'rename',{id:18,name:'Opaque renamed'});editNativeAutomation(path,'toggle',{id:18,enabled:false});
 const after=read(path),actual=after.find(r=>r.id===18);const expected=structuredClone(opaque);expected.columns.name=expected.data.deployData.name='Opaque renamed';expected.columns.enabled=expected.data.deployData.enabled=false;
 assert.deepEqual(JSON.parse(actual.columns),expected.columns);assert.deepEqual(JSON.parse(actual.data),expected.data);assert.deepEqual(after.filter(r=>r.id!==18),before.filter(r=>r.id!==18));assert.deepEqual(previewNativeAutomation(path)[0],expected.data.deployData);
 editNativeAutomation(path,'remove',{id:18});assert.deepEqual(read(path),before.filter(r=>r.id!==18));
});

test('invalid requests leave every native record unchanged',async t=>{
 const path=await fixture(t);const before=read(path);
 const invalid=[['add',{...addition,fromProfileId:9}],['add',{...addition,toProfileId:1}],['add',{...addition,enabled:'true'}],['add',{...addition,actions:[{type:'DELAY',seconds:301}]}],['add',{...addition,actions:[{type:'CHANGE_PROFILE',profileId:9}]}],['add',{...addition,actions:[{type:'EXECUTE',command:'no'}]}],['rename',{id:17,name:''}],['toggle',{id:17,enabled:1}],['remove',{id:1}],['reorder',{ids:[17,17]}],['reorder',{ids:[]}],['unknown',{}]];
 for(const [action,input]of invalid){assert.throws(()=>editNativeAutomation(path,action,input));assert.deepEqual(read(path),before);}
});

test('inconsistent rows block previews and edits without hiding the local recovery inventory',async t=>{
 const path=await fixture(t);const data=structuredClone(sensorRule.data);data.deployData.enabled=false;mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=17').run(JSON.stringify(data)));const before=read(path);
 const view=nativeAutomations(path);assert.equal(view.rules[0].editable,false);assert.match(view.rules[0].issue,/Inconsistent/);assert.throws(()=>previewNativeAutomation(path),/Inconsistent/);assert.throws(()=>editNativeAutomation(path,'toggle',{id:17,enabled:true}),/Inconsistent/);assert.deepEqual(read(path),before);
 editNativeAutomation(path,'remove',{id:17});assert.deepEqual(previewNativeAutomation(path),[]);
});

test('duplicate identities and missing profile references are rejected',async t=>{
 const path=await fixture(t);const {id}=editNativeAutomation(path,'add',addition);const original=read(path).find(r=>r.id===id);const columns=JSON.parse(original.columns);columns.uuid=sensorRule.columns.uuid;const data=JSON.parse(original.data);data.deployData.id=columns.uuid;
 mutate(path,db=>db.prepare('UPDATE json_store SET columns=?,data=? WHERE id=?').run(JSON.stringify(columns),JSON.stringify(data),id));assert.throws(()=>previewNativeAutomation(path),/Duplicate/);assert.ok(nativeAutomations(path).rules.every(r=>!r.editable));
 mutate(path,db=>db.prepare('UPDATE json_store SET columns=?,data=? WHERE id=?').run(original.columns,original.data,id));mutate(path,db=>db.prepare("DELETE FROM json_store WHERE type='profile' AND id=2").run());assert.throws(()=>previewNativeAutomation(path),/unknown profile/);
});

test('unexpected native triggers cannot execute during edits',async t=>{
 const path=await fixture(t);mutate(path,db=>db.exec("CREATE TRIGGER bad AFTER UPDATE ON json_store BEGIN DELETE FROM json_store WHERE id=1; END"));assert.throws(()=>editNativeAutomation(path,'rename',{id:17,name:'No'}),/schema/);assert.equal(read(path).some(r=>r.id===1),true);
});

test('known rule configuration updates preserve opaque metadata and reject unsupported rules',async t=>{
 const path=await fixture(t);const {id}=editNativeAutomation(path,'add',addition);const saved=read(path).find(r=>r.id===id),data=JSON.parse(saved.data);data.extra='keep';data.triggers[0].extra='trigger';data.triggers[0].params.extra='param';data.deployData.triggers[0].params.extra='param';data.actions[0].extra='delay';data.actions[0].deployData.extra='dto';data.deployData.actions[0].extra='dto';data.actions[0].rawData.extra='editor';data.actions[0].rawData.components[0].extra='component';
 mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id));
 editNativeAutomation(path,'update',{id,fromProfileId:2,toProfileId:1,actions:[{type:'CHANGE_PROFILE',profileId:2},{type:'DELAY',seconds:5}]});
 const next=JSON.parse(read(path).find(r=>r.id===id).data);assert.equal(next.extra,'keep');assert.equal(next.triggers[0].extra,'trigger');assert.equal(next.triggers[0].params.extra,'param');assert.equal(next.actions[1].extra,'delay');assert.equal(next.actions[1].deployData.extra,'dto');assert.equal(next.actions[1].rawData.extra,'editor');assert.equal(next.actions[1].rawData.components[0].extra,'component');
 const summary=nativeAutomations(path).rules.find(r=>r.id===id);assert.equal(summary.configurable,true);assert.deepEqual(summary.actions,[{type:'CHANGE_PROFILE',supported:true,profileId:2},{type:'DELAY',supported:true,seconds:5}]);assert.deepEqual(summary.triggers,[{type:'PROFILE',supported:true,from:'profile_2',to:'profile_1'}]);
 const before=read(path);assert.throws(()=>editNativeAutomation(path,'update',{...addition,id:17}),/not editable/);assert.deepEqual(read(path),before);assert.equal(previewNativeAutomation(path).length,2);
});

function ownSenseCube(path){mutate(path,db=>db.prepare('UPDATE json_store SET columns=? WHERE id=8').run(JSON.stringify({name:'Sense Cube',productId:268435460,sn:'private-sensor-serial',secret:'private-credential'})));}
const sensorInput={name:'Presence rule',trigger:{type:'DEVICE_STATE',moduleId:8,property:'state',from:'UNOCCUPIED',to:'OCCUPIED'},actions:[{type:'CHANGE_PROFILE',profileId:2}]};

test('owned Sense Cube catalog contains only shipped enum choices and never serials or credentials',async t=>{
 const path=await fixture(t);ownSenseCube(path);const view=nativeAutomations(path);assert.deepEqual(view.triggerCatalog.modules,[{id:8,name:'Sense Cube',kind:'sense-cube'}]);
 assert.deepEqual(view.triggerCatalog.properties.map(p=>[p.id,p.options.map(o=>o.value)]),[['state',['OCCUPIED','UNOCCUPIED']],['alsAlarm',['DIM','SOFT','BRIGHT']],['tempAlarm',['COOL','MILD','WARM']]]);
 assert.equal(JSON.stringify(view).includes('private-'),false);assert.equal(JSON.stringify(view).includes('secret'),false);assert.equal(view.rules[0].configurable,true);assert.deepEqual(view.rules[0].triggers,[{type:'DEVICE_STATE',supported:true,moduleId:8,property:'alsAlarm',from:'DIM',to:'BRIGHT'}]);
});

test('all supported sensor transitions create native editor and deployment DTOs consistently',async t=>{
 const path=await fixture(t);ownSenseCube(path);const before=read(path);let count=0;
 for(const property of nativeAutomations(path).triggerCatalog.properties)for(const from of property.options)for(const to of property.options){
  if(from.value===to.value)continue;
  const trigger={type:'DEVICE_STATE',moduleId:8,property:property.id,from:from.value,to:to.value};const {id}=editNativeAutomation(path,'add',{...sensorInput,trigger});count++;
  const row=read(path).find(r=>r.id===id),data=JSON.parse(row.data),expected={type:'DEVICE_STATE',params:{id:'8',property:property.id,from:from.value,to:to.value}};
  assert.deepEqual(data.deployData.triggers,[expected]);assert.deepEqual(data.triggers.map(({type,params})=>({type,params})),[expected]);assert.deepEqual(data.actions.map(a=>a.deployData),data.deployData.actions);assert.equal(JSON.stringify(data).includes('private-'),false);
  assert.ok(previewNativeAutomation(path).some(r=>r.id===JSON.parse(row.columns).uuid));
 }
 assert.equal(count,14);assert.deepEqual(read(path).filter(r=>before.some(old=>old.id===r.id)),before);
});

test('sensor edits preserve unknown metadata across sensor and profile trigger changes',async t=>{
 const path=await fixture(t);ownSenseCube(path);const {id}=editNativeAutomation(path,'add',sensorInput);let data=JSON.parse(read(path).find(r=>r.id===id).data);data.extra={retained:true};data.triggers[0].editorExtra='keep';data.triggers[0].params.future='keep';data.deployData.triggers[0].params.future='keep';
 mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id));
 editNativeAutomation(path,'update',{id,trigger:{type:'DEVICE_STATE',moduleId:8,property:'tempAlarm',from:'COOL',to:'WARM'},actions:[{type:'DELAY',seconds:10}]});
 data=JSON.parse(read(path).find(r=>r.id===id).data);assert.deepEqual(data.extra,{retained:true});assert.equal(data.triggers[0].editorExtra,'keep');assert.equal(data.triggers[0].params.future,'keep');assert.equal(data.triggers[0].params.property,'tempAlarm');assert.deepEqual(data.triggers.map(({type,params})=>({type,params})),data.deployData.triggers);
 editNativeAutomation(path,'update',{id,trigger:{type:'PROFILE',fromProfileId:1,toProfileId:2},actions:[{type:'DELAY',seconds:10}]});data=JSON.parse(read(path).find(r=>r.id===id).data);assert.deepEqual(data.deployData.triggers,[{type:'PROFILE',params:{future:'keep',from:'profile_1',to:'profile_2'}}]);
 editNativeAutomation(path,'update',{...sensorInput,id});assert.deepEqual(previewNativeAutomation(path).find(r=>r.id===data.deployData.id).triggers,[{type:'DEVICE_STATE',params:{future:'keep',id:'8',property:'state',from:'UNOCCUPIED',to:'OCCUPIED'}}]);
});

test('unowned modules, guessed sensors, unknown values and identical transitions are rejected atomically',async t=>{
 const path=await fixture(t);assert.throws(()=>editNativeAutomation(path,'add',sensorInput),/Unknown Sense Cube/);ownSenseCube(path);const before=read(path);
 for(const changes of [{moduleId:999},{moduleId:'8'},{moduleId:'private-sensor-serial'},{property:'humidity'},{property:'noise'},{property:'__proto__'},{from:'UNKNOWN'},{to:'PRESENT'},{from:'OCCUPIED',to:'OCCUPIED'},{property:'tempAlarm',from:20,to:30}]){
  const trigger={...sensorInput.trigger,...changes};assert.throws(()=>editNativeAutomation(path,'add',{...sensorInput,trigger}));assert.throws(()=>editNativeAutomation(path,'update',{...sensorInput,id:17,trigger}));assert.deepEqual(read(path),before);
 }
 const unsupported=structuredClone(sensorRule.data);unsupported.triggers[0].params.id='private-sensor-serial';unsupported.deployData.triggers[0].params.id='private-sensor-serial';mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=17').run(JSON.stringify(unsupported)));
 const view=nativeAutomations(path);assert.equal(view.rules[0].configurable,false);assert.deepEqual(view.rules[0].triggers,[{type:'DEVICE_STATE',supported:false}]);assert.equal(JSON.stringify(view).includes('private-'),false);assert.deepEqual(previewNativeAutomation(path)[0],unsupported.deployData);
});

test('CoreBAR brightness and volume actions use the recovered component IDs and numeric values',async t=>{
 const path=await fixture(t),before=read(path);
 const {id}=editNativeAutomation(path,'add',{...addition,actions:[{type:'BRIGHT',percent:1},{type:'VOLUME',percent:100}]});
 const data=JSON.parse(read(path).find(r=>r.id===id).data);
 assert.deepEqual(data.deployData.actions,[{id:'corebar',type:'BRIGHT',values:[{id:'corebar.bright',value:1}]},{id:'corebar',type:'VOLUME',values:[{id:'corebar.volume',value:100}]}]);
 assert.deepEqual(data.actions.map(a=>a.deployData),data.deployData.actions);
 assert.deepEqual(data.actions[0].rawData.components,[{id:'corebar.bright',inputType:'INT',max:100,min:1,name:'',uiType:'SEEKBAR'}]);
 assert.deepEqual(nativeAutomations(path).rules.find(r=>r.id===id).actions,[{type:'BRIGHT',supported:true,percent:1},{type:'VOLUME',supported:true,percent:100}]);
 assert.deepEqual(read(path).filter(r=>r.id!==id),before);
 data.actions[0].deployData.retained=true;data.deployData.actions[0].retained=true;data.actions[0].rawData.components[0].future='keep';
 mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id));
 editNativeAutomation(path,'update',{...addition,id,actions:[{type:'VOLUME',percent:40},{type:'BRIGHT',percent:60}]});
 const updated=JSON.parse(read(path).find(r=>r.id===id).data);assert.equal(updated.actions[1].deployData.retained,true);assert.equal(updated.actions[1].rawData.components[0].future,'keep');assert.deepEqual(updated.actions[1].deployData.values,[{id:'corebar.bright',value:60}]);
 assert.equal(nativeAutomations(path).rules.find(r=>r.id===id).configurable,true);
});

test('brightness and volume validation rejects invalid percentages and preserves other-device actions',async t=>{
 const path=await fixture(t),before=read(path);
 for(const type of ['BRIGHT','VOLUME'])for(const percent of [0,101,-1,12.5,'50',null,undefined]){
  assert.throws(()=>editNativeAutomation(path,'add',{...addition,actions:[{type,percent}]}),/1 to 100 percent/);assert.deepEqual(read(path),before);
 }
 const {id}=editNativeAutomation(path,'add',{...addition,actions:[{type:'BRIGHT',percent:50}]});
 const row=read(path).find(r=>r.id===id),original=JSON.parse(row.data);
 for(const change of [a=>a.id='unowned-light',a=>a.values[0].id='other',a=>a.values.push({id:'unknown',value:5}),a=>a.values[0].value='50']){
  const data=structuredClone(original);change(data.actions[0].deployData);data.deployData.actions=data.actions.map(a=>a.deployData);
  mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id));
  const unchanged=read(path),rule=nativeAutomations(path).rules.find(r=>r.id===id);assert.equal(rule.configurable,false);assert.deepEqual(rule.actions,[{type:'BRIGHT',supported:false}]);
  assert.throws(()=>editNativeAutomation(path,'update',{...addition,id}),/not editable/);assert.deepEqual(read(path),unchanged);
 }
});

const appChoices={apps:[{label:'Calculator',value:'com.ultrabar.calculator'}]};
const appInput={name:'Calculator foreground',trigger:{type:'APP_STATE',package:'com.ultrabar.calculator',in:'true'},actions:[{type:'BRIGHT',percent:50}]};
test('app-state authoring uses fresh eligible packages and string boolean states, preserving opaque metadata',async t=>{
 const path=await fixture(t),before=read(path);assert.throws(()=>editNativeAutomation(path,'add',appInput),/Refresh eligible/);assert.deepEqual(read(path),before);
 const {id}=editNativeAutomation(path,'add',appInput,appChoices);let data=JSON.parse(read(path).find(r=>r.id===id).data);
 assert.deepEqual(data.deployData.triggers,[{type:'APP_STATE',params:{package:'com.ultrabar.calculator',in:'true'}}]);assert.equal(nativeAutomations(path).rules.find(r=>r.id===id).configurable,false);assert.equal(nativeAutomations(path,appChoices).rules.find(r=>r.id===id).configurable,true);
 data.triggers[0].params.future='keep';data.deployData.triggers[0].params.future='keep';mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id));
 editNativeAutomation(path,'update',{...appInput,id,trigger:{...appInput.trigger,in:'false'}},appChoices);data=JSON.parse(read(path).find(r=>r.id===id).data);
 assert.deepEqual(data.deployData.triggers,[{type:'APP_STATE',params:{future:'keep',package:'com.ultrabar.calculator',in:'false'}}]);
 editNativeAutomation(path,'update',{...addition,id},appChoices);data=JSON.parse(read(path).find(r=>r.id===id).data);assert.deepEqual(data.deployData.triggers,[{type:'PROFILE',params:{future:'keep',from:'profile_1',to:'profile_2'}}]);
 const unchanged=read(path);for(const trigger of [{...appInput.trigger,package:'com.unknown.app'},{...appInput.trigger,in:true},{...appInput.trigger,in:'TRUE'},{...appInput.trigger,in:'foreground'}]){assert.throws(()=>editNativeAutomation(path,'add',{...appInput,trigger},appChoices));assert.deepEqual(read(path),unchanged);}
});

const profileTrigger={type:'PROFILE',fromProfileId:1,toProfileId:2};
test('multiple triggers serialize as independent entries and retain metadata through reorder, removal and edits',async t=>{
 const path=await fixture(t);ownSenseCube(path);const triggers=[profileTrigger,sensorInput.trigger,appInput.trigger];
 const {id}=editNativeAutomation(path,'add',{name:'Any event',triggers,actions:[{type:'DELAY',seconds:1}]},appChoices);
 let data=JSON.parse(read(path).find(r=>r.id===id).data);assert.equal(data.deployData.triggers.length,3);assert.deepEqual(data.triggers.map(({type,params})=>({type,params})),data.deployData.triggers);assert.equal(nativeAutomations(path,appChoices).rules.find(r=>r.id===id).configurable,true);
 data.triggers.forEach((trigger,index)=>{trigger.editorExtra=`editor-${index}`;trigger.params.future=`parameter-${index}`;data.deployData.triggers[index].params.future=`parameter-${index}`;});data.deployData.conditions=[{type:'UNKNOWN_CONDITION',params:{keep:true}}];mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id));
 editNativeAutomation(path,'update',{id,triggers:[{...appInput.trigger,in:'false',sourceIndex:2},{...profileTrigger,fromProfileId:2,toProfileId:1,sourceIndex:0},{...sensorInput.trigger,property:'tempAlarm',from:'COOL',to:'WARM',sourceIndex:null}],actions:[{type:'DELAY',seconds:2}]},appChoices);
 data=JSON.parse(read(path).find(r=>r.id===id).data);assert.equal(data.triggers[0].editorExtra,'editor-2');assert.equal(data.triggers[0].params.future,'parameter-2');assert.equal(data.triggers[1].editorExtra,'editor-0');assert.equal(data.triggers[1].params.future,'parameter-0');assert.equal(data.triggers[2].editorExtra,undefined);assert.equal(data.triggers[2].params.future,undefined);assert.equal(data.triggers.some(t=>'sourceIndex' in t),false);assert.deepEqual(data.deployData.conditions,[{type:'UNKNOWN_CONDITION',params:{keep:true}}]);
 editNativeAutomation(path,'update',{id,triggers:[{...appInput.trigger,in:'false',sourceIndex:0}],actions:[{type:'DELAY',seconds:3}]},appChoices);data=JSON.parse(read(path).find(r=>r.id===id).data);assert.equal(data.triggers.length,1);assert.equal(data.triggers[0].editorExtra,'editor-2');assert.deepEqual(data.triggers.map(({type,params})=>({type,params})),data.deployData.triggers);
});
test('multi-trigger validation prevents duplicate events, ambiguous imports and silent trigger loss',async t=>{
 const path=await fixture(t),before=read(path);
 for(const triggers of [[],Array(21).fill(profileTrigger),[profileTrigger,profileTrigger],[{...profileTrigger,sourceIndex:0}],[{type:'UNSUPPORTED'}]]){assert.throws(()=>editNativeAutomation(path,'add',{name:'Invalid',triggers,actions:addition.actions}));assert.deepEqual(read(path),before);}
 assert.throws(()=>editNativeAutomation(path,'add',{...appInput,triggers:[profileTrigger]},appChoices),/one trigger format/);assert.deepEqual(read(path),before);
 const reverse={type:'PROFILE',fromProfileId:2,toProfileId:1},{id}=editNativeAutomation(path,'add',{name:'Both ways',triggers:[profileTrigger,reverse],actions:addition.actions});const unchanged=read(path);
 assert.throws(()=>editNativeAutomation(path,'update',{...addition,id}),/complete trigger list/);assert.deepEqual(read(path),unchanged);
 for(const triggers of [[profileTrigger],[{...profileTrigger,sourceIndex:8}],[{...profileTrigger,sourceIndex:0},{...reverse,sourceIndex:0}]]){assert.throws(()=>editNativeAutomation(path,'update',{id,triggers,actions:addition.actions}),/source trigger/);assert.deepEqual(read(path),unchanged);}
 const data=JSON.parse(unchanged.find(r=>r.id===id).data);data.triggers[1].type=data.deployData.triggers[1].type='OPAQUE';mutate(path,db=>db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id));assert.equal(nativeAutomations(path).rules.find(r=>r.id===id).configurable,false);assert.throws(()=>editNativeAutomation(path,'update',{id,triggers:[{...profileTrigger,sourceIndex:0}],actions:addition.actions}),/not editable/);
});
