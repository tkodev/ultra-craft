import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCorebarManager } from './corebar-manager.mjs';

test('pairing persists private credentials atomically and exposes only public state', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-pair-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'pairing.json'); let calls = 0, closed = false;
  const manager = createCorebarManager('192.0.2.1', { stateFile: file,
    discover: async () => ({ serialNo: 'fixture-serial', version: '1.0.9(9)', advertisedTcpPort: 7431 }),
    connect: async (_host, options) => { assert.equal(options.port, 7431); return {
      pair: async (id, name) => { calls++; assert.ok(id); assert.equal(name, 'Ultra Craft'); return 'fixture-private-token'; },
      close: () => { closed = true; },
    }; },
  });
  assert.equal((await manager.status()).paired, false);
  const results = await Promise.all([manager.pair(), manager.pair()]);
  assert.equal(calls, 1); assert.equal(closed, true);
  assert.equal(results[0].paired, true); assert.ok(!JSON.stringify(results).includes('fixture-private-token'));
  const saved = JSON.parse(await readFile(file, 'utf8')); assert.equal(saved.token, 'fixture-private-token');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await manager.status()).paired, true);
  assert.ok(!JSON.stringify(await manager.status()).includes('fixture-private-token'));
});
test('pairing denial never writes credentials or marks the device paired', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-pair-')); t.after(() => rm(directory, { recursive: true, force: true }));
  let closed = false;
  const manager = createCorebarManager('192.0.2.1', { stateFile: join(directory, 'pairing.json'),
    discover: async () => ({ serialNo: 'fixture', advertisedTcpPort: 7431 }),
    connect: async () => ({ pair: async () => { throw new Error('Denied'); }, close: () => { closed = true; } }),
  });
  await assert.rejects(manager.pair(), /Denied/); assert.equal(closed, true); assert.equal((await manager.status()).paired, false);
});

test('catalog reads authenticate the matching paired device and omit private catalog fields', async t => {
  const { writeFile } = await import('node:fs/promises');
  const directory=await mkdtemp(join(tmpdir(),'ultra-catalog-'));t.after(()=>rm(directory,{recursive:true,force:true}));
  const stateFile=join(directory,'state.json');await writeFile(stateFile,JSON.stringify({host:'192.0.2.1',serialNo:'device1',clientId:'client',token:'private-token'}));
  let closed=false;
  const manager=createCorebarManager('192.0.2.1',{stateFile,
    discover:async()=>({serialNo:'device1',advertisedTcpPort:7431}),
    connect:async()=>({authenticate:async token=>assert.equal(token,'private-token'),request:async(act,parent)=>{
      assert.equal(act,1002);assert.equal(parent,'sys.widget.apps');
      return {data:[{id:'app.one',name:'Example app',type:'APPS',last:true,param:{token:'private-extra'}}]};
    },close:()=>{closed=true;}}),
  });
  assert.deepEqual(await manager.catalog('sys.widget.apps'),[{id:'app.one',name:'Example app',type:'APPS',leaf:true}]);assert.equal(closed,true);
  let connected=false;
  const changed=createCorebarManager('192.0.2.1',{stateFile,discover:async()=>({serialNo:'different'}),connect:async()=>{connected=true;}});
  await assert.rejects(changed.catalog(),/identity changed/);assert.equal(connected,false);
});

