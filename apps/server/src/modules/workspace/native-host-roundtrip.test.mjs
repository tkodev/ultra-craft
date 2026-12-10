import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createNativeProject,previewNativeProfiles} from '@ultra-craft/corebar/native-project';
import {configureNativeHostWidget,listNativeHostWidgets} from './native-host-widget.mjs';

const cases=[
  {action:'openBrowser',params:{url:'https://example.com/search?q=a%20b&literal=%24%28test%29'}},
  {action:'inputText',params:{text:'Café 日本語 😀'}},
  {action:'openFile',params:{path:'/tmp/Ultra Craft/Café $(literal).txt'}},
  {action:'startApp',params:{path:'/Applications/Utilities/Script Editor.app',launchMode:0}},
  {action:'execCmd',params:{cmd:"printf '%s' 'literal $HOME and `not executed`'"}},
];
function records(path){const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT * FROM json_store ORDER BY id').all();}finally{db.close();}}

test('unmarked desktop host actions survive portable export, reimport, editing and a second export',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ultra-host-roundtrip-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const source=join(dir,'desktop.umpf'),working=join(dir,'working.umpf'),db=new DatabaseSync(source);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');
  const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  put.run(1,'profile','true',JSON.stringify({name:'Desktop imports',preferred:true,showName:true,icon:''}),'{}',0);
  put.run(2,'host',null,JSON.stringify({sn:'fixture-bar',token:'fixture-private-token'}),JSON.stringify({future:'keep-host-metadata'}),0);
  for(const [index,payload] of cases.entries()){
    const id=10+index,uid=`desktop-widget-${index}`,name=`Desktop ${payload.action}`,icon=`desktop-${index}.png`,iconScale=50+index;
    put.run(id,'profileCbWidget','1',JSON.stringify({uid,name,widgetType:'pcCtrl',icon:'',futureColumn:{keep:index}}),JSON.stringify({typeId:payload.action,name,icon,iconName:`Desktop icon ${index}`,iconScale,extCmd:'',futureEditor:{keep:index},deploymentData:{id:uid,type:'PC_CONTROL',name,icon,iconScale,param:{output:10,payload},futureWire:{keep:index}}}),index);
  }
  db.close();const original=await readFile(source),originalRows=records(source);
  const project=createNativeProject(source,working);await project.summary();
  assert.deepEqual(listNativeHostWidgets(working).widgets.map(w=>w.payload),cases);
  assert.ok(listNativeHostWidgets(working).widgets.every(w=>w.editable));
  const firstBytes=await project.export();assert.equal(firstBytes.includes(Buffer.from('fixture-private-token')),false);
  const first=join(dir,'first-export.umpf');await writeFile(first,firstBytes);const reopened=join(dir,'reopened.umpf');const imported=createNativeProject(first,reopened);await imported.summary();
  assert.deepEqual(records(reopened).filter(r=>r.type!=='host'),originalRows.filter(r=>r.type!=='host'));
  assert.deepEqual(listNativeHostWidgets(reopened).widgets.map(w=>w.payload),cases);
  const changed=structuredClone(cases);changed[3].params.launchMode=2;changed[4].params.cmd="printf '%s' 'edited only; never executed'";
  configureNativeHostWidget(reopened,{id:13,payload:changed[3],name:'Activate Script Editor'});
  configureNativeHostWidget(reopened,{id:14,payload:changed[4],iconScale:75});
  const second=join(dir,'second-export.umpf');await writeFile(second,await imported.export());
  assert.deepEqual(listNativeHostWidgets(second).widgets.map(w=>w.payload),changed);
  assert.ok(listNativeHostWidgets(second).widgets.every(w=>w.editable));
  const wire=previewNativeProfiles(second).request.data[0].widget;
  assert.deepEqual(wire.map(w=>w.param.payload),changed);assert.deepEqual(wire.map(w=>w.id),cases.map((_,i)=>`desktop-widget-${i}`));
  assert.equal(wire[3].name,'Activate Script Editor');assert.equal(wire[4].iconScale,75);
  for(const [index,row] of records(second).filter(r=>r.type==='profileCbWidget').entries()){
    const columns=JSON.parse(row.columns),data=JSON.parse(row.data);
    assert.equal(data.typeId,changed[index].action);assert.equal(data.ultraCraft,undefined);
    assert.deepEqual(columns.futureColumn,{keep:index});assert.deepEqual(data.futureEditor,{keep:index});assert.deepEqual(data.deploymentData.futureWire,{keep:index});
    assert.equal(data.icon,`desktop-${index}.png`);assert.equal(data.iconName,`Desktop icon ${index}`);
  }
  assert.deepEqual(await readFile(source),original);
});
