import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeVivoImage, buildVivoLayerResources} from './native-vivo-image.mjs';

test('opaque RGB primaries use the desktop header, byte count and big-endian RGB565 pixels', () => {
  const rgba = Uint8Array.from([255,0,0,255, 0,255,0,255, 0,0,255,255]);
  // Header: format 4, width 3, height 1; payload length 6. No alpha bytes.
  assert.equal(encodeVivoImage({width:3,height:1,rgba}).toString('hex'), '040c200006000000f80007e0001f');
});

test('a single translucent pixel selects format 5 and retains alpha on every pixel without premultiplying', () => {
  const rgba = Buffer.from([255,0,0,128, 0,255,0,255, 0,0,255,0, 255,255,255,254]);
  const before = Buffer.from(rgba);
  assert.equal(encodeVivoImage({width:2,height:2,rgba}).toString('hex'), '050840000c000000f8008007e0ff001f00fffffe');
  assert.deepEqual(rgba, before);
});

test('dimensions must fit the 11-bit header and input byte length must be exact', () => {
  const valid = {width:1,height:1,rgba:Buffer.from([0,0,0,255])};
  for (const input of [{...valid,width:0},{...valid,height:2048},{...valid,width:1.5},
    {...valid,rgba:[0,0,0,255]},{...valid,rgba:Buffer.alloc(3)},{...valid,rgba:Buffer.alloc(5)},
    {...valid,width:2047,height:2047},undefined]) assert.throws(() => encodeVivoImage(input), /Invalid Vivo/);
  const image = encodeVivoImage({width:2047,height:1,rgba:Buffer.alloc(2047*4,255)});
  assert.equal((image.readUInt32LE(0) >>> 10) & 2047, 2047);
});

const configuration = () => ({layers:[{id:1,uniqueId:'layer_1',name:'Home',default:true,widgets:[{
  id:101,uniqueId:'widget_101',name:'Button',type:1,icon:'widget/101/rawIcon',
  iconUnpressed:'widget/101/unpressedIcon',iconPressed:'widget/101/pressedIcon',iconScalePercent:80,
}]}]});

test('resource preparation uses separate saved states and excludes unrelated attachments', () => {
  const config = configuration(), before = structuredClone(config);
  const images = new Map([
    ['widget/101/unpressedIcon',{width:1,height:1,rgba:Buffer.from([255,0,0,255])}],
    ['widget/101/pressedIcon',{width:1,height:1,rgba:Buffer.from([0,0,255,128])}],
    ['unrelated-secret',{width:1,height:1,rgba:Buffer.alloc(4)}],
  ]);
  const result = buildVivoLayerResources(config, images);
  assert.deepEqual([...result.files.keys()], ['com_res101/default.bin','com_res101/pressed.bin']);
  assert.equal(result.files.get('com_res101/default.bin').toString('hex'),'0404200002000000f800');
  assert.equal(result.files.get('com_res101/pressed.bin').toString('hex'),'0504200003000000001f80');
  assert.equal(result.bytes,21); assert.equal(result.deployable,false);
  assert.deepEqual(config,before); assert.equal(images.size,3);
});

test('missing images, unsupported mappings and excessive resource totals cannot produce a partial result', () => {
  const config = configuration();
  assert.throws(() => buildVivoLayerResources(config,new Map()),/Missing Vivo Cube image/);
  config.layers[0].widgets[0].iconPressed = '../other-module';
  assert.throws(() => buildVivoLayerResources(config,new Map()),/image mapping/);
  const image = {width:600,height:600,rgba:Buffer.alloc(600*600*4,255)};
  const images = new Map(['unpressed','pressed'].map(state => [`widget/101/${state}Icon`,image]));
  assert.throws(() => buildVivoLayerResources(configuration(),images),/preparation limit/);
});
