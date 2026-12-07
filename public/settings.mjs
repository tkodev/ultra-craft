import {weatherSettingsPanel} from './weather-settings.mjs';
import {modulePreparationPanel} from './module-preparation.mjs';
import {actionSequenceForm} from './action-sequence.mjs';
import {pageContents,focusResult} from './navigation.mjs';
import {element as el} from './widgets.mjs';import {settingsCopy as c} from './constants/settings.mjs';
export function mountSettings(root,{fetchImpl=fetch}={}){
 let view,busy=false,error='',notice='',profileId;const gestures=new Map(),tapEvents=new Map(),knobEvents=new Map(),sequences=new Map();
 async function request(path,body){const r=await fetchImpl(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const v=await r.json();if(!r.ok)throw Error(v.error||c.failed);return v;}
 async function run(task,moveFocus=true,refresh=true){if(busy)return;busy=true;error='';notice='';render();try{const result=await task();if(result?.state)notice=result.state;if(result?.lastResult)notice=result.lastResult;if(refresh)view=await request('/api/settings');else if(result)view={...view,maintenance:result};}catch(e){error=e.message;try{view=await request('/api/settings');}catch{view=undefined;}}finally{busy=false;render();if(moveFocus)focusResult(root);}}
 function button(text,action,disabled=false){const b=el('button','',text);b.type='button';b.disabled=busy||disabled;b.addEventListener('click',action);return b;}
 function confirm(action,text,disabled=false,refresh=true,labelText=c.confirm){const label=el('label','check-field'),box=el('input');box.type='checkbox';box.disabled=busy||disabled;label.append(box,el('span','',labelText));const b=button(text,()=>run(action,true,refresh),true);box.addEventListener('change',()=>b.disabled=busy||disabled||!box.checked);return [label,b];}
 function select(label,options,value){const wrapper=el('label','field',label),node=el('select');node.disabled=busy;for(const [id,text]of options){const option=el('option','',text);option.value=id;node.append(option);}node.value=String(value);wrapper.append(node);return {wrapper,node};}
 function sequenceEditor(section,moduleId,selected){
  const binding=view.project.moduleActions?.find(b=>b.moduleId===moduleId&&b.profileId===profileId&&b.event===selected.event&&b.button===selected.button);if(!binding)return;
  const details=el('details','widget-edit');details.append(el('summary','',c.sequence),el('p','hint',c.sequenceNote));section.append(details);
  const locked=view.project.sourceChanged||view.project.phase!=='ready',key=JSON.stringify({moduleId,profileId,...selected}),stored=sequences.get(key);
  details.append(button(c.sequenceApps,()=>run(()=>request('/api/workspace/refresh-scene-actions',{revision:view.project.revision})),locked));
  if(!binding.supported){details.append(el('p','hint',binding.reason));return;}
  if(!stored||stored.revision!==view.project.revision)sequences.set(key,{revision:view.project.revision,actions:binding.actions.length?structuredClone(binding.actions):[{type:'DELAY',seconds:1,sourceIndex:null}],promptText:binding.promptText,promptEnabled:binding.promptEnabled});
  const draft=sequences.get(key),promptLabel=el('label','field',c.sequencePrompt),prompt=el('input');prompt.value=draft.promptText;prompt.maxLength=100;prompt.disabled=busy||locked;prompt.addEventListener('input',()=>draft.promptText=prompt.value);promptLabel.append(prompt);
  const toggleLabel=el('label','check-field'),toggle=el('input');toggle.type='checkbox';toggle.checked=draft.promptEnabled;toggle.disabled=busy||locked;toggle.addEventListener('change',()=>draft.promptEnabled=toggle.checked);toggleLabel.append(toggle,el('span','',c.sequenceShowPrompt));details.append(promptLabel,toggleLabel);
  const save=(operation,values={})=>run(async()=>{await request('/api/workspace/module-actions',{moduleId,profileId,...selected,operation,...values,revision:view.project.revision});sequences.delete(key);notice=c.sequenceSaved;});
  details.append(actionSequenceForm({draft,catalog:view.project.sceneCards?.actions??[],profiles:view.project.project.profiles,locked:busy||locked,onRefreshCapabilities:capabilities=>run(()=>request('/api/workspace/refresh-scene-actions',{revision:view.project.revision,capabilities})),onSave:actions=>save('save',{actions,promptText:draft.promptText,promptEnabled:draft.promptEnabled}),saveLabel:c.sequenceSave}));
  if(!binding.empty){details.append(el('p','hint',binding.enabled?c.sequenceEnabled:c.bindingDisabled));details.append(button(binding.enabled?c.disableBinding:c.enableBinding,()=>save(binding.enabled?'disable':'enable'),locked||!binding.enabled&&!binding.eligible),button(c.clearBinding,()=>save('clear'),locked));}
 }
 function render(){const main=el('main','workspace settings-page');main.append(el('h1','',c.title),el('p','hint',c.warning),button(c.refresh,()=>run(async()=>{})));const feedback=el('p','error',error);feedback.setAttribute('role','alert');const status=el('p','',busy?c.working:view?.configured===false?c.setupStatus:notice||c.ready);status.setAttribute('role','status');main.append(feedback,status);if(view?.configured===false){main.append(el('p','hint',c.setup));pageContents(root,main,'/settings');return;}if(!view){pageContents(root,main,'/settings');return;}
 const profiles=view.inventory.profiles;profileId=profiles.some(p=>p.id===profileId)?profileId:profiles[0]?.id;
 const inventory=el('section','panel');inventory.append(el('h2','',c.inventory));
 for(const m of view.inventory.modules){const section=el('section','native-section');section.append(el('h3','',m.name),el('p','',m.online===true?c.online:m.online===false?c.offline:c.unknown));
 let moduleName=m.name;const rename=el('form','profile-toolbar'),label=el('label','field',c.moduleName),name=el('input');name.value=moduleName;name.maxLength=100;name.required=true;name.disabled=busy;name.addEventListener('input',()=>moduleName=name.value);label.append(name);const save=button(c.renameModule,()=>{});save.type='submit';rename.append(label,save);rename.addEventListener('submit',event=>{event.preventDefault();run(async()=>{await request('/api/workspace/rename-module',{revision:view.project.revision,moduleId:m.id,name:moduleName});notice=c.moduleRenamed;});});section.append(rename);
 if(m.kind==='dot-key'){
 section.append(el('h4','',c.dot));
 const current=select(c.profile,profiles.map(p=>[p.id,p.name]),profileId);
 current.node.addEventListener('change',()=>{profileId=Number(current.node.value);render();root.querySelector('select')?.focus();});section.append(current.wrapper);
 const selected=gestures.get(m.id)||{button:'button1',event:'click'};
 const buttonChoice=select(c.button,c.buttons,selected.button),eventChoice=select(c.gesture,c.gestures,selected.event);
 for(const [choice,key]of [[buttonChoice,'button'],[eventChoice,'event']]){choice.node.addEventListener('change',()=>{gestures.set(m.id,{...selected,[key]:choice.node.value});render();[...root.querySelectorAll('select')].find(n=>n.dataset.module===String(m.id)&&n.dataset.choice===key)?.focus();});choice.node.dataset.module=m.id;choice.node.dataset.choice=key;section.append(choice.wrapper);}
 const profile=m.profiles.find(p=>p.profileId===profileId);
 const binding=profile?.bindings?.find(b=>b.button===selected.button&&b.event===selected.event)||(selected.button==='button1'&&selected.event==='click'?profile:null);
 const saveBinding=(operation,targetProfileId)=>run(async()=>{await request('/api/workspace/dot-profile',{revision:view.project.revision,moduleId:m.id,profileId,...selected,...(operation==='set'?{}:{operation}),...(targetProfileId===undefined?{}:{targetProfileId})});notice=c.dotSaved;});
 if(binding?.canCreate||binding?.targetProfile&&binding.canEdit!==false){const target=select(c.target,profiles.map(p=>[`profile_${p.id}`,p.name]),binding.targetProfile||`profile_${profileId}`);section.append(target.wrapper,button(binding.canCreate?c.createBinding:c.saveDot,()=>saveBinding(binding.canCreate?'create':'set',Number(target.node.value.slice(8)))));}
 else section.append(el('p','hint',binding?.reason||c.dotUnavailable));
 sequenceEditor(section,m.id,selected);
 if(binding?.state==='disabled')section.append(el('p','hint',c.bindingDisabled));
 for(const [capability,operation,label]of [['canEnable','enable',c.enableBinding],['canDisable','disable',c.disableBinding],['canClear','clear',c.clearBinding]])if(binding?.[capability])section.append(button(label,()=>saveBinding(operation)));
 }
 else if(m.kind==='knob-key'){
 section.append(el('h4','',c.knob),el('p','hint',c.knobNote));
 const current=select(c.profile,profiles.map(p=>[p.id,p.name]),profileId);
 current.node.addEventListener('change',()=>{profileId=Number(current.node.value);render();root.querySelector('select')?.focus();});section.append(current.wrapper);
 const event=knobEvents.get(m.id)||'turnLeft',choice=select(c.knobControl,c.knobEvents,event);
 choice.node.dataset.module=m.id;choice.node.dataset.choice='knob';choice.node.addEventListener('change',()=>{knobEvents.set(m.id,choice.node.value);render();[...root.querySelectorAll('select')].find(n=>n.dataset.module===String(m.id)&&n.dataset.choice==='knob')?.focus();});section.append(choice.wrapper);
 const control=event.startsWith('turn')?'rotation':'button';
 const binding=m.profiles.find(p=>p.profileId===profileId)?.bindings?.find(b=>b.control===control&&b.event===event);
 const saveBinding=(operation,target)=>run(async()=>{await request('/api/workspace/knob-binding',{revision:view.project.revision,moduleId:m.id,profileId,control,event,operation,...(target===undefined?{}:control==='rotation'?{target}:{targetProfileId:Number(target.slice(8))})});notice=c.knobSaved;});
 if(control==='rotation')section.append(button(c.knobReadTargets,()=>run(()=>request('/api/workspace/refresh-knob-targets',{revision:view.project.revision}))),el('p','hint',view.project.knobTargets?.loaded?c.knobTargetsLoaded:c.knobTargetsNote));
 if(binding?.canCreate||binding?.canEdit){const target=select(control==='rotation'?c.knobTarget:c.target,control==='rotation'?[...c.knobTargets,...(view.project.knobTargets?.targets||[]).map(t=>[t.id,t.name])]:profiles.map(p=>[`profile_${p.id}`,p.name]),control==='rotation'?(binding.target||'local:volume'):(binding.targetProfile||`profile_${profileId}`));section.append(target.wrapper,button(binding.canCreate?c.knobCreate:c.saveDot,()=>saveBinding(binding.canCreate?'create':'set',target.node.value)));}
 else section.append(el('p','hint',binding?.reason||c.knobUnavailable));
 if(control==='button')sequenceEditor(section,m.id,{event});
 for(const [capability,operation,label]of [['canEnable','enable',c.enableBinding],['canDisable','disable',c.disableBinding],['canClear','clear',c.clearBinding]])if(binding?.[capability])section.append(button(label,()=>saveBinding(operation)));
 if(binding?.state==='disabled')section.append(el('p','hint',c.bindingDisabled));
 }
 else if(m.kind==='sense-cube'){
 section.append(el('h4','',c.senseBindings),el('p','hint',c.senseRhythm));
 const current=select(c.profile,profiles.map(p=>[p.id,p.name]),profileId);
 current.node.addEventListener('change',()=>{profileId=Number(current.node.value);render();root.querySelector('select')?.focus();});section.append(current.wrapper);
 const event=tapEvents.get(m.id)||'mode1',eventChoice=select(c.tapEvent,c.tapEvents,event);
 eventChoice.node.dataset.module=m.id;eventChoice.node.dataset.choice='tap';eventChoice.node.addEventListener('change',()=>{tapEvents.set(m.id,eventChoice.node.value);render();[...root.querySelectorAll('select')].find(n=>n.dataset.module===String(m.id)&&n.dataset.choice==='tap')?.focus();});section.append(eventChoice.wrapper);
 const binding=m.profiles.find(p=>p.profileId===profileId)?.bindings?.find(b=>b.event===event);
 const saveBinding=(operation,targetProfileId)=>run(async()=>{await request('/api/workspace/sense-profile',{revision:view.project.revision,moduleId:m.id,profileId,event,operation,...(targetProfileId===undefined?{}:{targetProfileId})});notice=c.senseSaved;});
 if(binding?.canCreate||binding?.targetProfile&&binding.canEdit!==false){const target=select(c.target,profiles.map(p=>[`profile_${p.id}`,p.name]),binding.targetProfile||`profile_${profileId}`);section.append(target.wrapper,button(binding.canCreate?c.createBinding:c.saveDot,()=>saveBinding(binding.canCreate?'create':'set',Number(target.node.value.slice(8)))));}
 else section.append(el('p','hint',binding?.reason||c.senseUnavailable));
 if(binding?.state==='disabled')section.append(el('p','hint',c.bindingDisabled));
 for(const [capability,operation,label]of [['canEnable','enable',c.enableBinding],['canDisable','disable',c.disableBinding],['canClear','clear',c.clearBinding]])if(binding?.[capability])section.append(button(label,()=>saveBinding(operation)));
 sequenceEditor(section,m.id,{event});
 section.append(el('h4','',c.sense),el('p','hint',c.senseNote));const setting=view.sensitivities.find(s=>s.moduleId===m.id);if(setting?.available){section.append(el('p','',`${c.current}: ${setting.value}`));const label=el('label','field',c.value),input=el('input');input.type='number';input.min=0;input.max=100;input.step=1;input.required=true;input.value=setting.value;input.disabled=busy;label.append(input);section.append(label,...confirm(()=>{if(!input.reportValidity())throw Error(c.invalidSensitivity);return request('/api/settings/sensitivity',{moduleId:m.id,value:Number(input.value),expectedRevision:setting.revision,confirm:true});},c.applySense,m.online!==true));}else section.append(el('p','error',setting?.reason||c.failed));}
 else if(m.kind==='vivo-cube')section.append(el('p','hint','Configure Vivo layers and button images in Module preparation below.'));
 else section.append(el('p','hint',c.unsupported));inventory.append(section);}main.append(inventory,modulePreparationPanel({request,revision:view.project.revision,initialDeployment:view.project.vivoDeployment,onSaved:saved=>run(async()=>{notice=saved.status==='vivo-deployment'?saved.vivoDeployment.reason:saved.status==='vivo-verified'?'Vivo display confirmed.':saved.status==='local-discarded'?'Saved Vivo edits discarded. CoreBAR is unchanged.':'Module settings saved locally. CoreBAR is unchanged.';})}));
 main.append(weatherSettingsPanel({weather:view.project.weather,locked:busy||view.project.sourceChanged||view.project.phase!=='ready',save:input=>run(()=>request('/api/workspace/configure-weather',{revision:view.project.revision,...input}))}));
 const saver=el('section','panel');saver.append(el('h2','',c.saver));const s=view.screensaver;if(!s.available)saver.append(el('p','hint',c.unavailable));else{if(s.mediaConfigured===false)saver.append(el('p','hint',c.noMedia));const enabled=el('label','check-field'),box=el('input');box.type='checkbox';box.checked=s.settings.featureEnabled;box.disabled=busy;enabled.append(box,el('span','',c.enabled));const delay=select(c.delay,s.delayOptions.map(o=>[o.value,`${o.label} (${o.firmwareIdleSeconds} ${c.estimated})`]),s.settings.lockTime);saver.append(enabled,delay.wrapper,el('p','hint',c.timing),el('p','hint',c.runtime));saver.append(...confirm(()=>request('/api/settings/screensaver',{revision:s.revision,featureEnabled:box.checked,lockTime:delay.node.value,confirm:true}),c.applySaver,s.phase!=='ready'));if(s.recoveryAvailable)saver.append(...confirm(()=>request('/api/settings/restore-screensaver',{revision:s.revision,confirm:true}),c.restoreSaver));}if(s.phase!=='ready')saver.append(el('p','error',c.recoveryRequired));if(s.lastResult)saver.append(el('p','',s.lastResult));main.append(saver);
 const backups=el('section','panel');backups.append(el('h2','',c.recovery));for(const b of view.backups){const row=el('div','library-item');row.append(el('p','',`${view.inventory.modules.find(m=>m.id===b.moduleId)?.name||b.moduleId}: ${c.before} ${b.before}; ${c.after} ${b.value}; ${b.state}`),...confirm(()=>request('/api/settings/restore-sensitivity',{backupId:b.backupId,confirm:true}),c.restore,['restored','rolled-back'].includes(b.state)));backups.append(row);}main.append(backups);if(view.maintenance){const maintenance=el('section','panel');maintenance.append(el('h2','',c.maintenance),el('p','hint',c.restartNote));if(view.maintenance.lastResult)maintenance.append(el('p','',view.maintenance.lastResult));const blocked=!view.maintenance.canRestart||view.project.phase!=='ready'||view.project.dirty||view.project.sourceChanged||view.project.automation?.phase!=='ready'||view.project.automation?.dirty;maintenance.append(...confirm(()=>request('/api/settings/restart',{revision:view.project.revision,confirm:true}),c.restart,blocked,false,c.confirmRestart));main.append(maintenance);}pageContents(root,main,'/settings');
 }
 const ready=run(async()=>{},false);return {ready,refresh:()=>run(async()=>{})};
}
