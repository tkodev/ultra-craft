import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { mountWorkspace } from './native-workspace.mjs';
import { workspaceCopy as copy } from './constants/workspace.mjs';

test('standalone shortcut creation submits a name and USB keys locally and respects capacity',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),profile={id:1,name:'Home',preferred:true,widgets:[]};
 let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:false,layout:[{profileId:1,usedSlots:4,capacity:5,canAdd:true}],pluginShortcuts:{catalog:[{value:227,label:'Command'},{value:44,label:'Space'}],widgets:[]}};const calls=[];
 const mounted=mountWorkspace(root,{fetchImpl:async(path,options)=>{if(options.body){calls.push({path,input:JSON.parse(options.body)});view={...view,dirty:true,revision:'r2',layout:[{profileId:1,usedSlots:5,capacity:5,canAdd:false}]};}return Response.json(view);}});await mounted.ready;
 const find=()=>[...root.querySelectorAll('button')].find(b=>b.textContent===copy.addShortcut),form=find().closest('form'),name=form.querySelector('input');name.value='Spotlight';name.dispatchEvent(new window.Event('input'));const keys=form.querySelectorAll('select');keys[0].value='227';keys[1].value='44';form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{path:'/api/workspace/add-shortcut-widget',input:{profileId:1,name:'Spotlight',keys:[227,44],revision:'r'}}]);assert.ok([...find().closest('form').querySelectorAll('input,select,button')].every(c=>c.disabled));
 view={...view,phase:'recovery-required',layout:[{profileId:1,canAdd:true}]};await mounted.refresh();assert.equal(find().disabled,true);
});

test('native editor requires baseline and per-deployment confirmation, preserves selected profile, and renders app names safely',async t=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'document');
  const window=new Window({url:'http://localhost:3140'});
  Object.defineProperty(globalThis,'document',{configurable:true,value:window.document});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'document',old);else delete globalThis.document;window.happyDOM.abort();});
  const root=window.document.createElement('div');window.document.body.append(root);
  const profile={id:1,name:'Original',preferred:true,widgets:[{id:3,name:'Clock',nativeType:'TIME',editableName:true,removable:false}]};
  let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[structuredClone(profile)]},revision:'v1',baselineHash:'baseline',authorityConfirmed:false,dirty:false,phase:'ready',sourceChanged:false};
  const requests=[];
  const fetchImpl=async(path,options)=>{
    const data=options.body?JSON.parse(options.body):null;requests.push({path,data});
    if(path==='/api/workspace/apps')return Response.json({apps:[{application:'com.ultrabar.calculator',appName:'<img src=x onerror=alert(1)>',supported:true,allowProfile:true}]});
    if(path.endsWith('/confirm-baseline'))view={...view,authorityConfirmed:true};
    if(path.endsWith('/add-app'))view={...view,revision:'v2',dirty:true,project:{profiles:[{...profile,widgets:[...profile.widgets,{id:4,name:'Calculator',nativeType:'APPS',editableName:false,removable:true}]}]}};
    if(path.endsWith('/deploy'))view={...view,dirty:false,appliedProject:structuredClone(view.project)};
    return Response.json(view);
  };
  await mountWorkspace(root,{fetchImpl}).ready;
  const find=text=>[...root.querySelectorAll('button')].find(b=>b.textContent===text);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  assert.equal(root.querySelector('nav a[aria-current=page]').pathname,'/');
  assert.equal(root.querySelector('.skip-link').hash,'#workspace');
  assert.equal(root.querySelectorAll('main').length,1);
  assert.equal(root.querySelector('.profile-preview').textContent,'Clock');
  assert.equal(requests.some(r=>r.path.startsWith('/api/device')),false);
  assert.equal(find(copy.accept).disabled,true);
  let checkbox=[...root.querySelectorAll('label')].find(l=>l.textContent===copy.authority).querySelector('input');checkbox.checked=true;checkbox.dispatchEvent(new window.Event('change'));
  find(copy.accept).click();await flush();
  assert.equal(requests.at(-1).data.baselineHash,'baseline');
  find(copy.loadApps).click();await flush();
  assert.equal(root.querySelector('img'),null);
  find(copy.add).click();await flush();
  assert.equal(requests.at(-1).data.profileId,1);
  assert.equal(find(copy.apply).disabled,true);
  assert.match(root.textContent,/no per-widget settings/);
  checkbox=[...root.querySelectorAll('label')].find(l=>l.textContent===copy.external).querySelector('input');checkbox.checked=true;checkbox.dispatchEvent(new window.Event('change'));
  find(copy.apply).click();await flush();
  assert.deepEqual(requests.at(-1),{path:'/api/workspace/deploy',data:{authorityConfirmed:true,revision:'v2'}});
  assert.equal(find(copy.apply).disabled,true);
});