test('saved credentials are not live status; address changes survive restart and verify serial before authentication', async t => {
  const { writeFile } = await import('node:fs/promises');
  const directory = await mkdtemp(join(tmpdir(), 'ultra-reconnect-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const stateFile = join(directory, 'pairing.json');
  const saved = { host: '192.0.2.1', serialNo: 'expected', clientId: 'client', token: 'private-token' };
  await writeFile(stateFile, JSON.stringify(saved));
  let clock = 100000, serialNo = 'expected', connects = 0, closed = 0;
  const dependencies = { stateFile, now: () => clock,
    discover: async host => ({ host, serialNo, version: 'fixture', advertisedTcpPort: 7431 }),
    connect: async () => { connects++; return { authenticate: async token => assert.equal(token, saved.token), close: () => { closed++; } }; },
  };
  const manager = createCorebarManager('', dependencies);
  assert.equal((await manager.status()).host, saved.host);
  assert.equal((await manager.status()).state, 'unchecked');
  assert.equal((await manager.check()).state, 'authenticated');
  assert.equal(closed, 1);
  clock += 31000;
  assert.equal((await manager.status()).state, 'unchecked');
  await manager.setHost('192.0.2.2');
  assert.equal((await stat(join(directory, 'corebar-device.json'))).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(stateFile, 'utf8')), saved);
  const restarted = createCorebarManager('192.0.2.99', dependencies);
  assert.equal((await restarted.status()).host, '192.0.2.2');
  serialNo = 'other';
  const mismatch = await restarted.check();
  assert.equal(mismatch.state, 'identity-changed'); assert.equal(connects, 1);
  assert.equal(JSON.stringify(mismatch).includes('private-token'), false);
  serialNo = 'expected';
  assert.equal((await restarted.check()).state, 'authenticated');
  assert.equal(connects, 2);
  await assert.rejects(manager.setHost('https://invalid.test'), /IPv4/);
});

test('check failures expose their stage, close rejected sessions and preserve pairing for retry', async t => {
  const { writeFile } = await import('node:fs/promises');
  const directory = await mkdtemp(join(tmpdir(), 'ultra-failure-')); t.after(() => rm(directory, { recursive: true, force: true }));
  const stateFile = join(directory, 'pairing.json');
  const raw = JSON.stringify({ host: '192.0.2.1', serialNo: 'expected', clientId: 'client', token: 'private-token' });
  await writeFile(stateFile, raw);
  for (const stage of ['unreachable', 'connection-failed', 'authentication-failed']) {
    let closed = false;
    const manager = createCorebarManager('', { stateFile,
      discover: async () => { if (stage === 'unreachable') throw Error('private-error'); return { serialNo: 'expected', advertisedTcpPort: 7431 }; },
      connect: async () => { if (stage === 'connection-failed') throw Error('private-error'); return {
        authenticate: async () => { throw Error('private-error'); }, close: () => { closed = true; },
      }; },
    });
    const result = await manager.check(); assert.equal(result.state, stage); assert.equal(result.paired, true);
    assert.equal(JSON.stringify(result).includes('private-'), false);
    assert.equal(closed, stage === 'authentication-failed');
    assert.equal(await readFile(stateFile, 'utf8'), raw);
  }
});

test('pending checks coalesce and block address changes and pairing', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-busy-')); t.after(() => rm(directory, { recursive: true, force: true }));
  let release, began;
  const started = new Promise(resolve => { began = resolve; });
  const manager = createCorebarManager('192.0.2.1', { stateFile: join(directory, 'pairing.json'),
    discover: async () => { began(); return new Promise(resolve => { release = () => resolve({ serialNo: 'device', version: 'fixture' }); }); },
  });
  const first = manager.check(); await started;
  const second = manager.check();
  await assert.rejects(manager.setHost('192.0.2.2'), /in progress/);
  await assert.rejects(manager.pair(), /in progress/);
  release();
  assert.deepEqual(await first, await second);
  assert.equal((await manager.status()).state, 'unpaired');
});

test('event listeners reject a project identity mismatch before discovery or authentication',async t=>{
 const {writeFile}=await import('node:fs/promises');const directory=await mkdtemp(join(tmpdir(),'ultra-events-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const stateFile=join(directory,'pairing.json');await writeFile(stateFile,JSON.stringify({host:'192.0.2.1',serialNo:'paired-device',clientId:'client',token:'private'}));
 const manager=createCorebarManager('',{stateFile,discover:()=>assert.fail('Do not contact the wrong project device')});
 await assert.rejects(manager.openEvents({serialNo:'other-device'}),/different CoreBAR/);
});

test('module status polling defers to foreground sessions and releases its connection first', async t => {
  const { writeFile } = await import('node:fs/promises');
  const directory = await mkdtemp(join(tmpdir(), 'ultra-module-status-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const stateFile = join(directory, 'pairing.json');
  await writeFile(stateFile, JSON.stringify({ host: '192.0.2.1', serialNo: 'device', clientId: 'client', token: 'fixture-token' }));
  const started = Promise.withResolvers();
  const status = Promise.withResolvers();
  const calls = [];
  const manager = createCorebarManager('192.0.2.1', {
    stateFile,
    discover: async () => ({ serialNo: 'device', advertisedTcpPort: 7431 }),
    connect: async () => ({
      authenticate: async () => {},
      request: async (act, serials) => {
        calls.push(act);
        if (act === 30730) {
          assert.deepEqual(serials, ['module']);
          started.resolve();
          return status.promise;
        }
        return { code: 200 };
      },
      close: () => calls.push('closed'),
    }),
  });

  const poll = manager.readModuleStatus(['module'], { serialNo: 'device' });
  await started.promise;
  const foreground = manager.withSession((session) => session.request(30100, 'can'), { serialNo: 'device' });
  assert.equal(await manager.readModuleStatus(['module'], { serialNo: 'device' }), null);
  assert.deepEqual(calls, [30730]);
  const observed = { code: 200, data: [{ serialNo: 'module', online: true }] };
  status.resolve(observed);
  assert.deepEqual(await poll, observed);
  assert.deepEqual(await foreground, { code: 200 });
  assert.deepEqual(calls, [30730, 'closed', 30100, 'closed']);
});
