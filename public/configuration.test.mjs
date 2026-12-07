import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {mountConfiguration} from './configuration.mjs';
import {configurationCopy as c} from './constants/configuration.mjs';

test('configuration upload requires a review and explicit selection, uses raw bytes and renders names safely',async t=>{
 const window=new Window({url:'http://localhost/configuration'});globalThis.document=window.document;t.after(async()=>{await window.happyDOM.close();delete globalThis.document;});const root=document.createElement('div');document.body.append(root);const calls=[];let activated=false;
 const view=()=>({configured:activated,active:activated?'imported':null,revision:'selection',workspaceRevision:null,records:activated?[{id:'imported',label:'Example'}]:[]});
 const fetchImpl=async(path,options)=>{calls.push({path,...options});if(path.endsWith('/activate'))activated=true;return Response.json(path.endsWith('/preview')?{...view(),token:'preview',association:'unpaired',profiles:[{name:'<img src=x>',widgets:1}],moduleCount:0,attachmentCount:0}:view());};
 await mountConfiguration(root,{fetchImpl}).ready;const find=text=>[...root.querySelectorAll('button')].find(b=>b.textContent===text);assert.equal(find(c.review).disabled,true);
 const picker=root.querySelector('input[type=file]'),file={name:'Example.umpf',size:3,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer};Object.defineProperty(picker,'files',{value:[file]});picker.dispatchEvent(new window.Event('change'));
 root.querySelector('form').dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setImmediate(r));
 assert.equal(calls.find(x=>x.path.endsWith('/preview')).headers['Content-Type'],'application/octet-stream');assert.equal(root.querySelector('img'),null);assert.match(root.textContent,/<img src=x>/);assert.equal(find(c.activate).disabled,true);assert.equal(calls.some(x=>x.path.endsWith('/activate')),false);
 const box=root.querySelector('input[type=checkbox]');box.checked=true;box.dispatchEvent(new window.Event('change'));find(c.activate).click();await new Promise(r=>setImmediate(r));
 assert.deepEqual(JSON.parse(calls.find(x=>x.path.endsWith('/activate')).body),{token:'preview',revision:'selection',workspaceRevision:null,name:'Example',confirm:true});assert.ok(root.querySelector('a[download]'));assert.ok(calls.every(x=>!x.path.includes('/deploy')&&!x.path.includes('/pair')));
});
