import {element as el} from './widgets.mjs';
import {workspaceCopy as copy} from './constants/workspace.mjs';

export function hostWidgetForm({catalog,widget,locked,onSave}){
 const form=el('form','host-widget-form'),draft=widget?structuredClone(widget):{name:'',iconScale:50,payload:{action:catalog[0].action,params:{}}};
 if(widget?.iconRepairNeeded)form.append(el('p','hint','Saving restores the missing default icon for this Ultra Craft widget.'));
 function field(label,value,{type='text',maxLength=100,min,max}={}){
  const wrapper=el('label','field',label),control=el('input');control.type=type;control.value=value;control.required=true;control.disabled=locked;control.maxLength=maxLength;if(min!==undefined)control.min=min;if(max!==undefined)control.max=max;wrapper.append(control);form.append(wrapper);return control;
 }
 const name=field(copy.widgetName,draft.name),size=field(copy.iconScale,draft.iconScale,{type:'number',min:25,max:100}),label=el('label','field',copy.hostAction),select=el('select');select.disabled=locked;
 for(const option of catalog){const node=el('option','',option.label);node.value=option.action;select.append(node);}select.value=draft.payload.action;label.append(select);form.append(label);
 const fields=el('div','widget-fields'),hint=el('p','hint');form.append(fields,hint);
 let controls=[];
 function renderFields(){
  fields.replaceChildren();controls=[];
  for(const def of catalog.find(item=>item.action===select.value).fields){
   const wrapper=el('label','field',def.label),control=el(def.type==='select'?'select':'input');control.disabled=locked;control.required=true;
   if(def.options)for(const option of def.options){const node=el('option','',option.label);node.value=String(option.value);control.append(node);}
   else control.maxLength=def.maxLength;
   control.value=String(draft.payload.params[def.key]??def.options?.[0]?.value??'');wrapper.append(control);fields.append(wrapper);controls.push({def,control});
  }
  hint.textContent=select.value==='execCmd'?copy.hostCommandNote:select.value==='inputText'?copy.hostTextNote:copy.hostNote;
 }
 select.addEventListener('change',()=>{draft.payload={action:select.value,params:{}};renderFields();});renderFields();
 const save=el('button','',widget?copy.saveHost:copy.addHost);save.type='submit';save.disabled=locked;form.append(save);
 form.addEventListener('submit',event=>{event.preventDefault();if(locked)return;const params=Object.fromEntries(controls.map(({def,control})=>[def.key,def.key==='launchMode'?Number(control.value):control.value]));onSave({name:name.value,iconScale:Number(size.value),payload:{action:select.value,params}});});
 return form;
}

export function hostActionFields({catalog,payload,locked,onChange}){
 const group=el('div','widget-fields'),draft=structuredClone(payload??{action:catalog[0].action,params:{}});
 function render(){
  group.replaceChildren();const label=el('label','field',copy.hostAction),select=el('select');select.disabled=locked;
  for(const item of catalog){const option=el('option','',item.label);option.value=item.action;select.append(option);}select.value=draft.action;label.append(select);group.append(label);
  select.addEventListener('change',()=>{draft.action=select.value;draft.params={};for(const field of catalog.find(item=>item.action===draft.action).fields)if(field.options)draft.params[field.key]=field.options[0].value;onChange(structuredClone(draft));render();});
  for(const def of catalog.find(item=>item.action===draft.action)?.fields??[]){
   const label=el('label','field',def.label),control=el(def.options?'select':'input');control.required=true;control.disabled=locked;
   if(def.options)for(const item of def.options){const option=el('option','',item.label);option.value=String(item.value);control.append(option);}else control.maxLength=def.maxLength;
   control.value=String(draft.params[def.key]??def.options?.[0]?.value??'');
   control.addEventListener(def.options?'change':'input',()=>{draft.params[def.key]=def.key==='launchMode'?Number(control.value):control.value;onChange(structuredClone(draft));});label.append(control);group.append(label);
  }
  group.append(el('p','hint',draft.action==='execCmd'?copy.hostCommandNote:draft.action==='inputText'?copy.hostTextNote:copy.hostSequenceNote));
 }
 render();return group;
}
