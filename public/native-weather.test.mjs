import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {mountWorkspace} from './native-workspace.mjs';
import {workspaceCopy as copy} from './constants/workspace.mjs';

test('Weather forms disclose the existing-key dependency and submit only local location changes',async t=>{
  const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});
  const root=document.createElement('div'),widget={id:2,name:'Weather',nativeType:'WEATHER',editableName:true,removable:true,params:{lat:'43.65',lon:'-79.38'}},profile={id:1,name:'Home',preferred:true,widgets:[widget]};
  let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[structuredClone(profile)]},revision:'r1',phase:'ready',authorityConfirmed:true,dirty:false,layout:[{profileId:1,usedSlots:1,capacity:5,canAdd:true}],widgetCatalog:[{type:'WEATHER',name:'Weather',slots:1,fields:[{key:'lat',label:'Latitude',type:'text',required:true},{key:'lon',label:'Longitude',type:'text',required:true}]}]};
  const calls=[],mounted=mountWorkspace(root,{fetchImpl:async(path,options)=>{if(options.body)calls.push({path,input:JSON.parse(options.body)});return Response.json(view);}});await mounted.ready;
  const form=[...root.querySelectorAll('form')].find(f=>f.textContent.includes(copy.saveSettings));assert.ok(form);assert.ok(form.textContent.includes(copy.weatherNote));
  const controls=form.querySelectorAll('input');assert.equal(controls.length,2);assert.equal(controls[0].value,'43.65');assert.equal(controls[1].value,'-79.38');assert.equal(root.querySelector('input[type=password]'),null);
  controls[0].value='51.5';controls[1].value='-0.12';form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));
  assert.deepEqual(calls,[{path:'/api/workspace/configure-native',input:{id:2,params:{lat:'51.5',lon:'-0.12'},revision:'r1'}}]);
  view={...view,phase:'recovery-required'};await mounted.refresh();assert.ok([...root.querySelectorAll('.widget-fields input,.widget-fields button')].every(c=>c.disabled));
});
