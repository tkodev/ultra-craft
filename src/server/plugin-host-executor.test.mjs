import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePluginAction} from './plugin-actions.mjs';
import {createHostExecutor} from './plugin-host-executor.mjs';

test('Mac action contracts reject ambiguous paths, extra fields, malformed strings and unrecognized launch modes',()=>{
 const valid=[{action:'openFile',params:{path:'/tmp/a $(touch nope).txt'}},{action:'startApp',params:{path:'/Applications/Test.app',launchMode:2}},{action:'execCmd',params:{cmd:'printf hello'}}];
 for(const payload of valid)assert.deepEqual(normalizePluginAction(payload),payload);
 for(const payload of [
  {action:'openFile',params:{path:'https://example.com'}},{action:'openFile',params:{path:'~/Desktop'}},{action:'openFile',params:{path:'//server/share'}},{action:'openFile',params:{path:'/tmp/\nfoo'}},
  {action:'openFile',params:{path:'/tmp/a',cmd:'other'}},{action:'startApp',params:{path:'/tmp/a',launchMode:0}},{action:'startApp',params:{path:'/Applications/A.app',launchMode:1}},
  {action:'execCmd',params:{cmd:' '}},{action:'execCmd',params:{cmd:'x'.repeat(4097)}},{action:'execCmd',params:{cmd:'a\nb'}},{action:'execCmd',params:{cmd:'\ud800'}},
 ])assert.equal(normalizePluginAction(payload),null);
});

test('path actions use literal arguments and commands use a bounded non-login shell without exposing output',async()=>{
 const calls=[],inspect=async()=>({isFile:()=>true,isDirectory:()=>true}),run=async(...args)=>{calls.push(args);return {stdout:'private',stderr:'private'};};
 const execute=createHostExecutor({run,inspect,platform:'darwin'}),path='/tmp/a "$(touch nope)".txt';
 assert.equal(await execute({action:'openFile',params:{path}}),undefined);
 assert.deepEqual(calls[0].slice(0,2),['/usr/bin/open',[path]]);
 for(const launchMode of [0,2])await execute({action:'startApp',params:{path:'/Applications/Notes.app',launchMode}});
 assert.deepEqual(calls[1].slice(0,2),['/usr/bin/open',['-n','/Applications/Notes.app']]);
 assert.deepEqual(calls[2].slice(0,2),['/usr/bin/open',['/Applications/Notes.app']]);
 await execute({action:'execCmd',params:{cmd:'printf hello'}});assert.deepEqual(calls.at(-1).slice(0,2),['/bin/zsh',['-f','-c','printf hello']]);
 assert.equal(calls.at(-1)[2].timeout,10000);assert.equal(calls.at(-1)[2].maxBuffer,65536);
 await assert.rejects(createHostExecutor({platform:'linux',run})({action:'execCmd',params:{cmd:'true'}}),/Unsupported/);
 await assert.rejects(createHostExecutor({platform:'darwin',run,inspect:async()=>({isFile:()=>true,isDirectory:()=>false})})({action:'startApp',params:{path:'/tmp/file.app',launchMode:0}}),/unavailable/);
 assert.equal(calls.length,4);
});
