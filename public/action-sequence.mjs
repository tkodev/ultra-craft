import {appCapabilityFields} from './app-capability-form.mjs';
import {hostActionFields} from './host-widget-form.mjs';
import {element as el} from './widgets.mjs';
import {workspaceCopy as c} from './constants/workspace.mjs';

// Shared action metadata supplies labels, choices and bounds for each field.
export function actionSequenceForm({draft,catalog,profiles,locked,onSave,onRefreshCapabilities,saveLabel}){
  const form=el('form','widget-fields');
  const button=(label,task,disabled=false)=>{const b=el('button','',label);b.type='button';b.disabled=locked||disabled;b.addEventListener('click',task);return b;};
  function render(){
    form.replaceChildren();
    for(const [index,action]of draft.actions.entries()){
      const row=el('fieldset','widget-fields');row.append(el('legend','',`${c.sceneAction} ${index+1}`));
      const label=el('label','field',c.sceneAction),type=el('select');type.disabled=locked;
      for(const item of catalog){const option=el('option','',item.label);option.value=item.type;type.append(option);}
      if(!catalog.some(item=>item.type===action.type)){const option=el('option','',action.type);option.value=action.type;type.append(option);}
      type.value=action.type;type.addEventListener('change',()=>{const def=catalog.find(item=>item.type===type.value);draft.actions[index]={type:def.type,sourceIndex:action.sourceIndex??null,...(def.type==='APP_CAPABILITY'?{packageName:def.capabilities[0].packageName,actionId:def.capabilities[0].actionId,params:{}}:{}),...Object.fromEntries(def.fields.map(f=>[f.key,f.default??(f.type==='host'?{action:f.options[0].action,params:{}}:f.type==='profile'?profiles[0]?.id:f.options?.[0]?.value)]))};render();});label.append(type);row.append(label);
      const def=catalog.find(item=>item.type===action.type);
      if(action.type==='APP_CAPABILITY')row.append(appCapabilityFields({action,catalog:def?.capabilities??[],locked,onRefresh:()=>onRefreshCapabilities?.(draft.actions.filter(a=>a.type==='APP_CAPABILITY').map(({packageName,actionId,params,searches})=>({packageName,actionId,params,...(searches?{searches}:{})})))}));
      for(const field of def?.fields??[]){
        if(field.type==='host'){row.append(hostActionFields({catalog:field.options,payload:action.payload,locked,onChange:payload=>action.payload=payload}));continue;}
        const label=el('label','field',field.label),choices=field.type==='profile'?profiles.map(p=>({value:p.id,label:p.name})):field.options,control=el(choices?'select':'input');control.disabled=locked;control.required=true;
        if(choices){for(const item of choices){const option=el('option','',item.label);option.value=String(item.value);control.append(option);}}
        else{control.type=field.type;control.min=field.min;control.max=field.max;control.step=1;}
        control.value=String(action[field.key]??field.default??'');control.addEventListener(choices?'change':'input',()=>action[field.key]=['number','profile'].includes(field.type)?Number(control.value):control.value);label.append(control);row.append(label);
      }
      if(action.type==='SOUND_SCAPE')row.append(el('p','hint',c.sceneSoundNote));
      const controls=el('div','button-row');for(const [delta,label]of [[-1,c.sceneUp],[1,c.sceneDown]])controls.append(button(label,()=>{[draft.actions[index],draft.actions[index+delta]]=[draft.actions[index+delta],draft.actions[index]];render();},index+delta<0||index+delta>=draft.actions.length));
      controls.append(button(c.sceneRemoveAction,()=>{draft.actions.splice(index,1);render();},draft.actions.length===1));row.append(controls);form.append(row);
    }
    form.append(button(c.sceneAddAction,()=>{draft.actions.push({type:'DELAY',seconds:1,sourceIndex:null});render();},draft.actions.length>=20));
    const invalid=draft.actions.some(a=>!catalog.some(def=>def.type===a.type)||a.type==='ACTIVITY'&&!catalog.find(def=>def.type==='ACTIVITY')?.fields[0]?.options.some(o=>o.value===a.package));
    const save=button(saveLabel,()=>{},invalid);save.type='submit';form.append(save);
  }
  form.addEventListener('submit',event=>{event.preventDefault();onSave(draft.actions);});render();return form;
}
