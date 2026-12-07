import {element as el} from './widgets.mjs';

export function appCapabilityFields({action,catalog,locked,onRefresh}){
 const root=el('div','widget-fields');
 const match=()=>catalog.find(c=>c.packageName===action.packageName&&c.actionId===action.actionId);
 function render(){
  root.replaceChildren();const label=el('label','field','App capability'),select=el('select');select.disabled=locked;
  for(const [index,c]of catalog.entries()){const o=el('option','',`${c.appName} · ${c.name}`);o.value=String(index);select.append(o);}
  select.value=String(catalog.indexOf(match()));select.addEventListener('change',()=>{const c=catalog[Number(select.value)];action.packageName=c.packageName;action.actionId=c.actionId;action.params={};delete action.searches;render();});label.append(select);root.append(label);
  const capability=match();if(!capability){root.append(el('p','hint','Refresh app actions to load this capability.'));return;}
  action.params??={};
  const update=(p,value)=>{if(value===undefined)delete action.params[p.id];else action.params[p.id]=value;const changed=new Set([p.id]);let progress=true;while(progress){progress=false;for(const q of capability.parameters)if(!changed.has(q.id)&&q.dependsOn.some(id=>changed.has(id))){delete action.params[q.id];if(action.searches)delete action.searches[q.id];changed.add(q.id);progress=true;}}if(changed.size>1)render();};
  for(const p of capability.parameters){
   const label=el('label','field',`${p.name}${p.required?' *':' (optional)'}`),choice=['select','multi_select','boolean'].includes(p.type),control=el(choice?'select':p.type==='textarea'?'textarea':'input');control.disabled=locked;control.required=p.required;control.name=`capability-${p.id}`;
   if(choice){
    const remoteSets=(p.optionSets??[{optionsFor:p.optionsFor,items:p.items}]).filter(s=>s.optionsFor&&p.dependsOn.every(id=>JSON.stringify(s.optionsFor[id])===JSON.stringify(action.params[id]))),remoteSet=remoteSets[0];
    const options=p.type==='boolean'?[{value:'true',label:'Yes'},{value:'false',label:'No'}]:p.provider==='remote'?[...new Map(remoteSets.flatMap(s=>s.items).map(o=>[o.value,o])).values()]:p.items;
    if(p.type!=='multi_select'){const empty=el('option','','Choose…');empty.value='';control.append(empty);}else control.multiple=true;
    for(const item of options){const o=el('option','',item.label);o.value=item.value;control.append(o);}
    if(p.type==='multi_select')for(const o of control.options)o.selected=action.params[p.id]?.includes(o.value)??false;
    else control.value=String(action.params[p.id]??'');
    const stale=p.provider==='remote'&&!remoteSet;
    if(stale){control.disabled=true;label.append(el('span','hint','Refresh choices after selecting dependencies.'));}
    control.addEventListener('change',()=>update(p,p.type==='multi_select'?[...control.selectedOptions].map(o=>o.value):control.value===''?undefined:p.type==='boolean'?control.value==='true':control.value));
   }else{
    if(p.type!=='textarea')control.type=p.type==='number'?'number':'text';if(p.type==='number')control.step='any';else control.maxLength=p.maxLength;control.value=String(action.params[p.id]??'');
    control.addEventListener('change',()=>update(p,control.value===''&&(p.type==='number'||!p.required)?undefined:p.type==='number'?Number(control.value):control.value));
   }
   label.append(control);root.append(label);
   if(p.provider==='remote'&&p.searchable){
    const searchLabel=el('label','field',`Search ${p.name}`),query=el('input');query.type='search';query.maxLength=200;query.disabled=locked;query.name=`capability-search-${p.id}`;searchLabel.append(query);
    const search=el('button','','Search choices');search.type='button';search.disabled=locked||p.dependsOn.some(id=>action.params[id]===undefined);
    search.addEventListener('click',()=>{action.searches??={};const values=p.type==='multi_select'?(action.params[p.id]??[]):[action.params[p.id]];
     const kept=(p.optionSets??[]).filter(s=>s.optionsFor&&p.dependsOn.every(id=>JSON.stringify(s.optionsFor[id])===JSON.stringify(action.params[id]))&&s.items.some(o=>values.includes(o.value))).map(s=>s.searchText??'');
     action.searches[p.id]=[...new Set([...kept,query.value])];onRefresh({packageName:action.packageName,actionId:action.actionId,params:action.params,searches:action.searches});});
    root.append(searchLabel,search);if((p.optionSets??[]).some(s=>s.complete===false))root.append(el('p','hint','More choices are available. Search to narrow the results.'));
   }
  }
  if(capability.parameters.some(p=>p.provider==='remote')){const refresh=el('button','','Refresh parameter choices');refresh.type='button';refresh.disabled=locked;refresh.addEventListener('click',()=>onRefresh({packageName:action.packageName,actionId:action.actionId,params:action.params,...(action.searches?{searches:action.searches}:{})}));root.append(refresh);}
 }
 render();return root;
}
