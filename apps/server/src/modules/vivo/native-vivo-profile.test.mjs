import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {copyFile,mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {deflateSync} from 'node:zlib';
import {removeNativeProfileModule} from '../hardware/profile-module-scope.mjs';
import {addNativeWiredModules} from '../hardware/native-module-onboarding.mjs';
import {prepareNativeModuleChange,reviewNativeModulePreparation} from '../hardware/native-module-preparation.mjs';
import {crc32} from '../workspace/native-assets.mjs';
import {nativePreviewAsset} from '../workspace/native-preview.mjs';
import {nativeProfileDeletionReview,removeNativeProfile} from '../workspace/native-profile-lifecycle.mjs';
import {prepareNativeVivoArchive} from './native-vivo-archive.mjs';
import {stageVivoDeployment,vivoDeploymentPayload} from './native-vivo-deployment.mjs';
import {editNativeVivoLayers} from './native-vivo-edit.mjs';
import {nativeVivoLayerReview} from './native-vivo-layers.mjs';
import {reviewLocalVivoChanges,saveLocalVivoChanges} from './native-vivo-local.mjs';

const moduleId = 3, home = 1, work = 2;
const attachmentPrefix = profileId => `ultra-craft/vivo/profile_${profileId}/`;

function icon(red,green,blue) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1);
  header.writeUInt32BE(1,4);
  header[8] = 8;
  header[9] = 6;
  function chunk(type,data) {
    const bytes = Buffer.alloc(data.length+12);
    bytes.writeUInt32BE(data.length);
    bytes.write(type,4);
    data.copy(bytes,8);
    bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)),bytes.length-4);
    return bytes;
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.from([0,red,green,blue,255]))),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}

const originalButton = {operation:'save-button',layerId:1,name:'Original',iconScalePercent:50,iconPng:icon(255,0,0)};
const blueButton = {...originalButton,buttonId:101,name:'Blue',iconPng:icon(0,0,255)};
const greenButton = {...originalButton,buttonId:101,name:'Green',iconPng:icon(0,255,0)};

function read(path,operation) {
  const db = new DatabaseSync(path,{readOnly:true});
  try { return operation(db); } finally { db.close(); }
}

const data = path => read(path,db => JSON.parse(db.prepare("SELECT data FROM json_store WHERE id=? AND type='module'").get(moduleId).data));
const files = path => read(path,db => db.prepare('SELECT file_name,data FROM file_store WHERE owner_id=? ORDER BY file_name').all(moduleId));
const archive = (path,profileId) => prepareNativeVivoArchive(path,moduleId,profileId).archive;
const revision = async path => createHash('sha256').update(await readFile(path)).digest('hex');
const editInput = (profileId,rev,layerChanges) => ({operation:'vivo',moduleId,profileId,revision:rev,confirmLocal:true,layerChanges});

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(),'vivo-profile-displays-'));
  t.after(() => rm(directory,{recursive:true,force:true}));
  const baseline = join(directory,'baseline.umpf'), current = join(directory,'working.umpf');
  const db = new DatabaseSync(baseline);
  db.exec(`
    CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);
    CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB,UNIQUE(owner_id,file_name));
  `);
  const put = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  for (const [id,name] of [[home,'Home'],[work,'Work']]) {
    put.run(id,'profile',String(id===home),JSON.stringify({name,icon:'',preferred:id===home,showName:false}),'{}',id);
  }
  put.run(moduleId,'module',null,JSON.stringify({name:'Vivo',sn:'0011223344556677',productId:268435459,
    gatewayType:'can',netId:3,workMode:0,extraConfig:null}),JSON.stringify({netConfig:{ssid:'private-ssid',password:'private-pass'},
    dataConfig:{layers:[{id:1,uniqueId:'original',name:'Original',default:true,widgets:[]}]},opaque:{retain:true}}),0);
  db.close();
  editNativeVivoLayers(baseline,moduleId,[originalButton]);
  await copyFile(baseline,current);
  return {baseline,current,directory};
}

test('preview and save isolate Vivo images and layers by profile and preserve legacy fallback', async t => {
  const {baseline,current} = await fixture(t);
  const before = await readFile(current), base = data(baseline), originalArchive = archive(baseline);
  const input = editInput(work,await revision(current),[blueButton,{operation:'add',name:'Work only'}]);
  const preview = await prepareNativeModuleChange(current,input);
  assert.deepEqual(preview.layers.map(layer => layer.name),['Original','Work only']);
  assert.deepEqual(await readFile(current),before);
  await saveLocalVivoChanges(current,baseline,input);
  assert.deepEqual(data(current).dataConfig,base.dataConfig);
  assert.deepEqual(data(current).netConfig,base.netConfig);
  assert.deepEqual(data(current).opaque,base.opaque);
  assert.deepEqual(archive(current),originalArchive);
  assert.deepEqual(archive(current,home),originalArchive);
  assert.notDeepEqual(archive(current,work),originalArchive);
  assert.equal(nativeVivoLayerReview(current,work)[0].layers[1].name,'Work only');
  assert.equal(reviewNativeModulePreparation(current,home).modules[0].vivo.layers.length,1);
  assert.equal(reviewLocalVivoChanges(current,baseline,home).pending,false);
  assert.equal(reviewLocalVivoChanges(current,baseline,work).pending,true);

  await saveLocalVivoChanges(current,baseline,editInput(home,await revision(current),[greenButton]));
  const homeArchive = archive(current,home);
  assert.notDeepEqual(homeArchive,archive(current,work));
  const previewInput = {kind:'vivo',id:moduleId,buttonId:101,pressed:true};
  const workPreview = nativePreviewAsset(current,{...previewInput,profileId:work});
  assert.deepEqual(workPreview,Buffer.from(files(current).find(file => file.file_name === `${attachmentPrefix(work)}widget/101/pressedIcon`).data));
  assert.notDeepEqual(workPreview,nativePreviewAsset(current,{...previewInput,profileId:home}));
  assert.throws(() => nativePreviewAsset(current,{...previewInput,profileId:99}),/Unknown profile/);
  assert.deepEqual(files(current).filter(file => !file.file_name.startsWith('ultra-craft/')),files(baseline));
  assert.equal(files(current).filter(file => file.file_name.startsWith(attachmentPrefix(work))).length,3);
  const withHomeBinding = {...data(current),profiles:{profile_1:{opaque:true}}};
  const db = new DatabaseSync(current);
  db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(withHomeBinding),moduleId);
  db.close();
  await saveLocalVivoChanges(current,baseline,{...editInput(work,await revision(current)),discardLocal:true});
  assert.deepEqual(archive(current,work),originalArchive);
  assert.deepEqual(archive(current,home),homeArchive);
  assert.equal(reviewLocalVivoChanges(current,baseline,work).pending,false);
  assert.equal(reviewLocalVivoChanges(current,baseline,home).pending,true);
  assert.deepEqual(data(current).profiles,withHomeBinding.profiles);
  assert.equal(files(current).filter(file => file.file_name.startsWith(attachmentPrefix(work))).length,0);
});

