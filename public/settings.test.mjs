import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {mountSettings} from './settings.mjs';

test('restart requires explicit confirmation and preserves its result without an immediate offline settings read',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];
 const state={project:{revision:'r',phase:'ready',dirty:false,automation:{phase:'ready',dirty:false}},inventory:{profiles:[{id:2,name:'Home'}],modules:[]},sensitivities:[],screensaver:{available:false,phase:'ready'},backups:[],maintenance:{state:'idle',canRestart:true}};
 await mountSettings(root,{fetchImpl:async(path,options)=>{calls.push({path,body:options.body&&JSON.parse(options.body)});return Response.json(path.endsWith('/restart')?{state:'acknowledged',canRestart:false,lastResult:'Restart acknowledged. Wait for the homescreen.'}:state);}}).ready;
 const find=()=>[...root.querySelectorAll('button')].find(b=>b.textContent==='Restart CoreBAR');assert.equal(find().disabled,true);const box=[...root.querySelectorAll('label')].find(l=>l.textContent.startsWith('Restart CoreBAR now')).querySelector('input');box.checked=true;box.dispatchEvent(new window.Event('change'));find().click();await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{path:'/api/settings',body:undefined},{path:'/api/settings/restart',body:{revision:'r',confirm:true}}]);assert.equal(find().disabled,true);assert.match(root.textContent,/Wait for the homescreen/);assert.equal(root.querySelector('[role=alert]').textContent,'');
});

test('Knob Key controls author local rotations and button profiles with hardware validation status visible',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});
 const root=document.createElement('div');document.body.append(root);const calls=[];
 const bindings=[{control:'rotation',event:'turnLeft',state:'empty',canCreate:true},{control:'button',event:'doubleClick',state:'empty',canCreate:true}];
 const state=()=>({project:{revision:'knob-r'},inventory:{profiles:[{id:2,name:'Home'},{id:3,name:'Other'}],modules:[{id:9,name:'Knob Key',kind:'knob-key',online:false,profiles:[{profileId:2,bindings}]}]},sensitivities:[],screensaver:{available:false,phase:'ready'},backups:[]});
 await mountSettings(root,{fetchImpl:async(path,options)=>{if(options.body)calls.push({path,input:JSON.parse(options.body)});return Response.json(state());}}).ready;
 assert.match(root.textContent,/not been tested with physical Knob Key/);
 let target=[...root.querySelectorAll('label')].find(label=>label.textContent.startsWith('Rotation target')).querySelector('select');assert.ok([...target.options].some(o=>o.value==='pc:volume'));target.value='pc:volume';
 const click=async()=>{[...root.querySelectorAll('button')].find(button=>button.textContent==='Create binding locally').click();await new Promise(resolve=>setImmediate(resolve));};
 await click();assert.deepEqual(calls[0],{path:'/api/workspace/knob-binding',input:{revision:'knob-r',moduleId:9,profileId:2,control:'rotation',event:'turnLeft',operation:'create',target:'pc:volume'}});
 const choice=root.querySelector('[data-choice="knob"]');choice.value='doubleClick';choice.dispatchEvent(new window.Event('change'));
 target=[...root.querySelectorAll('label')].find(label=>label.textContent.startsWith('Switch to profile')).querySelector('select');target.value='profile_3';
 await click();assert.deepEqual(calls[1],{path:'/api/workspace/knob-binding',input:{revision:'knob-r',moduleId:9,profileId:2,control:'button',event:'doubleClick',operation:'create',targetProfileId:3}});
 assert.equal(root.querySelector('[data-choice="knob"]').value,'doubleClick');
 assert.ok(calls.every(call=>call.path==='/api/workspace/knob-binding'));
 assert.equal([...root.querySelectorAll('button')].some(button=>button.textContent==='Clear binding locally'),false);
});