test('new profiles are selected even when native ordering inserts them first',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');document.body.append(root);
 const home={id:2,name:'Home',preferred:true,widgets:[]};let view={configured:true,project:{profiles:[home]},appliedProject:{profiles:[home]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:false};
 const fetchImpl=async(path)=>{if(path.endsWith('/create'))view={...view,dirty:true,project:{profiles:[{id:9,name:'New',widgets:[]},home]}};return Response.json(view);};
 await mountWorkspace(root,{fetchImpl}).ready;
 const field=[...root.querySelectorAll('label')].find(l=>l.textContent===copy.newName).querySelector('input');field.value='New';field.dispatchEvent(new window.Event('input'));field.closest('form').dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));
 assert.equal(root.querySelector('select').value,'9');assert.equal(document.activeElement.getAttribute('role'),'status');assert.match(root.textContent,/Local changes have not been applied/);
});

test('native widget forms use recovered parameters and disable additions at full capacity',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');
 const profile={id:1,name:'Home',preferred:true,widgets:[]};let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:false,layout:[{profileId:1,usedSlots:4,capacity:5,canAdd:true}],widgetCatalog:[{type:'TIME',name:'Clock',slots:2,fields:[]},{type:'TIMER',name:'Timer',slots:1,fields:[{key:'time',label:'Duration',type:'text',default:'0:1:0',required:true}]}]};const calls=[];
 const fetchImpl=async(path,options)=>{if(options.body){calls.push({path,input:JSON.parse(options.body)});view={...view,revision:'r2',layout:[{profileId:1,usedSlots:5,capacity:5,canAdd:false}]};}return Response.json(view);};await mountWorkspace(root,{fetchImpl}).ready;
 const details=[...root.querySelectorAll('details')].filter(d=>d.querySelector('.widget-fields'));assert.equal(details[0].querySelector('button').disabled,true);assert.equal(details[1].querySelector('button').disabled,false);
 const time=details[1].querySelector('input');time.value='0:3:0';details[1].querySelector('form').dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));assert.deepEqual(calls[0],{path:'/api/workspace/add-native',input:{profileId:1,type:'TIMER',params:{time:'0:3:0'},revision:'r'}});assert.ok([...root.querySelectorAll('.widget-fields button')].every(b=>b.disabled));
});

test('shortcut editor sends only local edits and shows before/after combinations while protecting imported shortcuts',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');
 const profile={id:1,name:'Home',preferred:true,widgets:[{id:2,name:'Zoom mute',nativeType:'PC_CONTROL',editableName:true},{id:3,name:'Imported',nativeType:'PC_CONTROL'}]};
 const catalog=[{value:226,label:'Left Option / Alt',modifier:true},{value:227,label:'Left Command / Windows',modifier:true},{value:225,label:'Left Shift',modifier:true},{value:4,label:'A'}];
 const shortcuts={catalog,widgets:[{id:2,editable:true,keys:[226,4],label:'Left Option / Alt + A'},{id:3,editable:false,keys:[],reason:'Imported shortcut preserved'}]};
 let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r1',phase:'ready',authorityConfirmed:true,dirty:false,pluginShortcuts:structuredClone(shortcuts),appliedPluginShortcuts:structuredClone(shortcuts)};const calls=[];
 const fetchImpl=async(path,options)=>{if(options.body){const input=JSON.parse(options.body);calls.push({path,input});view={...view,revision:'r2',dirty:true,pluginShortcuts:{catalog,widgets:[{id:2,editable:true,keys:input.keys,label:'Left Command / Windows + Left Shift + A'},shortcuts.widgets[1]]}};}return Response.json(view);};await mountWorkspace(root,{fetchImpl}).ready;
 let form=[...root.querySelectorAll('form')].find(f=>f.textContent.includes(copy.saveShortcut));assert.ok(form);const controls=form.querySelectorAll('select');assert.equal(controls.length,6);assert.equal(controls[0].value,'226');
 controls[0].value='227';controls[1].value='225';controls[2].value='4';form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{path:'/api/workspace/plugin-shortcut',input:{id:2,keys:[227,225,4],revision:'r1'}}]);
 const sides=root.querySelectorAll('.review-columns > div');assert.match(sides[0].textContent,/Left Option \/ Alt \+ A/);assert.match(sides[1].textContent,/Left Command \/ Windows \+ Left Shift \+ A/);
 assert.match(root.textContent,/Imported shortcut preserved/);assert.equal([...root.querySelectorAll('button')].filter(b=>b.textContent===copy.saveShortcut).length,1);
 view={...view,phase:'recovery-required'};await mountWorkspace(root,{fetchImpl}).ready;form=[...root.querySelectorAll('form')].find(f=>f.textContent.includes(copy.saveShortcut));assert.ok([...form.querySelectorAll('select,button')].every(c=>c.disabled));
});

