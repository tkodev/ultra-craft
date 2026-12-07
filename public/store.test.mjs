import test from 'node:test';import assert from 'node:assert/strict';import {Window} from 'happy-dom';
import {mountStore} from './store.mjs';
test('Mac volume is a separate unchecked option shown only for an applied Knob binding',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];let available=false;
 const fetchImpl=async(path,options)=>{if(options.body)calls.push(JSON.parse(options.body));return Response.json(path.includes('/catalog')?{items:[],total:0}:path==='/api/workspace'?{configured:false}:{downloads:[],plugins:[],runtime:{enabled:false},macVolumeAvailable:available});};
 await mountStore(root,{fetchImpl}).ready;const library=()=>[...root.querySelectorAll('button')].find(b=>b.textContent==='Your library').click();library();assert.equal(root.textContent.includes('Also allow applied Knob'),false);
 available=true;await mountStore(root,{fetchImpl}).ready;library();const choice=text=>[...root.querySelectorAll('label')].find(l=>l.textContent.includes(text)).querySelector('input'),volume=choice('Also allow applied Knob');assert.equal(volume.checked,false);volume.checked=true;volume.dispatchEvent(new window.Event('change'));const confirm=choice('Allow applied action tiles');confirm.checked=true;confirm.dispatchEvent(new window.Event('change'));[...root.querySelectorAll('button')].find(b=>b.textContent==='Enable plugin actions').click();await new Promise(r=>setImmediate(r));assert.deepEqual(calls,[{enabled:true,confirm:true,textEntry:false,localFiles:false,commands:false,volume:true}]);
});
test('store requires explicit installation confirmation and renders catalog text safely',async()=>{
 const window=new Window();globalThis.document=window.document;const root=document.createElement('div');document.body.append(root);const calls=[];
 const app={kind:'app',id:'com.ultrabar.calculator',sha256:'a'.repeat(64),name:'Calculator',versionName:'1.0.2'};
 let active=false;
 const fetchImpl=async(path,options)=>{assert.equal(active,false,'workspace-backed reads must not overlap');active=true;await Promise.resolve();active=false;calls.push({path,body:options.body&&JSON.parse(options.body)});return {ok:true,json:async()=>path.includes('/catalog')?{items:[{...app,name:'<img onerror=alert(1)>'}],total:1}:path==='/api/workspace'?{configured:true,revision:'r1',project:{profiles:[{id:2,name:'Home'}]}}:{job:null,active:false,downloads:[app],plugins:[],runtime:{enabled:false}}};};
 const ui=mountStore(root,{fetchImpl});await ui.ready;
 assert.ok(root.textContent.includes('<img onerror=alert(1)>'));assert.equal(root.querySelector('img'),null);
 [...root.querySelectorAll('button')].find(b=>b.textContent==='Your library').click();
 const install=[...root.querySelectorAll('button')].find(b=>b.textContent==='Install on CoreBAR');assert.equal(install.disabled,true);
 const checkbox=[...root.querySelectorAll('label')].find(l=>l.textContent.includes('install or update this app')).querySelector('input');checkbox.checked=true;checkbox.dispatchEvent(new window.Event('change'));assert.equal(install.disabled,false);install.click();await window.happyDOM.waitUntilComplete();assert.equal(calls.find(c=>c.path==='/api/store/install').body.confirm,true);
 [...root.querySelectorAll('button')].find(b=>b.textContent==='Explore').click();
 [...root.querySelectorAll('button')].find(b=>b.textContent==='Refresh catalog').click();await window.happyDOM.waitUntilComplete();assert.equal(root.querySelector('img'),null);assert.ok(root.textContent.includes('<img onerror=alert(1)>'));
 await window.happyDOM.close();delete globalThis.document;
});

test('marketplace auto-loads, resets pagination on search and category changes, and never installs while browsing',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(async()=>{await window.happyDOM.close();delete globalThis.document;});const root=document.createElement('div');document.body.append(root);const calls=[];
 const fetchImpl=async(path,options)=>{calls.push({path,method:options.method});return Response.json(path.startsWith('/api/store/catalog')?{items:[],total:40}:path==='/api/workspace'?{configured:false}:{job:null,active:false,downloads:[],plugins:[],runtime:{enabled:false}});};
 await mountStore(root,{fetchImpl}).ready;const click=label=>[...root.querySelectorAll('button')].find(b=>b.textContent===label).click();const settle=()=>new Promise(r=>setImmediate(r));
 assert.equal(root.querySelector('h1').textContent,'Marketplace');assert.equal(root.querySelector('nav a[aria-current]').getAttribute('href'),'/marketplace');
 click('Next page');await settle();assert.equal(new URL(calls.filter(x=>x.path.includes('/catalog')).at(-1).path,'http://test').searchParams.get('page'),'2');
 let search=root.querySelector('input[type=search]');search.value='Zoom & OBS';search.dispatchEvent(new window.Event('input'));search.form.dispatchEvent(new window.Event('submit',{cancelable:true}));await settle();
 let query=new URL(calls.filter(x=>x.path.includes('/catalog')).at(-1).path,'http://test').searchParams;assert.equal(query.get('keyword'),'Zoom & OBS');assert.equal(query.get('page'),'1');
 click('Desktop plugins');await settle();query=new URL(calls.filter(x=>x.path.includes('/catalog')).at(-1).path,'http://test').searchParams;assert.equal(query.get('kind'),'plugin');assert.equal(query.get('page'),'1');
 assert.equal(calls.some(x=>x.method!=='GET'),false);assert.equal(calls.some(x=>x.path==='/api/workspace/apps'),false);
});

