import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const cooldown=60000;
export function createCorebarMaintenance({device,workspace,directory,operationStatus,now=Date.now}){
 const path=join(directory,'restart.json');let busy=false;
 async function saved(){try{const value=JSON.parse(await readFile(path,'utf8'));if(!Number.isSafeInteger(value.requestedAt)||!['sending','acknowledged','uncertain'].includes(value.state)||typeof value.serialNo!=='string')throw Error('Invalid restart record');return value;}catch(error){if(error.code==='ENOENT')return null;throw error;}}
 async function persist(value){await mkdir(directory,{recursive:true,mode:0o700});const temporary=path+'.'+randomUUID();await writeFile(temporary,JSON.stringify(value),{mode:0o600});await rename(temporary,path);}
 function view(value){const elapsed=value?now()-value.requestedAt:cooldown;return {state:value?.state==='sending'?'uncertain':value?.state??'idle',requestedAt:value?.requestedAt??null,canRestart:!busy&&elapsed>=cooldown,lastResult:value?value.state==='acknowledged'?'Restart acknowledged. CoreBAR will disconnect briefly. Read current settings after its homescreen returns.':'Restart may have been sent. Check CoreBAR before retrying; this request is never retried automatically.':null};}
 return {
  async review(){return view(await saved());},
  async restart(input){
   if(busy)throw Error('Restart already in progress');busy=true;
   try{
    if(input?.confirm!==true)throw Error('Confirm the normal restart');
    const previous=await saved();if(previous&&now()-previous.requestedAt<cooldown)throw Error('Wait before another restart');
    const project=await workspace.review(),operations=await operationStatus();
    if(input.revision!==project.revision||!project.authorityConfirmed||project.sourceChanged||project.phase!=='ready'||project.dirty||project.automation?.phase!=='ready'||project.automation.dirty)throw Error('Apply or restore pending configuration before restarting');
    if(operations.active||operations.runtime?.enabled||operations.runtime?.working||operations.metrics?.enabled||operations.metrics?.working)throw Error('Stop Mac actions and metrics and wait for installs before restarting');
    const record={serialNo:await workspace.deviceIdentity(),requestedAt:now(),state:'sending'};
    if(previous&&previous.serialNo!==record.serialNo)throw Error('Restart record belongs to another device');
    let sent=false;
    try{await device.withSession(async session=>{
     // Persist intent before the one non-idempotent command. An interrupted send
     // remains uncertain across server restart instead of being replayed.
     await persist(record);sent=true;const reply=await session.request(20100,null);
     record.state=reply?.code===200?'acknowledged':'uncertain';await persist(record);
    },{serialNo:record.serialNo});}catch(error){if(!sent)throw error;record.state='uncertain';await persist(record);}
    return view(record);
   }finally{busy=false;}
  },
 };
}
