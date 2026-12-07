import test from 'node:test';import assert from 'node:assert/strict';import{Window}from'happy-dom';
import{weatherSettingsPanel}from'./weather-settings.mjs';
const weather={available:true,configured:true,isUnitFahrenheit:false,reason:'Local only'};
test('Weather form never hydrates a stored key and saves units without replacing it',t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const calls=[],panel=weatherSettingsPanel({weather,save:value=>calls.push(value)});document.body.append(panel);
 const key=panel.querySelector('input[type=password]'),boxes=panel.querySelectorAll('input[type=checkbox]'),button=panel.querySelector('button');assert.equal(key.value,'');assert.equal(button.disabled,true);assert.match(panel.textContent,/Exported .umpf files include the API key/);
 panel.querySelector('select').value='true';boxes[1].checked=true;boxes[1].dispatchEvent(new window.Event('change'));button.click();assert.deepEqual(calls,[{isUnitFahrenheit:true,confirmLocal:true}]);
 key.value='new-fixture-key';button.click();assert.equal(calls[1].apiKey,'new-fixture-key');assert.equal(key.value,'');boxes[0].checked=true;boxes[0].dispatchEvent(new window.Event('change'));button.click();assert.deepEqual(calls[2],{isUnitFahrenheit:true,confirmLocal:true,clearKey:true});assert.equal(key.disabled,true);
});
test('Weather fields are locked during recovery; unsupported records have no controls',t=>{
 const window=new Window();globalThis.document=window.document;t.after(()=>{delete globalThis.document;window.happyDOM.abort();});const locked=weatherSettingsPanel({weather,locked:true,save:()=>assert.fail('locked')});for(const field of locked.querySelectorAll('input,select,button'))assert.equal(field.disabled,true);const unavailable=weatherSettingsPanel({weather:{available:false,reason:'<script>bad</script>'},save:()=>assert.fail('unsupported')});assert.equal(unavailable.querySelector('input'),null);assert.equal(unavailable.querySelector('script'),null);
});