test('Knob integration targets require an explicit read and submit only the selected identity',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];let loaded=false;
 const state=()=>({project:{revision:'r',knobTargets:{loaded,targets:loaded?[{id:'lamp',name:'<script>Lamp</script>',type:'LIGHT_HS_TEMP'}]:[]}},inventory:{profiles:[{id:2,name:'Home'}],modules:[{id:9,name:'Knob',kind:'knob-key',online:false,profiles:[{profileId:2,bindings:[{control:'rotation',event:'turnLeft',state:'empty',canCreate:true}]}]}]},sensitivities:[],screensaver:{available:false,phase:'ready'},backups:[]});
 await mountSettings(root,{fetchImpl:async(path,options)=>{if(options.body){calls.push({path,input:JSON.parse(options.body)});if(path.endsWith('/refresh-knob-targets'))loaded=true;}return Response.json(state());}}).ready;
 const click=label=>[...root.querySelectorAll('button')].find(b=>b.textContent===label).click();assert.equal(calls.length,0);click('Read rotation targets');await new Promise(r=>setImmediate(r));assert.deepEqual(calls[0],{path:'/api/workspace/refresh-knob-targets',input:{revision:'r'}});
 const target=[...root.querySelectorAll('label')].find(l=>l.textContent.startsWith('Rotation target')).querySelector('select');assert.ok([...target.options].some(o=>o.value==='lamp'));assert.equal(root.querySelector('script'),null);target.value='lamp';click('Create binding locally');await new Promise(r=>setImmediate(r));assert.equal(calls.at(-1).input.target,'lamp');assert.equal(calls.at(-1).input.type,undefined);assert.equal(calls.some(c=>c.path.endsWith('/deploy')),false);
});

test('settings require hardware confirmation, keep Dot Key edits local, and refresh recovery after failure',async()=>{
 const window=new Window();globalThis.document=window.document;
 const root=document.createElement('div');document.body.append(root);const calls=[];
 const state={project:{revision:'project-r'},inventory:{profiles:[{id:2,name:'Home'},{id:3,name:'Test'}],modules:[
  {id:5,name:'Dot Key',kind:'dot-key',online:true,profiles:[{profileId:2,targetProfile:'profile_2'}]},
  {id:8,name:'<img onerror=alert(1)>',kind:'sense-cube',online:true,profiles:[]}
 ]},sensitivities:[{moduleId:8,available:true,value:50,revision:'sense-r'}],screensaver:{available:false,phase:'ready'},backups:[]};
 const fetchImpl=async(path,options)=>{const body=options.body&&JSON.parse(options.body);calls.push({path,body});
  if(path==='/api/settings/sensitivity'){state.backups=[{backupId:'backup',moduleId:8,before:50,value:51,state:'uncertain'}];return {ok:false,json:async()=>({error:'Write failed'})};}
  return {ok:true,json:async()=>structuredClone(state)};
 };
 try{
  await mountSettings(root,{fetchImpl}).ready;
  const find=text=>[...root.querySelectorAll('button')].find(b=>b.textContent===text);
  assert.equal(root.querySelector('img'),null);assert.equal(find('Apply sensitivity').disabled,true);assert.equal(find('Apply screensaver settings'),undefined);
  const target=[...root.querySelectorAll('label')].find(l=>l.textContent.startsWith('Switch to profile')).querySelector('select');target.value='profile_3';find('Save target locally').click();await window.happyDOM.waitUntilComplete();
  assert.deepEqual(calls.find(c=>c.path==='/api/workspace/dot-profile').body,{revision:'project-r',moduleId:5,profileId:2,targetProfileId:3,button:'button1',event:'click'});assert.equal(calls.some(c=>c.path==='/api/workspace/deploy'),false);
  const input=root.querySelector('input[type=number]');input.value='51';const checkbox=root.querySelector('input[type=checkbox]');checkbox.checked=true;checkbox.dispatchEvent(new window.Event('change'));find('Apply sensitivity').click();await window.happyDOM.waitUntilComplete();
  assert.deepEqual(calls.find(c=>c.path==='/api/settings/sensitivity').body,{moduleId:8,value:51,expectedRevision:'sense-r',confirm:true});
  assert.match(root.textContent,/uncertain/);assert.match(root.querySelector('[role=alert]').textContent,/Write failed/);assert.equal(find('Restore previous value').disabled,true);
 }finally{await window.happyDOM.close();delete globalThis.document;}
});

