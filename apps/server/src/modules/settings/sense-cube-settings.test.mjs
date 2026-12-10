import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createSenseCubeSettings } from './sense-cube-settings.mjs';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'sense-settings-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const state = { value: 50, online: true, sessions: 0, calls: [], failWrite: false, failRead: false,
    responseSerial: 'module-private', writeDeviceId: 15, ignoreWrite: false, productId: 268435460, hook: () => {} };
  const device = { async withSession(operation, options) {
    assert.equal(options.serialNo, 'corebar-private');
    const session = ++state.sessions;
    return operation({ async request(act, data) {
      state.calls.push({ session, act, data }); await state.hook(act, data);
      if (act === 30730) return { data: [{ serialNo: 'module-private', online: state.online }] };
      assert.equal(data.serialNo, 'module-private'); assert.equal(data.deviceId, 15); assert.equal(data.propertyId, 1);
      if (act === 30200) {
        if (state.failRead) throw new Error('private failure');
        return { data: { serialNo: state.responseSerial, deviceId: 15, propertyId: 1, result: state.value } };
      }
      assert.equal(act, 30201); if(!state.ignoreWrite)state.value = data.value;
      if (state.failWrite) { state.failWrite = false; throw new Error('Lost acknowledgement with private data'); }
      return { data: { serialNo: state.responseSerial, deviceId: state.writeDeviceId, propertyId: 1 } };
    } });
  } };
  const options = { device, directory, resolveModule: async id => id === 8 ? { serialNo: 'module-private', productId: state.productId } : null };
  const settings = createSenseCubeSettings(options);
  const input = { moduleId: 8, serialNo: 'corebar-private' };
  async function apply(value = 55) {
    const before = await settings.inspect(input);
    return settings.apply({ ...input, value, expectedRevision: before.revision });
  }
  return { directory, state, options, settings, input, apply };
}

test('sensitivity changes only its property, verifies with a fresh session, and restores a private durable backup', async t => {
  const f = await fixture(t), result = await f.apply();
  assert.equal(result.state, 'applied'); assert.equal(f.state.value, 55);
  const write = f.state.calls.find(call => call.act === 30201);
  assert.ok(f.state.calls.some(call => call.act === 30200 && call.session > write.session));
  const path = join(f.directory, `${result.backupId}.json`);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.equal(JSON.parse(await readFile(path)).record.before, 50);
  const backups = await f.settings.listBackups();
  assert.equal(JSON.stringify(backups).includes('private'), false);
  assert.equal(JSON.stringify(result).includes('private'), false);
  assert.equal((await f.settings.restore(result)).state, 'restored');
  assert.equal(f.state.value, 50);
  assert.deepEqual(f.state.calls.filter(call => call.act === 30201).map(call => call.data), [55, 50].map(value => ({ serialNo: 'module-private', deviceId: 15, propertyId: 1, value })));
});

test('the firmware property-ID acknowledgement quirk still requires exact fresh readback',async t=>{
 const f=await fixture(t);f.state.writeDeviceId=1;
 const applied=await f.apply();assert.equal(applied.state,'applied');assert.equal((await f.settings.restore(applied)).state,'restored');
 f.state.ignoreWrite=true;assert.equal((await f.apply()).state,'rolled-back');assert.equal(f.state.value,50);
 f.state.ignoreWrite=false;f.state.writeDeviceId=2;assert.notEqual((await f.apply()).state,'applied');
});

test('bounds, unsupported modules, missing identity, offline modules, and stale revisions cannot write', async t => {
  const f = await fixture(t), before = await f.settings.inspect(f.input);
  for (const value of [-1, 101, 1.5, '50', null]) await assert.rejects(f.settings.apply({ ...f.input, value, expectedRevision: before.revision }));
  await assert.rejects(f.settings.inspect({ ...f.input, moduleId: 9 }), /Unsupported/);
  await assert.rejects(f.settings.inspect({ moduleId: 8 }), /identity/);
  f.state.productId = 1; await assert.rejects(f.settings.inspect(f.input), /Unsupported/); f.state.productId = 268435460;
  f.state.online = false;
  await assert.rejects(f.settings.apply({ ...f.input, value: 55, expectedRevision: before.revision }), /offline/);
  f.state.online = true; f.state.value = 49;
  await assert.rejects(f.settings.apply({ ...f.input, value: 55, expectedRevision: before.revision }), /changed/);
  assert.equal(f.state.calls.filter(call => call.act === 30201).length, 0);
});

