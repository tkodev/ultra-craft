import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {copyFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {setNativeProfileModuleIncluded} from '../hardware/profile-module-scope.mjs';
import {editNativeVivoLayers} from '../vivo/native-vivo-edit.mjs';
import {vivoDeploymentPayload} from '../vivo/native-vivo-deployment.mjs';
import {planProfileDevices,profileGateway,sendProfileDisplay,sendProfileGateway,verifyProfileDisplayBaseline} from './profile-device-sync.mjs';

const home = 1, work = 2, first = 11, second = 12;
const serials = {11:'000000000000001A',12:'000000000000001B'};
const hostSerial = 'test-host';
const endpoint = (gateway,moduleId) => gateway.data.canGateway.endpoints.find(item => item.uid === String(moduleId));
const sha = archive => createHash('sha256').update(archive).digest('hex');

function project(path,modules) {
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);
    CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);
  `);
  const put = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  for (const [id,name] of [[home,'Home'],[work,'Work']]) {
    put.run(id,'profile',null,JSON.stringify({name,icon:'',preferred:id===home,showName:false}),'{}',id);
  }
  for (const {id,sn = serials[id],productId = 268435459,extraConfig = null,netConfig = {ssid:'',password:''},widgets = []} of modules) {
    put.run(id,'module',null,JSON.stringify({name:`Module ${id}`,sn,productId,gatewayType:'can',netId:id,workMode:0,extraConfig}),
      JSON.stringify(productId===268435459?{netConfig,dataConfig:{layers:[{id:1,uniqueId:`original-${id}`,name:'Home',default:true,widgets}]}}:{}),id);
  }
  db.close();
}

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(),'ultra-profile-device-sync-'));
  t.after(() => rm(directory,{recursive:true,force:true}));
  const fileFor = name => join(directory,`${name}.umpf`);
  return {fileFor,previous:fileFor('previous'),candidate:fileFor('candidate'),installed:fileFor('installed')};
}

async function profilePlan(t) {
  const f = await fixture(t);
  project(f.previous,[{id:first},{id:second,extraConfig:{vendor:{preserved:true}}}]);
  await copyFile(f.previous,f.installed);
  await copyFile(f.previous,f.candidate);
  editNativeVivoLayers(f.installed,first,[{operation:'add',name:'Previously installed'}],home);
  editNativeVivoLayers(f.installed,second,[{operation:'add',name:'Second cube previous display'}],work);
  editNativeVivoLayers(f.candidate,first,[{operation:'add',name:'Work shortcuts'},{operation:'add',name:'Work controls'}],work);
  setNativeProfileModuleIncluded(f.candidate,{profileId:work,moduleId:second,included:false,confirm:true});
  const options = {...f,profileId:work,activate:true,previousSnapshot:'previous',displayRefs:{
    [first]:{snapshot:'installed',profileId:home},[second]:{snapshot:'installed',profileId:work},
  }};
  return {f,options,plan:planProfileDevices(options)};
}

test('a profile switch preserves every other sealed Vivo descriptor in its one gateway request', async t => {
  const {f,options,plan} = await profilePlan(t);
  const firstBefore = vivoDeploymentPayload(f.installed,first,home);
  const secondBefore = vivoDeploymentPayload(f.installed,second,work);
  const firstNext = vivoDeploymentPayload(f.candidate,first,work);
  assert.equal(plan.gatewayChanged,true);
  assert.deepEqual(plan.addedSerials,[]);
  assert.deepEqual(plan.displays.map(display => display.moduleId),[first]);
  assert.deepEqual(plan.displays[0].beforeRef,{snapshot:'installed',profileId:home});
  assert.deepEqual(plan.displays[0].before.archive,firstBefore.archive);
  assert.deepEqual(plan.displays[0].next.archive,firstNext.archive);
  assert.deepEqual(endpoint(plan.beforeGateway,first).extraConfig,endpoint(firstBefore.gateway,first).extraConfig);
  assert.deepEqual(endpoint(plan.gateway,first).extraConfig,endpoint(firstNext.gateway,first).extraConfig);
  assert.deepEqual(endpoint(plan.gateway,second).extraConfig,{
    vendor:{preserved:true},...endpoint(secondBefore.gateway,second).extraConfig,
  });
  assert.deepEqual(endpoint(plan.gateway,second),endpoint(plan.beforeGateway,second));
  assert.deepEqual(profileGateway(f.previous,options.displayRefs,f.fileFor),plan.beforeGateway);
  const inactive = planProfileDevices({...options,activate:false});
  assert.deepEqual(inactive.displays,[]);
  assert.equal(inactive.gatewayChanged,false);
  assert.deepEqual(inactive.gateway,plan.beforeGateway);
});

test('profile device writes only start after the saved Vivo archive matches its cache', async t => {
  const {plan} = await profilePlan(t);
  const calls = [];
  const device = {withSession(task,{serialNo}) {
    assert.equal(serialNo,hostSerial);
    return task({async request(act,data) { calls.push({act,data}); return {code:200}; }},{host:'corebar.test'});
  }};
  const transport = {async verify(input) {
    calls.push({verify:input});
    return {cacheVerified:true,sha256:'mismatch'};
  }};
  await assert.rejects(async () => {
    await verifyProfileDisplayBaseline(plan,{device,serialNo:hostSerial,transport});
    await sendProfileGateway(plan.gateway,{device,serialNo:hostSerial,wait:async () => {}});
    await sendProfileDisplay(plan.displays[0].next,{device,serialNo:hostSerial,transport});
  },/saved Vivo display does not match/);
  assert.deepEqual(calls,[{verify:{host:'corebar.test',serialNo:serials[first],archive:plan.displays[0].before.archive}}]);
});

test('a Vivo upload failure is surfaced without retrying the write', async t => {
  const {plan} = await profilePlan(t);
  const calls = [];
  const device = {withSession(task,{serialNo}) {
    assert.equal(serialNo,hostSerial);
    return task(null,{host:'corebar.test'});
  }};
  const transport = {async upload(input) {
    calls.push(input);
    return {accepted:true,cacheVerified:true,sha256:'mismatch'};
  }};
  const payload = plan.displays[0].next;
  await assert.rejects(sendProfileDisplay(payload,{device,serialNo:hostSerial,transport}),/upload could not be verified/);
  assert.deepEqual(calls,[{host:'corebar.test',serialNo:serials[first],archive:payload.archive}]);
  transport.upload = async ({archive}) => ({accepted:true,cacheVerified:true,sha256:sha(archive)});
  await sendProfileDisplay(payload,{device,serialNo:hostSerial,transport});
});

test('a new empty Vivo can register while a custom display requires an installed baseline', async t => {
  const f = await fixture(t);
  project(f.previous,[]);
  project(f.candidate,[{id:first}]);
  const options = {...f,profileId:work,activate:true,previousSnapshot:'previous'};
  const empty = planProfileDevices(options);
  assert.deepEqual(empty.addedSerials,[serials[first].toLowerCase()]);
  assert.equal(empty.gatewayChanged,true);
  assert.deepEqual(empty.displays,[]);
  editNativeVivoLayers(f.candidate,first,[{operation:'add',name:'Custom layer'}],work);
  assert.throws(() => planProfileDevices(options),/Save the new Vivo connection/);
  assert.deepEqual(planProfileDevices({...options,activate:false}).displays,[]);
});

test('a stale display reference cannot transfer a layout to a different Vivo with the same row ID', async t => {
  const f = await fixture(t);
  project(f.installed,[{id:first}]);
  editNativeVivoLayers(f.installed,first,[{operation:'add',name:'Retired display'}],home);
  project(f.previous,[]);
  project(f.candidate,[{id:first,sn:'000000000000001C'}]);
  const displayRefs = {[first]:{snapshot:'installed',profileId:home}};
  assert.equal(endpoint(profileGateway(f.candidate,displayRefs,f.fileFor),first).extraConfig,null);
  const plan = planProfileDevices({...f,profileId:work,activate:true,previousSnapshot:'previous',displayRefs});
  assert.equal(endpoint(plan.gateway,first).extraConfig,null);
  assert.deepEqual(plan.displays,[]);
});

test('a gateway write requires recoverable network settings for previously connected Vivo cubes', async t => {
  const f = await fixture(t);
  const netConfig = {ssid:'fixture-network',password:'fixture-password'};
  const vivo = {id:first,netConfig};
  const dot = {id:13,productId:268435457,sn:'000000000000001D'};
  project(f.previous,[vivo]);
  project(f.candidate,[vivo,dot]);
  const options = {...f,profileId:work,activate:false,previousSnapshot:'previous'};
  assert.equal(planProfileDevices({...options,candidate:f.previous}).gatewayChanged,false);
  assert.throws(() => planProfileDevices(options),/lacks recoverable Vivo gateway configuration/);

  await copyFile(f.previous,f.installed);
  editNativeVivoLayers(f.installed,first,[{operation:'add',name:'Installed shortcuts'}],home);
  const displayRefs = {[first]:{snapshot:'installed',profileId:home}};
  const plan = planProfileDevices({...options,displayRefs});
  assert.equal(plan.gatewayChanged,true);
  assert.deepEqual(plan.addedSerials,[dot.sn.toLowerCase()]);
  assert.deepEqual(endpoint(plan.beforeGateway,first).extraConfig.netConfig,netConfig);
  assert.deepEqual(endpoint(plan.gateway,first),endpoint(plan.beforeGateway,first));
});

test('a gateway write requires a display descriptor for an existing nonempty Vivo configuration', async t => {
  const f = await fixture(t);
  const vivo = {id:first,widgets:[{id:101,type:1}]};
  project(f.previous,[vivo]);
  project(f.candidate,[vivo,{id:second}]);
  assert.throws(() => planProfileDevices({...f,profileId:work,activate:false,previousSnapshot:'previous'}),
    /lacks recoverable Vivo gateway configuration/);
});