test('library uses inspected per-pack and per-button support without identifier allowlists',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');document.body.append(root);const calls=[];
 const good={kind:'plugin',id:'new-vendor-pack',name:'New vendor',sha256:'a'.repeat(64),versionCode:1,support:{supported:true,reason:'1 of 2 buttons are supported. Other buttons stay disabled.'}},bad={kind:'plugin',id:'unsupported',name:'Unsupported',sha256:'b'.repeat(64),support:{supported:false,reason:'This host action is not supported'}};
 const state={active:false,downloads:[good,bad],runtime:{enabled:false},plugins:[{identifier:'partial',name:'Partial',supported:true,buttons:[{id:'safe',name:'Safe',supported:true,requiresUsb:true},{id:'ambiguous',name:'Ambiguous',supported:false,reason:'This button ID is duplicated in the vendor pack'}]}]};
 const fetchImpl=async(path,options)=>{calls.push({path,data:options.body&&JSON.parse(options.body)});return Response.json(path.includes('/catalog')?{items:[],total:0}:path==='/api/workspace'?{configured:true,revision:'r1',project:{profiles:[{id:2,name:'Home'}]}}:state);};await mountStore(root,{fetchImpl}).ready;
 const click=text=>[...root.querySelectorAll('button')].find(b=>b.textContent===text).click();click('Your library');const register=[...root.querySelectorAll('button')].filter(b=>b.textContent==='Register plugin');assert.equal(register.length,1);assert.ok(root.textContent.includes(good.support.reason));assert.ok(root.textContent.includes(bad.support.reason));assert.ok(root.textContent.includes('duplicated'));
 const unsupported=[...root.querySelectorAll('.library-item')].find(row=>row.textContent.includes('Ambiguous'));assert.equal(unsupported.querySelector('button').disabled,true);
 register[0].click();await new Promise(r=>setImmediate(r));assert.deepEqual(calls.find(c=>c.path==='/api/store/register').data,{id:'new-vendor-pack',sha256:good.sha256,revision:'r1'});
});

test('host text entry is a separate unchecked opt-in and submits its explicit selection',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];
 const state={active:false,downloads:[],plugins:[],runtime:{enabled:false,textEntryEnabled:false}};const fetchImpl=async(path,options)=>{calls.push({path,data:options.body&&JSON.parse(options.body)});return Response.json(path.includes('/catalog')?{items:[],total:0}:path==='/api/workspace'?{configured:true,revision:'r',project:{profiles:[]}}:state);};await mountStore(root,{fetchImpl}).ready;
 [...root.querySelectorAll('button')].find(b=>b.textContent==='Your library').click();const textChoice=[...root.querySelectorAll('label')].find(l=>l.textContent.includes('Also allow applied text')).querySelector('input');assert.equal(textChoice.checked,false);
 const enable=[...root.querySelectorAll('button')].find(b=>b.textContent==='Enable plugin actions');assert.equal(enable.disabled,true);textChoice.checked=true;textChoice.dispatchEvent(new window.Event('change'));assert.equal(enable.disabled,true);
 const allow=[...root.querySelectorAll('label')].find(l=>l.textContent.includes('Allow applied action tiles')).querySelector('input');allow.checked=true;allow.dispatchEvent(new window.Event('change'));enable.click();await new Promise(r=>setImmediate(r));assert.deepEqual(calls.find(c=>c.path==='/api/store/enable').data,{enabled:true,confirm:true,textEntry:true,localFiles:false,commands:false,volume:false});
});