test('module reload acknowledgement waits for clean applied state and submits the current revision',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');const profile={id:1,name:'Home',preferred:true,widgets:[]};
 let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r1',phase:'ready',authorityConfirmed:true,dirty:true,moduleReloadRequired:true};const calls=[];
 const fetchImpl=async(path,options)=>{if(options.body){calls.push({path,input:JSON.parse(options.body)});view={...view,moduleReloadRequired:false};}return Response.json(view);};const mounted=mountWorkspace(root,{fetchImpl});await mounted.ready;
 const find=()=>[...root.querySelectorAll('button')].find(b=>b.textContent===copy.confirmModuleReload);
 assert.match(root.textContent,/Open Calculator.*then return Home/);assert.equal(find().disabled,true);
 view={...view,dirty:false,phase:'recovery-required'};await mounted.refresh();assert.equal(find().disabled,true);
 view={...view,phase:'ready',revision:'r2'};await mounted.refresh();assert.equal(find().disabled,false);find().click();await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{path:'/api/workspace/confirm-module-reload',input:{confirm:true,revision:'r2'}}]);assert.equal(find(),undefined);
});

test('plugin groups add one tile and edit a selected child without deployment',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');
 const profile={id:1,name:'Home',preferred:true,widgets:[]},catalog=[{identifier:'zoom',name:'Zoom',buttonCount:2}];
 let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r1',phase:'ready',authorityConfirmed:true,dirty:false,layout:[{profileId:1,usedSlots:4,capacity:5,canAdd:true}],pluginShortcuts:{catalog:[{value:227,label:'Command'},{value:225,label:'Shift'},{value:4,label:'A'}],widgets:[]},pluginGroups:{catalog,widgets:[]},appliedPluginGroups:{catalog,widgets:[]}};const calls=[];
 const fetchImpl=async(path,options)=>{if(options.body){const input=JSON.parse(options.body);calls.push({path,input});if(path.endsWith('/add-plugin-group'))view={...view,dirty:true,revision:'r2',project:{profiles:[{...profile,widgets:[{id:2,name:'Zoom',nativeType:'HOT_KEY_GROUP',editableName:true}]}]},layout:[{profileId:1,usedSlots:5,capacity:5,canAdd:false}],pluginGroups:{catalog,widgets:[{id:2,editable:true,buttons:[{id:'mute',name:'Mute',keys:[227,4],label:'Command + A'}]}]}};}return Response.json(view);};await mountWorkspace(root,{fetchImpl}).ready;
 const find=text=>[...root.querySelectorAll('button')].find(b=>b.textContent===text);find(copy.addGroup).click();await new Promise(r=>setImmediate(r));assert.deepEqual(calls[0],{path:'/api/workspace/add-plugin-group',input:{profileId:1,identifier:'zoom',revision:'r1'}});assert.equal(find(copy.addGroup).disabled,true);
 const form=find(copy.saveShortcut).closest('form'),controls=form.querySelectorAll('select');controls[0].value='227';controls[1].value='225';controls[2].value='4';form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));assert.deepEqual(calls[1],{path:'/api/workspace/plugin-shortcut',input:{id:2,buttonId:'mute',keys:[227,225,4],revision:'r2'}});
 assert.ok(calls.every(c=>!c.path.includes('/deploy')));assert.match(root.querySelectorAll('.review-columns > div')[1].textContent,/Mute · Command \+ A/);
});

