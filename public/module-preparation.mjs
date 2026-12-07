import {element as el} from './widgets.mjs';

export function modulePreparationPanel({request,revision,onSaved=()=>{},initialDeployment=null}){
 const section=el('details','panel');section.append(el('summary','','Module preparation'),el('p','hint','Add discovered Knob Key and Vivo Cube modules while keeping existing modules. Prepare Vivo Cube layers and button images, then save them locally for configuration export. Previewing leaves the project unchanged. Saved Vivo displays can be applied with a verified restore archive and a separate display check.'));
 const content=el('div'),status=el('p','hint');status.setAttribute('role','status');section.append(content,status);
 let busy=false;
 const button=(label,action,pending='Preparing locally…')=>{const node=el('button','',label);node.type='button';node.addEventListener('click',()=>run(action,pending));return node;};
 async function run(action,pending){if(busy)return;busy=true;for(const node of section.querySelectorAll('button'))node.disabled=true;status.textContent=pending;try{const result=await action();status.textContent=result?.status==='vivo-deployment'?result.vivoDeployment.reason:result?.status==='vivo-verified'?'Vivo display confirmed.':result?.status==='module-discovery'?result.warning:result?.status==='device-status'?(result.complete?'Device status read. No settings changed.':result.available?'Partial device status read. Some fields are unavailable.':'Device status unavailable. No settings changed.'):result?.status==='local-saved'?'Saved locally for export. CoreBAR is unchanged.':result?.status==='local-discarded'?'Saved Vivo edits discarded. CoreBAR is unchanged.':'Unapplied. Project and device are unchanged.';}catch(error){status.textContent=error.message;}finally{busy=false;for(const node of section.querySelectorAll('button'))node.disabled=node.dataset.blocked==='true';}}
 const discovery=el('div');
 section.append(button('Scan connected wired modules',async()=>{
  discovery.replaceChildren();
  const result=await request('/api/workspace/prepare-module',{revision,operation:'discover-wired'});
  const choices=[];
  for(const module of result.modules){
   const label=el('label','field');
   if(result.complete&&!module.configured&&module.identityMatches&&['knob-key','vivo-cube'].includes(module.kind)){
    const checkbox=el('input');checkbox.type='checkbox';checkbox.checked=true;label.append(checkbox);choices.push({checkbox,identity:module.identity});
   }
   label.append(document.createTextNode(`${module.kind} · ${module.identity} · address ${module.address} · ${module.configured?'In project':'Not configured'}${module.identityMatches?'':' · Identity mismatch'}`));discovery.append(label);
  }
  if(choices.length)discovery.append(el('p','hint','Additions are local only. Existing and offline modules stay in your configuration. CoreBAR gateway deployment is separate.'),button('Add selected modules locally',async()=>{
   const identities=choices.filter(choice=>choice.checkbox.checked).map(choice=>choice.identity);
   if(!identities.length)throw Error('Select at least one discovered module');
   const saved=await request('/api/workspace/prepare-module',{revision,operation:'add-discovered-wired',identities,confirmLocal:true});
   revision=saved.revision;discovery.replaceChildren(el('p','hint',saved.gatewayLocal.reason));content.replaceChildren();await onSaved(saved);return saved;
  },'Saving discovered modules locally…'));
  if(!result.modules.length)discovery.append(el('p','hint','No wired modules found. Connect a module, then scan again.'));
  return result;
 },'Scanning wired modules for five seconds…'),button('Stop module discovery',()=>request('/api/workspace/prepare-module',{revision,operation:'stop-discovery'}),'Stopping module discovery…'),discovery);
 function showResult(result,container){
  container.replaceChildren();
  if(result.operation==='vivo'){
   container.append(el('p','',`${result.review.layers} layers, ${result.review.widgets} buttons, ${result.review.files} files; ${result.review.bytes} bytes.`));
   if(result.bindingCleanup?.buttons)container.append(el('p','hint',`${result.bindingCleanup.buttons} button bindings removed from the candidate's profiles.`));
   const download=el('a','button','Download prepared config.tgz');download.href=`data:application/gzip;base64,${result.archiveBase64}`;download.download='config.tgz';container.append(download);
   if(result.buttonPreview){
    const preview=el('div','library-item');
    for(const state of ['normal','pressed']){const figure=el('figure'),image=el('img');image.src=`data:image/png;base64,${result.buttonPreview[state]}`;image.alt=`${result.buttonPreview.name} ${state}`;image.style.maxWidth='240px';figure.append(image,el('figcaption','hint',state==='normal'?'Normal':'Pressed'));preview.append(figure);}
    container.append(preview);
   }
  }else{
   const table=el('table'),head=el('tr');for(const value of ['Field','Before','Candidate'])head.append(el('th','',value));table.append(head);
   for(const [label,before,after]of [['Name',result.before.name,result.after.name],['Address',result.before.address,result.after.address],['Module ID',result.before.id,result.after.id],['Physical identity','Current module','Replacement candidate']]){const row=el('tr');for(const value of [label,before,after])row.append(el('td','',String(value)));table.append(row);}container.append(table,el('p','hint',`${result.review.updatedRecords} records would change. Existing bindings and assets are preserved.`));
  }
  container.append(el('p','hint',result.warning||'Prepared from saved image states. No physical Vivo Cube validation has been completed.'));
  const apply=el('button','',result.operation==='vivo'?'Save edits before applying':'Apply to CoreBAR unavailable');apply.disabled=true;apply.dataset.blocked='true';container.append(apply,el('p','hint',result.operation==='vivo'?'After saving, review module inventory to apply the display. Its previous archive must match CoreBAR’s cache; the result needs a separate display check.':'Gateway replacement deployment and recovery are not available.'));
 }
 function deploymentControls(journal,container){
  container.append(el('p','hint',journal.reason));
  const operate=async(operation,extra={})=>{
   const saved=await request('/api/workspace/prepare-module',{revision,operation,confirm:true,...extra});revision=saved.revision;await onSaved(saved);
   content.replaceChildren();if(saved.vivoDeployment)deploymentControls(saved.vivoDeployment,content);return saved;
  };
  if(journal.canRecheck)container.append(button('Recheck uploaded Vivo archive',()=>operate('recheck-vivo'),'Checking cached archive…'));
  if(journal.phase==='verification-required'){
   const label=el('label','check-field'),check=el('input');check.type='checkbox';label.append(check,document.createTextNode(journal.direction==='restore'?'I checked that the previous Vivo display is restored':'I checked that the new Vivo display looks correct'));
   const verify=button('Confirm Vivo display',()=>operate('verify-vivo',{displayVerified:true}));verify.disabled=true;verify.dataset.blocked='true';check.addEventListener('change',()=>{verify.dataset.blocked=String(!check.checked);verify.disabled=busy||!check.checked;});container.append(label,verify);
  }
  container.append(button('Restore previous Vivo display',()=>operate('restore-vivo'),'Restoring Vivo display…'));
 }
 const load=button('Review module inventory',async()=>{
  const inventory=await request('/api/workspace/module-preparation');content.replaceChildren();
  if(inventory.vivoDeployment){deploymentControls(inventory.vivoDeployment,content);return;}
  if(!inventory.modules.length)content.append(el('p','hint','No modules in this project.'));
  for(const module of inventory.modules){
   const item=el('section','native-section'),result=el('div');item.append(el('h3','',module.name),el('p','hint',`${module.kind} · ${module.gateway} · address ${module.address}`));
   if(module.canPrepareReplacement){
    const serialLabel=el('label','field','Replacement serial (16 hexadecimal characters)'),serial=el('input');serial.maxLength=16;serial.autocomplete='off';serialLabel.append(serial);
    const addressLabel=el('label','field','Replacement address'),address=el('input');address.type='number';address.min=1;address.max=126;address.value=module.address;addressLabel.append(address);
    item.append(serialLabel,addressLabel,button('Review replacement candidate',async()=>showResult(await request('/api/workspace/prepare-module',{revision,operation:'replace-wired',moduleId:module.id,serialNumber:serial.value.trim(),address:Number(address.value)}),result)));
   }
   if(module.canPrepareVivo){
    const editor=el('div');let changes=[],layers=module.vivo?.layers??[];
    const cleanupLabel=el('label','field'),cleanup=el('input');cleanup.type='checkbox';cleanupLabel.append(cleanup,document.createTextNode('Also remove matching profile bindings when removing buttons or layers'));item.append(cleanupLabel);
    const deviceStatus=el('div');
    item.append(button('Read Vivo device status',async()=>{
     deviceStatus.replaceChildren();
     const observed=await request('/api/workspace/prepare-module',{revision,operation:'status-vivo',moduleId:module.id});
     const table=el('table');
     for(const [key,label]of [['firmwareName','Firmware'],['firmwareCode','Firmware code'],['runtimeSeconds','Uptime (seconds)'],['screenState','Screen state (raw)'],['wifiState','Wi-Fi state (raw)'],['selection','Current layer / button']]){
      const field=observed.fields?.[key],row=el('tr');row.append(el('th','',label),el('td','',field?.available?(key==='selection'?`${field.value.layerId} / ${field.value.widgetId}`:String(field.value)):'Unavailable'));table.append(row);
     }
     deviceStatus.append(table,el('p','hint',observed.limits));return observed;
    },'Reading Vivo device status…'),deviceStatus);
    const local=el('p','hint',inventory.vivoLocal?.modules.some(item=>item.id===module.id)?inventory.vivoLocal.reason:'');item.append(local);
    const save=async discard=>{
     const saved=await request('/api/workspace/prepare-module',{revision,operation:'vivo',moduleId:module.id,saveLocal:true,confirmLocal:true,...(discard?{discardLocal:true}:{layerChanges:changes})});
     revision=saved.revision;changes=[];
     if(discard){editor.replaceChildren();result.replaceChildren();}
     else {layers=saved.layers??layers;renderLayers();showResult(saved,result);}
     local.textContent=saved.vivoLocal?.pending?saved.vivoLocal.reason:'No saved Vivo resource changes.';
     await onSaved(saved);return saved;
    };
    const prepare=async change=>{
     const next=change?[...changes,change]:changes;
     if(JSON.stringify(next).length>4*1024*1024-1024)throw Error('Candidate image history is full. Download the archive, then review module inventory to start a new candidate.');
     const prepared=await request('/api/workspace/prepare-module',{revision,operation:'vivo',moduleId:module.id,layerChanges:next});
     changes=next;layers=prepared.layers??layers;renderLayers();showResult(prepared,result);
    };
    function renderLayers(){
     editor.replaceChildren(el('p','hint','Preview edits first, then save locally for export. Unknown bindings remain protected. Saving does not deploy Vivo resources.'));
     for(const [index,layer]of layers.entries()){
      const row=el('div','library-item');row.append(el('span','',`${layer.name}${layer.default?' (default)':''} · ${layer.widgets.length} buttons`));
      if(!layer.default)row.append(button(`Make ${layer.name} default`,()=>prepare({operation:'default',layerId:layer.id})));
      if(index>0)row.append(button(`Move ${layer.name} up`,()=>{const ids=layers.map(layer=>layer.id);[ids[index-1],ids[index]]=[ids[index],ids[index-1]];return prepare({operation:'reorder',ids});}));
      if(!layer.default&&layers.length>1)row.append(button(`Remove ${layer.name}`,()=>prepare({operation:'remove',layerId:layer.id,removeBindings:cleanup.checked})));
      editor.append(row);
      if(module.vivo?.supported){
       for(const widget of layer.widgets)editor.append(buttonForm(layer,widget));
       if(layer.widgets.length<6)editor.append(buttonForm(layer));
      }
     }
     if(layers.length<6&&module.vivo?.supported){const label=el('label','field','New layer name'),name=el('input');name.maxLength=100;label.append(name);editor.append(label,button('Add empty layer',()=>prepare({operation:'add',name:name.value.trim()})));}
    }
    function buttonForm(layer,widget){
     const panel=el('details','create-profile');panel.append(el('summary','',widget?`Edit ${widget.name}`:`Add button to ${layer.name}`));
     const nameLabel=el('label','field','Button name'),name=el('input');name.maxLength=100;name.value=widget?.name??'';nameLabel.append(name);
     const imageLabel=el('label','field',widget?'PNG image (optional replacement)':'PNG image'),file=el('input');file.type='file';file.accept='image/png';imageLabel.append(file);
     const scaleLabel=el('label','field','Image size (%)'),scale=el('input');scale.type='number';scale.min=1;scale.max=100;scale.value=widget?.iconScalePercent??100;scaleLabel.append(scale);
     panel.append(nameLabel,imageLabel,scaleLabel,el('p','hint','Use an 8-bit RGB or RGBA PNG, up to 512 KiB. Both image states are generated with the original proportions.'),button(widget?'Update button candidate':'Add button candidate',async()=>{
      const change={operation:'save-button',layerId:layer.id,...(widget?{buttonId:widget.id}:{}),name:name.value.trim(),iconScalePercent:Number(scale.value)};
      const image=file.files?.[0];
      if(image){if(image.size>512*1024||image.type!=='image/png')throw Error('Choose a PNG image up to 512 KiB');const bytes=new Uint8Array(await image.arrayBuffer());let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);change.iconPng=btoa(binary);}
      else if(!widget)throw Error('Choose a PNG image for this button');
      await prepare(change);
     }));
     if(widget)panel.append(button(`Remove ${widget.name} button`,()=>prepare({operation:'remove-button',layerId:layer.id,buttonId:widget.id,removeBindings:cleanup.checked})));
     return panel;
    }
    renderLayers();item.append(editor,button('Prepare Vivo archive',()=>prepare()),button('Save Vivo edits locally',()=>save(false)));
    if(inventory.vivoLocal?.modules.some(item=>item.id===module.id)&&!inventory.gatewayLocal?.modules.some(item=>item.id===module.id)){
     item.append(button('Discard saved Vivo edits',()=>save(true)));
     const label=el('label','check-field'),check=el('input');check.type='checkbox';label.append(check,document.createTextNode('Apply this saved Vivo display and retain its previous display for restore'));
     const apply=button('Apply saved Vivo display',async()=>{
      const saved=await request('/api/workspace/prepare-module',{revision,operation:'apply-vivo',moduleId:module.id,confirm:true});revision=saved.revision;await onSaved(saved);content.replaceChildren();if(saved.vivoDeployment)deploymentControls(saved.vivoDeployment,content);return saved;
     },'Applying Vivo display…');apply.disabled=true;apply.dataset.blocked='true';check.addEventListener('change',()=>{apply.dataset.blocked=String(!check.checked);apply.disabled=busy||!check.checked;});item.append(label,apply);
    }
    if(inventory.gatewayLocal?.modules.some(item=>item.id===module.id))item.append(el('p','hint','This module is saved locally. Reset local changes to discard it; device status is available after gateway deployment.'));
   }
   item.append(result);content.append(item);
  }
 });section.insertBefore(load,content);if(initialDeployment){section.open=true;deploymentControls(initialDeployment,content);}return section;
}