test('Mac metrics requires separate consent, exposes runtime feedback and stops without enabling plugin actions',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];
 let state={active:false,downloads:[],plugins:[],runtime:{enabled:false},metrics:{enabled:false,working:false,lastResult:'Build the metrics helper before enabling readings.'}};
 const fetchImpl=async(path,options)=>{const data=options.body&&JSON.parse(options.body);calls.push({path,data});if(path==='/api/store/enable-metrics')state={...state,metrics:{enabled:data.enabled,working:data.enabled,lastResult:data.enabled?'Readings sent.':'Mac metrics stopped.'}};return Response.json(path.includes('/catalog')?{items:[],total:0}:path==='/api/workspace'?{configured:true,revision:'r',project:{profiles:[]}}:state);};await mountStore(root,{fetchImpl}).ready;
 const find=text=>[...root.querySelectorAll('button')].find(b=>b.textContent===text),flush=()=>new Promise(r=>setImmediate(r));find('Your library').click();assert.ok(root.textContent.includes('Build the metrics helper'));assert.ok(root.textContent.includes('No process names'));assert.equal(calls.some(c=>c.path==='/api/store/enable-metrics'),false);assert.equal(find('Enable metrics').disabled,true);assert.equal(find('Stop metrics').disabled,true);
 const checkbox=[...root.querySelectorAll('label')].find(l=>l.textContent.includes('Allow Ultra Craft to send')).querySelector('input');checkbox.checked=true;checkbox.dispatchEvent(new window.Event('change'));find('Enable metrics').click();await flush();assert.deepEqual(calls.find(c=>c.path==='/api/store/enable-metrics').data,{enabled:true,confirm:true,source:'mac'});assert.ok(root.textContent.includes('Sending system readings'));assert.equal(find('Stop metrics').disabled,false);assert.equal(find('Enable metrics').disabled,true);
 find('Stop metrics').click();await flush();assert.deepEqual(calls.filter(c=>c.path==='/api/store/enable-metrics').at(-1).data,{enabled:false});assert.equal(find('Stop metrics').disabled,true);assert.equal(find('Enable metrics').disabled,true);assert.equal(calls.some(c=>c.path==='/api/store/enable'),false);
});

test('package details render vendor text safely and load previews only when expanded',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div');
 const entry={kind:'app',id:'example',name:'Example',versionName:'1',sha256:'a'.repeat(64),description:'A package',author:'<script>author</script>',official:true,changeLog:'<img src=x onerror=bad()>',icon:'/api/marketplace/media?index=0',previews:['/api/marketplace/media?index=1']};
 await mountStore(root,{fetchImpl:async path=>Response.json(path.includes('/catalog')?{items:[entry],total:1}:path==='/api/workspace'?{configured:false}:{downloads:[],plugins:[]})}).ready;
 assert.equal(root.querySelectorAll('img').length,1);assert.equal(root.querySelector('script'),null);assert.match(root.textContent,/<script>author/);assert.match(root.textContent,/Official vendor package/);
 const details=root.querySelector('.package-details');assert.ok(details.textContent.includes(entry.changeLog));details.open=true;details.dispatchEvent(new window.Event('toggle'));assert.equal(root.querySelectorAll('img').length,2);assert.equal(details.querySelector('img').alt,'Example preview 1');
 details.dispatchEvent(new window.Event('toggle'));assert.equal(root.querySelectorAll('img').length,2);
 root.querySelector('.package-icon').dispatchEvent(new window.Event('error'));assert.equal(root.querySelector('.package-mark').textContent,'E');
 details.querySelector('img').dispatchEvent(new window.Event('error'));assert.match(details.textContent,/Preview unavailable/);
});

test('file and command permissions start unchecked and are submitted independently',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];let enabled=false;
 await mountStore(root,{fetchImpl:async(path,options)=>{const body=options.body&&JSON.parse(options.body);calls.push({path,body});if(path==='/api/store/enable')enabled=true;return Response.json(path.includes('/catalog')?{items:[],total:0}:path==='/api/workspace'?{configured:false}:{downloads:[],plugins:[],runtime:{enabled,commandsEnabled:enabled,localFilesEnabled:false}});}}).ready;
 [...root.querySelectorAll('button')].find(b=>b.textContent==='Your library').click();
 const choice=text=>[...root.querySelectorAll('label')].find(l=>l.textContent.includes(text)).querySelector('input');
 const files=choice('Also allow applied tiles to open'),cmd=choice('Also allow applied tiles to run');assert.equal(files.checked,false);assert.equal(cmd.checked,false);cmd.checked=true;cmd.dispatchEvent(new window.Event('change'));
 const confirm=choice('Allow applied action tiles');confirm.checked=true;confirm.dispatchEvent(new window.Event('change'));[...root.querySelectorAll('button')].find(b=>b.textContent==='Enable plugin actions').click();await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls.find(c=>c.path==='/api/store/enable').body,{enabled:true,confirm:true,textEntry:false,localFiles:false,commands:true,volume:false});assert.equal(choice('Also allow applied tiles to run').disabled,true);assert.match(root.textContent,/Commands enabled/);
});