test('multi-action tile editor preserves action identity through reordering and never applies edits automatically',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');
 const profile={id:1,name:'Home',preferred:true,widgets:[{id:2,name:'Test sequence',nativeType:'SCENE',editableName:true}]};
 const actions=[{type:'DELAY',label:'Delay'},{type:'CHANGE_PROFILE',label:'Switch profile'},{type:'BRIGHT',label:'Brightness'},{type:'VOLUME',label:'Volume'}];
 const card={id:2,profileId:1,name:'Test sequence',iconScale:50,editable:true,actions:[{type:'DELAY',seconds:2,supported:true,sourceIndex:0},{type:'CHANGE_PROFILE',profileId:1,supported:true,sourceIndex:1}]};
 let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r1',phase:'ready',authorityConfirmed:true,dirty:false,layout:[{profileId:1,usedSlots:5,capacity:5,canAdd:false}],sceneCards:{actions,widgets:[structuredClone(card)]},appliedSceneCards:{actions,widgets:[structuredClone(card)]}};const calls=[];
 const fetchImpl=async(path,options)=>{if(options.body){const input=JSON.parse(options.body);calls.push({path,input});view={...view,dirty:true,revision:'r2',sceneCards:{actions,widgets:[{...card,...input,actions:input.actions.map(a=>({...a,supported:true}))}]}};}return Response.json(view);};await mountWorkspace(root,{fetchImpl}).ready;
 const find=text=>[...root.querySelectorAll('button')].find(b=>b.textContent===text);assert.equal(find(copy.addScene).disabled,true);
 const existing=()=>find(copy.saveScene).closest('form');
 let rows=existing().querySelectorAll('fieldset');[...rows[1].querySelectorAll('button')].find(b=>b.textContent===copy.sceneUp).click();
 rows=existing().querySelectorAll('fieldset');assert.equal(rows[0].querySelector('select').value,'CHANGE_PROFILE');
 find(copy.sceneAddAction).click();rows=existing().querySelectorAll('fieldset');const type=rows[2].querySelector('select');type.value='BRIGHT';type.dispatchEvent(new window.Event('change'));rows=existing().querySelectorAll('fieldset');const percent=rows[2].querySelector('input');percent.value='35';percent.dispatchEvent(new window.Event('input'));
 existing().dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{path:'/api/workspace/configure-scene-card',input:{id:2,name:'Test sequence',iconScale:50,actions:[{type:'CHANGE_PROFILE',profileId:1,sourceIndex:1},{type:'DELAY',seconds:2,sourceIndex:0},{type:'BRIGHT',percent:35,sourceIndex:null}],revision:'r1'}}]);
 const sides=root.querySelectorAll('.review-columns > div');assert.doesNotMatch(sides[0].textContent,/Brightness/);assert.match(sides[1].textContent,/Brightness: 35%/);assert.equal(find(copy.apply).disabled,true);
});

test('new multi-action tiles use the selected profile and protect unsupported imported cards',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');
 const profile={id:8,name:'Work',preferred:true,widgets:[{id:9,name:'Future scene',nativeType:'SCENE'}]};const actions=[{type:'DELAY',label:'Delay'}],calls=[];
 const view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:false,layout:[{profileId:8,usedSlots:1,capacity:5,canAdd:true}],sceneCards:{actions,widgets:[{id:9,name:'Future scene',editable:false,reason:'Unsupported imported action',actions:[]}]}};
 const fetchImpl=async(path,options)=>{if(options.body)calls.push({path,input:JSON.parse(options.body)});return Response.json(view);};await mountWorkspace(root,{fetchImpl}).ready;
 assert.match(root.textContent,/Unsupported imported action/);assert.equal([...root.querySelectorAll('button')].some(b=>b.textContent===copy.saveScene),false);
 const create=[...root.querySelectorAll('button')].find(b=>b.textContent===copy.addScene);create.closest('form').dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{path:'/api/workspace/add-scene-card',input:{profileId:8,name:copy.sceneDefault,iconScale:50,actions:[{type:'DELAY',seconds:1}],revision:'r'}}]);
});

