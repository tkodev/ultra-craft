import test from 'node:test';import assert from 'node:assert/strict';
import {dotCleanupProfiles} from './dot-scene-cleanup.mjs';
import {knobCleanupProfiles} from './knob-scene-cleanup.mjs';
import {senseCubeCleanupProfiles} from './sense-scene-cleanup.mjs';
const dot={productId:268435457,serialNo:'fixture-dot',config:[{keyCode:1,doubleClick:{actions:[{type:'DELAY'}]}}]};
const profile=module=>({id:'profile_1',default:true,widget:[{type:'TIME'}],module});
test('last Dot gesture removal clears its cached key while preserving sibling keys and canonical payload',()=>{
 const sibling={keyCode:2,singleClick:{actions:[{type:'CHANGE_PROFILE'}]}},before=[profile([{...dot,config:[...dot.config,sibling]}])],next=[profile([{...dot,config:[sibling]}])],original=structuredClone(next);
 assert.deepEqual(dotCleanupProfiles(before,next)[0].module[0].config,[sibling,{keyCode:1}]);assert.deepEqual(next,original);
 assert.equal(dotCleanupProfiles(before,[profile([{...dot,config:[{keyCode:1,singleClick:{actions:[{type:'DELAY'}]}},sibling]}])]),null);
 const opaque=[profile([{...dot,config:[{keyCode:9}]}])];assert.equal(dotCleanupProfiles(opaque,opaque),null);assert.throws(()=>dotCleanupProfiles(opaque,[profile([])]),/Dot Key/);
});
test('Dot cleanup composes with Sense and Knob for deleted profiles and reverse recovery',()=>{
 const sense={productId:268435460,serialNo:'fixture-sense',config:[{mode:0,actions:[{type:'DELAY'}]}]},knob={productId:268435458,serialNo:'fixture-knob',config:{button:{keyCode:0,singleClick:{actions:[{type:'DELAY'}]}}}};
 const before=[profile([dot,sense,knob])],next=[{id:'profile_2',default:true,widget:[],module:[]}];
 for(const order of [[dotCleanupProfiles,senseCubeCleanupProfiles,knobCleanupProfiles],[senseCubeCleanupProfiles,knobCleanupProfiles,dotCleanupProfiles]]){
  let combined=next;for(const cleanup of order)combined=cleanup(before,combined)??combined;
  assert.equal(combined.filter(p=>p.default).length,1);const removed=combined.find(p=>p.id==='profile_1');assert.equal(removed.module.length,3);assert.deepEqual(removed.widget,[]);assert.deepEqual(removed.module.find(m=>m.productId===dot.productId).config,[{keyCode:1}]);
 }
 assert.ok(dotCleanupProfiles(before,[profile([])]));
});
