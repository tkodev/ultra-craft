import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, unlink, lstat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import {validateIconPng} from './native-assets.mjs';
import { join } from 'node:path';

const origin = 'https://gatewayssl.dev.aiks360.com';
const cdnHosts = new Set(['sslcdn.lifex360.com', 'cdn.lifex360.com', 'cdn-us.lifex360.com']);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export async function boundedResponse(response, limit) {
  if (!response.ok) throw new Error('Marketplace request failed');
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error('Marketplace response is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function validateDownload(raw) {
  const url = new URL(raw);
  if (!['http:','https:'].includes(url.protocol) || !cdnHosts.has(url.hostname) || url.username || url.password || url.port) throw new Error('Unsupported download address');
  return url.href;
}
export function createMarketplace({ directory, fetchImpl = fetch }) {
  const entries = new Map(), mediaCache = new Map(), mediaPending = new Map(); let busy = false;
  const safeMedia = value => {try{return typeof value==='string'&&value.length<=2048?validateDownload(value):null;}catch{return null;}};
  const mediaPath = (entry,index) => `/api/marketplace/media?${new URLSearchParams({kind:entry.kind,id:entry.id,sha256:entry.sha256,index:String(index)})}`;
  const publicEntry = entry => {
    const {url,media,...value}=entry;
    return {...value,icon:media?.[0]?mediaPath(entry,0):null,previews:(media??[]).slice(1).flatMap((url,index)=>url?[mediaPath(entry,index+1)]:[])};
  };
  const keyFor = (kind,id) => `${kind}:${id}`;
  const cached = new Map(), indexPath = join(directory, 'downloads.json');
  let loading;
  function cachedEntry(value) {
    if (!value || !['app','plugin'].includes(value.kind) || typeof value.id !== 'string' || !/^[a-zA-Z0-9._-]{1,200}$/.test(value.id)
      || typeof value.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.sha256) || !Number.isSafeInteger(value.versionCode)
      || !Number.isSafeInteger(value.bytes) || value.bytes < 0 || value.bytes > 128*1024*1024
      || typeof value.name !== 'string' || value.name.length > 200 || typeof value.versionName !== 'string' || value.versionName.length > 50
      || typeof value.description !== 'string' || value.description.length > 2000) return null;
    const {kind,id,name,versionCode,versionName,sha256,description,bytes} = value;
    const details={author:typeof value.author==='string'?value.author.slice(0,200):'',official:value.official===true,changeLog:typeof value.changeLog==='string'?value.changeLog.slice(0,8000):''};
    return {kind,id,name,versionCode,versionName,sha256,description,bytes,...details,path:join(directory,`${sha256}.${kind==='app'?'apk':'zip'}`)};
  }
  async function verify(entry) {
    try {
      const info = await lstat(entry.path);
      if (!info.isFile() || info.size !== entry.bytes) return false;
      const sha = createHash('sha256'); let size = 0;
      for await (const chunk of createReadStream(entry.path)) { size += chunk.length; if (size > 128*1024*1024) return false; sha.update(chunk); }
      return size === entry.bytes && sha.digest('hex') === entry.sha256;
    } catch { return false; }
  }
  async function loadCached() {
    loading ??= (async () => {
      let data;
      try {
        const info = await lstat(indexPath);
        if (!info.isFile() || info.size > 8*1024*1024) return;
        data = JSON.parse(await readFile(indexPath,'utf8'));
      } catch (error) { if (error.code === 'ENOENT' || error instanceof SyntaxError) return; throw error; }
      if (data?.version !== 1 || !Array.isArray(data.entries) || data.entries.length > 2000) return;
      for (const value of data.entries) {
        const entry = cachedEntry(value);
        if (entry && await verify(entry)) cached.set(keyFor(entry.kind,entry.id),entry);
      }
    })().catch(error=>{loading=null;throw error;});
    await loading;
  }
  async function persistCached(entry) {
    await loadCached();
    const next = new Map(cached); next.set(keyFor(entry.kind,entry.id),entry);
    if (next.size > 2000) next.delete(next.keys().next().value);
    const temporary = `${indexPath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary,JSON.stringify({version:1,entries:[...next.values()].map(({path,...metadata})=>metadata)}),{mode:0o600,flag:'wx'});
      await rename(temporary,indexPath);
      cached.clear();
      for (const [key,value] of next) cached.set(key,value);
    } finally { await unlink(temporary).catch(()=>{}); }
  }
  return {
    async media({kind,id,sha256,index}) {
      const entry=entries.get(keyFor(kind,id));
      if(!entry||entry.sha256!==sha256||!Number.isInteger(index)||index<0||index>6||!entry.media[index])throw Error('Refresh the catalog before loading images');
      const url=entry.media[index];
      if(mediaCache.has(url))return mediaCache.get(url);
      if(mediaPending.has(url))return mediaPending.get(url);
      if(mediaPending.size>=8)throw Error('Too many image requests');
      const promise=(async()=>{
        const response=await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(10000)});
        const bytes=await boundedResponse(response,512*1024);validateIconPng(bytes);
        if(mediaCache.size>=32)mediaCache.delete(mediaCache.keys().next().value);
        mediaCache.set(url,bytes);return bytes;
      })().finally(()=>mediaPending.delete(url));
      mediaPending.set(url,promise);return promise;
    },
    async cachedDownloads() { await loadCached(); return [...cached.values()]; },
    async verifyDownload(entry) { if (!await verify(entry)) throw new Error('Cached package changed. Download and verify it again'); },
    async list(kind, page = 1, keyword = '') {
      if (!['app','plugin'].includes(kind) || !Number.isSafeInteger(page) || page < 1 || page > 100) throw new Error('Invalid catalog page');
      if (typeof keyword !== 'string' || keyword.length > 100) throw new Error('Invalid catalog search');
      keyword = keyword.trim();
      const url = kind === 'app' ? `${origin}/api/v1/base-service/pub/apps/100/fetchListV2` : `${origin}/api/v1/base-service/pub/plugin/page?pi=${page}&ps=20&keyword=${encodeURIComponent(keyword)}`;
      const options = kind === 'app' ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pi:page,ps:20,keyword})} : {};
      const response = await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
      const data = JSON.parse((await boundedResponse(response, 2*1024*1024)).toString('utf8'));
      if (data.state !== 200 || !Array.isArray(data.data?.records) || data.data.records.length > 100) throw new Error('Invalid marketplace catalog');
      const items = data.data.records.map(row => {
        const id = kind === 'app' ? row.application : row.identifier;
        if (typeof id !== 'string' || !/^[a-zA-Z0-9._-]{1,200}$/.test(id) || !/^[a-f0-9]{64}$/i.test(row.sha256) || !Number.isSafeInteger(row.versionCode)) throw new Error('Invalid marketplace entry');
        const entry = {kind,id,name:String(row.appName ?? row.name).slice(0,200),versionCode:row.versionCode,versionName:String(row.versionName).slice(0,50),sha256:row.sha256.toLowerCase(),description:String(row.desc ?? '').slice(0,2000),url:validateDownload(row.fileUrl ?? row.file),author:typeof row.author==='string'?row.author.slice(0,200):'',official:row.official===1||row.official===true,changeLog:typeof row.changeLog==='string'?row.changeLog.slice(0,8000):'',media:[safeMedia(row.icon),...(Array.isArray(row.preview)?row.preview.slice(0,6).map(safeMedia):[])]};
        if(entries.size>=2000&&!entries.has(keyFor(kind,id)))entries.delete(entries.keys().next().value);
        entries.set(keyFor(kind,id),entry);
        return publicEntry(entry);
      });
      return {items,page,total:data.data.total};
    },
    async download(kind,id,sha256) {
      if (busy) throw new Error('Download already in progress');
      const entry = entries.get(keyFor(kind,id));
      if (!entry || entry.sha256 !== sha256) throw new Error('Refresh the catalog before downloading');
      busy = true;
      const path = join(directory, `${entry.sha256}.${kind === 'app' ? 'apk' : 'zip'}`);
      const temporary = `${path}.${randomUUID()}.tmp`;
      try {
        await mkdir(directory,{recursive:true,mode:0o700});
        let bytes;
        try { bytes = await readFile(path); } catch(error) { if(error.code !== 'ENOENT') throw error; }
        if (!bytes || digest(bytes) !== entry.sha256) {
          const response = await fetchImpl(entry.url,{redirect:'error',signal:AbortSignal.timeout(120000)});
          bytes = await boundedResponse(response,128*1024*1024);
          if (digest(bytes) !== entry.sha256) throw new Error('Download checksum mismatch');
          await writeFile(temporary,bytes,{mode:0o600,flag:'wx'}); await rename(temporary,path);
        }
        const {url,media,...metadata}=entry;
        const result = {...metadata,path,bytes:bytes.length};
        await persistCached(result);
        return result;
      } finally { busy=false; await unlink(temporary).catch(()=>{}); }
    },
  };
}