test('settings selects imported gestures and allows local editing while a module is offline',async()=>{
 const window=new Window();globalThis.document=window.document;const root=document.createElement('div');document.body.append(root);const calls=[];
 const state={project:{revision:'r'},inventory:{profiles:[{id:2,name:'Home'},{id:3,name:'Other'}],modules:[{id:5,name:'Dot Key',kind:'dot-key',online:false,profiles:[{profileId:2,bindings:[{button:'button2',event:'doubleClick',targetProfile:'profile_2'}]}]}]},screensaver:{available:false,phase:'ready'},backups:[],sensitivities:[]};
 const fetchImpl=async(path,options)=>{calls.push({path,body:options.body&&JSON.parse(options.body)});return {ok:true,json:async()=>structuredClone(state)};};
 try{
  await mountSettings(root,{fetchImpl}).ready;
  assert.match(root.textContent,/no editable profile switch/);
  for(const [choice,value]of [['button','button2'],['event','doubleClick']]){const select=root.querySelector(`[data-choice="${choice}"]`);select.value=value;select.dispatchEvent(new window.Event('change'));}
  const save=[...root.querySelectorAll('button')].find(b=>b.textContent==='Save target locally');assert.equal(save.disabled,false);
  const target=[...root.querySelectorAll('label')].find(l=>l.textContent.startsWith('Switch to profile')).querySelector('select');target.value='profile_3';save.click();await window.happyDOM.waitUntilComplete();
  assert.deepEqual(calls.find(c=>c.path==='/api/workspace/dot-profile').body,{revision:'r',moduleId:5,profileId:2,targetProfileId:3,button:'button2',event:'doubleClick'});
  assert.equal(calls.some(c=>c.path==='/api/workspace/deploy'),false);assert.equal(root.querySelector('[data-choice="event"]').value,'doubleClick');
 }finally{await window.happyDOM.close();delete globalThis.document;}
});

test('empty Dot Key gesture can be created locally, disabled and cleared through explicit operations',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');document.body.append(root);let binding={button:'button1',event:'click',state:'empty',canCreate:true};const calls=[];
 const state=()=>({project:{revision:'r'},inventory:{profiles:[{id:2,name:'Home'}],modules:[{id:5,name:'Dot Key',kind:'dot-key',profiles:[{profileId:2,bindings:[binding]}]}]},sensitivities:[],screensaver:{available:false,phase:'ready'},backups:[]});
 await mountSettings(root,{fetchImpl:async(path,options)=>{if(options.body){const input=JSON.parse(options.body);calls.push({path,input});binding={...binding,state:input.operation==='disable'?'disabled':'enabled',targetProfile:'profile_2',canCreate:false,canEdit:true,canDisable:input.operation!=='disable',canClear:true};}return Response.json(state());}}).ready;
 const click=async text=>{[...root.querySelectorAll('button')].find(b=>b.textContent===text).click();await new Promise(r=>setImmediate(r));};await click('Create profile binding');assert.equal(calls[0].input.operation,'create');assert.equal(calls[0].input.targetProfileId,2);await click('Disable binding locally');assert.equal(calls[1].input.operation,'disable');assert.equal(calls[1].input.targetProfileId,undefined);await click('Clear binding locally');assert.equal(calls[2].input.operation,'clear');assert.equal(calls.some(c=>c.path.includes('deploy')),false);
});

