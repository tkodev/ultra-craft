import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {crc32} from '../workspace/native-assets.mjs';
import {prepareVivoButtonImages} from './native-vivo-button-image.mjs';
import {decodeVivoPng} from './native-vivo-archive.mjs';
import {editNativeVivoLayers} from './native-vivo-edit.mjs';
import {prepareNativeModuleChange} from '../hardware/native-module-preparation.mjs';

function png(width,height,pixel=[255,0,0,255]){
 const chunk=(type,data)=>{const b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length);b.write(type,4);data.copy(b,8);b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4);return b;};
 const head=Buffer.alloc(13);head.writeUInt32BE(width);head.writeUInt32BE(height,4);head[8]=8;head[9]=6;
 const rows=Buffer.alloc((width*4+1)*height);for(let y=0;y<height;y++)for(let x=0;x<width;x++)Buffer.from(typeof pixel==='function'?pixel(x,y):pixel).copy(rows,y*(width*4+1)+1+x*4);
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
async function fixture(t){
 const directory=await mkdtemp(join(tmpdir(),'vivo-buttons-'));t.after(()=>rm(directory,{recursive:true,force:true}));const path=join(directory,'project.umpf');const db=new DatabaseSync(path);
 db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER);CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);');
 const put=db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');put.run(1,'profile',null,'{"name":"Home"}','{}',0);
 put.run(2,'module',null,JSON.stringify({name:'Vivo',sn:'0011223344556677',productId:268435459,gatewayType:'can',netId:2,workMode:0,extraConfig:null}),JSON.stringify({opaque:'preserved',netConfig:{ssid:'private-ssid',password:'private-password'},dataConfig:{layers:[{id:1,name:'Home',uniqueId:'home-layer',default:true,widgets:[]}]}}),0);
 t.after(()=>db.close());return {path,db,directory,read:()=>JSON.parse(db.prepare('SELECT data FROM json_store WHERE id=2').get().data)};
}
const add=(overrides={})=>({operation:'save-button',layerId:1,name:'Red',iconScalePercent:50,iconPng:png(4,2).toString('base64'),...overrides});

