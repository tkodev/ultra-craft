import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {mountWorkspace} from './native-workspace.mjs';
import {workspaceCopy as copy} from './constants/workspace.mjs';

test('city preset fills both World Clock fields without deploying and leaves custom imports editable',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});
 const root=document.createElement('div'),widget={id:2,name:'Custom clock',nativeType:'WORLD_TIME',editableName:true,params:{offset:'GMT+12:45',timeZone:'Custom island'}},profile={id:1,name:'Home',preferred:true,widgets:[widget]};
 let view={configured:true,project:{profiles:[profile]},appliedProject:{profiles:[structuredClone(profile)]},revision:'r1',phase:'ready',authorityConfirmed:true,dirty:false,layout:[{profileId:1,usedSlots:1,capacity:5,canAdd:true}],widgetCatalog:[{type:'WORLD_TIME',name:'World Clock',slots:1,fields:[{key:'offset',label:'UTC offset',type:'text',required:true,default:'GMT+0:00'},{key:'timeZone',label:'Label',type:'text',required:true}],presets:[{timeZone:'Kathmandu - Nepal',offset:'GMT+5:45'},{timeZone:'Tokyo - Japan',offset:'GMT+9:00'}]}]};
 const calls=[],mounted=mountWorkspace(root,{fetchImpl:async(path,options)=>{if(options.body)calls.push({path,input:JSON.parse(options.body)});return Response.json(view);}});await mounted.ready;
 const getForm=()=>[...root.querySelectorAll('form')].find(f=>f.textContent.includes(copy.saveSettings));let form=getForm(),select=form.querySelector('select'),fields=form.querySelectorAll('input');
 assert.equal(select.value,'');assert.equal(fields[0].value,'GMT+12:45');assert.equal(fields[1].value,'Custom island');
 select.value='0';select.dispatchEvent(new window.Event('change'));assert.equal(fields[0].value,'GMT+5:45');assert.equal(fields[1].value,'Kathmandu - Nepal');assert.equal(calls.length,0);
 form.dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));assert.deepEqual(calls,[{path:'/api/workspace/configure-native',input:{id:2,params:{offset:'GMT+5:45',timeZone:'Kathmandu - Nepal'},revision:'r1'}}]);
 form=getForm();select=form.querySelector('select');fields=form.querySelectorAll('input');select.value='1';select.dispatchEvent(new window.Event('change'));fields[0].value='GMT+10:00';fields[0].dispatchEvent(new window.Event('input'));assert.equal(select.value,'');assert.equal(fields[1].value,'Tokyo - Japan');
 view={...view,phase:'recovery-required'};await mounted.refresh();assert.ok([...root.querySelectorAll('.widget-fields input,.widget-fields select,.widget-fields button')].every(c=>c.disabled));
});
