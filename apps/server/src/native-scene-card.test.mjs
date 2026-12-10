import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {addNativeSceneCard,configureNativeSceneCard,listNativeSceneCards} from './native-scene-card.mjs';
import {addNativeWidget,nativeProfileLayout} from '@ultra-craft/corebar/native-widget-catalog';
import {previewNativeProfiles,removeNativeWidget,nativeAppReferences} from '@ultra-craft/corebar/native-project';
import {nativeProfileDeletionReview} from './native-profile-lifecycle.mjs';
import {buildNativeWidgetAssets} from './native-plugin.mjs';
import {readBoundedZip} from './native-assets.mjs';

function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'ultra-scene-card-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'project.umpf'),db=new DatabaseSync(path);
 db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');
 const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
 for(const [id,name]of [[1,'Home'],[2,'Work']])put.run(id,'profile',String(id===1),JSON.stringify({name,icon:'',preferred:id===1,showName:false}),'{}',id-1);
 put.run(8,'module',null,JSON.stringify({name:'Sense Cube',productId:268435460,sn:'private-serial'}),JSON.stringify({profiles:{},private:'private-config'}),0);
 put.run(9,'auto',null,JSON.stringify({name:'Existing automation'}),JSON.stringify({private:'private-auto-config'}),0);
 db.close();return path;
}
function rows(path){const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT * FROM json_store ORDER BY id').all();}finally{db.close();}}
function card(path,id){const row=rows(path).find(row=>row.id===id);return {...row,columns:JSON.parse(row.columns),data:JSON.parse(row.data)};}
function store(path,row){const db=new DatabaseSync(path);try{db.prepare('UPDATE json_store SET columns=?,data=? WHERE id=?').run(JSON.stringify(row.columns),JSON.stringify(row.data),row.id);}finally{db.close();}}
const actions=[{type:'DELAY',seconds:2},{type:'CHANGE_PROFILE',profileId:2},{type:'BRIGHT',percent:60},{type:'VOLUME',percent:30}];

test('scene cards reuse native White Noise actions without inventing stop commands',t=>{
 const path=fixture(t),{id}=addNativeSceneCard(path,{profileId:1,actions:[{type:'SOUND_SCAPE',soundId:'sys.app.soundscape.4'}]});let row=card(path,id);assert.deepEqual(row.data.deploymentData.param.actions,[{id:'sound',type:'SOUND_SCAPE',values:[{id:'1',value:'sys.app.soundscape.4'}]}]);const view=listNativeSceneCards(path);assert.equal(view.actions.find(a=>a.type==='SOUND_SCAPE').fields[0].options.length,7);assert.equal(view.widgets[0].actions[0].soundId,'sys.app.soundscape.4');
 configureNativeSceneCard(path,{id,actions:[{type:'SOUND_SCAPE',soundId:'sys.app.soundscape.6',sourceIndex:0}]});row=card(path,id);assert.equal(row.data.deploymentData.param.actions[0].values[0].value,'sys.app.soundscape.6');assert.throws(()=>configureNativeSceneCard(path,{id,actions:[{type:'SOUND_SCAPE',soundId:'stop',sourceIndex:0}]}),/supported White Noise/);
});

test('multi-action cards serialize the desktop ACTION widget contract without registering automation scenes or uploading icons',t=>{
 const path=fixture(t),before=rows(path),{id}=addNativeSceneCard(path,{profileId:1,name:'Focus',actions});const row=card(path,id);
 assert.equal(row.columns.widgetType,'multiAction');assert.equal(row.data.typeId,'multiAction');assert.match(row.columns.uid,/^[a-f0-9]{16}$/);
 assert.deepEqual(row.data.deploymentData,{id:row.columns.uid,type:'SCENE',name:'Focus',icon:'resId://scene_widget_icon',iconScale:50,param:{type:'ACTION',actions:[{id:'sc.delay',type:'DELAY',values:[{id:'1',value:2}]},{id:'profile',type:'CHANGE_PROFILE',values:[{id:'1',value:'profile_2'}]},{id:'corebar',type:'BRIGHT',values:[{id:'corebar.bright',value:60}]},{id:'corebar',type:'VOLUME',values:[{id:'corebar.volume',value:30}]}]}});
 assert.deepEqual(row.data.actionList.map(a=>a.deployData),row.data.deploymentData.param.actions);assert.deepEqual(previewNativeProfiles(path).request.data[0].widget,[row.data.deploymentData]);assert.deepEqual(rows(path).filter(row=>row.id!==id),before);assert.equal(readBoundedZip(buildNativeWidgetAssets(path)).size,0);
 const view=listNativeSceneCards(path);assert.deepEqual(view.actions.map(a=>a.type),['PC_CONTROL','DELAY','CHANGE_PROFILE','BRIGHT','VOLUME','SOUND_SCAPE']);assert.equal(view.widgets[0].editable,true);assert.deepEqual(view.widgets[0].actions,[{type:'DELAY',supported:true,seconds:2,sourceIndex:0},{type:'CHANGE_PROFILE',supported:true,profileId:2,sourceIndex:1},{type:'BRIGHT',supported:true,percent:60,sourceIndex:2},{type:'VOLUME',supported:true,percent:30,sourceIndex:3}]);assert.equal(JSON.stringify(view).includes('private-'),false);assert.equal(JSON.stringify(view).includes('rawData'),false);
 removeNativeWidget(path,1,id);assert.deepEqual(rows(path),before);assert.equal(listNativeSceneCards(path).widgets.length,0);
});

test('scene cards use one of the shared five homescreen slots and preserve profile dependencies',t=>{
 const path=fixture(t);addNativeWidget(path,{profileId:1,type:'TIME'});for(let index=0;index<3;index++)addNativeSceneCard(path,{profileId:1,actions});
 assert.deepEqual(nativeProfileLayout(path)[0],{profileId:1,usedSlots:5,capacity:5,unknownSize:false,canAdd:false});const before=rows(path);assert.throws(()=>addNativeSceneCard(path,{profileId:1,actions}),/free slot/);assert.deepEqual(rows(path),before);assert.equal(nativeProfileDeletionReview(path,2).allowed,false);
 const row=card(path,listNativeSceneCards(path).widgets[0].id);row.data.deploymentData.type='FUTURE_CARD';store(path,row);assert.equal(nativeProfileLayout(path)[0].unknownSize,true);assert.throws(()=>addNativeSceneCard(path,{profileId:1,actions}),/free slot/);
});

test('scene card edits preserve identity and metadata for each retained action, including repeated types',t=>{
 const path=fixture(t),{id}=addNativeSceneCard(path,{profileId:1,actions:[{type:'DELAY',seconds:1},{type:'DELAY',seconds:2}]});let row=card(path,id);
 row.columns.extra='column';row.data.extra='editor';row.data.deploymentData.extra='deployment';row.data.deploymentData.param.future='parameter';row.data.actionList.forEach((action,index)=>{action.extra=`action-${index}`;action.rawData.extra=`raw-${index}`;action.rawData.components[0].extra=`component-${index}`;action.deployData.extra=`dto-${index}`;row.data.deploymentData.param.actions[index].extra=`dto-${index}`;});store(path,row);const original=structuredClone(row);
 configureNativeSceneCard(path,{id,name:'Renamed',iconScale:60,actions:[{type:'DELAY',seconds:3,sourceIndex:1},{type:'BRIGHT',percent:70,sourceIndex:null},{type:'DELAY',seconds:4,sourceIndex:0}]});row=card(path,id);
 assert.equal(row.columns.uid,original.columns.uid);assert.equal(row.data.deploymentData.id,original.data.deploymentData.id);assert.equal(row.columns.extra,'column');assert.equal(row.data.extra,'editor');assert.equal(row.data.deploymentData.extra,'deployment');assert.equal(row.data.deploymentData.param.future,'parameter');assert.equal(row.data.actionList[0].extra,'action-1');assert.equal(row.data.actionList[0].rawData.components[0].extra,'component-1');assert.equal(row.data.actionList[2].deployData.extra,'dto-0');assert.equal(row.data.actionList[1].extra,undefined);assert.equal(row.data.deploymentData.iconScale,60);assert.deepEqual(row.data.actionList.map(a=>a.deployData),row.data.deploymentData.param.actions);assert.equal(JSON.stringify(row.data).includes('sourceIndex'),false);
 const existingActions=structuredClone(row.data.actionList);configureNativeSceneCard(path,{id,name:'Only label'});row=card(path,id);assert.deepEqual(row.data.actionList,existingActions);
 configureNativeSceneCard(path,{id,actions:[{type:'VOLUME',percent:25,sourceIndex:0}]});row=card(path,id);assert.equal(row.data.actionList[0].extra,undefined);assert.equal(row.data.actionList[0].deployData.type,'VOLUME');assert.equal(row.data.deploymentData.param.future,'parameter');
});

test('invalid scene authoring and unsupported imports are rejected without touching other configuration',t=>{
 const path=fixture(t),before=rows(path);
 for(const input of [{profileId:999,actions},{profileId:'1',actions},{profileId:1,name:'',actions},{profileId:1,iconScale:101,actions},{profileId:1,actions:[]},{profileId:1,actions:Array(21).fill(actions[0])},{profileId:1,actions:[{type:'EXECUTE',command:'no'}]},{profileId:1,actions:[{type:'CHANGE_PROFILE',profileId:99}]},{profileId:1,actions:[{type:'BRIGHT',percent:0}]}]){assert.throws(()=>addNativeSceneCard(path,input));assert.deepEqual(rows(path),before);}
 const {id}=addNativeSceneCard(path,{profileId:1,actions});const unchanged=rows(path);for(const input of [{id,actions:[]},{id,actions:[{type:'DELAY',seconds:1}]},{id,actions:[{type:'DELAY',seconds:1,sourceIndex:99}]},{id,actions:[{type:'DELAY',seconds:1,sourceIndex:0},{type:'DELAY',seconds:2,sourceIndex:0}]},{id,iconScale:'50'}]){assert.throws(()=>configureNativeSceneCard(path,input));assert.deepEqual(rows(path),unchanged);}
 const original=card(path,id);for(const change of [row=>row.data.deploymentData.param.type='HA_SCENE',row=>row.data.deploymentData.id='other',row=>row.data.actionList[0].deployData.values[0].value=99,row=>{row.data.actionList[0].deployData.type='OPAQUE';row.data.deploymentData.param.actions[0].type='OPAQUE';row.data.actionList[0].private='private-action';}]){
  const row=structuredClone(original);change(row);store(path,row);const snapshot=rows(path),view=listNativeSceneCards(path).widgets[0];assert.equal(view.editable,false);assert.deepEqual(view.actions,[]);assert.equal(JSON.stringify(view).includes('private-action'),false);assert.throws(()=>configureNativeSceneCard(path,{id,name:'No'}));assert.deepEqual(rows(path),snapshot);
 }
});

test('app-launch cards require eligible choices and preserve references and retained action metadata',t=>{
 const path=fixture(t),apps=[{value:'com.example.calculator',label:'Calculator'}],actions=[{type:'ACTIVITY',package:apps[0].value}];
 assert.throws(()=>addNativeSceneCard(path,{profileId:1,actions}),/eligible app actions/);
 const {id}=addNativeSceneCard(path,{profileId:1,name:'Open Calculator',actions},apps);
 assert.deepEqual(card(path,id).data.deploymentData.param.actions,[{id:'activity',type:'ACTIVITY',values:[{id:'1',value:apps[0].value}]}]);
 assert.ok(nativeAppReferences(path,apps[0].value).length>0);
 assert.equal(listNativeSceneCards(path).widgets[0].editable,false);assert.equal(listNativeSceneCards(path,apps).widgets[0].editable,true);
 const row=card(path,id);row.data.actionList[0].extra='retained';store(path,row);
 configureNativeSceneCard(path,{id,actions:[{...actions[0],sourceIndex:0},{type:'DELAY',seconds:1,sourceIndex:null}]},apps);
 assert.equal(card(path,id).data.actionList[0].extra,'retained');
 const before=rows(path);assert.throws(()=>configureNativeSceneCard(path,{id,name:'Changed'}),/eligible app actions/);assert.deepEqual(rows(path),before);
});

test('capability cards require current schema and preserve unknown action fields through edits',t=>{
 const path=fixture(t),capabilities=[{packageName:'com.example.player',actionId:'play',appName:'Player',name:'Play',parameters:[{id:'volume',name:'Volume',type:'number',required:true,dependsOn:[]}]}],action={type:'APP_CAPABILITY',packageName:'com.example.player',actionId:'play',params:{volume:4}};
 assert.throws(()=>addNativeSceneCard(path,{profileId:1,actions:[action]}),/Refresh app capabilities/);
 const card=addNativeSceneCard(path,{profileId:1,actions:[action]},[],capabilities);assert.equal(listNativeSceneCards(path).widgets[0].editable,false);assert.equal(listNativeSceneCards(path,[],capabilities).widgets[0].editable,true);
 const db=new DatabaseSync(path),row=db.prepare('SELECT data FROM json_store WHERE id=?').get(card.id),data=JSON.parse(row.data);data.actionList[0].privateEditor='keep';db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),card.id);db.close();
 configureNativeSceneCard(path,{id:card.id,actions:[{...action,params:{volume:8},sourceIndex:0}]},[],capabilities);assert.equal(listNativeSceneCards(path,[],capabilities).widgets[0].actions[0].params.volume,8);const read=new DatabaseSync(path);assert.equal(JSON.parse(read.prepare('SELECT data FROM json_store WHERE id=?').get(card.id).data).actionList[0].privateEditor,'keep');read.close();assert.equal(nativeAppReferences(path,action.packageName).length,1);
});