test('Beszel metrics requires a system and explicit consent before enabling',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];
 const fetchImpl=async(path,options)=>{const data=options.body&&JSON.parse(options.body);calls.push({path,data});return Response.json(path.endsWith('/systems')?{systems:[{id:'system1',name:'Arcturus'}]}:path.includes('/catalog')?{items:[],total:0}:path==='/api/workspace'?{configured:true,project:{profiles:[]}}:{active:false,downloads:[],plugins:[],runtime:{enabled:false},metrics:{enabled:false,temperatureAvailable:true}});};await mountStore(root,{fetchImpl}).ready;
 const click=async text=>{[...root.querySelectorAll('button')].find(b=>b.textContent===text).click();await new Promise(r=>setImmediate(r));};await click('Your library');const source=[...root.querySelectorAll('label')].find(l=>l.textContent.includes('Metrics source')).querySelector('select');source.value='beszel';source.dispatchEvent(new window.Event('change'));await click('Load Beszel systems');
 const consent=[...root.querySelectorAll('label')].find(l=>l.textContent.includes('Allow Ultra Craft to send')).querySelector('input');assert.equal(consent.checked,false);consent.checked=true;consent.dispatchEvent(new window.Event('change'));const temp=[...root.querySelectorAll('label')].find(l=>l.textContent.includes('Also publish the configured CPU temperature')).querySelector('input');assert.equal(temp.checked,false);temp.checked=true;temp.dispatchEvent(new window.Event('change'));await click('Enable metrics');assert.deepEqual(calls.find(c=>c.path==='/api/store/enable-metrics').data,{enabled:true,confirm:true,source:'beszel',systemId:'system1',temperature:true});
});

test('reopening active Beszel metrics reflects the saved source, system and temperature without fetching or enabling',async t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const root=document.createElement('div'),calls=[];
 let metrics={enabled:true,working:false,source:'beszel',systemId:'saved-system',temperatureAvailable:true,temperature:{enabled:true,lastResult:'<img onerror=alert(1)>',lastState:'42.5'}};
 const fetchImpl=async(path,options)=>{const data=options.body&&JSON.parse(options.body);calls.push({path,data});if(path==='/api/store/enable-metrics'){assert.equal(data.enabled,false);metrics={...metrics,enabled:false,temperature:{...metrics.temperature,enabled:false,lastResult:'Temperature marked unavailable.',lastState:'unavailable'}};}return Response.json(path.includes('/catalog')?{items:[],total:0}:path==='/api/workspace'?{configured:true,project:{profiles:[]}}:{downloads:[],plugins:[],runtime:{enabled:false},metrics});};
 const app=mountStore(root,{fetchImpl});await app.ready;
 const find=text=>[...root.querySelectorAll('button')].find(button=>button.textContent===text),label=text=>[...root.querySelectorAll('label')].find(label=>label.textContent.includes(text));
 find('Your library').click();
 assert.equal(label('Metrics source').querySelector('select').value,'beszel');assert.equal(label('Metrics source').querySelector('select').disabled,true);
 const system=[...root.querySelectorAll('label')].find(label=>label.firstChild?.textContent==='Beszel system').querySelector('select');assert.equal(system.value,'saved-system');assert.match(system.textContent,/Saved system \(saved-system\)/);assert.equal(system.disabled,true);
 assert.equal(label('Also publish the configured CPU temperature').querySelector('input').checked,true);
 assert.equal(label('Also publish the configured CPU temperature').querySelector('input').disabled,true);
 assert.match(root.textContent,/Last temperature: 42.5 °C/);assert.ok(root.textContent.includes('<img onerror=alert(1)>'));assert.equal(root.querySelector('img'),null);
 assert.equal(calls.some(call=>call.path.endsWith('/systems')||call.path==='/api/store/enable-metrics'),false);
 find('Stop metrics').click();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(label('Metrics source').querySelector('select').disabled,false);assert.equal(label('Also publish the configured CPU temperature').querySelector('input').checked,false);
 assert.equal(label('Allow Ultra Craft to send').querySelector('input').checked,false);assert.equal(find('Enable metrics').disabled,true);
 assert.match(root.textContent,/Temperature: unavailable/);assert.match(root.textContent,/Temperature publishing stopped/);
 await app.refresh();assert.equal(label('Also publish the configured CPU temperature').querySelector('input').checked,false);assert.equal(find('Enable metrics').disabled,true);
 assert.deepEqual(calls.filter(call=>call.path==='/api/store/enable-metrics').map(call=>call.data),[{enabled:false}]);
});
