import test from 'node:test';import assert from 'node:assert/strict';import {Window} from 'happy-dom';
import {modulePreparationPanel} from './module-preparation.mjs';

test('module preparation is explicit, local, sanitized, and cannot apply a replacement',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[];
 const module={id:8,name:'<img onerror=bad>',kind:'sense-cube',gateway:'can',address:8,canPrepareReplacement:true};
 const root=modulePreparationPanel({revision:'r',request:async(path,input)=>{calls.push({path,input});return input?{operation:'replace-wired',before:module,after:{...module,address:9},review:{updatedRecords:1},warning:'Project and device are unchanged.'}:{modules:[module]};}});
 const click=async label=>{[...root.querySelectorAll('button')].find(node=>node.textContent===label).click();await new Promise(resolve=>setImmediate(resolve));};
 assert.equal(calls.length,0);await click('Review module inventory');assert.equal(root.querySelector('img'),null);
 root.querySelector('input').value='8899aabbccddeeff';root.querySelector('input[type=number]').value='9';await click('Review replacement candidate');
 assert.deepEqual(calls[1],{path:'/api/workspace/prepare-module',input:{revision:'r',operation:'replace-wired',moduleId:8,serialNumber:'8899aabbccddeeff',address:9}});
 assert.match(root.textContent,/Unapplied/);const apply=[...root.querySelectorAll('button')].find(node=>node.textContent==='Apply to CoreBAR unavailable');assert.equal(apply.disabled,true);apply.click();assert.equal(calls.length,2);
});

test('Vivo layer candidates accumulate only successful edits and preserve the active project',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[];
 const initial=[{id:1,name:'Home',default:true,widgets:[]},{id:2,name:'Work',default:false,widgets:[]}];
 const root=modulePreparationPanel({revision:'current',request:async(path,input)=>{
  calls.push({path,input});if(!input)return {modules:[{id:8,name:'Vivo',kind:'vivo-cube',gateway:'can',address:8,canPrepareVivo:true,vivo:{supported:true,layers:initial}}]};
  if(input.layerChanges.at(-1)?.operation==='remove')throw Error('Layer buttons have bindings');
  return {operation:'vivo',review:{layers:2,widgets:0,files:1,bytes:100},archiveBase64:'AA==',layers:initial.map(layer=>({...layer,default:layer.id===2}))};
 }});
 const click=async label=>{[...root.querySelectorAll('button')].find(node=>node.textContent===label).click();await new Promise(resolve=>setImmediate(resolve));};
 await click('Review module inventory');await click('Make Work default');assert.deepEqual(calls[1].input.layerChanges,[{operation:'default',layerId:2}]);assert.match(root.textContent,/Work \(default\)/);
 await click('Remove Home');assert.match(root.textContent,/bindings/);await click('Prepare Vivo archive');assert.deepEqual(calls.at(-1).input.layerChanges,[{operation:'default',layerId:2}]);assert.equal(calls.at(-1).input.revision,'current');assert.equal(root.querySelector('a').download,'config.tgz');assert.ok([...root.querySelectorAll('button')].find(node=>node.textContent==='Save edits before applying').disabled);
});

test('Vivo button form sends bounded image data, previews both states and keeps failed edits out of the candidate',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[];
 const layer={id:1,name:'Home',default:true,widgets:[]};const root=modulePreparationPanel({revision:'r',request:async(path,input)=>{
  calls.push({path,input});if(!input)return {modules:[{id:2,name:'Vivo',kind:'vivo-cube',gateway:'can',address:2,canPrepareVivo:true,vivo:{supported:true,layers:[layer]}}]};
  if(input.layerChanges.at(-1).operation==='remove-button')throw Error('Layer buttons have bindings');
  return {operation:'vivo',review:{layers:1,widgets:1,files:3,bytes:100},archiveBase64:'AA==',layers:[{...layer,widgets:[{id:101,name:'Test button',iconScalePercent:60}]}],buttonPreview:{name:'Test button',normal:'AQ==',pressed:'Ag=='}};
 }});
 const click=async label=>{[...root.querySelectorAll('button')].find(node=>node.textContent===label).click();await new Promise(resolve=>setImmediate(resolve));};
 await click('Review module inventory');let panel=[...root.querySelectorAll('details')].find(node=>node.querySelector('summary')?.textContent==='Add button to Home');
 panel.querySelector('input').value='Test button';panel.querySelector('input[type=number]').value='60';
 const image=panel.querySelector('input[type=file]');Object.defineProperty(image,'files',{value:[{size:2,type:'image/png',arrayBuffer:async()=>new Uint8Array([1,2]).buffer}]});
 await click('Add button candidate');assert.deepEqual(calls[1].input.layerChanges,[{operation:'save-button',layerId:1,name:'Test button',iconScalePercent:60,iconPng:'AQI='}]);
 assert.deepEqual([...root.querySelectorAll('img')].map(img=>img.alt),['Test button normal','Test button pressed']);
 panel=[...root.querySelectorAll('details')].find(node=>node.querySelector('summary')?.textContent==='Edit Test button');panel.querySelector('input[type=number]').value='75';await click('Update button candidate');
 assert.deepEqual(calls.at(-1).input.layerChanges.at(-1),{operation:'save-button',layerId:1,buttonId:101,name:'Test button',iconScalePercent:75});
 await click('Remove Test button button');assert.match(root.textContent,/bindings/);await click('Prepare Vivo archive');assert.equal(calls.at(-1).input.layerChanges.length,2);assert.equal(calls.at(-1).input.layerChanges.at(-1).operation,'save-button');
 assert.equal([...root.querySelectorAll('button')].find(button=>button.textContent==='Save edits before applying').disabled,true);
});

