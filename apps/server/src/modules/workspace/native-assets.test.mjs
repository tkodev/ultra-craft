import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {crc32,readBoundedZip,createBoundedZip,validateIconPng,validateWidgetAssetArchive} from './native-assets.mjs';
async function png(){return [...readBoundedZip(await readFile(new URL('../../../../../vendor/sanytron/plugin-packs/zoom-v1.0.0.zip',import.meta.url)))].find(([name])=>name.endsWith('.png'))[1];}
test('incremental widget archive round-trips PNG bytes, rejecting paths, CRC corruption, and excess assets',async()=>{
  const icon=await png(),archive=createBoundedZip(new Map([['image/editorUID.png',icon]]));
  assert.deepEqual(validateWidgetAssetArchive(archive),archive);assert.deepEqual(readBoundedZip(archive).get('image/editorUID.png'),icon);
  for(const path of ['../oops','/root.png','image/../../a.png','image\\a.png'])assert.throws(()=>createBoundedZip(new Map([[path,icon]])),/path/);
  for(const path of ['profile.json','image/other/file.png','image/a.txt'])assert.throws(()=>validateWidgetAssetArchive(createBoundedZip(new Map([[path,icon]]))),/path/);
  const broken=Buffer.from(archive);broken[60]^=1;assert.throws(()=>validateWidgetAssetArchive(broken),/checksum/);
  assert.throws(()=>createBoundedZip(new Map(Array.from({length:101},(_,i)=>[`image/${i}.png`,icon]))),/Too many/);
  assert.throws(()=>createBoundedZip(new Map([['large',Buffer.alloc(524289)]])),/limit/);
  const countMismatch=Buffer.from(archive);countMismatch.writeUInt16LE(2,countMismatch.length-12);assert.throws(()=>readBoundedZip(countMismatch));
});
test('PNG checks reject malformed chunks, invalid dimensions, and trailing payloads',async()=>{
  const icon=await png();assert.deepEqual(validateIconPng(icon),icon);
  const broken=Buffer.from(icon);broken[20]^=1;assert.throws(()=>validateIconPng(broken),/checksum/);
  const huge=Buffer.from(icon);huge.writeUInt32BE(100000,16);huge.writeUInt32BE(crc32(huge.subarray(12,29)),29);assert.throws(()=>validateIconPng(huge),/dimensions/);
  assert.throws(()=>validateIconPng(Buffer.concat([icon,Buffer.from('extra')])),/end/);
  assert.throws(()=>validateIconPng(icon.subarray(0,-12)),/Incomplete/);
});
test('ZIP reader rejects overlapping local entries and inconsistent local headers',()=>{
  const archive=createBoundedZip(new Map([['first',Buffer.from('one')],['other',Buffer.from('two')]]));
  const central=archive.readUInt32LE(archive.length-6);
  const inconsistent=Buffer.from(archive);inconsistent.writeUInt32LE(9,18);assert.throws(()=>readBoundedZip(inconsistent),/header/);
  const nested=createBoundedZip(new Map([['other',Buffer.from('two')]])).subarray(0,38);
  const overlap=createBoundedZip(new Map([['first',nested],['other',Buffer.from('two')]]));const second=overlap.readUInt32LE(overlap.length-6)+46+5;overlap.writeUInt32LE(35,second+42);assert.throws(()=>readBoundedZip(overlap),/Overlapping/);
});

test('upload archive canonicalization removes unreferenced ZIP local entries',async()=>{
  const icon=await png(),original=createBoundedZip(new Map([['hidden.txt',Buffer.from('never upload')],['image/good.png',icon]]));
  const directory=original.readUInt32LE(original.length-6),firstDirectorySize=46+Buffer.byteLength('hidden.txt');
  const archive=Buffer.concat([original.subarray(0,directory),original.subarray(directory+firstDirectorySize)]);
  archive.writeUInt16LE(1,archive.length-14);archive.writeUInt16LE(1,archive.length-12);archive.writeUInt32LE(archive.readUInt32LE(archive.length-10)-firstDirectorySize,archive.length-10);
  const clean=validateWidgetAssetArchive(archive);assert.equal(clean.includes(Buffer.from('hidden.txt')),false);assert.deepEqual([...readBoundedZip(clean).keys()],['image/good.png']);
});
