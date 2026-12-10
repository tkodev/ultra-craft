import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readClosedNativeFile} from '@ultra-craft/corebar/native-file';
import {previewNativeGateway,reviewNativeModuleReferences} from '../workspace/native-gateway.mjs';
import {replaceNativeWiredModule} from './native-module-replacement.mjs';
import {prepareNativeVivoArchive} from '../vivo/native-vivo-archive.mjs';
import {nativeVivoLayerReview} from '../vivo/native-vivo-layers.mjs';
import {editNativeVivoLayers} from '../vivo/native-vivo-edit.mjs';

export function reviewNativeModulePreparation(path,profileId){
 const {review}=previewNativeGateway(path),vivo=nativeVivoLayerReview(path,profileId);
 return {...review,status:'unapplied',modules:review.modules.map(module=>({...module,
  canPrepareReplacement:module.gateway==='can'&&module.kind!=='vivo-cube'&&!module.hasExtraConfig,
  canPrepareVivo:module.kind==='vivo-cube',vivo:module.kind==='vivo-cube'?vivo.find(item=>item.moduleId===module.id):undefined}))};
}

// All mutations occur in a disposable copy. Public results exclude identities and credentials.
export async function prepareNativeModuleChange(path,input){
 const directory=await mkdtemp(join(tmpdir(),'ultra-module-review-'));
 try{
  const copy=join(directory,'project.umpf');await writeFile(copy,await readClosedNativeFile(path),{mode:0o600,flag:'wx'});
  const before=reviewNativeModulePreparation(copy,input.profileId),module=before.modules.find(module=>module.id===input.moduleId);
  if(!module)throw Error('Choose a module in the current project');
  if(input.operation==='vivo'){
   const candidate=editNativeVivoLayers(copy,module.id,input.layerChanges??[],input.profileId);
   const result=prepareNativeVivoArchive(copy,module.id,input.profileId);
   return {operation:'vivo',status:'unapplied',deploymentAvailable:false,moduleId:module.id,review:result.review,
    layers:candidate.layers,buttonPreview:candidate.buttonPreview,bindingCleanup:candidate.bindingCleanup,archiveBase64:result.archive.toString('base64')};
  }
  if(input.operation!=='replace-wired')throw Error('Unsupported module preparation');
  const {request}=previewNativeGateway(copy),endpoint=request.data.canGateway.endpoints.find(endpoint=>endpoint.uid===String(module.id));
  if(!module.canPrepareReplacement||!endpoint)throw Error('This module does not support wired replacement preparation');
  const discovery={act:30102,code:200,data:{interfaceType:'can',serialNumber:input.serialNumber,
   netId:input.address,productId:endpoint.productId,workMode:endpoint.workMode,extraConfig:null}};
  const result=replaceNativeWiredModule(copy,{moduleId:module.id,discovery});
  return {operation:'replace-wired',status:'unapplied',deploymentAvailable:false,review:result.review,
   before:module,after:reviewNativeModulePreparation(copy).modules.find(module=>module.id===input.moduleId),
   references:reviewNativeModuleReferences(copy,module.id),identityChanged:true,
   warning:'Candidate only. Fresh module discovery and recoverable gateway deployment are still required. The project and device are unchanged.'};
 }finally{await rm(directory,{recursive:true,force:true});}
}