test('Vivo local save is explicit, advances revision and discards only on its own action',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[],saved=[];
 const layer={id:1,name:'Home',default:true,widgets:[]},result={operation:'vivo',review:{layers:2,widgets:0,files:1,bytes:100},archiveBase64:'AA==',layers:[layer,{id:2,name:'Work',default:false,widgets:[]}]};
 let localPending=false;
 const root=modulePreparationPanel({revision:'r1',onSaved:async value=>saved.push(value),request:async(path,input)=>{
  calls.push({path,input});if(!input)return {vivoLocal:{pending:localPending,modules:localPending?[{id:2,name:'Vivo'}]:[],reason:'Saved locally'},modules:[{id:2,name:'Vivo',kind:'vivo-cube',gateway:'can',address:2,canPrepareVivo:true,vivo:{supported:true,layers:localPending?result.layers:[layer]}}]};
  if(input.discardLocal){localPending=false;return {status:'local-discarded',revision:'r3',vivoLocal:{pending:false,modules:[]}};}
  if(input.saveLocal){localPending=true;return {...result,status:'local-saved',revision:'r2',vivoLocal:{pending:true,modules:[{id:2,name:'Vivo'}],reason:'Saved locally'}};}
  return result;
 }});
 const click=async label=>{[...root.querySelectorAll('button')].find(node=>node.textContent===label).click();await new Promise(resolve=>setImmediate(resolve));};
 await click('Review module inventory');const name=[...root.querySelectorAll('label')].find(node=>node.textContent==='New layer name').querySelector('input');name.value='Work';await click('Add empty layer');
 assert.equal(saved.length,0);assert.equal(calls.at(-1).input.saveLocal,undefined);await click('Save Vivo edits locally');
 assert.deepEqual(calls.at(-1).input,{revision:'r1',operation:'vivo',moduleId:2,saveLocal:true,confirmLocal:true,layerChanges:[{operation:'add',name:'Work'}]});assert.equal(saved.length,1);assert.match(root.textContent,/Saved locally for export/);
 await click('Prepare Vivo archive');assert.equal(calls.at(-1).input.revision,'r2');assert.deepEqual(calls.at(-1).input.layerChanges,[]);
 await click('Review module inventory');await click('Discard saved Vivo edits');assert.deepEqual(calls.at(-1).input,{revision:'r2',operation:'vivo',moduleId:2,saveLocal:true,confirmLocal:true,discardLocal:true});assert.equal(saved.length,2);assert.match(root.textContent,/discarded/);
});

test('Vivo status is explicitly requested, displays partial data and preserves unsaved editor fields',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[];
 const root=modulePreparationPanel({revision:'current',request:async(path,input)=>{
  calls.push({path,input});if(!input)return {modules:[{id:3,name:'Vivo',kind:'vivo-cube',gateway:'can',address:3,canPrepareVivo:true,vivo:{supported:true,layers:[{id:1,name:'Home',default:true,widgets:[]}]}}]};
  return {status:'device-status',operation:'status-vivo',readOnly:true,available:true,complete:false,fields:{firmwareName:{available:true,value:'1.0.0'},selection:{available:true,value:{layerId:1,widgetId:101}}},limits:'Observed status only. No resource verification.'};
 }});
 const click=async label=>{[...root.querySelectorAll('button')].find(button=>button.textContent===label).click();await new Promise(resolve=>setImmediate(resolve));};
 assert.equal(calls.length,0);await click('Review module inventory');assert.equal(calls.length,1);
 const name=[...root.querySelectorAll('label')].find(label=>label.textContent==='New layer name').querySelector('input');name.value='Unsaved draft';
 await click('Read Vivo device status');assert.deepEqual(calls[1],{path:'/api/workspace/prepare-module',input:{revision:'current',operation:'status-vivo',moduleId:3}});
 assert.match(root.textContent,/Partial device status/);assert.match(root.textContent,/1 \/ 101/);assert.match(root.textContent,/Unavailable/);assert.match(root.textContent,/No resource verification/);assert.equal(name.value,'Unsaved draft');assert.equal(calls.length,2);
});