test('show profile requires explicit confirmation and clean verified configuration without changing its default',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');const profiles=[{id:1,name:'Home',preferred:true,widgets:[]},{id:2,name:'Work',preferred:false,widgets:[]}];
 let view={configured:true,project:{profiles},appliedProject:{profiles},revision:'r1',phase:'ready',authorityConfirmed:true,dirty:false,automation:{phase:'ready'}};const calls=[];
 const fetchImpl=async(path,options)=>{if(options.body)calls.push({path,input:JSON.parse(options.body)});return Response.json(view);};const mounted=mountWorkspace(root,{fetchImpl});await mounted.ready;
 const find=()=>[...root.querySelectorAll('button')].find(b=>b.textContent===copy.selectProfile),confirm=()=>[...root.querySelectorAll('label')].find(l=>l.textContent===copy.selectProfileWarning).querySelector('input');assert.equal(find().disabled,true);
 const profile=root.querySelector('select');profile.value='2';profile.dispatchEvent(new window.Event('change'));const checkbox=confirm();checkbox.checked=true;checkbox.dispatchEvent(new window.Event('change'));assert.equal(find().disabled,false);find().click();await new Promise(r=>setImmediate(r));assert.deepEqual(calls,[{path:'/api/workspace/select-profile',input:{id:2,confirm:true,revision:'r1'}}]);assert.equal(view.project.profiles[0].preferred,true);assert.equal(find().disabled,true);
 for(const state of [{dirty:true},{phase:'recovery-required'},{authorityConfirmed:false},{automation:{phase:'awaiting-verification'}}]){view={...view,dirty:false,phase:'ready',authorityConfirmed:true,automation:{phase:'ready'},...state};await mounted.refresh();assert.equal(confirm().disabled,true);assert.equal(find().disabled,true);}
});

test('integration picker reads actual catalog, sends only entity identity, and guards duplicates and full profiles',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');document.body.append(root);
 const profile={id:2,name:'Home',widgets:[]};let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:false,layout:[{profileId:2,usedSlots:0,capacity:5,canAdd:true}],integrationCatalog:{available:false,entities:[]},integrationWidgets:[]};const calls=[];
 const fetchImpl=async(path,options)=>{const data=options.body&&JSON.parse(options.body);calls.push({path,data});if(path.endsWith('/refresh-integrations'))view={...view,integrationCatalog:{available:true,entities:[{id:'sensor-1',name:'<img src=x>',category:'Temperature',type:'SENSOR_TEMP',readOnly:true,online:false,reading:null,unit:null}]}};if(path.endsWith('/add-integration-widget'))view={...view,integrationWidgets:[{id:9,profileId:2,entityId:'sensor-1'}]};return Response.json(view);};
 const ui=mountWorkspace(root,{fetchImpl});await ui.ready;const find=text=>[...root.querySelectorAll('button')].find(b=>b.textContent===text),flush=()=>new Promise(r=>setImmediate(r));
 assert.ok(root.textContent.includes(copy.integrationUnread));assert.equal(calls.length,1);find(copy.refreshIntegrations).click();await flush();assert.equal(root.querySelector('img'),null);assert.ok(root.textContent.includes('<img src=x>'));assert.ok(root.textContent.includes(copy.integrationOffline));assert.ok(root.textContent.includes(copy.integrationStatusNote));assert.equal(find(copy.addIntegration).disabled,false);
 find(copy.addIntegration).closest('form').dispatchEvent(new window.Event('submit',{cancelable:true}));await flush();assert.deepEqual(calls.at(-1),{path:'/api/workspace/add-integration-widget',data:{profileId:2,entityId:'sensor-1',revision:'r'}});assert.equal(find(copy.addIntegration).disabled,true);
 view={...view,integrationWidgets:[],layout:[{profileId:2,usedSlots:5,capacity:5,canAdd:false}]};await ui.refresh();assert.equal(find(copy.addIntegration).disabled,true);
 view={...view,phase:'recovery'};await ui.refresh();assert.equal(find(copy.refreshIntegrations).disabled,true);
});

