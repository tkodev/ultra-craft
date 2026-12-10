import {createMacVolume,normalizeVolumeRequest} from './host-volume.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execFileAsync=promisify(execFile);
import {normalizePluginAction,pluginActionKey} from './plugin-actions.mjs';
import {createNativeTextInput,textPermissionMessage} from './plugin-text-input.mjs';
import {createHostExecutor} from './plugin-host-executor.mjs';

export function createPluginRuntime({device,allowedUrls,allowedActions,serialNo,heartbeatMs=20000,now=Date.now,peerCheck=async()=>{},allowedVolume=async()=>false,macVolume=createMacVolume(),textInput=createNativeTextInput(),hostExecutor=createHostExecutor(),openUrl=url=>execFileAsync('/usr/bin/open',[url],{timeout:10000})}) {
  let session, starting, unsubscribe, lastResult=null, running=false,generation=0,heartbeat,textEntryEnabled=false,localFilesEnabled=false,commandsEnabled=false,volumeEnabled=false;
  const actions=async()=>allowedActions?await allowedActions():(await allowedUrls()).map(url=>({action:'openBrowser',params:{url}}));
  const seen=new Set(),pending=new Set(),queue=[],recent=[],volumeRecent=[];
  async function drain(){
    if(running)return;running=true;
    try{while(queue.length){
      const {message,action,connection,current}=queue.shift();
      try{
        if(connection.closed||current!==generation)continue;
        const volume=['GET_VOLUME','SET_VOLUME'].includes(action.action);
        const permitted=volume?await allowedVolume():new Set((await actions()).map(pluginActionKey).filter(Boolean));
        if(connection.closed||current!==generation)continue;
        if(volume?!(volumeEnabled&&permitted===true):!enabled(action.action,textEntryEnabled,localFilesEnabled,commandsEnabled)||!permitted.has(pluginActionKey(action))){connection.reply(message,403);continue;}
        await peerCheck();if(connection.closed||current!==generation)continue;
        const starts=volume?volumeRecent:recent,time=now();while(starts.length&&(time-starts[0]>=30000||time<starts[0]))starts.shift();
        if(starts.length>=(volume?120:20)){connection.reply(message,429);lastResult='Mac action rate limit reached. Wait before trying again.';continue;}
        starts.push(time);
        if(volume){const payload=await macVolume(action);if(connection.closed||current!==generation)continue;connection.reply(message,200,{type:action.action,payload});if(action.action==='SET_VOLUME'){seen.add(message.id);lastResult='Set Mac output volume from the applied Knob binding.';}if(seen.size>200)seen.delete(seen.values().next().value);continue;}
        connection.reply(message);seen.add(message.id);if(seen.size>200)seen.delete(seen.values().next().value);
        if(action.action==='openBrowser'){await openUrl(action.params.url);lastResult='Opened the configured website on this Mac.';}
        else if(action.action==='inputText'){await textInput.input(action.params.text);lastResult='Posted the configured text to the focused Mac app. Check the field; some apps ignore Unicode keyboard events.';}
        else{await hostExecutor(action);lastResult=action.action==='execCmd'?'The configured command completed.':'Opened the configured file or app on this Mac.';}
      }catch(error){if(['HOST_PEER_ACTIVE','HOST_PEER_CHECK'].includes(error?.code)){connection.reply(message,409);stop();lastResult=error.message;continue;}if(['GET_VOLUME','SET_VOLUME'].includes(action.action)){if(!connection.closed&&current===generation)connection.reply(message,503);lastResult='Mac output volume is unavailable.';continue;}lastResult=action.action==='inputText'?`Could not post the configured text. ${textPermissionMessage}`:action.action==='execCmd'?'The configured command failed or exceeded its execution limit.':action.action==='openBrowser'?'Could not open the configured website on this Mac.':'Could not open the configured path on this Mac.';}
      finally{pending.delete(message.id);}
    }}finally{running=false;}
  }
  const enabled=(action,textEntry,localFiles,commands)=>action==='openBrowser'||action==='inputText'&&textEntry||['openFile','startApp'].includes(action)&&localFiles||action==='execCmd'&&commands;
  function stop(){generation++;clearTimeout(heartbeat);unsubscribe?.();session?.close();session=null;unsubscribe=null;queue.length=0;pending.clear();textEntryEnabled=false;localFilesEnabled=false;commandsEnabled=false;volumeEnabled=false;}
  return {
    status(){return {enabled:Boolean(session&&!session.closed),working:running,textEntryEnabled,localFilesEnabled,commandsEnabled,volumeEnabled,lastResult};},
    async start({textEntry=false,localFiles=false,commands=false,volume=false}={}){
      if([textEntry,localFiles,commands,volume].some(value=>typeof value!=='boolean'))throw new Error('Invalid host-action option');
      if(session&&!session.closed&&textEntry===textEntryEnabled&&localFiles===localFilesEnabled&&commands===commandsEnabled&&volume===volumeEnabled)return this.status();
      if(starting)return starting;
      if(session&&!session.closed)stop();
      const current=generation;
      starting=(async()=>{
        await peerCheck();
        if(volume&&await allowedVolume()!==true)throw new Error('Apply a Knob Mac-volume binding before enabling volume control.');
        if(!volume&&!(await actions()).some(a=>normalizePluginAction(a)&&enabled(a.action,textEntry,localFiles,commands)))throw new Error('Apply a supported Mac action first, then enable its matching action type.');
        if(textEntry)await textInput.check();
        const identity=typeof serialNo==='function'?await serialNo():serialNo;
        const connection=await device.openEvents(identity?{serialNo:identity}:undefined);
        if(current!==generation){connection.close();return this.status();}
        session=connection;textEntryEnabled=textEntry;localFilesEnabled=localFiles;commandsEnabled=commands;volumeEnabled=volume;
        const keepAlive=async()=>{
          if(connection.closed||current!==generation)return;
          try{await connection.request(20,null);}
          catch{connection.close();lastResult='Host action connection lost. Enable actions again after reconnecting.';return;}
          if(!connection.closed&&current===generation){heartbeat=setTimeout(keepAlive,heartbeatMs);heartbeat.unref?.();}
        };
        heartbeat=setTimeout(keepAlive,heartbeatMs);heartbeat.unref?.();
        unsubscribe=connection.subscribe(message=>{
          if(message.act!==1000000)return;
          const data=message.data,isVolume=['GET_VOLUME','SET_VOLUME'].includes(data?.type),action=isVolume?normalizeVolumeRequest(message):normalizePluginAction(data?.payload);
          if(data?.type!=='PC_CONTROL'&&!isVolume)return;
          if(!action||(isVolume?!volumeEnabled:!enabled(action.action,textEntryEnabled,localFilesEnabled,commandsEnabled))){connection.reply(message,403);return;}
          if(pending.has(message.id)){if(!isVolume)connection.reply(message);return;}
          if(seen.has(message.id)){connection.reply(message);return;}
          if(queue.length>=20){connection.reply(message,429);lastResult='Mac action queue is full. Wait before trying again.';return;}
          pending.add(message.id);queue.push({message,action,connection,current});void drain();
        });
        return this.status();
      })().finally(()=>{starting=null;});
      return starting;
    },
    stop(){stop();return this.status();},
    close:stop,
  };
}
