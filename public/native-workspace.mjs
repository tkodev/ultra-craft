import {appCapabilityFields} from './app-capability-form.mjs';
import { element as el } from './widgets.mjs';
import {pageContents,focusResult,icon} from './navigation.mjs';
import { workspaceCopy as copy } from './constants/workspace.mjs';
import {hostWidgetForm,hostActionFields} from './host-widget-form.mjs';

export function mountWorkspace(root, { fetchImpl = fetch } = {}) {
  let view, apps = [], selected, busy = false, error = '', draftName, newName = '';
  const widgetNames = new Map();
  const sceneEdits=new Map(),sceneOpen=new Set();
  const newScene=()=>({name:copy.sceneDefault,iconScale:50,actions:[{type:'DELAY',seconds:1}]});
  let sceneDraft=newScene(),selectedEntity='';
  let beszelSystems=[],beszelSystem='',beszelSensors=[],beszelSensor='',beszelName='',beszelSensorsLoaded=false;
  const main=el('main','workspace profiles-page');pageContents(root,main,'/');
  function button(text,action,disabled=false,className='') {
    const node=el('button',className,text);node.type='button';node.disabled=busy||disabled;node.addEventListener('click',action);return node;
  }
  function input(label,value,onInput) {
    const wrapper=el('label','field',label),control=el('input');control.value=value;control.required=true;control.maxLength=100;control.disabled=busy;
    control.addEventListener('input',()=>onInput(control.value));wrapper.append(control);return wrapper;
  }
  function fieldsForm(def,values,onSave,locked,submitLabel) {
    const form=el('form','widget-fields'),controls=new Map();
    if(def.type==='WEATHER')form.append(el('p','hint',copy.weatherNote));
    for(const field of def.fields){
      const label=el('label','field',field.label),control=el(field.type==='select'?'select':'input');
      if(field.type==='select')for(const option of field.options||[]){const node=el('option','',option.label);node.value=option.value;control.append(node);}
      control.value=values?.[field.key]??field.default??field.options?.[0]?.value??'';
      control.required=field.required;control.disabled=busy||locked;if(field.type!=='select')control.maxLength=100;
      controls.set(field.key,control);label.append(control);form.append(label);
    }
    if(def.type==='WORLD_TIME'&&def.presets?.length){
      const label=el('label','field',copy.clockPreset),select=el('select'),custom=el('option','',copy.clockCustom);custom.value='';select.append(custom);select.disabled=busy||locked;
      for(const [index,preset] of def.presets.entries()){const option=el('option','',`${preset.timeZone} (${preset.offset})`);option.value=String(index);select.append(option);}
      const selected=def.presets.findIndex(preset=>preset.offset===controls.get('offset')?.value&&preset.timeZone===controls.get('timeZone')?.value);select.value=selected<0?'':String(selected);
      select.addEventListener('change',()=>{const preset=select.value===''?null:def.presets[Number(select.value)];if(preset){controls.get('offset').value=preset.offset;controls.get('timeZone').value=preset.timeZone;}});
      for(const control of controls.values())control.addEventListener('input',()=>{select.value='';});label.append(select);form.prepend(label);
    }
    const submit=button(submitLabel,()=>{},locked||def.fields.some(f=>f.type==='select'&&!f.options?.length));submit.type='submit';form.append(submit);
    form.addEventListener('submit',event=>{event.preventDefault();onSave(Object.fromEntries([...controls].map(([key,control])=>[key,control.value])));});return form;
  }
  function check(label) {
    const wrapper=el('label','check-field'),control=el('input');control.type='checkbox';control.disabled=busy;wrapper.append(control,el('span','',label));return {wrapper,control};
  }
  function shortcutForm(keys,locked,onSave,{create=false}={}) {
    const form=el('form','widget-fields'),controls=[];
    let label=copy.shortcutDefault;
    if(create){const field=input(copy.widgetName,label,value=>label=value);field.querySelector('input').disabled=busy||locked;form.append(field);}
    for(let keyIndex=0;keyIndex<6;keyIndex++){
      const label=el('label','field',`${copy.shortcutKey} ${keyIndex+1}`),select=el('select');select.disabled=busy||locked;
      const none=el('option','',copy.noKey);none.value='';select.append(none);
      for(const key of view.pluginShortcuts?.catalog||[]){const option=el('option','',key.label);option.value=String(key.value);select.append(option);}
      select.value=String(keys[keyIndex]??'');label.append(select);form.append(label);controls.push(select);
    }
    const save=button(create?copy.addShortcut:copy.saveShortcut,()=>{},locked);save.type='submit';form.append(save);
    form.addEventListener('submit',event=>{event.preventDefault();onSave(controls.filter(c=>c.value!=='').map(c=>Number(c.value)),label);});return form;
  }
  function sceneDescription(action) {
    if(action.type==='APP_CAPABILITY')return `${action.packageName} · ${action.actionId}: ${JSON.stringify(action.params)}`;
    if(action.type==='PC_CONTROL')return `${copy.hostAction}: ${JSON.stringify(action.payload)}`;
    if(action.type==='DELAY')return `${copy.sceneDelay}: ${action.seconds}s`;
    if(action.type==='CHANGE_PROFILE')return `${copy.sceneProfile}: ${view.project.profiles.find(p=>p.id===action.profileId)?.name||action.profileId}`;
    if(action.type==='SOUND_SCAPE')return `${copy.sceneSound}: ${view.sceneCards.actions.find(a=>a.type==='SOUND_SCAPE')?.fields[0]?.options.find(o=>o.value===action.soundId)?.label||action.soundId}`;
    if(action.type==='ACTIVITY')return `${copy.sceneApp}: ${view.sceneCards.actions.find(a=>a.type==='ACTIVITY')?.fields[0]?.options.find(o=>o.value===action.package)?.label||action.package}`;
    if(action.type==='BRIGHT'||action.type==='VOLUME')return `${action.type==='BRIGHT'?copy.sceneBrightness:copy.sceneVolume}: ${action.percent}%`;
    return action.type;
  }
  function sceneForm(draft,key,locked,onSave) {
    const form=el('form','scene-card-form');
    form.append(input(copy.widgetName,draft.name,value=>draft.name=value));
    const sizeLabel=el('label','field',copy.iconScale),size=el('input');size.type='number';size.min=25;size.max=100;size.value=String(draft.iconScale);size.required=true;size.disabled=busy||locked;size.addEventListener('input',()=>draft.iconScale=Number(size.value));sizeLabel.append(size);form.append(sizeLabel);
    const redraw=()=>{sceneOpen.add(key);render();};
    for(const [index,action]of draft.actions.entries()){
      const row=el('fieldset','widget-fields');row.append(el('legend','',`${copy.sceneAction} ${index+1}`));
      const typeLabel=el('label','field',copy.sceneAction),select=el('select');select.disabled=busy||locked;
      for(const option of view.sceneCards.actions){const node=el('option','',option.label);node.value=option.type;select.append(node);}select.value=action.type;typeLabel.append(select);row.append(typeLabel);
      select.addEventListener('change',()=>{draft.actions[index]={...(Object.hasOwn(action,'sourceIndex')?{sourceIndex:action.sourceIndex}:{}),type:select.value,...(select.value==='APP_CAPABILITY'?{packageName:view.sceneCards.actions.find(a=>a.type==='APP_CAPABILITY').capabilities[0].packageName,actionId:view.sceneCards.actions.find(a=>a.type==='APP_CAPABILITY').capabilities[0].actionId,params:{}}:select.value==='PC_CONTROL'?{payload:{action:view.sceneCards.actions.find(a=>a.type==='PC_CONTROL').fields[0].options[0].action,params:{}}}:select.value==='DELAY'?{seconds:1}:select.value==='CHANGE_PROFILE'?{profileId:view.project.profiles[0].id}:['SOUND_SCAPE','ACTIVITY'].includes(select.value)?{[select.value==='ACTIVITY'?'package':'soundId']:view.sceneCards.actions.find(a=>a.type===select.value).fields[0].default}:{percent:50})};redraw();});
      if(action.type==='APP_CAPABILITY'){row.append(appCapabilityFields({action,catalog:view.sceneCards.actions.find(a=>a.type==='APP_CAPABILITY')?.capabilities??[],locked:busy||locked,onRefresh:()=>perform('refresh-scene-actions',{capabilities:draft.actions.filter(a=>a.type==='APP_CAPABILITY').map(({packageName,actionId,params,searches})=>({packageName,actionId,params,...(searches?{searches}:{})}))})}));}
      else if(action.type==='PC_CONTROL'){row.append(hostActionFields({catalog:view.sceneCards.actions.find(a=>a.type==='PC_CONTROL').fields[0].options,payload:action.payload,locked:busy||locked,onChange:payload=>action.payload=payload}));}
      else if(action.type==='CHANGE_PROFILE'){
        const label=el('label','field',copy.sceneTarget),target=el('select');target.disabled=busy||locked;
        for(const profile of view.project.profiles){const option=el('option','',profile.name);option.value=String(profile.id);target.append(option);}target.value=String(action.profileId);target.addEventListener('change',()=>action.profileId=Number(target.value));label.append(target);row.append(label);
      }else if(['SOUND_SCAPE','ACTIVITY'].includes(action.type)){
        const field=view.sceneCards.actions.find(a=>a.type===action.type)?.fields[0]??{label:copy.sceneApp,options:[]},label=el('label','field',field.label),sound=el('select');sound.disabled=busy||locked;
        for(const option of field.options){const node=el('option','',option.label);node.value=option.value;sound.append(node);}const key=action.type==='ACTIVITY'?'package':'soundId';sound.value=action[key];sound.addEventListener('change',()=>action[key]=sound.value);label.append(sound);row.append(label);if(action.type==='SOUND_SCAPE')row.append(el('p','hint',copy.sceneSoundNote));
      }else{
        const delay=action.type==='DELAY',label=el('label','field',delay?copy.sceneSeconds:copy.scenePercent),value=el('input');value.type='number';value.min=1;value.max=delay?300:100;value.step=1;value.required=true;value.disabled=busy||locked;value.value=String(delay?action.seconds:action.percent);value.addEventListener('input',()=>action[delay?'seconds':'percent']=Number(value.value));label.append(value);row.append(label);
      }
      const controls=el('div','button-row');
      for(const [delta,label]of [[-1,copy.sceneUp],[1,copy.sceneDown]])controls.append(button(label,()=>{[draft.actions[index],draft.actions[index+delta]]=[draft.actions[index+delta],draft.actions[index]];redraw();},locked||index+delta<0||index+delta>=draft.actions.length));
      controls.append(button(copy.sceneRemoveAction,()=>{draft.actions.splice(index,1);redraw();},locked||draft.actions.length===1));row.append(controls);form.append(row);
    }
    form.append(button(copy.sceneAddAction,()=>{draft.actions.push({type:'DELAY',seconds:1,...(key==='new'?{}:{sourceIndex:null})});redraw();},locked||draft.actions.length>=20));
    const invalidApp=draft.actions.some(action=>action.type==='ACTIVITY'&&!view.sceneCards.actions.find(a=>a.type==='ACTIVITY')?.fields[0]?.options.some(app=>app.value===action.package));
    const save=button(key==='new'?copy.addScene:copy.saveScene,()=>{},locked||invalidApp);save.type='submit';form.append(save);form.addEventListener('submit',event=>{event.preventDefault();onSave(draft);});
    if(locked)for(const control of form.querySelectorAll('input,select,button'))control.disabled=true;
    return form;
  }
  async function request(path,body) {
    const response=await fetchImpl(path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    const data=await response.json();if(!response.ok)throw new Error(data.error||copy.failed);return data;
  }
  async function perform(action,inputData={}) {
    if(busy)return;busy=true;error='';render();
    try {
      const oldIds=new Set(view.project.profiles.map(p=>p.id));
      const data=await request(`/api/workspace/${action}`,{...inputData,revision:view.revision});
      view=data;
      if(action==='create'){selected=view.project.profiles.find(p=>!oldIds.has(p.id))?.id;newName='';}
      draftName=undefined;widgetNames.clear();
      if(action!=='refresh-scene-actions')sceneEdits.clear();if(action==='add-scene-card')sceneDraft=newScene();
    }catch(reason){error=reason.message;}
    finally{busy=false;render();focusResult(main);}
  }
  async function loadBeszelSystems(){
    if(busy)return;busy=true;error='';render();
    try{
      beszelSystems=(await request('/api/connections/beszel/systems')).systems??[];
      if(!beszelSystems.some(system=>system.id===beszelSystem))beszelSystem=beszelSystems[0]?.id??'';
      beszelName=(beszelSystems.find(system=>system.id===beszelSystem)?.name??'').replace(/\.lan$/i,'');
      beszelSensors=[];beszelSensor='';beszelSensorsLoaded=false;
    }catch(reason){error=reason.message;beszelSystems=[];beszelSystem='';beszelSensors=[];beszelSensor='';beszelSensorsLoaded=false;}
    finally{busy=false;render();focusResult(main);}
  }
  async function loadBeszelSensors(){
    if(busy||!beszelSystem)return;busy=true;error='';render();
    try{
      const source=await request(`/api/connections/beszel/metrics?${new URLSearchParams({systemId:beszelSystem})}`);
      beszelSensors=Object.entries(source.sensors??{}).filter(([,value])=>typeof value==='number'&&Number.isFinite(value)).map(([key])=>key);
      beszelSensor=beszelSensors.includes('coretemp_package_id_0')?'coretemp_package_id_0':'';beszelSensorsLoaded=true;
    }catch(reason){error=reason.message;beszelSensors=[];beszelSensor='';beszelSensorsLoaded=false;}
    finally{busy=false;render();focusResult(main);}
  }
  async function refresh(moveFocus=true) {
    if(busy)return;busy=true;error='';render();
    try{view=await request('/api/workspace');draftName=undefined;widgetNames.clear();sceneEdits.clear();}catch(reason){error=reason.message;}
    finally{busy=false;render();if(moveFocus)focusResult(main);}
  }
  function projectList(project,settings,shortcuts,groups,scenes) {
    const list=el('ul','review-list');
    for(const p of project.profiles){
      const item=el('li','',`${p.name}${p.preferred?' · '+copy.default:''}`),widgets=el('ol');
      for(const w of p.widgets){const shortcut=shortcuts?.widgets.find(s=>s.id===w.id)?.label,item=el('li','',`${w.name||w.nativeType}${shortcut?` · ${shortcut}`:''}`),group=groups?.widgets.find(g=>g.id===w.id),scene=scenes?.widgets.find(s=>s.id===w.id);if(group?.buttons.length){const buttons=el('ul');for(const b of group.buttons)buttons.append(el('li','',`${b.name} · ${b.label}`));item.append(buttons);}if(scene?.actions.length){const actions=el('ol');for(const action of scene.actions)actions.append(el('li','',sceneDescription(action)));item.append(actions);}widgets.append(item);}
      item.append(widgets);list.append(item);
    }
    for(const m of settings?.modules||[])for(const p of m.profiles){if(!p.targetProfile)continue;const from=settings.profiles.find(x=>x.id===p.profileId)?.name;const to=settings.profiles.find(x=>`profile_${x.id}`===p.targetProfile)?.name||p.targetProfile;list.append(el('li','',`${m.name} / ${from}: ${copy.dotTarget} → ${to}`));}
    return list;
  }
  function render() {
    main.replaceChildren(el('p','page-eyebrow',copy.eyebrow),el('h1','',copy.heading),el('p','page-intro',copy.subtitle));
    const status=el('p','save-status',busy?copy.working:!view?copy.loading:!view.configured?copy.setup:view.phase!=='ready'?copy.recovery:view.dirty?copy.pending:copy.unchanged);status.setAttribute('role','status');
    const failure=el('p','error',error);failure.setAttribute('role','alert');main.append(status,failure);
    if(!view){main.append(el('p','hint',copy.loading),button(copy.refresh,refresh));return;}
    if(!view.configured){main.append(el('p','hint',copy.unconfigured),button(copy.refresh,refresh));return;}
    if(view.sourceChanged)main.append(el('p','error',copy.sourceChanged));
    if(view.phase!=='ready')main.append(el('p','error',copy.recovery));
    const locked=view.sourceChanged||view.phase!=='ready';
    const automationPending=view.automation&&view.automation.phase!=='ready';
    if(automationPending)main.append(el('p','hint',copy.automationPending));
    const profile=view.project.profiles.find(p=>p.id===selected)||view.project.profiles[0];selected=profile?.id;
    const profiles=el('section','panel profiles-panel');profiles.append(el('h2','',copy.profiles));
    const label=el('label','field',copy.profile),select=el('select');select.disabled=busy||!profile;
    for(const p of view.project.profiles){const option=el('option','',p.name);option.value=p.id;option.selected=p.id===selected;select.append(option);}
    select.addEventListener('change',()=>{selected=Number(select.value);draftName=undefined;render();main.querySelector('select')?.focus();});label.append(select);profiles.append(label);
    if(profile){
      const form=el('form','profile-toolbar');
      form.append(input(copy.name,draftName??profile.name,value=>draftName=value));
      const save=button(copy.saveName,()=>{},locked);save.type='submit';form.append(save);
      form.addEventListener('submit',event=>{event.preventDefault();perform('rename',{id:profile.id,name:draftName??profile.name});});
      form.append(button(profile.preferred?copy.default:copy.makeDefault,()=>perform('default',{id:profile.id}),locked||profile.preferred));profiles.append(form);
      if(typeof profile.showName==='boolean'){
        const appearance=el('details','create-profile'),form=el('form','widget-fields'),visible=check(copy.showProfileName);
        visible.control.checked=profile.showName;visible.control.disabled=busy||locked;
        const fileLabel=el('label','field',copy.profileIcon),file=el('input');file.type='file';file.accept='image/png';file.disabled=busy||locked;fileLabel.append(file);
        const save=button(copy.savePresentation,()=>{},locked);save.type='submit';
        form.append(visible.wrapper,fileLabel,el('p','hint',copy.profileIconNote),save);
        form.addEventListener('submit',async event=>{event.preventDefault();const expectedRevision=view.revision,image=file.files?.[0],values={id:profile.id,showName:visible.control.checked};
          if(image){if(image.type!=='image/png'||image.size>512*1024){error=copy.invalidProfileIcon;render();return;}
            try{const bytes=new Uint8Array(await image.arrayBuffer());let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);values.iconPng=btoa(binary);}catch{error=copy.invalidProfileIcon;render();return;}}
          if(view.revision!==expectedRevision){error=copy.sourceChanged;render();return;}
          await perform('profile-presentation',values);
        });
        if(profile.hasIcon)form.append(button(copy.clearProfileIcon,()=>perform('profile-presentation',{id:profile.id,clearIcon:true}),locked));
        appearance.append(el('summary','',copy.presentation),form);profiles.append(appearance);
      }
      const switchLocked=locked||view.dirty||!view.authorityConfirmed||automationPending;
      const switchConfirmed=check(copy.selectProfileWarning),show=button(copy.selectProfile,()=>perform('select-profile',{id:profile.id,confirm:true}),true);
      switchConfirmed.control.disabled=busy||switchLocked;switchConfirmed.control.addEventListener('change',()=>show.disabled=busy||switchLocked||!switchConfirmed.control.checked);profiles.append(switchConfirmed.wrapper,show);
      const deletion=view.profileDeletion?.find(p=>p.id===profile.id);
      if(deletion){const details=el('details','create-profile');details.append(el('summary','',copy.deleteProfile),el('p','hint',deletion.allowed?copy.deleteProfileNote:deletion.reason),button(copy.deleteProfile,()=>perform('delete-profile',{id:profile.id}),locked||!deletion.allowed,'danger'));profiles.append(details);}
    }
    const create=el('form','profile-toolbar');create.append(input(copy.newName,newName,value=>newName=value));
    const add=button(copy.create,()=>{},locked);add.type='submit';create.append(add);
    create.addEventListener('submit',event=>{event.preventDefault();perform('create',{name:newName});});const createDetails=el('details','create-profile');createDetails.append(el('summary','',copy.create),create);profiles.append(createDetails);main.append(profiles);
    if(profile){
      const layout=view.layout?.find(p=>p.profileId===profile.id);
      const section=el('section','panel native-section widgets-panel');section.append(el('h2','',copy.widgets),el('p','hint',copy.selection));
      if(layout)section.append(el('p','hint',layout.unknownSize?copy.unknownSize:`${layout.usedSlots} / ${layout.capacity} ${copy.slots}`));
      const preview=el('div','profile-preview');preview.setAttribute('aria-label',copy.preview);
      for(const widget of profile.widgets){const tile=el('div',`preview-tile ${widget.nativeType==='TIME'?'preview-wide':''}`);tile.append(icon(widget.nativeType==='TIME'?'clock':widget.nativeType==='SENSE_CUBE_RADAR'?'presence':'sensor'),el('span','',widget.name||copy.types[widget.nativeType]||widget.nativeType));preview.append(tile);}
      if(!profile.widgets.length)preview.append(el('p','hint',copy.noWidgets));section.append(preview);
      const list=el('ol','native-widgets');
      for(const [index,widget] of profile.widgets.entries()){
        const item=el('li','native-widget');const identity=el('div','widget-identity');identity.append(el('span','widget-number',String(index+1).padStart(2,'0')),icon(widget.nativeType==='TIME'?'clock':'profiles'),el('strong','',widget.name||copy.types[widget.nativeType]||widget.nativeType));item.append(identity);
        if(widget.kind==='beszelTelemetry'||view.beszelWidgets?.some(item=>item.id===widget.id)){item.append(el('p','hint widget-description','CPU, memory, disk and temperature in one tile. Live sharing is controlled in Marketplace.'));}
        else if(widget.editableName){
          const form=el('form');form.append(input(copy.widgetName,widgetNames.get(widget.id)??widget.name,value=>widgetNames.set(widget.id,value)));
          const save=button(copy.saveWidget,()=>{},locked);save.type='submit';form.append(save);
          form.addEventListener('submit',event=>{event.preventDefault();perform('widget-name',{id:widget.id,name:widgetNames.get(widget.id)??widget.name});});const details=el('details','widget-edit');details.append(el('summary','',copy.editLabel),form);item.append(details);
        }else item.append(el('p','hint widget-description',view.integrationWidgets?.some(w=>w.id===widget.id)?copy.integrationSettings:copy.appSettings));
        const definition=view.widgetCatalog?.find(d=>d.type===widget.nativeType);
        if(definition?.fields.length){const details=el('details','widget-edit');details.append(el('summary','',copy.configure),fieldsForm(definition,widget.params,params=>perform('configure-native',{id:widget.id,params}),locked,copy.saveSettings));item.append(details);}
        if(widget.iconScale!==undefined){
          const form=el('form'),label=el('label','field',copy.iconScale),size=el('input');size.type='number';size.min=25;size.max=100;size.step=1;size.value=widget.iconScale;size.required=true;size.disabled=busy||locked;label.append(size);
          const save=button(copy.saveIconScale,()=>{},locked);save.type='submit';form.append(label,save);form.addEventListener('submit',event=>{event.preventDefault();perform('plugin-scale',{id:widget.id,scale:Number(size.value)});});item.append(form);
        }
        const shortcut=view.pluginShortcuts?.widgets.find(s=>s.id===widget.id);
        if(shortcut){
          const details=el('details','widget-edit');details.append(el('summary','',copy.shortcut));
          if(shortcut.editable){
            details.append(el('p','hint',copy.shortcutNote));
            details.append(shortcutForm(shortcut.keys,locked,keys=>perform('plugin-shortcut',{id:widget.id,keys})));
          }else details.append(el('p','hint',shortcut.reason));
          item.append(details);
        }
        const group=view.pluginGroups?.widgets.find(g=>g.id===widget.id);
        if(group){
          const details=el('details','widget-edit');details.append(el('summary','',copy.groupButtons));
          if(group.editable){details.append(el('p','hint',copy.shortcutNote));for(const child of group.buttons){const edit=el('details','widget-edit');edit.append(el('summary','',`${child.name} · ${child.label}`),shortcutForm(child.keys,locked,keys=>perform('plugin-shortcut',{id:widget.id,buttonId:child.id,keys})));details.append(edit);}}
          else details.append(el('p','hint',copy.groupPreserved));item.append(details);
        }
        const scene=view.sceneCards?.widgets.find(s=>s.id===widget.id);
        const host=view.hostWidgets?.widgets.find(s=>s.id===widget.id);
        if(host){const details=el('details','widget-edit');details.append(el('summary','',copy.hostAction));if(host.editable)details.append(hostWidgetForm({catalog:view.hostWidgets.catalog,widget:host,locked:busy||locked,onSave:values=>perform('configure-host-widget',{id:widget.id,...values})}));else details.append(el('p','hint',host.reason));item.append(details);}
        if(scene){
          const details=el('details','widget-edit');details.open=sceneOpen.has(widget.id);details.addEventListener('toggle',()=>details.open?sceneOpen.add(widget.id):sceneOpen.delete(widget.id));details.append(el('summary','',copy.sceneActions));
          if(scene.editable){if(!sceneEdits.has(widget.id))sceneEdits.set(widget.id,{name:scene.name,iconScale:scene.iconScale,actions:scene.actions.map(({type,seconds,profileId,percent,soundId,payload,packageName:capabilityPackage,actionId,params,package:packageName,sourceIndex})=>({type,...(type==='APP_CAPABILITY'?{packageName:capabilityPackage,actionId,params:structuredClone(params)}:type==='PC_CONTROL'?{payload:structuredClone(payload)}:type==='DELAY'?{seconds}:type==='CHANGE_PROFILE'?{profileId}:type==='SOUND_SCAPE'?{soundId}:type==='ACTIVITY'?{package:packageName}:{percent}),sourceIndex}))});details.append(el('p','hint',copy.sceneNote),sceneForm(sceneEdits.get(widget.id),widget.id,locked,values=>perform('configure-scene-card',{id:widget.id,...values})));}
          else details.append(el('p','hint',scene.reason||copy.scenePreserved));item.append(details);
        }
        const controls=el('div','button-row');
        for(const [delta,text] of [[-1,copy.moveLeft],[1,copy.moveRight]]){
          controls.append(button(text,()=>{const ids=profile.widgets.map(w=>w.id);[ids[index],ids[index+delta]]=[ids[index+delta],ids[index]];perform('reorder',{profileId:profile.id,ids});},locked||index+delta<0||index+delta>=profile.widgets.length));
        }
        if(widget.removable)controls.append(button(copy.remove,()=>perform('remove-widget',{profileId:profile.id,id:widget.id}),locked,'danger'));
        else item.append(el('p','hint',copy.preserved));
        item.append(controls);list.append(item);
      }
      section.append(list);if(!profile.widgets.length)section.append(el('p','hint',copy.noWidgets));main.append(section);
    }
    const native=el('section','panel native-section');native.append(el('h2','',copy.nativeWidgets),el('p','hint',copy.capacityNote));
    const currentLayout=view.layout?.find(p=>p.profileId===selected);
    for(const definition of view.widgetCatalog||[]){const details=el('details','widget-edit');details.append(el('summary','',`${definition.name} · ${definition.slots} ${copy.slots}`));
      if(definition.type==='WORLD_TIME')details.append(el('p','hint',copy.fixedOffset));
      details.append(fieldsForm(definition,{},params=>perform('add-native',{profileId:selected,type:definition.type,params}),locked||!profile||currentLayout?.unknownSize||currentLayout&&currentLayout.usedSlots+definition.slots>currentLayout.capacity,copy.add));native.append(details);
    }
    if(view.widgetCatalog?.length)main.append(native);
    if(view.integrationCatalog){
      const integrations=el('section','panel native-section');integrations.append(el('h2','',copy.integrations),el('p','hint',copy.integrationNote),button(copy.refreshIntegrations,()=>perform('refresh-integrations'),locked));
      const entities=view.integrationCatalog.entities||[];
      if(entities.length){
        const form=el('form','widget-fields'),label=el('label','field',copy.integrationEntity),select=el('select');select.disabled=busy||locked;
        for(const entity of entities){
          const status=entity.online===true?copy.integrationOnline:entity.online===false?copy.integrationOffline:copy.integrationStatusUnknown;
          const reading=entity.online===true&&typeof entity.reading==='number'&&Number.isFinite(entity.reading)?` · ${entity.reading}${entity.unit?' '+entity.unit:''}`:'';
          const option=el('option','',`${entity.name} · ${entity.category} · ${status}${reading}${entity.readOnly?' · '+copy.integrationReadOnly:''}`);option.value=entity.id;select.append(option);
        }
        integrations.append(el('p','hint',copy.integrationStatusNote));
        selectedEntity=entities.some(e=>e.id===selectedEntity)?selectedEntity:entities[0].id;select.value=selectedEntity;label.append(select);
        const existing=()=>view.integrationWidgets?.some(w=>w.profileId===selected&&w.entityId===selectedEntity);
        const unavailable=locked||!profile||!view.integrationCatalog.available||currentLayout&&!currentLayout.canAdd;
        const add=button(copy.addIntegration,()=>{},unavailable||existing());add.type='submit';form.append(label,add);
        select.addEventListener('change',()=>{selectedEntity=select.value;add.disabled=busy||unavailable||existing();});
        form.addEventListener('submit',event=>{event.preventDefault();perform('add-integration-widget',{profileId:selected,entityId:selectedEntity});});integrations.append(form);
      }else integrations.append(el('p','hint',view.integrationCatalog.available?copy.integrationEmpty:copy.integrationUnread));main.append(integrations);
    }
    if(view.sceneCards){
      const scene=el('details','panel native-section');scene.open=sceneOpen.has('new');scene.addEventListener('toggle',()=>scene.open?sceneOpen.add('new'):sceneOpen.delete('new'));scene.append(el('summary','',copy.addScene),el('p','hint',copy.sceneNote),button(copy.refreshSceneApps,()=>{sceneOpen.add('new');perform('refresh-scene-actions');},locked),el('p','hint',view.sceneCards.appsLoaded?copy.sceneAppsLoaded:copy.sceneAppsNote),sceneForm(sceneDraft,'new',locked||!profile||currentLayout&&!currentLayout.canAdd,values=>perform('add-scene-card',{profileId:selected,...values})));main.append(scene);
    }
    if(view.pluginGroups?.catalog.length){
      const groups=el('section','panel native-section');groups.append(el('h2','',copy.pluginGroups),el('p','hint',copy.groupNote));
      for(const group of view.pluginGroups.catalog){const row=el('div','library-item');row.append(el('strong','',group.name),el('p','hint',`${group.buttonCount} ${copy.groupButtonsCount}`),button(copy.addGroup,()=>perform('add-plugin-group',{profileId:selected,identifier:group.identifier}),locked||!profile||currentLayout&&!currentLayout.canAdd));groups.append(row);}main.append(groups);
    }
    const library=el('section','panel native-section');library.append(el('h2','',copy.apps),el('p','hint',copy.supported));
    library.append(button(copy.loadApps,async()=>{if(busy)return;busy=true;error='';render();try{apps=(await request('/api/workspace/apps')).apps;}catch(reason){error=reason.message;}finally{busy=false;render();focusResult(main);}},locked));
    for(const app of apps){const row=el('div','library-item');row.append(el('strong','',app.appName));
      row.append(button(copy.add,()=>perform('add-app',{profileId:selected,application:app.application}),locked||!profile||currentLayout&&!currentLayout.canAdd||!app.supported||profile.widgets.some(w=>w.application===app.application||w.nativeType==='APPS'&&w.name===app.appName)));
      if(!app.supported)row.append(el('p','hint',app.allowProfile?copy.unsupported:copy.notAllowed));library.append(row);
    }
    main.append(library);
    if(view.pluginShortcuts){const section=el('details','panel native-section');section.append(el('summary','',copy.shortcutTiles),el('p','hint',copy.shortcutNote),shortcutForm([],busy||locked||!profile||currentLayout&&!currentLayout.canAdd,(keys,name)=>perform('add-shortcut-widget',{profileId:selected,name,keys}),{create:true}));main.append(section);}
    if(view.hostWidgets){const section=el('details','panel native-section');section.append(el('summary','',copy.hostWidgets),el('p','hint',copy.hostNote),hostWidgetForm({catalog:view.hostWidgets.catalog,locked:busy||locked||!profile||currentLayout&&!currentLayout.canAdd,onSave:values=>perform('add-host-widget',{profileId:selected,...values})}));main.append(section);}
    if(view.beszelWidgets){
      const section=el('section','panel native-section');section.append(el('h2','','Beszel system tile'),el('p','hint','Show CPU, memory, disk and temperature together in one homescreen slot. Adding a tile saves its configuration locally; enable live Beszel tile sharing separately in Marketplace.'),button('Load Beszel systems',loadBeszelSystems,locked));
      const form=el('form','widget-fields'),systemLabel=el('label','field','Beszel system'),systemSelect=el('select');
      const empty=el('option','','Choose a system');empty.value='';systemSelect.append(empty);
      for(const system of beszelSystems){const option=el('option','',system.name);option.value=system.id;systemSelect.append(option);}systemSelect.value=beszelSystem;systemSelect.disabled=busy||locked||!beszelSystems.length;
      systemSelect.addEventListener('change',()=>{beszelSystem=systemSelect.value;beszelName=(beszelSystems.find(system=>system.id===beszelSystem)?.name??'').replace(/\.lan$/i,'');beszelSensor='';beszelSensors=[];beszelSensorsLoaded=false;render();});systemLabel.append(systemSelect);form.append(systemLabel,button('Load temperature sensors',loadBeszelSensors,locked||!beszelSystem));
      const sensorLabel=el('label','field','Temperature sensor'),sensorSelect=el('select'),none=el('option','','Choose a CPU temperature sensor');none.value='';sensorSelect.append(none);
      for(const sensor of beszelSensors){const option=el('option','',sensor);option.value=sensor;sensorSelect.append(option);}sensorSelect.value=beszelSensor;sensorSelect.disabled=busy||locked||!beszelSensorsLoaded;
      sensorLabel.append(sensorSelect);form.append(sensorLabel);
      const name=input('Beszel tile name',beszelName,value=>{beszelName=value;updateSubmit();});name.querySelector('input').disabled=busy||locked;form.append(name);
      if(beszelSensorsLoaded&&!beszelSensors.length)form.append(el('p','hint','No temperature sensors are available in the latest sample. Check the Beszel agent and load sensors again.'));
      const valid=()=>!!beszelSystem&&beszelSystems.some(system=>system.id===beszelSystem)&&beszelSensorsLoaded&&beszelSensors.includes(beszelSensor)&&!!beszelName.trim();
      const submit=button('Add Beszel tile',()=>{},true);submit.type='submit';form.append(submit);
      function updateSubmit(){submit.disabled=busy||locked||!profile||currentLayout&&!currentLayout.canAdd||!valid();}
      sensorSelect.addEventListener('change',()=>{beszelSensor=sensorSelect.value;updateSubmit();});updateSubmit();
      form.addEventListener('submit',event=>{event.preventDefault();if(!submit.disabled&&valid())perform('add-beszel-widget',{profileId:selected,systemId:beszelSystem,sensor:beszelSensor,name:beszelName.trim()});});section.append(form);main.append(section);
    }
    const review=el('section','panel native-section review-panel');review.append(el('h2','',copy.review),el('p','hint',view.dirty?copy.pending:copy.unchanged));
    const comparison=el('div','review-columns');
    for(const [heading,project,settings,shortcuts,groups,scenes,moduleActions] of [[copy.before,view.appliedProject,view.appliedModules,view.appliedPluginShortcuts,view.appliedPluginGroups,view.appliedSceneCards,view.appliedModuleActions],[copy.after,view.project,view.modules,view.pluginShortcuts,view.pluginGroups,view.sceneCards,view.moduleActions]]){const side=el('div');side.append(el('h3','',heading),projectList(project,settings,shortcuts,groups,scenes));for(const binding of moduleActions??[]){if(!binding.supported||binding.empty)continue;side.append(el('p','hint',`${settings?.modules.find(m=>m.id===binding.moduleId)?.name||binding.moduleId} / ${project.profiles.find(p=>p.id===binding.profileId)?.name||binding.profileId} / ${binding.button||''} ${binding.event} (${binding.enabled?'enabled':'disabled'}): ${binding.actions.map(sceneDescription).join(' → ')}`));}comparison.append(side);}const compare=el('details','comparison');compare.open=view.dirty;compare.append(el('summary','',copy.compare),comparison);review.append(compare);
    for(const [label,hosts]of [[copy.before,view.appliedHostWidgets],[copy.after,view.hostWidgets]]){if(!hosts?.widgets.some(w=>w.editable))continue;const details=el('details','comparison');details.append(el('summary','',`${label}: ${copy.hostWidgets}`));for(const host of hosts.widgets.filter(w=>w.editable)){details.append(el('strong','',host.name),el('pre','host-action-value',JSON.stringify(host.payload,null,2)));}review.append(details);}
    review.append(el('p','hint',copy.limits),el('p','hint',copy.backup),el('p','hint',copy.warning));
    if(view.lastResult){const result=el('p','',view.lastResult);result.setAttribute('role','status');review.append(result);}
    if(view.vivoLocal?.pending)review.append(el('p','hint',view.vivoLocal.reason));
    if(view.moduleReloadRequired){
      review.append(el('p','hint',copy.moduleReload),button(copy.confirmModuleReload,()=>perform('confirm-module-reload',{confirm:true}),locked||view.dirty));
    }
    if(!view.authorityConfirmed){
      const accepted=check(copy.authority),confirm=button(copy.accept,()=>perform('confirm-baseline',{baselineHash:view.baselineHash,authorityConfirmed:true}),true);
      accepted.control.addEventListener('change',()=>confirm.disabled=busy||locked||!accepted.control.checked);review.append(accepted.wrapper,confirm);
    }else{
      const accepted=check(copy.external),apply=button(copy.apply,()=>perform('deploy',{authorityConfirmed:true}),true,'primary');
      const restore=button(copy.recover,()=>perform('restore',{authorityConfirmed:true}),true);
      accepted.control.addEventListener('change',()=>{apply.disabled=busy||locked||automationPending||view.vivoLocal?.pending||!view.dirty||!accepted.control.checked;restore.disabled=busy||automationPending||view.sourceChanged||!accepted.control.checked;});
      review.append(accepted.wrapper,apply,restore);
    }
    review.append(button(copy.reset,()=>perform('reset'),locked),button(copy.refresh,refresh));
    const download=el('a','',copy.export);download.href='/api/workspace/export';download.download='Ultra-Craft.umpf';review.append(download);main.append(review);
  }
  const ready=refresh(false);
  return {ready,refresh};
}
