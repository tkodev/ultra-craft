import {isIP} from 'node:net';
import {isDeepStrictEqual} from 'node:util';
import {prepareOwnedAssetNamespace,planOwnedAssetNamespaceCleanup} from './native-owned-assets.mjs';

function verified(manifest,archive){
 if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))throw Error('Missing owned asset manifest');
 const prepared=prepareOwnedAssetNamespace(archive,{serialNo:manifest.serialNo,ownedNamespace:manifest.namespace});
 if(!isDeepStrictEqual(prepared.manifest,manifest))throw Error('Owned asset manifest does not match its saved device archive');
 return prepared;
}
function acceptedReceipt(manifest,receipt){
 if(!receipt||receipt.status!=='accepted'||receipt.namespace!==manifest.namespace||receipt.archiveSha256!==manifest.archiveSha256||receipt.extractedFiles!==manifest.assets.length)throw Error('Owned assets need a matching successful upload receipt');
}

// Internal transport, not a public API. Callers must journal intent before each
// call and serialize against project edits/imports. No automatic retry/rollback.
export function createCorebarOwnedAssets(device,{fetchImpl=fetch,timeoutMs=8000}={}){
 if(!device||typeof device.withSession!=='function'||typeof fetchImpl!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error('Invalid owned asset transport');
 let active=false;
 async function exclusive(operation){
  if(active)throw Error('Owned asset operation in progress');active=true;
  try{return await operation();}finally{active=false;}
 }
 async function send(manifest,upload,expected,operation){
  // withSession discovers and authenticates the saved identity and prevents a
  // concurrent host change. Never accept an arbitrary HTTP host from the caller.
  return device.withSession(async(_session,{host}={})=>{
   if(isIP(host)!==4)throw Error('Invalid CoreBAR address');
   const url=`http://${host}:8080/upload/zip?subDir=${encodeURIComponent(manifest.namespace)}&isFull=${upload.isFull}`;
   const body=new FormData();body.append('file',new Blob([upload.archive],{type:'application/zip'}),'ultra_craft_owned_assets.zip');
   const controller=new AbortController();let timer,reader;
   const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('timeout'));},timeoutMs);});
   try{
    await Promise.race([deadline,(async()=>{
     const response=await fetchImpl(url,{method:'POST',body,redirect:'error',signal:controller.signal});
     if(controller.signal.aborted){void response.body?.cancel().catch(()=>{});throw Error('timeout');}
     if(!response.ok||response.redirected||response.url&&response.url!==url||!response.body)throw Error('response');
     const length=response.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>10000))throw Error('size');
     const chunks=[];let size=0;reader=response.body.getReader();
     while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>10000)throw Error('size');chunks.push(value);}
     const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));
     if(result?.state!==200||result.data!==expected)throw Error('acknowledgement');
    })()]);
   }catch{
    controller.abort();
    const error=Error('Owned asset operation was not confirmed. Inspect its recovery journal before retrying.');
    error.code='OWNED_ASSET_OUTCOME_UNKNOWN';error.operation=operation;error.namespace=manifest.namespace;throw error;
   }finally{
    clearTimeout(timer);
    if(reader)void reader.cancel().catch(()=>{});
   }
   return {status:'accepted',namespace:manifest.namespace,archiveSha256:manifest.archiveSha256,extractedFiles:expected,operation};
  },{serialNo:manifest.serialNo});
 }
 return {
  // Only the workspace's private live-image journal may replace its dedicated
  // namespace. Its archive retains every currently displayed image.
  replaceFrames(manifest,archive){return exclusive(async()=>{const prepared=verified(manifest,archive);return send(prepared.manifest,{...prepared.upload,isFull:true},prepared.expectedExtractedFiles,'replace-frames');});},
  upload(manifest,archive){return exclusive(async()=>{const prepared=verified(manifest,archive);return send(prepared.manifest,prepared.upload,prepared.expectedExtractedFiles,'upload');});},
  cleanup(manifest,archive,{receipt,references}={}){return exclusive(async()=>{
   const prepared=verified(manifest,archive);
   const plan=planOwnedAssetNamespaceCleanup(prepared.manifest,prepared.upload.archive,{serialNo:prepared.manifest.serialNo,receipt,references});
   return send(prepared.manifest,plan.cleanup,0,'cleanup');
  });},
  restore(manifest,archive,{receipt}={}){return exclusive(async()=>{
   const prepared=verified(manifest,archive);acceptedReceipt(prepared.manifest,receipt);
   // Restore writes known images incrementally. It need not delete anything,
   // including when current profiles already reference this namespace.
   return send(prepared.manifest,prepared.upload,prepared.expectedExtractedFiles,'restore');
  });},
 };
}