test('Vivo binding removal is opt-in and its preview lists affected bindings before local save',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[];
 const layer={id:1,name:'Home',default:true,widgets:[{id:101,name:'Bound',iconScalePercent:50}]};
 const root=modulePreparationPanel({revision:'r',request:async(path,input)=>{
  calls.push({path,input});if(!input)return {modules:[{id:3,name:'Vivo',kind:'vivo-cube',gateway:'can',address:3,canPrepareVivo:true,vivo:{supported:true,layers:[layer]}}]};
  if(!input.layerChanges[0].removeBindings)throw Error('Layer buttons have bindings');
  return {operation:'vivo',review:{layers:1,widgets:0,files:1,bytes:100},archiveBase64:'AA==',layers:[{...layer,widgets:[]}],bindingCleanup:{buttons:2,profileCount:2}};
 }});
 const click=async label=>{[...root.querySelectorAll('button')].find(button=>button.textContent===label).click();await new Promise(resolve=>setImmediate(resolve));};
 await click('Review module inventory');assert.equal(root.querySelector('input[type=checkbox]').checked,false);
 await click('Remove Bound button');assert.equal(calls.at(-1).input.layerChanges[0].removeBindings,false);assert.match(root.textContent,/have bindings/);
 root.querySelector('input[type=checkbox]').checked=true;await click('Remove Bound button');
 assert.deepEqual(calls.at(-1).input.layerChanges,[{operation:'remove-button',layerId:1,buttonId:101,removeBindings:true}]);assert.equal(calls.at(-1).input.saveLocal,undefined);
 assert.match(root.textContent,/2 button bindings removed/);assert.match(root.textContent,/Project and device are unchanged/);
});

test('wired discovery is explicit, renders text safely and exposes stop recovery',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[];
 const root=modulePreparationPanel({revision:'current',request:async(path,input)=>{calls.push({path,input});return {status:'module-discovery',stopped:false,warning:'Stop was not confirmed.',modules:[{kind:'<img onerror=bad>',identity:'fingerprint',address:3,configured:false,identityMatches:true}]};}});
 assert.equal(calls.length,0);const click=async label=>{[...root.querySelectorAll('button')].find(node=>node.textContent===label).click();await new Promise(resolve=>setImmediate(resolve));};
 await click('Scan connected wired modules');assert.deepEqual(calls[0].input,{revision:'current',operation:'discover-wired'});assert.equal(root.querySelector('img'),null);assert.match(root.textContent,/Not configured/);assert.match(root.textContent,/Stop was not confirmed/);
 await click('Stop module discovery');assert.deepEqual(calls[1].input,{revision:'current',operation:'stop-discovery'});
});

test('complete discovery adds only selected unconfigured supported identities through an explicit local save',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[],saved=[];
 const root=modulePreparationPanel({revision:'r1',onSaved:async result=>saved.push(result),request:async(path,input)=>{
  calls.push({path,input});if(input.operation==='discover-wired')return {status:'module-discovery',complete:true,warning:'Scan complete',modules:[{identity:'knob-hash',kind:'knob-key',address:114,configured:false,identityMatches:true},{identity:'vivo-hash',kind:'vivo-cube',address:22,configured:false,identityMatches:true},{identity:'dot-hash',kind:'dot-key',address:51,configured:true,identityMatches:true}]};
  return {status:'local-saved',revision:'r2',gatewayLocal:{reason:'Gateway deployment is separate.'}};
 }});
 const click=async label=>{[...root.querySelectorAll('button')].find(node=>node.textContent===label).click();await new Promise(resolve=>setImmediate(resolve));};
 assert.equal(calls.length,0);await click('Scan connected wired modules');const choices=root.querySelectorAll('input[type=checkbox]');assert.equal(choices.length,2);choices[1].checked=false;await click('Add selected modules locally');
 assert.deepEqual(calls[1].input,{revision:'r1',operation:'add-discovered-wired',identities:['knob-hash'],confirmLocal:true});assert.equal(saved.length,1);assert.match(root.textContent,/CoreBAR is unchanged/);assert.equal(root.querySelectorAll('input[type=checkbox]').length,0);
 await click('Scan connected wired modules');assert.equal(calls.at(-1).input.revision,'r2');
});

test('incomplete discovery cannot offer local module additions',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});
 const root=modulePreparationPanel({revision:'r',request:async()=>({status:'module-discovery',complete:false,warning:'Interrupted',modules:[{identity:'hash',kind:'knob-key',address:114,configured:false,identityMatches:true}]})});
 [...root.querySelectorAll('button')].find(node=>node.textContent==='Scan connected wired modules').click();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(root.querySelectorAll('input[type=checkbox]').length,0);assert.equal([...root.querySelectorAll('button')].some(node=>node.textContent==='Add selected modules locally'),false);
});

