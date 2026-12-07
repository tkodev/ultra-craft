import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {configureNativeWeather,reviewNativeWeatherConfig} from './native-weather-config.mjs';
async function fixture(t){const dir=await mkdtemp(join(tmpdir(),'weather-config-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'test.umpf'),db=new DatabaseSync(path);db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'integration','keep',JSON.stringify({integType:'other',unknown:true}),JSON.stringify({secret:'unrelated'}),4);db.close();return path;}
const read=path=>{const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare('SELECT * FROM json_store ORDER BY id').all();}finally{db.close();}};
const input={apiKey:'fixture-key',isUnitFahrenheit:false,confirmLocal:true};
test('Weather authoring mirrors the desktop integration shape without returning credentials',async t=>{
 const path=await fixture(t),before=read(path)[0];assert.equal(reviewNativeWeatherConfig(path).configured,false);
 const review=configureNativeWeather(path,input);assert.equal(review.configured,true);assert.equal(review.applyAvailable,false);assert.equal(review.deviceStatus,'not-verified');assert.equal(JSON.stringify(review).includes(input.apiKey),false);
 const rows=read(path);assert.deepEqual(rows[0],before);assert.deepEqual(JSON.parse(rows[1].columns),{integType:'accuWeather'});assert.deepEqual(JSON.parse(rows[1].data),{apiKey:'fixture-key',isUnitFahrenheit:false,needToDeploy:true,deployData:{packageName:'com.ultrabar.weather',config:{apiKey:'fixture-key',metric:true}}});
});
test('unit-only edits keep keys and opaque fields; explicit local clear updates both copies',async t=>{
 const path=await fixture(t);configureNativeWeather(path,input);const db=new DatabaseSync(path),row=read(path)[1],data=JSON.parse(row.data);data.unknown={keep:true};data.deployData.future=7;data.deployData.config.future=8;db.prepare('UPDATE json_store SET data=? WHERE id=?').run(JSON.stringify(data),row.id);db.close();
 const review=configureNativeWeather(path,{isUnitFahrenheit:true,confirmLocal:true});assert.equal(review.isUnitFahrenheit,true);const updated=read(path)[1];assert.equal(updated.id,row.id);const changed=JSON.parse(updated.data);assert.equal(changed.apiKey,'fixture-key');assert.equal(changed.deployData.config.metric,false);assert.deepEqual(changed.unknown,{keep:true});assert.equal(changed.deployData.future,7);assert.equal(changed.deployData.config.future,8);
 configureNativeWeather(path,{clearKey:true,isUnitFahrenheit:true,confirmLocal:true});const cleared=JSON.parse(read(path)[1].data);assert.equal(cleared.apiKey,'');assert.equal(cleared.deployData.config.apiKey,'');assert.equal(cleared.needToDeploy,false);assert.equal(reviewNativeWeatherConfig(path).configured,false);
});
test('malformed, inconsistent and duplicate Weather rows remain unmodified',async t=>{
 for(const mutation of ['duplicate','mismatch','invalid']){
  const path=await fixture(t);configureNativeWeather(path,input);const db=new DatabaseSync(path),row=read(path)[1];if(mutation==='duplicate')db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(3,row.type,null,row.columns,row.data,1);else{const data=JSON.parse(row.data);data.deployData.config.apiKey='other';db.prepare('UPDATE json_store SET data=? WHERE id=?').run(mutation==='invalid'?'invalid-fixture-secret':JSON.stringify(data),row.id);}db.close();
  const before=await readFile(path);const view=reviewNativeWeatherConfig(path);assert.equal(view.available,false);assert.equal(JSON.stringify(view).includes('fixture'),false);assert.throws(()=>configureNativeWeather(path,input));assert.deepEqual(await readFile(path),before);
 }
});
test('invalid input and missing acknowledgement cannot alter Weather settings',async t=>{
 const path=await fixture(t),before=await readFile(path);for(const change of [{confirmLocal:false},{apiKey:''},{apiKey:'a\nb'},{apiKey:23},{apiKey:'x'.repeat(513)},{isUnitFahrenheit:'false'},{clearKey:true},{clearKey:1}])assert.throws(()=>configureNativeWeather(path,{...input,...change}));assert.deepEqual(await readFile(path),before);
});
