import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCorebarSettings } from './corebar-settings.mjs';

const baseline = () => ({ featureEnabled: true, lockTime: 'TIME_2MIN', ver: 2, uri: 'original.png', packageName: 'com.example.saver', futureSetting: { color: 42 } });
async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-craft-settings-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const fake = { current: baseline(), writes: [], reads: 0, failRead: false, failWrites: 0, loseAck: false, afterWrite: null, afterSession: null, sessions: 0, readSessions: [], writeSessions: [] };
  const device = { async withSession(task, options) {
    assert.deepEqual(options, { serialNo: 'test-corebar' });
    const sessionId = ++fake.sessions;
    const result = await task({ async request(type, payload) {
      assert.equal(payload.type, 'BASE_SET');
      if (type === 30740) {
        assert.equal(payload.value, null);
        fake.reads++;
        fake.readSessions.push(sessionId);
        if (fake.failRead) throw new Error('query fail');
        return { code: 200, data: structuredClone(fake.current) };
      }
      assert.equal(type, 30741);
      fake.writes.push(structuredClone(payload.value));
      fake.writeSessions.push(sessionId);
      const state = JSON.parse(await readFile(join(directory, 'screensaver-state.json'), 'utf8'));
      assert.equal(state.phase, 'applying', 'backup state is durable before a device write');
      assert.deepEqual(JSON.parse(await readFile(join(directory, state.previous.file), 'utf8')).config, baseline());
      if (fake.failWrites-- > 0) throw new Error('write rejected');
      fake.current = structuredClone(payload.value);
      if (fake.afterWrite) fake.afterWrite(fake.current);
      if (fake.loseAck) { fake.loseAck = false; throw new Error('connection closed after write'); }
      return { code: 200, data: null };
    } });
    if (fake.afterSession) await fake.afterSession();
    return result;
  } };
  const create = (overrides = {}) => createCorebarSettings({ device, directory, serialNo: 'test-corebar', ...overrides });
  return { fake, create, manager: create(), directory };
}
const input = view => ({ revision: view.revision, featureEnabled: false, lockTime: 'TIME_3MIN' });

test('device-created version-zero settings can change delay and restore without inventing media fields',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ultra-empty-saver-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const original={featureEnabled:false,lockTime:'NEVER',ver:0};let current=structuredClone(original);
 const device={withSession:async task=>task({request:async(act,payload)=>{if(act===30741)current=structuredClone(payload.value);return {code:200,data:structuredClone(current)};}})};
 const settings=createCorebarSettings({device,directory,serialNo:'fixture'});let view=await settings.review();assert.equal(view.available,true);
 view=await settings.apply({revision:view.revision,featureEnabled:false,lockTime:'TIME_30S'});assert.deepEqual(current,{...original,lockTime:'TIME_30S'});
 await settings.restore({revision:view.revision});assert.deepEqual(current,original);
});

test('unavailable or malformed baseline never permits a write', async t => {
  const { fake, manager } = await fixture(t);
  for (const current of [null, {}, { ...baseline(), lockTime: null }, { ...baseline(), featureEnabled: 'true' }]) {
    fake.current = current;
    const view = await manager.review();
    assert.equal(view.available, false);
    assert.equal(view.revision, null);
    await assert.rejects(manager.apply(input(view)), /unavailable|unsupported/);
  }
  fake.failRead = true;
  assert.equal((await manager.review()).available, false);
  assert.equal(fake.writes.length, 0);
});

test('apply and explicit restore preserve all fields and report runtime reload requirement', async t => {
  const { fake, manager, directory } = await fixture(t);
  const original = await manager.review();
  const applied = await manager.apply(input(original));
  assert.deepEqual(fake.current, { ...baseline(), featureEnabled: false, lockTime: 'TIME_3MIN' });
  assert.equal(applied.available, true);
  assert.equal(applied.phase, 'ready');
  assert.equal(applied.refreshRequired, 'change-profile-on-device');
  assert.match(applied.lastResult, /physical behavior still needs checking/);
  assert.deepEqual(applied.restoreSettings, original.settings);
  assert.equal(applied.delayOptions.find(d => d.value === 'TIME_2MIN').firmwareIdleSeconds, 40);
  assert.ok(fake.readSessions.at(-1) > fake.writeSessions.at(-1), 'apply readback uses a fresh authenticated session');
  await manager.restore({ revision: applied.revision });
  assert.ok(fake.readSessions.at(-1) > fake.writeSessions.at(-1), 'restore readback uses a fresh authenticated session');
  assert.deepEqual(fake.current, baseline());
  const saved = JSON.parse(await readFile(join(directory, 'screensaver-state.json'), 'utf8'));
  assert.equal(saved.phase, 'ready');
});