test('multi-action sound selection preserves the selected sound and source action identity',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');const profile={id:1,name:'Home',widgets:[{id:2,name:'Rain',nativeType:'SCENE'}]},calls=[];
 const actions=[{type:'DELAY',label:'Delay'},{type:'SOUND_SCAPE',label:'Play White Noise',fields:[{key:'soundId',label:'Sound',type:'select',default:'sys.app.soundscape.1',options:[{value:'sys.app.soundscape.1',label:'Rain'},{value:'sys.app.soundscape.2',label:'Fire'}]}]}];const view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:false,sceneCards:{actions,widgets:[{id:2,name:'Rain',iconScale:50,editable:true,actions:[{type:'SOUND_SCAPE',soundId:'sys.app.soundscape.1',sourceIndex:3}]}]}};
 await mountWorkspace(root,{fetchImpl:async(path,options)=>{if(options.body)calls.push(JSON.parse(options.body));return Response.json(view);}}).ready;
 const save=[...root.querySelectorAll('button')].find(b=>b.textContent===copy.saveScene),form=save.closest('form'),sound=[...form.querySelectorAll('select')].find(s=>s.options[0]?.value==='sys.app.soundscape.1');assert.equal(sound.value,'sys.app.soundscape.1');sound.value='sys.app.soundscape.2';sound.dispatchEvent(new window.Event('change'));form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));assert.deepEqual(calls[0].actions,[{type:'SOUND_SCAPE',soundId:'sys.app.soundscape.2',sourceIndex:3}]);assert.ok(root.textContent.includes(copy.sceneSoundNote));
});

test('multi-action app selection retains source identity and disables saving when choices expire',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');const profile={id:1,name:'Home',widgets:[{id:2,name:'Open app',nativeType:'SCENE'}]},calls=[];
 const choices=[{value:'com.example.one',label:'One'},{value:'com.example.two',label:'Two'}],actions=[{type:'DELAY',label:'Delay'},{type:'ACTIVITY',label:'Open CoreBAR app',fields:[{key:'package',label:'App',default:choices[0].value,options:choices}]}];let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:false,sceneCards:{appsLoaded:true,actions,widgets:[{id:2,name:'Open app',iconScale:50,editable:true,actions:[{type:'ACTIVITY',package:choices[0].value,sourceIndex:2}]}]}};
 const ui=mountWorkspace(root,{fetchImpl:async(path,options)=>{if(options.body)calls.push({path,body:JSON.parse(options.body)});return Response.json(view);}});await ui.ready;
 const save=()=>[...root.querySelectorAll('button')].find(b=>b.textContent===copy.saveScene),form=save().closest('form'),app=[...form.querySelectorAll('select')].find(s=>s.options[0]?.value===choices[0].value);assert.equal(app.value,choices[0].value);app.value=choices[1].value;app.dispatchEvent(new window.Event('change'));form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));assert.deepEqual(calls[0].body.actions,[{type:'ACTIVITY',package:choices[1].value,sourceIndex:2}]);
 view={...view,sceneCards:{...view.sceneCards,appsLoaded:false,actions:[actions[0]]}};await ui.refresh();assert.equal(save().disabled,true);assert.ok(root.textContent.includes(copy.refreshSceneApps));
});

test('Multi-Action capability choices refresh without discarding the edited draft',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];
 const profile={id:1,name:'Home',widgets:[{id:2,name:'Radio',nativeType:'SCENE'}]},capability={packageName:'com.example.radio',actionId:'play',appName:'Radio',name:'Play',parameters:[{id:'station',name:'Station',type:'select',provider:'remote',required:true,dependsOn:[],optionSets:[{optionsFor:{},items:[{value:'a',label:'A'},{value:'b',label:'B'}]}]}]};
 const actions=[{type:'DELAY',label:'Delay'},{type:'APP_CAPABILITY',label:'App capability',capabilities:[capability],fields:[]}],view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:false,sceneCards:{appsLoaded:true,actions,widgets:[{id:2,name:'Radio',iconScale:50,editable:true,actions:[{type:'APP_CAPABILITY',packageName:capability.packageName,actionId:'play',params:{station:'a'},sourceIndex:4}]}]}};
 await mountWorkspace(root,{fetchImpl:async(path,options)=>{if(options.body)calls.push({path,input:JSON.parse(options.body)});return Response.json(view);}}).ready;
 const form=()=>[...root.querySelectorAll('button')].find(b=>b.textContent===copy.saveScene).closest('form');
 const station=form().querySelector('[name="capability-station"]');station.value='b';station.dispatchEvent(new window.Event('change'));
 [...form().querySelectorAll('button')].find(b=>b.textContent==='Refresh parameter choices').click();await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls[0],{path:'/api/workspace/refresh-scene-actions',input:{revision:'r',capabilities:[{packageName:capability.packageName,actionId:'play',params:{station:'b'}}]}});
 assert.equal(form().querySelector('[name="capability-station"]').value,'b');form().dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls[1].input.actions,[{type:'APP_CAPABILITY',packageName:capability.packageName,actionId:'play',params:{station:'b'},sourceIndex:4}]);assert.equal(calls[1].path,'/api/workspace/configure-scene-card');
});

