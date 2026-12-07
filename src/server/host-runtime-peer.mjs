import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

// CoreBAR broadcasts host actions to every connected desktop listener.
export function createHostPeerCheck({run=promisify(execFile),platform=process.platform}={}){
 return async()=>{
  if(platform!=='darwin')return;
  let output;
  try{output=(await run('/usr/sbin/lsof',['-nP','-a','-c','UltraWork','-iTCP:7431','-sTCP:ESTABLISHED','-t'],{timeout:3000,maxBuffer:4096})).stdout;}
  catch(error){if(error.code===1&&!error.stdout&&!error.stderr)return;throw Object.assign(Error('Could not check for another desktop listener. Mac actions remain stopped.'),{code:'HOST_PEER_CHECK'});}
  if(output?.trim())throw Object.assign(Error('Quit UltraWorkspace before enabling Mac actions. Connected desktop listeners can execute the same action twice.'),{code:'HOST_PEER_ACTIVE'});
 };
}
