import test from 'node:test';import assert from 'node:assert/strict';
import{createApp}from'./index.mjs';import{readConfig}from'./config.mjs';
test('Weather local route uses workspace edits, protects origins and redacts failures',async t=>{
 const calls=[],workspace={edit:async(action,input)=>{calls.push({action,input});if(input.apiKey==='fixture-error-key')throw Error('provider rejected fixture-error-key');return {weather:{configured:true,applyAvailable:false}};}};
 const server=createApp(readConfig({NATIVE_PROJECT_FILE:'fixture'}),{nativeWorkspace:workspace});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));const base=`http://127.0.0.1:${server.address().port}`;
 const send=(body,origin=base)=>fetch(base+'/api/workspace/configure-weather',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),input={revision:'r',apiKey:'fixture-good-key',isUnitFahrenheit:true,confirmLocal:true};
 assert.equal((await send(input,'https://foreign.example')).status,403);assert.equal(calls.length,0);const saved=await send(input);assert.equal(saved.status,200);assert.deepEqual(calls,[{action:'configure-weather',input}]);assert.equal((await saved.text()).includes('fixture-good-key'),false);
 const failed=await send({...input,apiKey:'fixture-error-key'});assert.equal(failed.status,400);assert.equal((await failed.text()).includes('fixture-error-key'),false);assert.equal((await fetch(base+'/weather-settings.mjs')).status,200);
});
