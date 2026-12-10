import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { isIP } from 'node:net';

const execute = promisify(execFile);

export async function captureDeviceScreen(host, run = execute) {
  if (isIP(host) !== 4) throw Error('Configure a CoreBAR address first');
  const { stdout } = await run('adb', ['-s', `${host}:5555`, 'exec-out', 'screencap', '-p'], {
    encoding: 'buffer', timeout: 10_000, maxBuffer: 8 * 1024 * 1024,
  });
  const bytes = Buffer.from(stdout);
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) || bytes.toString('ascii', 12, 16) !== 'IHDR') throw Error('Invalid device capture');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (width !== 1424 || height !== 280) throw Error('Unexpected CoreBAR display dimensions');
  return bytes;
}
