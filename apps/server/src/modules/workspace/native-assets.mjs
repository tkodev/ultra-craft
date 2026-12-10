import { inflateRawSync } from 'node:zlib';
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
// Read bounded ordinary ZIP entries in memory. Never extract paths to disk.
export function readBoundedZip(input) {
  const bytes = Buffer.from(input);
  if (bytes.length < 22 || bytes.length > 2 * 1024 * 1024) throw new Error('Invalid plugin archive size');
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50 && i + 22 + bytes.readUInt16LE(i + 20) === bytes.length) { end = i; break; }
  }
  if (end < 0 || bytes.readUInt16LE(end + 4) || bytes.readUInt16LE(end + 6)) throw new Error('Unsupported plugin archive');
  const count = bytes.readUInt16LE(end + 10), directorySize = bytes.readUInt32LE(end + 12);
  let offset = bytes.readUInt32LE(end + 16), total = 0;
  const entries = new Map(), regions = [];
  const directoryStart = offset, names = new Set();
  if (count > 100 || count !== bytes.readUInt16LE(end + 8) || offset + directorySize !== end) throw new Error('Unsupported plugin archive');
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || bytes.readUInt32LE(offset) !== 0x02014b50) throw new Error('Invalid plugin directory');
    const flags = bytes.readUInt16LE(offset + 8), method = bytes.readUInt16LE(offset + 10);
    const crc = bytes.readUInt32LE(offset + 16), compressed = bytes.readUInt32LE(offset + 20), size = bytes.readUInt32LE(offset + 24);
    const nameSize = bytes.readUInt16LE(offset + 28), extraSize = bytes.readUInt16LE(offset + 30), commentSize = bytes.readUInt16LE(offset + 32);
    const local = bytes.readUInt32LE(offset + 42);
    const next = offset + 46 + nameSize + extraSize + commentSize;
    if (next > end || (flags & 1) || ![0, 8].includes(method) || size > 512 * 1024 || (total += size) > 5 * 1024 * 1024) throw new Error('Unsupported plugin entry');
    const nameBytes = bytes.subarray(offset + 46, offset + 46 + nameSize), name = nameBytes.toString('utf8');
    if (!name || !nameBytes.equals(Buffer.from(name)) || name.includes('\0') || name.includes('\\') || name.startsWith('/') || name.split('/').some(p => p === '..' || p === '.') || names.has(name)) throw new Error('Invalid plugin entry path');
    names.add(name);
    if (local + 30 > directoryStart || bytes.readUInt32LE(local) !== 0x04034b50 || bytes.readUInt16LE(local + 6) !== flags || bytes.readUInt16LE(local + 8) !== method) throw new Error('Invalid plugin entry');
    const localNameSize = bytes.readUInt16LE(local + 26), start = local + 30 + localNameSize + bytes.readUInt16LE(local + 28);
    if (start + compressed > directoryStart || !bytes.subarray(local + 30, local + 30 + localNameSize).equals(nameBytes)) throw new Error('Invalid plugin entry');
    if (regions.some(([a,b]) => local < b && start + compressed > a)) throw new Error('Overlapping plugin entries');
    regions.push([local,start+compressed]);
    if (!(flags & 8) && (bytes.readUInt32LE(local+14) !== crc || bytes.readUInt32LE(local+18) !== compressed || bytes.readUInt32LE(local+22) !== size)) throw new Error('Plugin local header mismatch');
    const packed = bytes.subarray(start, start + compressed);
    const data = method === 0 ? packed : inflateRawSync(packed, { maxOutputLength: 512 * 1024 });
    if (data.length !== size || crc32(data) !== crc) throw new Error('Plugin entry checksum mismatch');
    entries.set(name, Buffer.from(data));
    offset = next;
  }
  if (offset !== end) throw new Error('Invalid plugin directory');
  return entries;
}

// PNG parsing is bounded and checks every chunk before bytes reach the device.
export function validateIconPng(input) {
  const bytes=Buffer.from(input);
  if(bytes.length<45 || bytes.length>512*1024 || !bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) throw new Error('Invalid PNG icon');
  let offset=8, first=true, image=false, ended=false;
  while(offset+12<=bytes.length){
    const size=bytes.readUInt32BE(offset), end=offset+12+size, type=bytes.toString('ascii',offset+4,offset+8);
    if(end>bytes.length || !/^[A-Za-z]{4}$/.test(type) || crc32(bytes.subarray(offset+4,end-4))!==bytes.readUInt32BE(end-4)) throw new Error('PNG icon checksum mismatch');
    if(first){ if(type!=='IHDR'||size!==13) throw new Error('Invalid PNG header'); const width=bytes.readUInt32BE(offset+8),height=bytes.readUInt32BE(offset+12); if(!width||!height||width>2048||height>2048||width*height>4194304) throw new Error('PNG dimensions exceed limit'); first=false; }
    else if(type==='IHDR') throw new Error('Duplicate PNG header');
    if(type==='IDAT') image=true;
    if(type==='IEND'){if(size||end!==bytes.length||!image) throw new Error('Invalid PNG end');ended=true;break;}
    offset=end;
  }
  if(!ended) throw new Error('Incomplete PNG icon');
  return bytes;
}
export function createBoundedZip(entries) {
  if(!(entries instanceof Map)||entries.size>100) throw new Error('Too many assets');
  const locals=[],directory=[];let offset=0,total=0;
  for(const [name,input] of entries){
    if(typeof name!=='string'||!name||name.length>250||name.includes('\\')||name.startsWith('/')||name.split('/').some(p=>!p||p==='.'||p==='..')) throw new Error('Invalid asset path');
    const data=Buffer.from(input), filename=Buffer.from(name); total+=data.length;
    if(data.length>512*1024||total>1800*1024) throw new Error('Asset archive exceeds limit');
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt32LE(crc32(data),14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);
    const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,6);central.writeUInt32LE(crc32(data),16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(filename.length,28);central.writeUInt32LE(offset,42);
    const entry=Buffer.concat([local,filename,data]); locals.push(entry);directory.push(central,filename);offset+=entry.length;
  }
  const central=Buffer.concat(directory),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.size,8);end.writeUInt16LE(entries.size,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,central,end]);
}
export function validateWidgetAssetArchive(input) {
  const entries=readBoundedZip(input);
  for(const [name,data] of entries){ if(!/^image\/[A-Za-z0-9_-]{1,100}\.png$/.test(name)) throw new Error('Invalid widget asset path'); validateIconPng(data); }
  // Canonicalize: never forward unreferenced local ZIP entries or trailing payloads.
  return createBoundedZip(entries);
}
