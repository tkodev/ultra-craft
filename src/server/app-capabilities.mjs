const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const safe=v=>typeof v==='string'&&v.length>0&&v.length<=200&&v.isWellFormed()&&!/[\p{Cc}]/u.test(v)&&!['__proto__','prototype','constructor'].includes(v);
const pkg=v=>safe(v)&&/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(v);
function list(r,max=100){if(r?.code!==200||!Array.isArray(r.data)||r.data.length>max)throw Error('App capability metadata unavailable');return r.data;}
function unique(items,key){if(new Set(items.map(i=>i[key])).size!==items.length)throw Error('Ambiguous app capability metadata');return items;}
function options(items){if(!Array.isArray(items)||items.length>2000)throw Error('Invalid app capability options');return unique(items.map(o=>{if(!safe(o?.value)||!safe(o.label))throw Error('Invalid app capability option');return {value:o.value,label:o.label};}),'value');}
export function capabilityRequest(action){
 try{if(action?.type!=='APP_CAPABILITY'||action.id!=='capability'||action.values?.length!==1||action.values[0]?.id!=='1'||typeof action.values[0].value!=='string'||action.values[0].value.length>32768)return null;const v=JSON.parse(action.values[0].value);if(!object(v)||Object.keys(v).some(k=>!['packageName','actionId','params'].includes(k))||!pkg(v.packageName)||!safe(v.actionId)||!object(v.params))return null;return v;}catch{return null;}
}
export function capabilityMatch(catalog,input){return object(input)?catalog.find(c=>c.packageName===input.packageName&&c.actionId===input.actionId):undefined;}
export function validateCapabilityParams(capability,params,{partial=false}={}){
 if(!capability||!object(params)||JSON.stringify(params).length>24576||Object.keys(params).some(k=>!safe(k)||!capability.parameters.some(p=>p.id===k)))throw Error('Refresh app capabilities and choose valid parameters');
 const result={};
 for(const p of capability.parameters){const value=params[p.id];if(value===undefined){if(p.required&&!partial)throw Error(`Required app parameter: ${p.name}`);continue;}
  if(['text','textarea'].includes(p.type)){if(typeof value!=='string'||!value.isWellFormed()||value.length>p.maxLength||/[\u0000]/u.test(value)||(p.required&&!value.length))throw Error(`Invalid app parameter: ${p.name}`);}
  else if(p.type==='number'){if(typeof value!=='number'||!Number.isFinite(value))throw Error(`Invalid app number: ${p.name}`);}
  else if(p.type==='boolean'){if(typeof value!=='boolean')throw Error(`Invalid app boolean: ${p.name}`);}
  else {const values=p.type==='multi_select'?value:[value];if(!Array.isArray(values)||values.length>100||new Set(values).size!==values.length||values.some(v=>!safe(v))||(p.required&&!values.length))throw Error(`Invalid app selection: ${p.name}`);
   if(!partial){const sets=p.provider==='remote'?(p.optionSets??[{optionsFor:p.optionsFor,items:p.items}]).filter(s=>s.optionsFor&&p.dependsOn.every(k=>JSON.stringify(s.optionsFor[k])===JSON.stringify(params[k]))):[p];if(!sets.length)throw Error(`Refresh choices for ${p.name}`);if(values.some(v=>!sets.some(set=>set.items.some(o=>o.value===v))))throw Error(`App choice is no longer available: ${p.name}`);}
  }
  result[p.id]=structuredClone(value);
 }
 return result;
}
export async function readAppCapabilities(session,tree){
 const nodes=list(tree,1000).filter(a=>a?.type==='APP_CAPABILITY');if(!nodes.length)return [];
 if(nodes.length!==1||nodes[0].id!=='capability'||nodes[0].last!==true||nodes[0].components?.length!==1)throw Error('Invalid app capability catalog');
 const component=nodes[0].components[0];if(component.id!=='1'||component.inputType!=='STR'||component.uiType!=='SELECT')throw Error('Invalid app capability catalog');
 const providers=options(component.options);if(providers.length>30||providers.some(p=>!pkg(p.value)))throw Error('Invalid app capability providers');
 const catalog=[];
 for(const provider of providers){const actions=unique(list(await session.request(30750,provider.value)).map(a=>{if(!safe(a?.actionId)||!safe(a.name)||!Number.isInteger(a.features)||(a.features&1)!==1)throw Error('Invalid callable app action');return {actionId:a.actionId,name:a.name};}),'actionId');
  for(const action of actions){
   const parameters=unique(list(await session.request(30751,{packageName:provider.value,actionId:action.actionId}),30).map(p=>{
    if(object(p))p={...p,type:typeof p.type==='string'?p.type.toLowerCase():p.type,...(object(p.options)?{options:{...p.options,provider:typeof p.options.provider==='string'?p.options.provider.toLowerCase():p.options.provider}}:{})};
    if(!safe(p?.id)||!safe(p.name)||!['text','textarea','number','boolean','select','multi_select'].includes(p.type)||p.required!=null&&typeof p.required!=='boolean'||p.maxLength!=null&&(!Number.isInteger(p.maxLength)||p.maxLength<1||p.maxLength>8192))throw Error('Unsupported app parameter metadata');
    const dependsOn=p.dependsOn??[];if(!Array.isArray(dependsOn)||dependsOn.length>30||dependsOn.some(d=>!safe(d)||d===p.id)||new Set(dependsOn).size!==dependsOn.length)throw Error('Invalid app parameter dependencies');
    const out={id:p.id,name:p.name,type:p.type,required:p.required===true,maxLength:p.maxLength??4096,dependsOn};
    if(['select','multi_select'].includes(p.type)){if(!object(p.options)||!['static','remote'].includes(p.options.provider))throw Error('Unsupported app option provider');if(p.options.searchable!=null&&typeof p.options.searchable!=='boolean')throw Error('Invalid app search metadata');out.searchable=p.options.searchable===true;out.provider=p.options.provider;out.items=out.provider==='static'?options(p.options.items):[];}
    else if(dependsOn.length)throw Error('Unsupported dependent app parameter');
    return out;
   }),'id');
   const seen=new Set();function visit(p,stack=new Set()){if(stack.has(p.id))throw Error('Cyclic app dependencies');if(seen.has(p.id))return;stack.add(p.id);for(const id of p.dependsOn){const dep=parameters.find(q=>q.id===id);if(!dep)throw Error('Unknown app parameter dependency');visit(dep,stack);}stack.delete(p.id);seen.add(p.id);}parameters.forEach(p=>visit(p));
   catalog.push({packageName:provider.value,appName:provider.label,...action,parameters});if(catalog.length>100)throw Error('Too many app capabilities');
  }
 }
 return catalog;
}
// Query hints only select fresh provider reads; cached choices never authorize deployment.
export function capabilitySearches(capability,params){
 const searches={};for(const p of capability?.parameters??[]){if(p.provider!=='remote')continue;
  const values=p.type==='multi_select'?(params[p.id]??[]):params[p.id]===undefined?[]:[params[p.id]];
  const sets=(p.optionSets??[]).filter(s=>s.optionsFor&&p.dependsOn.every(id=>JSON.stringify(s.optionsFor[id])===JSON.stringify(params[id])));
  const queries=[...new Set(values.map(value=>sets.find(s=>s.items.some(o=>o.value===value))?.searchText??(p.searchable?value:'')))];
  if(queries.length)searches[p.id]=queries;
 }return searches;
}
export async function resolveCapabilityOptions(session,capability,params,searches={}){
 const next=structuredClone(capability);validateCapabilityParams(next,params,{partial:true});
 if(!object(searches)||Object.keys(searches).some(id=>!next.parameters.some(p=>p.id===id&&p.provider==='remote')))throw Error('Invalid app option search');
 let requests=0;
 for(const p of next.parameters.filter(p=>p.provider==='remote')){
  if(p.dependsOn.some(id=>params[id]===undefined)){p.items=[];continue;}
  const queries=searches[p.id]??[''];
  if(!Array.isArray(queries)||!queries.length||queries.length>100||new Set(queries).size!==queries.length||queries.some(q=>typeof q!=='string'||q.length>200||!q.isWellFormed()||/[\p{Cc}]/u.test(q)||(q&&!p.searchable)))throw Error('Invalid app option search');
  for(const searchText of queries){
   const items=[],cursors=new Set();let cursor='',complete=false;
   for(let page=0;page<20;page++){
    if(++requests>200)throw Error('Too many app option requests');
    const r=await session.request(30752,{packageName:next.packageName,actionId:next.actionId,describeId:p.id,searchText,cursor,limit:100,params});const data=r?.data;
    if(r?.code!==200||data?.success!==true||typeof data.hasMore!=='boolean')throw Error('App option metadata unavailable');
    const batch=options(data.items);if(batch.length>100)throw Error('App option page exceeds requested limit');items.push(...batch);
    if(!data.hasMore){complete=true;break;}
    if(!safe(data.nextCursor)||cursors.has(data.nextCursor))throw Error('App options are incomplete');cursors.add(data.nextCursor);cursor=data.nextCursor;
   }
   if(!complete&&!p.searchable)throw Error('App options are incomplete');
   p.items=unique(items,'value');p.optionsFor=Object.fromEntries(p.dependsOn.map(id=>[id,structuredClone(params[id])]));p.optionSets??=[];
   p.optionSets=p.optionSets.filter(s=>JSON.stringify(s.optionsFor)!==JSON.stringify(p.optionsFor)||(s.searchText??'')!==searchText);
   p.optionSets.push({optionsFor:structuredClone(p.optionsFor),items:structuredClone(p.items),searchText,complete});
   if(p.optionSets.length>100||p.optionSets.reduce((n,s)=>n+s.items.length,0)>20000)throw Error('Too many app choice contexts');
  }
 }return next;
}
