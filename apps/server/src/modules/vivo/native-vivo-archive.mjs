import {gzipSync, inflateSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {DatabaseSync} from 'node:sqlite';
import {validateIconPng} from '../workspace/native-assets.mjs';
import {buildVivoLayerResources} from './native-vivo-image.mjs';
import {planVivoLayerAssets} from './native-vivo-layers.mjs';
import {summarizeNativeProject} from '@ultra-craft/corebar/native-project';
import {assertNativeVivoProfile,nativeVivoDisplay} from './native-vivo-profile.mjs';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// Supports the non-interlaced 8-bit RGB/RGBA attachments written by the editor.
// Other PNG representations remain preserved in the project, not guessed at.
export function decodeVivoPng(input) {
  const png = validateIconPng(input);
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), color = png[25];
  if (png[24] !== 8 || ![2,6].includes(color) || png[26] || png[27] || png[28]
      || width > 2047 || height > 2047 || width * height > 1048576) {
    throw new Error('Vivo Cube image needs a non-interlaced 8-bit RGB or RGBA PNG');
  }
  const parts = []; let ended = false;
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset), type = png.toString('ascii',offset+4,offset+8);
    if (type === 'IDAT') {
      if (ended) throw new Error('Non-contiguous Vivo Cube PNG data');
      parts.push(png.subarray(offset+8,offset+8+length));
    } else if (parts.length) ended = true;
    if (type === 'tRNS' || type === 'acTL' || type === 'fcTL' || type === 'fdAT'
        || (/^[A-Z]/.test(type) && !['IHDR','IDAT','IEND','PLTE'].includes(type))) {
      throw new Error('Unsupported Vivo Cube PNG feature');
    }
    offset += length + 12;
  }
  const channels = color === 6 ? 4 : 3, stride = width * channels;
  const raw = inflateSync(Buffer.concat(parts),{maxOutputLength:(stride+1)*height});
  if (raw.length !== (stride+1)*height) throw new Error('Invalid Vivo Cube PNG data length');
  const decoded = Buffer.alloc(stride*height);
  for (let y=0;y<height;y++) {
    const filter=raw[y*(stride+1)];
    if (filter>4) throw new Error('Unsupported Vivo Cube PNG filter');
    for (let x=0;x<stride;x++) {
      const left=x>=channels?decoded[y*stride+x-channels]:0;
      const up=y?decoded[(y-1)*stride+x]:0;
      const upperLeft=y&&x>=channels?decoded[(y-1)*stride+x-channels]:0;
      const p=left+up-upperLeft, a=Math.abs(p-left), b=Math.abs(p-up), c=Math.abs(p-upperLeft);
      const predictor=filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):a<=b&&a<=c?left:b<=c?up:upperLeft;
      decoded[y*stride+x]=(raw[y*(stride+1)+x+1]+predictor)&255;
    }
  }
  const rgba=Buffer.alloc(width*height*4);
  for(let from=0,to=0;from<decoded.length;from+=channels,to+=4){
    rgba[to]=decoded[from];rgba[to+1]=decoded[from+1];rgba[to+2]=decoded[from+2];rgba[to+3]=channels===4?decoded[from+3]:255;
  }
  return {width,height,rgba};
}

function tarGzip(files) {
  const blocks=[];
  for(const [name,bytes] of [...files].sort(([a],[b])=>a.localeCompare(b,'en'))) {
    if (!/^(config\.json|com_res[1-6]0[1-6]\/(default|pressed)\.bin)$/.test(name)) throw new Error('Invalid Vivo Cube archive path');
    const header=Buffer.alloc(512);header.write(name,0,100,'ascii');
    const octal=(value,offset,size)=>header.write(value.toString(8).padStart(size-1,'0')+'\0',offset,size,'ascii');
    octal(0o644,100,8);octal(0,108,8);octal(0,116,8);octal(bytes.length,124,12);octal(0,136,12);
    header.fill(32,148,156);header[156]=48;header.write('ustar\0',257,6,'ascii');header.write('00',263,2,'ascii');
    const sum=header.reduce((total,byte)=>total+byte,0);
    header.write(sum.toString(8).padStart(6,'0')+'\0 ',148,8,'ascii');
    blocks.push(header,bytes,Buffer.alloc((512-bytes.length%512)%512));
  }
  blocks.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(blocks));
}

// Private result includes network credentials. Only review may enter public UI.
export function prepareVivoArchive(moduleData, pngAttachments) {
  if(!object(moduleData)||!object(moduleData.netConfig)||!(pngAttachments instanceof Map)) throw new Error('Complete Vivo Cube network configuration is required');
  const network=JSON.parse(JSON.stringify(moduleData.netConfig));
  if(!isDeepStrictEqual(network,moduleData.netConfig)||typeof network.ssid!=='string'||typeof network.password!=='string'
      ||Buffer.byteLength(network.ssid)>32||Buffer.byteLength(network.password)>128) throw new Error('Unsupported Vivo Cube network configuration');
  const plan=planVivoLayerAssets(moduleData.dataConfig),images=new Map();let decodedBytes=0;
  for(const resource of plan.resources)for(const state of ['unpressed','pressed']){
    const name=resource[state].attachment;
    if(!pngAttachments.has(name))throw new Error(`Missing Vivo Cube attachment: ${name}`);
    const image=decodeVivoPng(pngAttachments.get(name));decodedBytes+=image.rgba.length;
    if(decodedBytes>2*1024*1024)throw new Error('Vivo Cube decoded images exceed the preparation limit');
    images.set(name,image);
  }
  const prepared=buildVivoLayerResources(moduleData.dataConfig,images);
  const files=new Map(prepared.files);files.set('config.json',Buffer.from(JSON.stringify(prepared.config)));
  const archive=tarGzip(files);
  return {archive,extraConfig:{netConfig:network,dataConfig:prepared.config},review:{
    layers:prepared.config.layers.length,widgets:plan.resources.length,files:files.size,bytes:archive.length,
    prepared:true,hardwareVerified:false,deploymentAvailable:false,
  }};
}

export function prepareNativeVivoArchive(path,moduleId,profileId) {
  if(!Number.isSafeInteger(moduleId)||moduleId<=0)throw new Error('Invalid Vivo Cube module');
  summarizeNativeProject(path);const db=new DatabaseSync(path,{readOnly:true});
  try{
    db.exec('PRAGMA trusted_schema=OFF');
    const row=db.prepare("SELECT columns,data FROM json_store WHERE type='module' AND id=?").get(moduleId);
    if(!row||JSON.parse(row.columns).productId!==268435459)throw new Error('Unknown Vivo Cube module');
    assertNativeVivoProfile(db,profileId);
    const data=JSON.parse(row.data),display=nativeVivoDisplay(data,profileId),plan=planVivoLayerAssets(display.dataConfig),attachments=new Map();
    for(const resource of plan.resources)for(const state of ['unpressed','pressed']){
      const name=resource[state].attachment;
      const matches=db.prepare('SELECT data FROM file_store WHERE owner_id=? AND file_name=?').all(moduleId,display.attachmentPrefix+name);
      if(matches.length!==1)throw new Error('Missing or ambiguous Vivo Cube attachment');
      attachments.set(name,matches[0].data);
    }
    return prepareVivoArchive({...data,dataConfig:display.dataConfig},attachments);
  }finally{db.close();}
}
