import test from 'node:test';import assert from 'node:assert/strict';import {createHostPeerCheck} from './host-runtime-peer.mjs';
test('host peer check only inspects UltraWorkspace connections and fails closed on unavailable inspection',async()=>{
 const calls=[],run=async(...args)=>{calls.push(args);return{stdout:'123\n'};};await assert.rejects(createHostPeerCheck({platform:'darwin',run})(),/Quit UltraWorkspace/);assert.deepEqual(calls[0].slice(0,2),['/usr/sbin/lsof',['-nP','-a','-c','UltraWork','-iTCP:7431','-sTCP:ESTABLISHED','-t']]);
 await createHostPeerCheck({platform:'darwin',run:async()=>{throw{code:1,stdout:'',stderr:''};}})();
 for(const error of [{code:'ETIMEDOUT'},{code:1,stderr:'private error'}])await assert.rejects(createHostPeerCheck({platform:'darwin',run:async()=>{throw error;}})(),e=>e.code==='HOST_PEER_CHECK'&&!e.message.includes('private'));
 await createHostPeerCheck({platform:'linux',run:async()=>assert.fail('non-Mac inspection')})();
});
