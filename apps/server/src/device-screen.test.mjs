import test from 'node:test';
import assert from 'node:assert/strict';
import { captureDeviceScreen } from './device-screen.mjs';

test('capture uses only a validated device address and a bounded argv command', async () => {
  const png = Buffer.alloc(24); Buffer.from('89504e470d0a1a0a','hex').copy(png); png.write('IHDR',12); png.writeUInt32BE(1424,16); png.writeUInt32BE(280,20);
  let calls=0;
  const result=await captureDeviceScreen('192.0.2.1',async(command,args,options)=>{calls++;assert.equal(command,'adb');assert.deepEqual(args,['-s','192.0.2.1:5555','exec-out','screencap','-p']);assert.equal(options.timeout,10000);return {stdout:png};});
  assert.deepEqual(result,png);assert.equal(calls,1);
  await assert.rejects(captureDeviceScreen('127.0.0.1;echo bad',()=>{throw Error('must not execute');}),/address/);
  await assert.rejects(captureDeviceScreen('192.0.2.1',async()=>({stdout:Buffer.from('not png')})),/Invalid device capture/);
});