test('Vivo button removal clears only its owning profile binding and restores it on scoped discard', async t => {
  const {baseline,current} = await fixture(t);
  const saved = data(baseline);
  const widget = saved.dataConfig.layers[0].widgets[0];
  const action = {type:'CHANGE_PROFILE',id:'profile_1',values:[]};
  const owner = {[widget.uniqueId]:{click:{enabled:true,actionList:[{deployData:action}],promptText:'Home',promptEnabled:true,promptDialogBg:''}},
    deployConfig:[{keyCode:101,widgetType:1,singleClick:{actions:[action],name:'Home',show:true,icon:''}}]};
  saved.profiles = {profile_1:owner,profile_2:owner};
  const db = new DatabaseSync(baseline);
  db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(saved),moduleId);
  db.close();
  await copyFile(baseline,current);
  const change = {operation:'remove-button',layerId:1,buttonId:101};
  const result = await saveLocalVivoChanges(current,baseline,editInput(work,await revision(current),[change]));
  assert.deepEqual(result.bindingCleanup,{buttons:1,profileCount:1});
  assert.deepEqual(data(current).profiles,{profile_1:owner,profile_2:{deployConfig:[]}});
  assert.deepEqual(archive(current,home),archive(baseline));
  assert.equal(files(current).length,3);
  await saveLocalVivoChanges(current,baseline,{...editInput(work,await revision(current)),discardLocal:true});
  assert.deepEqual(data(current),saved);
  assert.deepEqual(files(current),files(baseline));
});

test('scoped deployment stages only the selected archive while preserving portable profile resources', async t => {
  const {baseline,current,directory} = await fixture(t);
  await saveLocalVivoChanges(current,baseline,editInput(work,await revision(current),[blueButton]));
  const staging = join(directory,'staging.umpf');
  const staged = await stageVivoDeployment(current,baseline,moduleId,staging,{profileId:work});
  assert.deepEqual(staged.previous.archive,archive(baseline));
  assert.deepEqual(staged.candidate.archive,archive(current,work));
  const payload = vivoDeploymentPayload(staging,moduleId,work);
  assert.deepEqual(payload.archive,staged.candidate.archive);
  assert.deepEqual(payload.gateway,staged.gateway);
  assert.deepEqual(data(staging),data(current));
  assert.deepEqual(files(staging),files(current));
  assert.deepEqual(archive(staging,home),archive(baseline));
});

test('detaching a Vivo or deleting its profile prunes only the corresponding scoped display', async t => {
  const {baseline,current} = await fixture(t);
  await saveLocalVivoChanges(current,baseline,editInput(home,await revision(current),[greenButton]));
  await saveLocalVivoChanges(current,baseline,editInput(work,await revision(current),[blueButton]));
  const homeArchive = archive(current,home);
  const detached = removeNativeProfileModule(current,{profileId:work,moduleId,confirm:true});
  assert.equal(detached.ownedAttachmentCount,3);
  assert.deepEqual(archive(current,home),homeArchive);
  assert.deepEqual(archive(current,work),archive(baseline));
  assert.throws(() => nativePreviewAsset(current,{kind:'vivo',id:moduleId,buttonId:101,profileId:work}),/Add this module/);
  await assert.rejects(saveLocalVivoChanges(current,baseline,editInput(work,await revision(current),[blueButton])),/Add this module/);
  const added = addNativeWiredModules(current,{profileId:work,discoveries:[{act:30102,code:200,data:{
    interfaceType:'can',serialNumber:'0011223344556677',productId:268435459,netId:3,workMode:0,
  }}]});
  assert.equal(added.added[0].id,moduleId);
  assert.deepEqual(added.previousGateway,added.nextGateway);
  assert.equal(nativeVivoLayerReview(current,work)[0].layers[0].widgets.length,0);
  assert.deepEqual(archive(current,home),homeArchive);
  assert.deepEqual(archive(current),archive(baseline));
  await saveLocalVivoChanges(current,baseline,editInput(work,await revision(current),[originalButton]));
  assert.equal(nativeProfileDeletionReview(current,work).allowed,true);
  removeNativeProfile(current,{id:work});
  assert.deepEqual(archive(current,home),homeArchive);
  assert.deepEqual(archive(current),archive(baseline));
  assert.equal(files(current).filter(file => file.file_name.startsWith(attachmentPrefix(work))).length,0);
});