test('Vivo apply and display verification each require explicit confirmation and show recovery controls',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[],saved=[];
 const journal={phase:'verification-required',direction:'apply',moduleId:3,reason:'Check the Vivo display before confirming.'};
 const root=modulePreparationPanel({revision:'r1',onSaved:async result=>saved.push(result),request:async(path,input)=>{
  calls.push({path,input});if(!input)return {modules:[{id:3,name:'Vivo',kind:'vivo-cube',gateway:'can',address:3,canPrepareVivo:true,vivo:{supported:true,layers:[]}}],vivoLocal:{pending:true,modules:[{id:3}],reason:'Saved locally'},gatewayLocal:{pending:false,modules:[]}};
  if(input.operation==='apply-vivo')return {status:'vivo-deployment',revision:'r1',vivoDeployment:journal};
  if(input.operation==='verify-vivo')return {status:'vivo-verified',revision:'r2',vivoDeployment:null};
  throw Error('Unexpected request');
 }});
 const find=text=>[...root.querySelectorAll('button')].find(button=>button.textContent===text),click=async text=>{find(text).click();await new Promise(resolve=>setImmediate(resolve));};
 await click('Review module inventory');assert.equal(find('Apply saved Vivo display').disabled,true);
 const applyConsent=[...root.querySelectorAll('label')].find(label=>label.textContent.includes('Apply this saved Vivo display')).querySelector('input');applyConsent.checked=true;applyConsent.dispatchEvent(new window.Event('change'));await click('Apply saved Vivo display');
 assert.deepEqual(calls.at(-1).input,{revision:'r1',operation:'apply-vivo',moduleId:3,confirm:true});assert.equal(find('Confirm Vivo display').disabled,true);assert.equal(find('Restore previous Vivo display').disabled,false);assert.equal(find('Save Vivo edits locally'),undefined);
 const verifyConsent=[...root.querySelectorAll('label')].find(label=>label.textContent.includes('I checked that the new Vivo display')).querySelector('input');verifyConsent.checked=true;verifyConsent.dispatchEvent(new window.Event('change'));await click('Confirm Vivo display');
 assert.deepEqual(calls.at(-1).input,{revision:'r1',operation:'verify-vivo',confirm:true,displayVerified:true});assert.equal(saved.length,2);assert.match(root.textContent,/Vivo display confirmed/);
});

test('reopened uncertain Vivo deployment offers restore but cannot verify or edit resources',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[];
 const root=modulePreparationPanel({revision:'r',initialDeployment:{phase:'recovery-required',direction:'apply',moduleId:3,reason:'Restore previous display.'},request:async(path,input)=>{calls.push(input);return input?{status:'vivo-deployment',revision:'r',vivoDeployment:{phase:'verification-required',direction:'restore',moduleId:3,reason:'Check restored display.'}}:{vivoDeployment:{phase:'recovery-required',direction:'apply',moduleId:3,reason:'Restore previous display.'},modules:[]};}});
 const find=text=>[...root.querySelectorAll('button')].find(button=>button.textContent===text),click=async text=>{find(text).click();await new Promise(resolve=>setImmediate(resolve));};
 assert.equal(root.open,true);assert.equal(calls.length,0);assert.ok(find('Restore previous Vivo display'));
 await click('Review module inventory');assert.equal(find('Confirm Vivo display'),undefined);assert.equal(find('Save Vivo edits locally'),undefined);
 await click('Restore previous Vivo display');assert.deepEqual(calls.at(-1),{revision:'r',operation:'restore-vivo',confirm:true});assert.equal(find('Confirm Vivo display').disabled,true);assert.match(root.textContent,/I checked that the previous Vivo display is restored/);
});

test('uncertain attempted upload exposes read-only recheck before display confirmation',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[];
 const root=modulePreparationPanel({revision:'r',initialDeployment:{phase:'recovery-required',direction:'apply',moduleId:3,canRecheck:true,reason:'Upload uncertain'},request:async(_path,input)=>{calls.push(input);return {revision:'r',vivoDeployment:{phase:'verification-required',direction:'apply',moduleId:3,reason:'Check display'}};}});
 const find=text=>[...root.querySelectorAll('button')].find(node=>node.textContent===text);
 assert.equal(find('Confirm Vivo display'),undefined);find('Recheck uploaded Vivo archive').click();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[{revision:'r',operation:'recheck-vivo',confirm:true}]);assert.equal(find('Confirm Vivo display').disabled,true);assert.equal(find('Recheck uploaded Vivo archive'),undefined);
});