test('stale reviews and unrecognized edits are rejected before any write', async t => {
  const { fake, manager } = await fixture(t);
  const view = await manager.review();
  await assert.rejects(manager.apply({ ...input(view), lockTime: '60000' }), /supported/);
  await assert.rejects(manager.apply({ ...input(view), uri: 'changed' }), /supported/);
  fake.current.futureSetting.color = 43;
  await assert.rejects(manager.apply(input(view)), /settings changed/);
  assert.equal(fake.writes.length, 0);
});

test('a lost acknowledgement rolls back and verifies the entire prior object', async t => {
  const { fake, manager } = await fixture(t);
  const view = await manager.review();
  fake.loseAck = true;
  await assert.rejects(manager.apply(input(view)), /Previous stored settings were restored/);
  assert.deepEqual(fake.current, baseline());
  assert.equal(fake.writes.length, 2);
  assert.ok(fake.readSessions.at(-1) > fake.writeSessions.at(-1), 'rollback readback uses a fresh authenticated session');
  assert.equal((await manager.review()).phase, 'ready');
});

test('failed rollback blocks new changes until an explicit verified restore', async t => {
  const { fake, manager, create } = await fixture(t);
  const view = await manager.review();
  fake.failWrites = 2;
  await assert.rejects(manager.apply(input(view)), /rollback could not be verified/);
  const reopened = create();
  const failed = await reopened.review();
  assert.equal(failed.phase, 'recovery-required');
  await assert.rejects(reopened.apply(input(failed)), /Restore/);
  const restored = await reopened.restore({ revision: failed.revision });
  assert.equal(restored.phase, 'ready');
  assert.deepEqual(fake.current, baseline());
});

test('interrupted writes remain blocked after restart and stale recovery review cannot overwrite external changes', async t => {
  const { fake, manager, create, directory } = await fixture(t);
  await manager.apply(input(await manager.review()));
  const path = join(directory, 'screensaver-state.json');
  const state = JSON.parse(await readFile(path, 'utf8'));
  await writeFile(path, JSON.stringify({ ...state, phase: 'applying' }));
  const reopened = create();
  const view = await reopened.review();
  assert.equal(view.phase, 'recovery-required');
  fake.current.lockTime = 'TIME_4MIN';
  await assert.rejects(reopened.restore({ revision: view.revision }), /settings changed/);
  assert.equal(fake.writes.length, 1);
  await reopened.restore({ revision: (await reopened.review()).revision });
  assert.deepEqual(fake.current, baseline());
});

test('corrupt backups and a different paired device cannot be restored', async t => {
  const { manager, create, fake, directory } = await fixture(t);
  await manager.apply(input(await manager.review()));
  await assert.rejects(create({ serialNo: 'another-corebar' }).review(), /Unsupported/);
  const state = JSON.parse(await readFile(join(directory, 'screensaver-state.json'), 'utf8'));
  await writeFile(join(directory, state.previous.file), JSON.stringify({ serialNo: 'test-corebar', config: { ...baseline(), featureEnabled: false } }));
  await assert.rejects(create().review(), /backup changed/);
  assert.equal(fake.writes.length, 1);
});

test('loss of an unknown field in readback is treated as failed preservation', async t => {
  const { fake, manager } = await fixture(t);
  const view = await manager.review();
  fake.afterWrite = value => { delete value.futureSetting; };
  await assert.rejects(manager.apply(input(view)), /rollback could not be verified/);
  assert.equal((await manager.review()).phase, 'recovery-required');
  assert.equal(fake.writes.length, 2);
});

test('settings that revert after closing the write session fail verification and roll back', async t => {
  const { fake, manager } = await fixture(t);
  const view = await manager.review();
  fake.afterSession = () => {
    if (fake.writes.length === 1) {
      fake.current.lockTime = 'TIME_5MIN';
      fake.afterSession = null;
    }
  };
  await assert.rejects(manager.apply(input(view)), /Previous stored settings were restored/);
  assert.deepEqual(fake.current, baseline());
  assert.equal(fake.writes.length, 2);
});

test('overlapping operations cannot open a second device session', async t => {
  const { create } = await fixture(t);
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const pending = new Promise(resolve => { release = resolve; });
  let calls = 0;
  const manager = create({ device: { async withSession(task) {
    calls++; entered(); await pending;
    return task({ request: async () => ({ code: 200, data: baseline() }) });
  } } });
  const review = manager.review();
  await started;
  await assert.rejects(manager.review(), /operation in progress/);
  assert.equal(calls, 1);
  release();
  assert.equal((await review).available, true);
});
