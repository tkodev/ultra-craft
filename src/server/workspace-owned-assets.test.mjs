import test from 'node:test';
import assert from 'node:assert/strict';
import {scopeProfileAssetReferences} from './workspace-owned-assets.mjs';
const path='file://image/icon.png',scoped='file://ultra-craft/12345678-1234-4123-8123-123456789abc/image/icon.png',mapping={[path]:scoped};
test('asset scoping changes only profile, widget and recovered group icon fields',()=>{
 const request={act:1108,data:[{icon:path,widget:[{icon:path,type:'HOT_KEY_GROUP',param:{button:[{icon:path,id:'one'},{icon:'https://example.com/remote.png'}]}},{icon:'resId:1',type:'UNKNOWN',opaque:{keep:true}}],module:[]}]},before=structuredClone(request);
 const next=scopeProfileAssetReferences(request,mapping);assert.equal(next.data[0].icon,scoped);assert.equal(next.data[0].widget[0].icon,scoped);assert.equal(next.data[0].widget[0].param.button[0].icon,scoped);assert.deepEqual(next.data[0].widget[1],request.data[0].widget[1]);assert.deepEqual(request,before);
});
test('unknown, opaque and action references fall back to the complete legacy upload without rewriting content',()=>{
 for(const value of [path,`embedded ${path}`,{[path]:true},{nested:{icon:path}}]){
  const request={data:[{icon:path,widget:[{type:'PLUGIN',icon:path,param:{value}}],module:[]}]};assert.equal(scopeProfileAssetReferences(request,mapping),null);
 }
});
