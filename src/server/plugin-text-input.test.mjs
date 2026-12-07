import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';import {createNativeTextInput} from './plugin-text-input.mjs';import {normalizePluginAction,validPluginText} from './plugin-actions.mjs';
test('text contract rejects controls, invalid Unicode, oversized strings and unknown host schema',()=>{
 for(const text of ['','a'.repeat(21),'hi\n','\u0000','\u0085','\u2028','\ud800'])assert.equal(validPluginText(text),false);
 for(const text of ['😊','❤️',"'\\`$()<>;&"])assert.equal(validPluginText(text),true);
 assert.equal(normalizePluginAction({action:'inputText',params:{text:'😊',extra:1}}),null);assert.equal(normalizePluginAction({action:'unsupportedAction',params:{cmd:'x'}}),null);
});
test('native text helper passes only constant argv and Unicode stdin, reports permission errors without text',async()=>{
 const calls=[];let code=0;const native=createNativeTextInput({platform:'darwin',path:'/fixed/helper',spawnImpl:(file,args,options)=>{const child=new EventEmitter();child.stdin=new EventEmitter();child.stdin.end=text=>{calls.push({file,args,options,text});queueMicrotask(()=>child.emit('close',code));};child.kill=()=>{};return child;}});
 await native.check();await native.input("😊'`$()");assert.deepEqual(calls.map(c=>c.args),[['--check'],[]]);assert.equal(calls[1].text,"😊'`$()");assert.deepEqual(calls[1].options.stdio,['pipe','ignore','ignore']);assert.equal(calls[1].options.shell,undefined);
 code=77;await assert.rejects(native.input('secret'),error=>error.message.includes('Accessibility')&&!error.message.includes('secret'));
 await assert.rejects(native.input('no\n'),/Unsupported/);assert.equal(calls.length,3);
 const unsupported=createNativeTextInput({platform:'linux',spawnImpl:()=>assert.fail('must not spawn')});await assert.rejects(unsupported.check(),/only on macOS/);
});
