import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {actionSequenceForm} from './action-sequence.mjs';

test('module sequence capability authoring refreshes all contexts and retains source identity',t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});
 const capability={packageName:'com.example.radio',actionId:'play',appName:'Radio',name:'Play',parameters:[{id:'station',name:'Station',type:'select',provider:'remote',required:true,dependsOn:[],optionSets:[{optionsFor:{},items:[{value:'a',label:'A'}]}]},{id:'volume',name:'Volume',type:'number',dependsOn:[]}]};
 const catalog=[{type:'DELAY',label:'Delay',fields:[{key:'seconds',label:'Seconds',type:'number',default:1}]},{type:'APP_CAPABILITY',label:'App capability',capabilities:[capability],fields:[]}];
 const draft={actions:[{type:'DELAY',seconds:1,sourceIndex:3},{type:'APP_CAPABILITY',packageName:capability.packageName,actionId:'play',params:{station:'a'},sourceIndex:5}]};let refreshed,saved;
 const form=actionSequenceForm({draft,catalog,profiles:[],locked:false,onSave:value=>saved=value,onRefreshCapabilities:value=>refreshed=value,saveLabel:'Save'});
 const type=form.querySelector('select');type.value='APP_CAPABILITY';type.dispatchEvent(new window.Event('change'));
 const station=form.querySelector('[name="capability-station"]');station.value='a';station.dispatchEvent(new window.Event('change'));
 const volume=form.querySelector('[name="capability-volume"]');volume.value='2.5';volume.dispatchEvent(new window.Event('change'));
 [...form.querySelectorAll('button')].find(b=>b.textContent==='Refresh parameter choices').click();
 assert.deepEqual(refreshed,[{packageName:capability.packageName,actionId:'play',params:{station:'a',volume:2.5}},{packageName:capability.packageName,actionId:'play',params:{station:'a'}}]);
 form.dispatchEvent(new window.Event('submit',{cancelable:true}));assert.deepEqual(saved,draft.actions);assert.equal(saved[0].sourceIndex,3);assert.equal(saved[1].sourceIndex,5);
});
