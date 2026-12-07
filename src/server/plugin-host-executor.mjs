import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {normalizePluginAction} from './plugin-actions.mjs';

export function createHostExecutor({run=promisify(execFile),inspect=stat,platform=process.platform}={}) {
 return async payload=>{
  const action=normalizePluginAction(payload);
  if(platform!=='darwin'||!action||!['openFile','startApp','execCmd'].includes(action.action))throw Error('Unsupported Mac action');
  const options={timeout:10000,maxBuffer:65536,cwd:homedir()};
  if(action.action==='execCmd'){
   await run('/bin/zsh',['-f','-c',action.params.cmd],options);
  }else{
   const info=await inspect(action.params.path);
   if(action.action==='startApp'?!info.isDirectory():!info.isFile()&&!info.isDirectory())throw Error('Configured path is unavailable');
   // An absolute argument cannot become an open option or a shell expression.
   // Desktop mode 0 is New Instance; mode 2 activates/reuses one instance.
   const args=action.action==='startApp'&&action.params.launchMode===0?['-n',action.params.path]:[action.params.path];
   await run('/usr/bin/open',args,options);
  }
 };
}
