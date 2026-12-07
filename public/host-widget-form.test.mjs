import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {hostWidgetForm} from './host-widget-form.mjs';
const catalog=[{action:'openFile',label:'File',fields:[{key:'path',label:'Path',maxLength:4096}]},{action:'startApp',label:'App',fields:[{key:'path',label:'App path',maxLength:4096},{key:'launchMode',label:'Mode',type:'select',options:[{value:0,label:'Open'},{value:2,label:'Activate'}]}]},{action:'execCmd',label:'Command',fields:[{key:'cmd',label:'Command',maxLength:4096}]}];
test('host widget form submits typed payloads, escapes text and discards parameters when changing action type',t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[],form=hostWidgetForm({catalog,widget:{name:'<script>test</script>',iconScale:60,payload:{action:'openFile',params:{path:'/tmp/a.txt'}}},locked:false,onSave:values=>calls.push(values)});document.body.append(form);
 assert.equal(form.querySelector('script'),null);assert.equal(form.querySelector('input').value,'<script>test</script>');
 const type=form.querySelector('select');type.value='startApp';type.dispatchEvent(new window.Event('change'));const controls=form.querySelector('.widget-fields');assert.equal(controls.querySelector('input').value,'');controls.querySelector('input').value='/Applications/Notes.app';controls.querySelector('select').value='2';form.dispatchEvent(new window.Event('submit',{cancelable:true}));assert.deepEqual(calls[0],{name:'<script>test</script>',iconScale:60,payload:{action:'startApp',params:{path:'/Applications/Notes.app',launchMode:2}}});
 type.value='execCmd';type.dispatchEvent(new window.Event('change'));controls.querySelector('input').value='printf safe';form.dispatchEvent(new window.Event('submit',{cancelable:true}));assert.deepEqual(calls[1].payload,{action:'execCmd',params:{cmd:'printf safe'}});assert.match(form.textContent,/Enable commands separately/);
 const locked=hostWidgetForm({catalog,locked:true,onSave:()=>assert.fail('locked submission')});for(const node of locked.querySelectorAll('input,select,button'))assert.equal(node.disabled,true);locked.dispatchEvent(new window.Event('submit',{cancelable:true}));
});

test('shared sequence editor retains typed Mac payloads across rerenders and clears obsolete fields',async t=>{
 const {hostActionFields}=await import('./host-widget-form.mjs');const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});let payload={action:'execCmd',params:{cmd:'printf safe'}};
 const render=()=>hostActionFields({catalog,payload,locked:false,onChange:next=>payload=next});let group=render();document.body.append(group);assert.equal(group.querySelector('input').value,'printf safe');group.querySelector('input').value='printf changed';group.querySelector('input').dispatchEvent(new window.Event('input'));
 group=render();assert.equal(group.querySelector('input').value,'printf changed');const type=group.querySelector('select');type.value='startApp';type.dispatchEvent(new window.Event('change'));assert.deepEqual(payload,{action:'startApp',params:{launchMode:0}});const path=group.querySelector('input');path.value='/Applications/Notes.app';path.dispatchEvent(new window.Event('input'));const mode=group.querySelectorAll('select')[1];mode.value='2';mode.dispatchEvent(new window.Event('change'));assert.deepEqual(payload,{action:'startApp',params:{launchMode:2,path:'/Applications/Notes.app'}});
});

test('all known imported host payloads hydrate and save without changing their values',async t=>{
 const {hostActionCatalog}=await import('../src/server/native-host-actions.mjs');
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});
 const payloads=[{action:'openBrowser',params:{url:'https://example.com/?q=a%20b&literal=%24HOME'}},{action:'inputText',params:{text:'Café 日本語 😀'}},{action:'openFile',params:{path:'/tmp/Folder With Spaces/$(literal).txt'}},{action:'startApp',params:{path:'/Applications/Notes.app',launchMode:0}},{action:'startApp',params:{path:'/Applications/Notes.app',launchMode:2}},{action:'execCmd',params:{cmd:"printf '%s' 'literal $HOME'"}}];
 for(const payload of payloads){
  const widget={name:`Imported ${payload.action}`,iconScale:60,payload},calls=[],form=hostWidgetForm({catalog:hostActionCatalog,widget,locked:false,onSave:value=>calls.push(value)});
  document.body.replaceChildren(form);form.dispatchEvent(new window.Event('submit',{cancelable:true}));assert.deepEqual(calls,[widget]);assert.deepEqual(widget.payload,payload);
 }
});


test('sequence app editor keeps activate mode selected when reopening a saved action',async t=>{
 const {hostActionFields}=await import('./host-widget-form.mjs');const {hostActionCatalog}=await import('../src/server/native-host-actions.mjs');
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});
 let payload={action:'startApp',params:{path:'/Applications/Notes.app',launchMode:2}};
 const group=hostActionFields({catalog:hostActionCatalog,payload,locked:false,onChange:next=>payload=next});document.body.append(group);
 const mode=group.querySelectorAll('select')[1];assert.equal(mode.value,'2');
 const path=group.querySelector('input');path.value='/Applications/Calculator.app';path.dispatchEvent(new window.Event('input'));assert.deepEqual(payload,{action:'startApp',params:{path:'/Applications/Calculator.app',launchMode:2}});
});