test('Vivo normal and pressed sizing follows desktop bounds, proportions and scale',()=>{
 for(const [width,height,scale,normal,pressed] of [[4,2,50,[120,60],[96,48]],[2,4,100,[120,240],[96,192]],[3,3,60,[144,144],[115,115]],[3,3,1,[2,2],[1,1]]]){
  const input=png(width,height),result=prepareVivoButtonImages(input,scale);assert.deepEqual(result.raw,input);assert.deepEqual(result.dimensions,{normal,pressed});
  for(const [key,size]of [['unpressed',normal],['pressed',pressed]]){const decoded=decodeVivoPng(result[key]);assert.deepEqual([decoded.width,decoded.height],size);assert.ok(decoded.rgba.every((byte,index)=>byte===[255,0,0,255][index%4]));}
 }
});
test('Vivo scaling does not bleed colors from transparent pixels',()=>{
 const result=decodeVivoPng(prepareVivoButtonImages(png(2,1,x=>x?[0,0,255,0]:[255,0,0,255]),50).unpressed);
 let partial=false;for(let i=0;i<result.rgba.length;i+=4){if(result.rgba[i+3]){assert.equal(result.rgba[i],255);assert.equal(result.rgba[i+2],0);}if(result.rgba[i+3]>0&&result.rgba[i+3]<255)partial=true;}assert.ok(partial);
});
test('Vivo image validation rejects malformed PNGs, invalid scale and zero-sized pressed images',()=>{
 for(const scale of [0,101,NaN,1.2,'50'])assert.throws(()=>prepareVivoButtonImages(png(1,1),scale));
 assert.throws(()=>prepareVivoButtonImages(Buffer.from('bad'),50));
 assert.throws(()=>prepareVivoButtonImages(png(1000,1),1),/too narrow/);
});
test('Vivo image edits retain button identity, bindings, opaque fields and other owners, and roll back attachments',async t=>{
 const f=await fixture(t);editNativeVivoLayers(f.path,2,[add()]);const button=f.read().dataConfig.layers[0].widgets[0];
 const bound={...f.read(),profiles:{Home:{[button.uniqueId]:{keyCode:101,opaque:'keep'}}}};f.db.prepare('UPDATE json_store SET data=? WHERE id=2').run(JSON.stringify(bound));
 f.db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(99,'widget/101/rawIcon',Buffer.from('other-owner'));
 const result=editNativeVivoLayers(f.path,2,[add({buttonId:101,name:'Renamed',iconScalePercent:75,iconPng:undefined})]);
 assert.equal(result.layers[0].widgets[0].iconScalePercent,75);assert.equal(f.read().dataConfig.layers[0].widgets[0].uniqueId,button.uniqueId);assert.deepEqual(f.read().profiles,bound.profiles);assert.deepEqual(f.read().netConfig,bound.netConfig);assert.equal(f.read().opaque,'preserved');
 assert.equal(Buffer.from(f.db.prepare('SELECT data FROM file_store WHERE owner_id=99').get().data).toString(),'other-owner');
 const before=f.read(),files=f.db.prepare('SELECT * FROM file_store ORDER BY rowid').all();
 assert.throws(()=>editNativeVivoLayers(f.path,2,[add({buttonId:101,name:'Will roll back'}),{operation:'remove-button',layerId:1,buttonId:101}]),/bindings/);
 assert.deepEqual(f.read(),before);assert.deepEqual(f.db.prepare('SELECT * FROM file_store ORDER BY rowid').all(),files);
});
test('Vivo candidate archive includes generated states and excludes original images, secrets and removed buttons',async t=>{
 const f=await fixture(t),before=await readFile(f.path);
 const result=await prepareNativeModuleChange(f.path,{operation:'vivo',moduleId:2,layerChanges:[add()]});assert.deepEqual(await readFile(f.path),before);
 const archive=join(f.directory,'config.tgz');await writeFile(archive,Buffer.from(result.archiveBase64,'base64'));
 assert.deepEqual(execFileSync('tar',['-tzf',archive],{encoding:'utf8'}).trim().split('\n').sort(),['com_res101/default.bin','com_res101/pressed.bin','config.json']);
 const bytes=execFileSync('tar',['-xOzf',archive,'com_res101/default.bin']);assert.equal(bytes.readUInt32LE(0)>>>10&2047,120);assert.equal(bytes.readUInt32LE(0)>>>21,60);assert.equal(bytes.readUInt32LE(4),120*60*2);assert.equal(bytes.subarray(8,10).toString('hex'),'f800');assert.ok(!JSON.stringify(result).includes('private-'));assert.equal(result.deploymentAvailable,false);
 const removed=await prepareNativeModuleChange(f.path,{operation:'vivo',moduleId:2,layerChanges:[add(),{operation:'remove-button',layerId:1,buttonId:101}]});assert.equal(removed.review.widgets,0);assert.equal(removed.buttonPreview,undefined);assert.deepEqual(await readFile(f.path),before);
});
test('Vivo button creation rejects full layers, retained assets, duplicate attachments and unknown bindings',async t=>{
 const f=await fixture(t);editNativeVivoLayers(f.path,2,Array.from({length:6},()=>add()));assert.throws(()=>editNativeVivoLayers(f.path,2,[add()]),/six buttons/);
 editNativeVivoLayers(f.path,2,[{operation:'remove-button',layerId:1,buttonId:101}]);f.db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(2,'widget/101/rawIcon',png(1,1));assert.throws(()=>editNativeVivoLayers(f.path,2,[add()]),/retained assets/);
 f.db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(2,'widget/102/rawIcon',png(1,1));assert.throws(()=>editNativeVivoLayers(f.path,2,[add({buttonId:102})]),/ambiguous/);
});