test('a mismatched property response is rejected without exposing identity', async t => {
  const f = await fixture(t); f.state.responseSerial = 'different-private';
  await assert.rejects(f.settings.inspect(f.input), error => !error.message.includes('private') && /Invalid/.test(error.message));
});

test('lost write acknowledgement rolls back after reading the actual value', async t => {
  const f = await fixture(t); f.state.failWrite = true;
  assert.equal((await f.apply()).state, 'rolled-back');
  assert.equal(f.state.value, 50);
});

test('backup is durable before the write and a second drift check prevents a stale edit', async t => {
  const f = await fixture(t), before = await f.settings.inspect(f.input);
  let reads = 0;
  f.state.hook = async act => {
    if (act === 30200 && ++reads === 2) {
      assert.equal((await f.settings.listBackups()).length, 1);
      f.state.value = 51;
    }
  };
  await assert.rejects(f.settings.apply({ ...f.input, value: 55, expectedRevision: before.revision }), /changed/);
  assert.equal(f.state.value, 51);
  assert.equal(f.state.calls.filter(call => call.act === 30201).length, 0);
});

test('overlapping operations cannot interleave module writes', async t => {
  const f = await fixture(t);
  let release, entered;
  const blocked = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  f.state.hook = async () => { entered(); await blocked; };
  const inspection = f.settings.inspect(f.input);
  await started;
  await assert.rejects(f.settings.inspect(f.input), /in progress/);
  release(); await inspection;
});

test('a changed value is never overwritten by rollback or restore', async t => {
  const f = await fixture(t), applied = await f.apply();
  f.state.value = 61;
  assert.equal((await f.settings.restore(applied)).state, 'uncertain');
  assert.equal(f.state.value, 61);
  assert.equal(f.state.calls.filter(call => call.act === 30201).length, 1);
  await assert.rejects(f.apply(62), /Recover/);
});

test('interrupted operations remain recoverable after restart', async t => {
  const f = await fixture(t), applied = await f.apply();
  const path = join(f.directory, `${applied.backupId}.json`), envelope = JSON.parse(await readFile(path));
  envelope.record.state = 'applying';
  envelope.sha256 = createHash('sha256').update(JSON.stringify(envelope.record)).digest('hex');
  await writeFile(path, JSON.stringify(envelope));
  const restarted = createSenseCubeSettings(f.options);
  assert.equal((await restarted.listBackups())[0].state, 'uncertain');
  const observed = await restarted.inspect(f.input);
  await assert.rejects(restarted.apply({ ...f.input, value: 60, expectedRevision: observed.revision }), /Recover/);
  assert.equal((await restarted.restore(applied)).state, 'restored');
  assert.equal(f.state.value, 50);
});

test('an unavailable readback preserves a recovery record and retries without applying another change', async t => {
  const f = await fixture(t);
  f.state.hook = act => { if (act === 30201) f.state.failRead = true; };
  const result = await f.apply();
  assert.equal(result.state, 'uncertain'); assert.equal(f.state.value, 55);
  f.state.hook = () => {}; f.state.failRead = false;
  assert.equal((await f.settings.restore(result)).state, 'restored');
  assert.equal(f.state.value, 50);
});

test('corrupted backup cannot write or be silently skipped', async t => {
  const f = await fixture(t), applied = await f.apply();
  const path = join(f.directory, `${applied.backupId}.json`), envelope = JSON.parse(await readFile(path));
  envelope.record.before = 5;
  await writeFile(path, JSON.stringify(envelope));
  await assert.rejects(f.settings.restore(applied), /Invalid/);
  await assert.rejects(f.settings.listBackups(), /Invalid/);
  assert.equal(f.state.value, 55);
});
