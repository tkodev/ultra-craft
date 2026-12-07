import {createHash} from 'node:crypto';
import {isIPv4} from 'node:net';
import {gunzipSync} from 'node:zlib';

const maxArchiveBytes=2*1024*1024, maxImageBytes=1024*1024;
const digest=value=>createHash('sha256').update(value).digest('hex');

function validateArchive(input){
 if(!(input instanceof Uint8Array)||input.byteLength<18||input.byteLength>maxArchiveBytes)throw Error('Invalid Vivo archive');
 const archive=Buffer.from(input);
 let tar;
 try{tar=gunzipSync(archive,{maxOutputLength:maxArchiveBytes});}catch{throw Error('Invalid or oversized Vivo gzip archive');}
 const entries=new Map();let offset=0,imageBytes=0;
 while(offset+512<=tar.length){
  const header=tar.subarray(offset,offset+512);offset+=512;
  if(header.every(byte=>byte===0)){
   if(tar.length-offset<512||!tar.subarray(offset).every(byte=>byte===0))throw Error('Invalid Vivo tar ending');
   break;
  }
  const name=header.subarray(0,100).toString('utf8').split('\0')[0];
  const sizeText=header.subarray(124,136).toString('ascii').replace(/\0.*$/s,'').trim();
  const checksumText=header.subarray(148,156).toString('ascii').replace(/\0.*$/s,'').trim();
  const sum=header.reduce((total,byte,i)=>total+(i>=148&&i<156?32:byte),0);
  if(!/^(config\.json|com_res[1-6]0[1-6]\/(default|pressed)\.bin)$/.test(name)||entries.has(name)
   ||header[156]!==48||header.subarray(257,263).toString('ascii')!=='ustar\0'
   ||!header.subarray(345,500).every(byte=>byte===0)||!/^0?[0-7]+$/.test(sizeText)
   ||!/^0?[0-7]+$/.test(checksumText)||parseInt(checksumText,8)!==sum)throw Error('Unsupported Vivo tar entry');
  const size=parseInt(sizeText,8),end=offset+size,padded=offset+Math.ceil(size/512)*512;
  if(!size||end>tar.length||padded>tar.length||!tar.subarray(end,padded).every(byte=>byte===0))throw Error('Invalid Vivo tar size');
  const bytes=tar.subarray(offset,end);entries.set(name,bytes);offset=padded;
  if(name!=='config.json')imageBytes+=size;
 }
 if(imageBytes>maxImageBytes||!entries.has('config.json')||offset>tar.length-512)throw Error('Invalid Vivo archive contents');
 let config;
 try{config=JSON.parse(entries.get('config.json').toString('utf8'));}catch{throw Error('Invalid Vivo archive configuration');}
 if(!Array.isArray(config?.layers)||!config.layers.length||config.layers.length>6)throw Error('Invalid Vivo archive layers');
 const layers=new Set(),expected=new Set(['config.json']);
 for(const layer of config.layers){
  if(!Number.isInteger(layer?.id)||layer.id<1||layer.id>6||layers.has(layer.id)||!Array.isArray(layer.items)||layer.items.length>6)throw Error('Invalid Vivo archive layer');
  layers.add(layer.id);
  for(const item of layer.items){
   if(item?.type!==1||!Number.isInteger(item.id)||item.id<layer.id*100+1||item.id>layer.id*100+6)throw Error('Invalid Vivo archive button');
   for(const state of ['default','pressed']){
    const name=`com_res${item.id}/${state}.bin`,bytes=entries.get(name);
    if(expected.has(name)||!bytes||bytes.length<10)throw Error('Missing or duplicate Vivo button image');
    expected.add(name);
    const word=bytes.readUInt32LE(0),format=word&1023,width=(word>>>10)&2047,height=word>>>21;
    if(![4,5].includes(format)||!width||!height||bytes.readUInt32LE(4)!==width*height*(format===5?3:2)||bytes.length!==8+bytes.readUInt32LE(4))throw Error('Invalid Vivo button image');
   }
  }
 }
 if(!layers.has(config.defaultLayer)||entries.size!==expected.size)throw Error('Invalid Vivo archive resources');
 return archive;
}

async function readBounded(response,limit){
 const declared=response.headers?.get('content-length');
 if(declared!==null&&declared!==undefined&&(!/^\d+$/.test(declared)||Number(declared)>limit))throw Error('Response exceeds limit');
 if(!response.body?.getReader)throw Error('Missing response body');
 const reader=response.body.getReader(),parts=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Response exceeds limit');parts.push(Buffer.from(value));}
 }catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 return Buffer.concat(parts,size);
}

function validateTarget(host,serialNo,fetchImpl){
 if(typeof host!=='string'||!isIPv4(host)||host==='0.0.0.0'||host==='255.255.255.255')throw Error('Choose a valid CoreBAR IPv4 address');
 if(typeof serialNo!=='string'||!/^[0-9a-f]{16}$/i.test(serialNo)||/^0{16}$/.test(serialNo))throw Error('Choose a valid Vivo serial number');
 if(typeof fetchImpl!=='function')throw Error('Invalid Vivo upload transport');
}

// Cache equality does not prove what the peripheral has installed.
export async function verifyVivoArchiveCache({host,serialNo,archive,fetchImpl=fetch}={}){
 validateTarget(host,serialNo,fetchImpl);
 const bytes=validateArchive(archive),sha256=digest(bytes);
 try{
  const cached=await fetchImpl(`http://${host}:8080/tgz/${serialNo.toLowerCase()}.tgz`,{method:'GET',redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!cached.ok)throw Error('Cache HTTP error');
  const stored=await readBounded(cached,bytes.length);
  if(stored.length!==bytes.length||digest(stored)!==sha256)throw Error('Cache mismatch');
  return {cacheVerified:true,installedResourcesVerified:false,bytes:bytes.length,sha256};
 }catch{
  const error=Error('The CoreBAR Vivo archive cache could not be verified.');error.uncertain=false;error.phase='cache';throw error;
 }
}

export async function uploadVivoArchive({host,serialNo,archive,fetchImpl=fetch}={}){
 validateTarget(host,serialNo,fetchImpl);
 const bytes=validateArchive(archive),sha256=digest(bytes),serial=serialNo.toUpperCase();
 const form=new FormData();form.set('serialNo',serial);form.set('file',new Blob([bytes],{type:'application/gzip'}),`${serial.toLowerCase()}.tgz`);
 let phase='upload';
 try{
  const response=await fetchImpl(`http://${host}:8080/upload`,{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Upload HTTP error');
  const result=JSON.parse((await readBounded(response,16384)).toString('utf8'));
  if(result?.state!==200)throw Error('Upload not accepted');
  phase='cache';
  await verifyVivoArchiveCache({host,serialNo:serial,archive:bytes,fetchImpl});
  return {accepted:true,cacheVerified:true,installedResourcesVerified:false,bytes:bytes.length,sha256};
 }catch{
  const error=Error(phase==='upload'?'Vivo upload was not confirmed. Check device status before retrying.':'Vivo accepted the upload, but its CoreBAR cache could not be verified. Check device status before retrying.');
  error.uncertain=true;error.phase=phase;throw error;
 }
}
