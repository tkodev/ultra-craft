import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {createBoundedZip,readBoundedZip} from './native-assets.mjs';
import {prepareOwnedAssetNamespace,planOwnedAssetNamespaceCleanup} from './native-owned-assets.mjs';
const root='ultra-craft/12345678-1234-4123-8123-123456789abc';
async function fixture(){const pack=readBoundedZip(await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/zoom-v1.0.0.zip',import.meta.url)));const icon=[...pack].find(([name])=>name.endsWith('.png'))[1];const archive=createBoundedZip(new Map([['image/button.png',icon],['image/profile.png',icon]]));const prepared=prepareOwnedAssetNamespace(archive,{serialNo:'fixture-device',ownedNamespace:root});const receipt={status:'accepted',namespace:root,archiveSha256:prepared.manifest.archiveSha256,extractedFiles:2};return {archive,prepared,receipt,references:{current:{icon:'file://image/legacy.png'},applied:[],recovery:[]}};}
test('owned assets retain validated bytes, map nested paths and use a fresh isolated namespace',async()=>{
 const {archive,prepared}=await fixture();assert.deepEqual(prepared.upload,{subDir:root,isFull:false,archive});assert.deepEqual(prepared.mapping,{'file://image/button.png':`file://${root}/image/button.png`,'file://image/profile.png':`file://${root}/image/profile.png`});assert.equal(prepared.expectedExtractedFiles,2);
 const another=prepareOwnedAssetNamespace(archive,{serialNo:'fixture-device'});assert.notEqual(another.manifest.namespace,root);assert.match(another.manifest.namespace,/^ultra-craft\//);
 for(const invalid of ['image',`${root}/..`,`${root}/child`,root.toUpperCase(),'/'+root,root+'%2f..','ultra-craft/not-owned'])assert.throws(()=>prepareOwnedAssetNamespace(archive,{serialNo:'fixture-device',ownedNamespace:invalid}),/namespace/);
 assert.throws(()=>prepareOwnedAssetNamespace(createBoundedZip(new Map()),{serialNo:'fixture-device'}),/at least one/);
});
test('cleanup targets only the owned namespace and includes exact reversible archive bytes',async()=>{
 const {archive,prepared,receipt,references}=await fixture();const plan=planOwnedAssetNamespaceCleanup(prepared.manifest,archive,{serialNo:'fixture-device',receipt,references});
 assert.equal(plan.cleanup.subDir,root);assert.equal(plan.cleanup.isFull,true);assert.equal(readBoundedZip(plan.cleanup.archive).size,0);assert.equal(plan.cleanup.expectedExtractedFiles,0);assert.equal(plan.restore.subDir,root);assert.deepEqual(plan.restore.archive,archive);assert.equal(plan.restore.expectedExtractedFiles,2);assert.equal(plan.hardwareVerified,false);
});
test('cleanup rejects changed identity, provenance, archive, ambiguous receipt and incomplete reference inventories',async()=>{
 const {archive,prepared,receipt,references}=await fixture();const run=(manifest=prepared.manifest,bytes=archive,options={})=>planOwnedAssetNamespaceCleanup(manifest,bytes,{serialNo:'fixture-device',receipt,references,...options});
 assert.throws(()=>run(undefined,undefined,{serialNo:'different-device'}),/manifest/);
 assert.throws(()=>run({...prepared.manifest,assets:[]}),/manifest/);assert.throws(()=>run({...prepared.manifest,namespace:'image'}),/namespace/);
 const altered=Buffer.from(archive);altered[40]^=1;assert.throws(()=>run(undefined,altered));
 for(const patch of [{status:'pending'},{extractedFiles:0},{namespace:'image'},{archiveSha256:'0'.repeat(64)}])assert.throws(()=>run(undefined,undefined,{receipt:{...receipt,...patch}}),/receipt/);
 for(const refs of [{current:[],applied:[]},{current:[],applied:[],recovery:undefined},{current:[],applied:[],recovery:[],other:[]}])assert.throws(()=>run(undefined,undefined,{references:refs}),/configuration|JSON/);
});
test('cleanup protects known and opaque references in current, applied and rollback state',async()=>{
 const {archive,prepared,receipt,references}=await fixture();const run=refs=>planOwnedAssetNamespaceCleanup(prepared.manifest,archive,{serialNo:'fixture-device',receipt,references:refs});
 for(const name of ['current','applied','recovery'])for(const ref of [{icon:`file://${root}/image/button.png`},{opaque:`prefix ${root} suffix`},{[root]:true}])assert.throws(()=>run({...references,[name]:[ref]}),/still referenced/);
 const cycle={};cycle.self=cycle;assert.throws(()=>run({...references,recovery:cycle}),/cycle/);assert.throws(()=>run({...references,recovery:new Uint8Array([1])}),/JSON/);
});

test('cleanup inspects long retained histories without dropping snapshots or the final reference',async()=>{
 const {archive,prepared,receipt,references}=await fixture();
 const history=Array.from({length:90},()=>Array.from({length:1500},()=>({opaque:'retained'})));
 const run=()=>planOwnedAssetNamespaceCleanup(prepared.manifest,archive,{serialNo:'fixture-device',receipt,references:{...references,recovery:history}});
 assert.equal(run().removedImages,2);
 history.at(-1).at(-1).opaque=`file://${root}/image/button.png`;assert.throws(run,/still referenced/);
 history.at(-1).at(-1).opaque='retained';history.push(Array(1000001).fill(null));assert.throws(run,/inspection limit/);
});
