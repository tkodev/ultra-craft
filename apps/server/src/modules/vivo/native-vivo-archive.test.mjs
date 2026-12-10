import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync,gunzipSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {crc32} from '../workspace/native-assets.mjs';
import {decodeVivoPng,prepareVivoArchive,prepareNativeVivoArchive} from './native-vivo-archive.mjs';

function chunk(type,data){const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(type,4);data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);return out;}
function png(raw,{width=1,height=1,color=6,extra=[]}={}){
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=color;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),...extra,chunk('IDAT',deflateSync(Buffer.from(raw))),chunk('IEND',Buffer.alloc(0))]);
}
const config=()=>({netConfig:{ssid:'fixture-network',password:'private-fixture-password',future:{preserve:true}},dataConfig:{layers:[{id:1,uniqueId:'layer_1',name:'Home',default:true,widgets:[{
  id:101,uniqueId:'widget_101',name:'Button',type:1,icon:'widget/101/rawIcon',iconUnpressed:'widget/101/unpressedIcon',iconPressed:'widget/101/pressedIcon',iconScalePercent:80,
}]}]}});
const attachments=()=>new Map([['widget/101/unpressedIcon',png([0,255,0,0,255])],['widget/101/pressedIcon',png([0,0,0,255,128])]]);

test('PNG decoder reconstructs row filters 0–4 and adds alpha to RGB images',()=>{
  // Each row reconstructs two pixels: [10,20,30], [40,50,60].
  const scanlines=[0,10,20,30,40,50,60,1,10,20,30,30,30,30,2,0,0,0,0,0,0,3,5,10,15,15,15,15,4,0,0,0,0,0,0];
  const result=decodeVivoPng(png(scanlines,{width:2,height:5,color:2}));
  assert.equal(result.width,2);assert.equal(result.height,5);
  assert.deepEqual(result.rgba,Buffer.from(Array(5).fill([10,20,30,255,40,50,60,255]).flat()));
});

test('PNG decoder rejects invalid checksums, data lengths, filters and unsupported transparency',()=>{
  const damaged=png([0,1,2,3,255]);damaged[damaged.length-1]^=1;
  for(const value of [damaged,png([5,1,2,3,255]),png([0,1,2,3]),png([0,1,2,3,255,0]),
    png([0,1,2,3],{color:2,extra:[chunk('tRNS',Buffer.alloc(6))]}),png([0,1],{color:3})])assert.throws(()=>decodeVivoPng(value));
});

test('Vivo archive contains only projected config and rendered states while network settings stay private and intact',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ultra-vivo-tar-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const source=config(),before=structuredClone(source),images=attachments();images.set('private-unrelated',Buffer.from('never include'));
  const result=prepareVivoArchive(source,images),file=join(directory,'config.tgz');await writeFile(file,result.archive);
  assert.deepEqual(execFileSync('tar',['-tzf',file],{encoding:'utf8'}).trim().split('\n').sort(),['com_res101/default.bin','com_res101/pressed.bin','config.json']);
  const archived=JSON.parse(execFileSync('tar',['-xOzf',file,'config.json'],{encoding:'utf8'}));
  assert.deepEqual(archived,{layers:[{id:1,items:[{type:1,id:101}]}],defaultLayer:1});
  assert.equal(execFileSync('tar',['-xOzf',file,'com_res101/pressed.bin']).toString('hex'),'0504200003000000001f80');
  assert.deepEqual(result.extraConfig,{netConfig:source.netConfig,dataConfig:archived});
  assert.deepEqual(source,before);assert.equal(result.review.deploymentAvailable,false);
  assert.ok(!JSON.stringify(result.review).includes('private-fixture-password'));
  assert.ok(!gunzipSync(result.archive).includes(Buffer.from('private-fixture-password')));
  assert.ok(!gunzipSync(result.archive).includes(Buffer.from('never include')));
});

test('native resource preparation reads only the selected module and preserves all source rows',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'ultra-vivo-db-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const file=join(directory,'project.umpf'),db=new DatabaseSync(file);t.after(()=>db.close());
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(1,'profile',null,'{"name":"Home"}','{}',0);
  db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)').run(2,'module',null,'{"name":"Vivo","productId":268435459}',JSON.stringify(config()),0);
  for(const [name,bytes]of attachments())db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(2,name,bytes);
  db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(99,'widget/101/pressedIcon',Buffer.from('different owner'));
  const before=db.prepare('SELECT * FROM json_store').all(),assets=db.prepare('SELECT * FROM file_store').all();
  assert.equal(prepareNativeVivoArchive(file,2).review.widgets,1);
  assert.deepEqual(db.prepare('SELECT * FROM json_store').all(),before);assert.deepEqual(db.prepare('SELECT * FROM file_store').all(),assets);
  db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(2,'widget/101/pressedIcon',attachments().get('widget/101/pressedIcon'));
  assert.throws(()=>prepareNativeVivoArchive(file,2),/ambiguous/);
});

test('complete network baseline is required and unknown network fields survive',()=>{
  const source=config();delete source.netConfig;assert.throws(()=>prepareVivoArchive(source,attachments()),/network/);
  source.netConfig={ssid:'same',password:'saved',future:{number:Infinity}};assert.throws(()=>prepareVivoArchive(source,attachments()),/network/);
  assert.throws(()=>prepareVivoArchive(config(),new Map()),/Missing/);
});