test('profile appearance edits are explicit local requests and obey recovery lock',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');
 const profile={id:1,name:'Home',showName:false,hasIcon:true,preferred:true,widgets:[]};let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r1',phase:'ready',authorityConfirmed:true,dirty:false};const calls=[];
 const fetchImpl=async(path,options)=>{if(options.body)calls.push({path,input:JSON.parse(options.body)});return Response.json(view);};await mountWorkspace(root,{fetchImpl}).ready;
 let details=[...root.querySelectorAll('details')].find(d=>d.querySelector('summary')?.textContent===copy.presentation),form=details.querySelector('form');form.querySelector('input[type=checkbox]').checked=true;
 form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));assert.deepEqual(calls[0],{path:'/api/workspace/profile-presentation',input:{id:1,showName:true,revision:'r1'}});
 [...root.querySelectorAll('button')].find(b=>b.textContent===copy.clearProfileIcon).click();await new Promise(r=>setImmediate(r));assert.deepEqual(calls[1].input,{id:1,clearIcon:true,revision:'r1'});
 view={...view,phase:'recovery-required'};await mountWorkspace(root,{fetchImpl}).ready;details=[...root.querySelectorAll('details')].find(d=>d.querySelector('summary')?.textContent===copy.presentation);assert.ok([...details.querySelectorAll('input,button')].every(c=>c.disabled));
});

test('Multi-Action Mac payloads remain visible in review and retain their source while editing',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),{hostActionCatalog}=await import('../src/server/native-host-actions.mjs');const profile={id:1,name:'Home',preferred:true,widgets:[{id:2,name:'Mac sequence',nativeType:'SCENE'}]},payload={action:'execCmd',params:{cmd:'printf safe'}},actions=[{type:'PC_CONTROL',label:'Mac action',fields:[{key:'payload',type:'host',options:hostActionCatalog}]}],calls=[];
 const view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:false,sceneCards:{actions,widgets:[{id:2,name:'Mac sequence',iconScale:50,editable:true,actions:[{type:'PC_CONTROL',payload,sourceIndex:2}]}]}};
 await mountWorkspace(root,{fetchImpl:async(path,options)=>{if(options.body)calls.push({path,input:JSON.parse(options.body)});return Response.json(view);}}).ready;
 const form=[...root.querySelectorAll('button')].find(b=>b.textContent===copy.saveScene).closest('form'),command=[...form.querySelectorAll('input')].find(n=>n.value==='printf safe');assert.ok(command);assert.ok(root.textContent.includes('printf safe'));command.value='printf changed';command.dispatchEvent(new window.Event('input'));form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));assert.deepEqual(calls[0].input.actions,[{type:'PC_CONTROL',payload:{action:'execCmd',params:{cmd:'printf changed'}},sourceIndex:2}]);assert.equal(calls[0].path,'/api/workspace/configure-scene-card');
});

test('saved Vivo resources block profile Apply while keeping export and profile recovery available',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),profile={id:1,name:'Home',preferred:true,widgets:[]};
 const view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',authorityConfirmed:true,dirty:true,vivoLocal:{pending:true,reason:'Vivo changes are local only.'}};const calls=[];
 await mountWorkspace(root,{fetchImpl:async(path,options)=>{if(options.body)calls.push(path);return Response.json(view);}}).ready;
 const find=text=>[...root.querySelectorAll('button')].find(button=>button.textContent===text),box=[...root.querySelectorAll('label')].find(label=>label.textContent===copy.external).querySelector('input');box.checked=true;box.dispatchEvent(new window.Event('change'));
 assert.equal(find(copy.apply).disabled,true);find(copy.apply).click();assert.deepEqual(calls,[]);assert.ok(root.textContent.includes('Vivo changes are local only.'));assert.equal(find(copy.recover).disabled,false);assert.ok(root.querySelector('a[href="/api/workspace/export"]'));
});