test('Sense Cube tap rhythms create, disable and clear local bindings without live setting writes',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});
 const root=document.createElement('div');document.body.append(root);const calls=[];let binding={event:'mode3',state:'empty',canCreate:true};
 const state=()=>({project:{revision:'tap-r'},inventory:{profiles:[{id:2,name:'Home'},{id:3,name:'Test'}],modules:[{id:8,name:'Sense Cube',kind:'sense-cube',online:false,profiles:[{profileId:2,bindings:[binding,{event:'mode4',state:'unsupported',reason:'Imported action is preserved'}]}]}]},sensitivities:[],screensaver:{available:false,phase:'ready'},backups:[]});
 await mountSettings(root,{fetchImpl:async(path,options)=>{if(options.body){const input=JSON.parse(options.body);calls.push({path,input});binding={...binding,state:input.operation==='disable'?'disabled':'enabled',targetProfile:'profile_3',canCreate:false,canEdit:true,canDisable:input.operation!=='disable',canClear:true};}return Response.json(state());}}).ready;
 const choice=root.querySelector('[data-choice="tap"]');choice.value='mode3';choice.dispatchEvent(new window.Event('change'));
 assert.match(root.textContent,/800 \/ 500 ms/);
 const target=[...root.querySelectorAll('label')].find(label=>label.textContent.startsWith('Switch to profile')).querySelector('select');target.value='profile_3';
 const click=async text=>{const button=[...root.querySelectorAll('button')].find(button=>button.textContent===text);assert.equal(button.disabled,false);button.click();await new Promise(resolve=>setImmediate(resolve));};
 await click('Create profile binding');
 assert.deepEqual(calls[0],{path:'/api/workspace/sense-profile',input:{revision:'tap-r',moduleId:8,profileId:2,event:'mode3',operation:'create',targetProfileId:3}});
 assert.equal(root.querySelector('[data-choice="tap"]').value,'mode3');
 await click('Disable binding locally');assert.equal(calls[1].input.operation,'disable');assert.equal(calls[1].input.targetProfileId,undefined);assert.match(root.textContent,/binding is disabled/);
 await click('Clear binding locally');assert.equal(calls[2].input.operation,'clear');
 assert.ok(calls.every(call=>call.path==='/api/workspace/sense-profile'));
 const unsupported=root.querySelector('[data-choice="tap"]');unsupported.value='mode4';unsupported.dispatchEvent(new window.Event('change'));assert.match(root.textContent,/Imported action is preserved/);assert.equal([...root.querySelectorAll('button')].some(button=>button.textContent==='Create profile binding'),false);
});

for(const [kind,selection] of [['dot-key',{button:'button1',event:'click'}],['knob-key',{event:'click'}],['sense-cube',{event:'mode1'}]])test(`${kind} action editor saves ordered actions and prompts locally, refreshes choices and locks during recovery`,async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];
 const profiles=[{id:2,name:'Home'}],binding={moduleId:5,profileId:2,...selection,supported:true,empty:false,enabled:true,eligible:true,promptText:'Test',promptEnabled:false,actions:[{type:'DELAY',seconds:1,sourceIndex:0},{type:'DELAY',seconds:2,sourceIndex:1}]};
 let view={project:{revision:'r1',phase:'ready',project:{profiles},moduleActions:[binding],sceneCards:{actions:[{type:'DELAY',label:'Delay',fields:[{key:'seconds',label:'Seconds',type:'number',min:1,max:300,default:1}]}]}},inventory:{profiles,modules:[{id:5,name:'Module',kind,online:true,profiles:[{profileId:2,bindings:[]}]}]},sensitivities:[],screensaver:{available:false,phase:'ready'},backups:[]};
 const fetchImpl=async(path,options)=>{if(options.body)calls.push({path,input:JSON.parse(options.body)});return Response.json(view);};await mountSettings(root,{fetchImpl}).ready;
 if(kind==='knob-key'){const choice=root.querySelector('[data-choice="knob"]');choice.value='click';choice.dispatchEvent(new window.Event('change'));}
 const details=()=>[...root.querySelectorAll('details')].find(d=>d.querySelector('summary')?.textContent==='Action sequence');
 const down=[...details().querySelectorAll('button')].find(b=>b.textContent==='Move action down');down.click();const form=details().querySelector('form');form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));
 assert.equal(calls[0].path,'/api/workspace/module-actions');assert.deepEqual(calls[0].input.actions.map(a=>a.sourceIndex),[1,0]);assert.equal(calls[0].input.promptEnabled,false);assert.equal(calls[0].input.revision,'r1');
 [...details().querySelectorAll('button')].find(b=>b.textContent==='Read eligible app actions').click();await new Promise(r=>setImmediate(r));assert.equal(calls[1].path,'/api/workspace/refresh-scene-actions');
 assert.equal(calls.some(c=>c.path.endsWith('/deploy')),false);view={...view,project:{...view.project,phase:'recovery-required'}};await mountSettings(root,{fetchImpl}).ready;if(kind==='knob-key'){const choice=root.querySelector('[data-choice="knob"]');choice.value='click';choice.dispatchEvent(new window.Event('change'));}assert.ok([...details().querySelectorAll('input,select,button')].every(c=>c.disabled));
});
