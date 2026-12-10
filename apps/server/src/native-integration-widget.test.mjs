import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {normalizeIntegrationCatalog,integrationEntityStatus,addNativeIntegrationWidget,listNativeIntegrationWidgets,nativeIntegrationReferences,assertNativeIntegrationEligibility} from './native-integration-widget.mjs';
import {nativeProfileLayout,addNativeWidget} from '@ultra-craft/corebar/native-widget-catalog';
import {previewNativeProfiles,removeNativeWidget} from '@ultra-craft/corebar/native-project';

const origin='http://192.0.2.1:8080';
function leaf(id,type,name='Example'){return {id,type,name,last:true,icon:`${origin}/widget/icon?${new URLSearchParams({id,type,scheme:'20'})}`,secret:'must not survive'};}
function branches(){return [{parent:'sys.widget.iot.temp',act:1002,code:200,data:[leaf('sensor.example_temperature','TEMPERATURE_SENSOR')]},{parent:'sys.widget.iot.scene',data:[leaf('scene.example','SCENE')]},{parent:'sys.widget.iot.switch',data:[leaf('switch.example','SWITCH')]}];}
function catalog(){return normalizeIntegrationCatalog(branches(),{origin});}
test('integration status joins matching identities, hides offline readings and excludes private attributes',()=>{
 const c=catalog(),row={id:'sensor.example_temperature',deviceType:'TEMPERATURE_SENSOR',online:true,secret:'private',attr:{temperature:{value:0},unit_of_measurement:{value:'°C'},credential:{value:'private'}}};
 const status=rows=>integrationEntityStatus(c,{act:1300,code:200,data:rows});
 assert.deepEqual(status([row]).get(row.id),{online:true,reading:0,unit:'°C'});
 assert.deepEqual(status([{...row,online:false}]).get(row.id),{online:false,reading:null,unit:null});
 for(const rows of [[],[row,row],[{...row,deviceType:'SWITCH'}],[{...row,online:'true'}]])assert.deepEqual(status(rows).get(row.id),{online:null,reading:null,unit:null});
 assert.deepEqual(status([{...row,attr:{temperature:{value:'unknown'}}}]).get(row.id),{online:true,reading:null,unit:null});
 assert.deepEqual(status([{id:'switch.example',deviceType:'SWITCH',online:true,attr:{secret:'private'}}]).get('switch.example'),{online:true,reading:null,unit:null});
 assert.equal(JSON.stringify([...status([row]).values()]).includes('private'),false);
 assert.throws(()=>integrationEntityStatus(c,{act:1300,code:200,data:'invalid'}),/unavailable/);
 assert.throws(()=>integrationEntityStatus(c,{act:1002,code:200,data:[]}),/unavailable/);
});
function fixture(t){const dir=mkdtempSync(join(tmpdir(),'ultra-entity-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const path=join(dir,'project.umpf'),db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile','true',JSON.stringify({name:'Home',icon:'',preferred:true,showName:false}),'{}',0);db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(2,'module',null,JSON.stringify({name:'Existing module',productId:268435460,sn:'private'}),JSON.stringify({private:'configuration'}),0);db.close();return path;}
function rows(path){const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT * FROM json_store ORDER BY id').all();}finally{db.close();}}

test('catalog permits only direct finite typed leaves and removes unneeded metadata',()=>{
 const input=branches();input[0].data.push({...leaf('future','FUTURE'),token:'secret'}, {...leaf('category','TEMPERATURE_SENSOR'),last:false});const c=normalizeIntegrationCatalog(input,{origin});assert.equal(c.entities.length,3);assert.equal(c.entities[0].readOnly,true);assert.equal(c.entities[1].readOnly,false);assert.equal(JSON.stringify(c).includes('secret'),false);assert.equal(Object.isFrozen(c.entities[0]),true);assert.equal(c.entities[0].slots,1);
 for(const edit of [a=>a[0].parent='sys.widget.apps',a=>a.push(a[0]),a=>a[0].data.push(a[0].data[0]),a=>a[0].data[0].name='bad\nname',a=>a[0].data[0].id='../escape',a=>a[0].data[0].icon='http://elsewhere.example/widget/icon',a=>a[0].data[0].icon+='&token=secret',a=>a[0].data[0].icon=a[0].data[0].icon.replace('TEMPERATURE_SENSOR','SWITCH'),a=>a[0].data=Array(2001).fill(a[0].data[0]),a=>a[0].code=500]){const invalid=branches();edit(invalid);assert.throws(()=>normalizeIntegrationCatalog(invalid,{origin}));}
 assert.throws(()=>normalizeIntegrationCatalog(branches(),{origin:'file:///tmp'}));assert.throws(()=>normalizeIntegrationCatalog(branches(),{origin:'http://user:pass@192.0.2.1:8080'}));
});

test('entity authoring keeps the desktop editor and minimal device contracts distinct',t=>{
 const path=fixture(t),before=rows(path),c=catalog();const {id}=addNativeIntegrationWidget(path,{profileId:1,entityId:'sensor.example_temperature'},c);const row=rows(path).find(r=>r.id===id),columns=JSON.parse(row.columns),data=JSON.parse(row.data);
 assert.equal(columns.widgetType,'homeAssistant');assert.notEqual(columns.uid,data.id);assert.deepEqual(data,{id:'sensor.example_temperature',type:'TEMPERATURE_SENSOR',name:'Example',iconUrl:c.entities[0].iconUrl,deploymentData:{id:'sensor.example_temperature',type:'TEMPERATURE_SENSOR'}});
 assert.deepEqual(previewNativeProfiles(path).request.data[0].widget,[data.deploymentData]);assert.deepEqual(rows(path).filter(r=>r.id!==id),before);assert.deepEqual(nativeProfileLayout(path)[0],{profileId:1,usedSlots:1,capacity:5,unknownSize:false,canAdd:true});assert.equal(assertNativeIntegrationEligibility(path,c),true);
 assert.deepEqual(listNativeIntegrationWidgets(path),[{id,profileId:1,entityId:'sensor.example_temperature',type:'TEMPERATURE_SENSOR',name:'Example'}]);assert.equal(nativeIntegrationReferences(path).unresolvedIntegrationProvider,true);assert.equal(JSON.stringify(listNativeIntegrationWidgets(path)).includes('private'),false);
 removeNativeWidget(path,1,id);assert.deepEqual(rows(path),before);assert.equal(nativeIntegrationReferences(path).unresolvedIntegrationProvider,false);
 const scene=addNativeIntegrationWidget(path,{profileId:1,entityId:'scene.example'},c);assert.deepEqual(JSON.parse(rows(path).find(r=>r.id===scene.id).data).deploymentData,{id:'scene.example',type:'SCENE',param:{type:'HA_SCENE'}});
});

test('fresh catalog identity and unchanged entity types are mandatory for deployment',t=>{
 const path=fixture(t),c=catalog();const {id}=addNativeIntegrationWidget(path,{profileId:1,entityId:'sensor.example_temperature'},c);
 assert.throws(()=>addNativeIntegrationWidget(path,{profileId:1,entityId:'sensor.example_temperature'},structuredClone(c)),/Refresh/);assert.throws(()=>assertNativeIntegrationEligibility(path,normalizeIntegrationCatalog([],{origin})),/unavailable/);
 const altered=branches();altered[0]={parent:'sys.widget.iot.humid',data:[leaf('sensor.example_temperature','HUMIDITY_SENSOR')]};assert.throws(()=>assertNativeIntegrationEligibility(path,normalizeIntegrationCatalog(altered,{origin})),/unavailable/);
 const db=new DatabaseSync(path),row=rows(path).find(r=>r.id===id),data=JSON.parse(row.data);data.deploymentData.id='sensor.other';db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),id);db.close();assert.throws(()=>assertNativeIntegrationEligibility(path,c),/unsupported/);
});

test('invalid selections and full or unknown layouts fail without altering the project',t=>{
 const path=fixture(t),c=catalog(),before=rows(path);for(const input of [{profileId:999,entityId:'switch.example'},{profileId:'1',entityId:'switch.example'},{profileId:1,entityId:'missing'}]){assert.throws(()=>addNativeIntegrationWidget(path,input,c));assert.deepEqual(rows(path),before);}
 addNativeWidget(path,{profileId:1,type:'TIME'});for(let i=0;i<3;i++)addNativeIntegrationWidget(path,{profileId:1,entityId:'switch.example'},c);const full=rows(path);assert.equal(nativeProfileLayout(path)[0].usedSlots,5);assert.throws(()=>addNativeIntegrationWidget(path,{profileId:1,entityId:'scene.example'},c),/free slot/);assert.deepEqual(rows(path),full);
});
