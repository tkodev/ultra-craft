import test from 'node:test';
import assert from 'node:assert/strict';
import {removeVivoButtonBindings} from './native-vivo-binding-cleanup.mjs';

const widget={id:201,uniqueId:'button201'};
function binding(){
 const action={deployData:{type:'CHANGE_PROFILE',id:'profile_1',values:[]},opaque:'preserved until explicitly removed'};
 const editor={click:{enabled:true,actionList:[action],promptText:'Home',promptEnabled:true,promptDialogBg:''},doubleClick:{enabled:false,actionList:[action],promptText:'Disabled',promptEnabled:false,promptDialogBg:''}};
 return {button201:editor,deployConfig:[{keyCode:201,widgetType:1,singleClick:{actions:[action.deployData],name:'Home',show:true,icon:''}}],other:{unknown:'keep'}};
}
test('Vivo cleanup removes only paired button editors and deployments across profiles',()=>{
 const profiles={profile_1:binding(),profile_2:binding(),profile_3:{foreign:{keep:true}}},before=structuredClone(profiles);
 const result=removeVivoButtonBindings(profiles,[widget]);
 assert.equal(result.buttons,2);assert.equal(result.profileCount,2);assert.deepEqual(profiles,before);
 for(const id of ['profile_1','profile_2'])assert.deepEqual(result.profiles[id],{deployConfig:[],other:{unknown:'keep'}});
 assert.deepEqual(result.profiles.profile_3,profiles.profile_3);
});
test('Vivo cleanup handles disabled and empty editors without inventing deployments',()=>{
 const config=binding();config.button201.click.enabled=false;config.deployConfig=[];
 assert.equal(removeVivoButtonBindings({profile_1:config},[widget]).buttons,1);
 assert.deepEqual(removeVivoButtonBindings({profile_1:{button201:{}}},[widget]).profiles,{profile_1:{}});
 assert.equal(removeVivoButtonBindings(undefined,[widget]).profiles,undefined);
});
test('Vivo cleanup rejects mismatched, ambiguous, foreign and unknown binding representations',()=>{
 for(const change of [
  c=>c.deployConfig.push(structuredClone(c.deployConfig[0])),
  c=>c.deployConfig[0].keyCode='201',
  c=>c.deployConfig[0].widgetType=2,
  c=>c.deployConfig[0].singleClick.name='different',
  c=>delete c.button201,
  c=>c.deployConfig=[],
  c=>c.button201.swipe={},
  c=>c.button201.click.unknown=true,
  c=>c.button201.click.actionList=[{wrong:'shape'}],
  c=>c.button201.click.enabled='yes',
  c=>c.deployConfig[0].futureScene={},
 ]){
  const config=binding();change(config);const before=structuredClone(config);
  assert.throws(()=>removeVivoButtonBindings({profile_1:config},[widget]),/ambiguous or unsupported/);assert.deepEqual(config,before);
 }
 assert.throws(()=>removeVivoButtonBindings({Home:binding()},[widget]),/unsupported/);
});