test('combined Beszel tile loads systems and sensors explicitly, submits one tile and respects capacity',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),profile={id:1,name:'Home',preferred:true,widgets:[]},calls=[];
 let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r1',phase:'ready',authorityConfirmed:true,dirty:false,layout:[{profileId:1,usedSlots:4,capacity:5,canAdd:true}],beszelWidgets:[]};
 const mounted=mountWorkspace(root,{fetchImpl:async(path,options)=>{const data=options.body&&JSON.parse(options.body);calls.push({path,data});if(path.endsWith('/systems'))return Response.json({systems:[{id:'system1',name:'Arcturus.lan'},{id:'system2',name:'<img onerror=bad>'}]});if(path.includes('/beszel/metrics'))return Response.json({sensors:{disk:30,coretemp_package_id_0:41}});if(path.endsWith('/add-beszel-widget'))view={...view,revision:'r2',dirty:true,layout:[{profileId:1,usedSlots:5,capacity:5,canAdd:false}]};return Response.json(view);}});await mounted.ready;
 const find=text=>[...root.querySelectorAll('button')].find(button=>button.textContent===text),click=async text=>{find(text).click();await new Promise(resolve=>setImmediate(resolve));};
 assert.equal(calls.length,1);assert.equal(find('Add Beszel tile').disabled,true);assert.match(root.textContent,/one homescreen slot/);assert.match(root.textContent,/separately in Marketplace/);
 await click('Load Beszel systems');assert.equal(find('Add Beszel tile').disabled,true);assert.equal(root.querySelector('img'),null);
 let form=find('Add Beszel tile').closest('form');assert.equal(form.querySelector('input').value,'Arcturus');await click('Load temperature sensors');form=find('Add Beszel tile').closest('form');assert.equal(form.querySelectorAll('select')[1].value,'coretemp_package_id_0');assert.equal(find('Add Beszel tile').disabled,false);
 form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls.find(call=>call.path.endsWith('/add-beszel-widget')).data,{profileId:1,systemId:'system1',sensor:'coretemp_package_id_0',name:'Arcturus',revision:'r1'});assert.equal(find('Add Beszel tile').disabled,true);
 assert.equal(calls.some(call=>call.path.includes('enable')),false);view={...view,phase:'recovery-required',layout:[{profileId:1,canAdd:true}]};await mounted.refresh();assert.equal(find('Add Beszel tile').disabled,true);
});

test('changing Beszel systems clears the temperature choice and missing CPU defaults require explicit selection',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),profile={id:1,name:'Home',preferred:true,widgets:[]};
 const view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[profile]},revision:'r',phase:'ready',layout:[{profileId:1,canAdd:true}],beszelWidgets:[]};
 await mountWorkspace(root,{fetchImpl:async path=>Response.json(path.endsWith('/systems')?{systems:[{id:'one',name:'One'},{id:'two',name:'Two'}]}:path.includes('/metrics')?{sensors:{nvme:45,cpu:40}}:view)}).ready;
 const find=text=>[...root.querySelectorAll('button')].find(button=>button.textContent===text),click=async text=>{find(text).click();await new Promise(resolve=>setImmediate(resolve));};
 await click('Load Beszel systems');await click('Load temperature sensors');let form=find('Add Beszel tile').closest('form'),sensor=form.querySelectorAll('select')[1];assert.equal(sensor.value,'');assert.equal(find('Add Beszel tile').disabled,true);
 sensor.value='cpu';sensor.dispatchEvent(new window.Event('change'));assert.equal(find('Add Beszel tile').disabled,false);
 const system=form.querySelector('select');system.value='two';system.dispatchEvent(new window.Event('change'));form=find('Add Beszel tile').closest('form');assert.equal(form.querySelectorAll('select')[1].value,'');assert.equal(find('Add Beszel tile').disabled,true);assert.equal(form.querySelector('input').value,'Two');
});
