import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { previewNativeProfiles } from '@ultra-craft/corebar/native-project';
import { editNativeAutomation, previewNativeAutomation } from '../automation/native-automation.mjs';
import { createNativeWorkspace } from './native-workspace.mjs';

const sensorSerial = '000000000000000B';
const dotSerial = '000000000000000A';
const corebarSerial = 'profile-sync-fixture';

function put(db, id, type, columns, sort = 0) {
  db.prepare('INSERT INTO json_store VALUES(?,?,NULL,?,?,?)').run(id, type, JSON.stringify(columns), '{}', sort);
}

async function fixture(t, { sensorRule = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'ultra-profile-sync-recovery-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'source.umpf');
  const workingCopy = join(root, 'working.umpf');
  const db = new DatabaseSync(source);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,columns TEXT,data TEXT,sort_id INTEGER)');
  put(db, 1, 'profile', { name: 'Home', preferred: true, showName: false, icon: '' });
  put(db, 2, 'host', { sn: corebarSerial });
  put(db, 5, 'profile', { name: 'Study', preferred: false, showName: false, icon: '' }, 1);
  if (sensorRule) put(db, 3, 'module', { name: 'Sense Cube', sn: sensorSerial, productId: 268435460, gatewayType: 'can', workMode: 0, netId: 3 });
  db.close();
  if (sensorRule) editNativeAutomation(source, 'add', {
    name: 'Presence rule',
    enabled: true,
    trigger: { type: 'DEVICE_STATE', moduleId: 3, property: 'state', from: 'UNOCCUPIED', to: 'OCCUPIED' },
    actions: [{ type: 'DELAY', seconds: 1 }],
  });

  const original = previewNativeProfiles(source).request.data;
  const hardware = {
    profiles: structuredClone(original),
    activeProfileId: 'profile_5',
    rules: previewNativeAutomation(source),
    modules: sensorRule ? [sensorSerial] : [],
  };
  const calls = [];
  const faults = { gateway: 0, profiles: 0 };
  const device = {
    async withSession(task, identity) {
      assert.deepEqual(identity, { serialNo: corebarSerial });
      return task({
        async request(act, data) {
          calls.push(act);
          if (act === 30710) return { code: 200, data: hardware.profiles.map(profile => ({ value: profile.id, label: profile.name })) };
          if (act === 1003) return { code: 200, data: { id: hardware.activeProfileId } };
          if (act === 30730) return { code: 200, data: hardware.modules.map(serialNo => ({ serialNo, online: true })) };
          if (act === 30300) {
            if (faults.gateway > 0) {
              faults.gateway--;
              throw Error('Gateway update failed');
            }
            hardware.modules = Object.values(data).flatMap(gateway => gateway.endpoints.map(endpoint => endpoint.serialNumber));
            return { code: 200 };
          }
          if (act === 1108) {
            hardware.profiles = structuredClone(data);
            if (faults.profiles > 0) {
              faults.profiles--;
              throw Error('Profile acknowledgement lost');
            }
            return { code: 200 };
          }
          if (act === 1103) {
            hardware.activeProfileId = data;
            return { code: 200 };
          }
          throw Error(`Unexpected fixture action ${act}`);
        },
      }, { async refreshProfiles() {} });
    },
  };
  const options = { source, workingCopy, directory: join(root, 'state'), device, gatewayWait: async () => {} };
  const workspace = createNativeWorkspace(options);
  const view = await workspace.review();
  await workspace.confirmBaseline({ baselineHash: view.baselineHash, authorityConfirmed: true });
  return { workspace, options, hardware, original, faults, calls, workingCopy };
}

async function libraryReview(workspace) {
  const { revision, deviceRevision } = await workspace.profileSync();
  return { revision, deviceRevision, profileId: 1, scope: 'library', authorityConfirmed: true };
}

test('full-library Save protects modules still referenced by acknowledged global rules', async t => {
  const { workspace, calls, hardware } = await fixture(t, { sensorRule: true });
  const automation = await workspace.automation();
  const removedDraft = await workspace.automation('remove', { id: automation.rules[0].id, revision: automation.revision });
  assert.equal(removedDraft.rules.length, 0);
  assert.equal(removedDraft.appliedRules.length, 1);
  const { revision } = await workspace.review();
  await workspace.edit('remove-module', { revision, moduleId: 3, confirm: true });
  const input = await libraryReview(workspace);

  await assert.rejects(workspace.saveProfile(input), /Open Automations.*conflicting device rules/i);
  assert.deepEqual(hardware.modules, [sensorSerial]);
  assert.equal(hardware.rules.length, 1);
  assert.equal(calls.some(act => [30300, 1108, 1103, 30500].includes(act)), false);
});

test('a gateway failure before profile writes preserves device-only profiles', async t => {
  for (const failures of [1, 2]) {
    const { workspace, hardware, faults, calls, workingCopy, options } = await fixture(t);
    hardware.profiles.push({ ...structuredClone(hardware.profiles[1]), id: 'profile_99', name: 'Device only' });
    const previous = structuredClone(hardware.profiles);
    const local = new DatabaseSync(workingCopy);
    put(local, 3, 'module', { name: 'Dot Key', sn: dotSerial, productId: 268435457, gatewayType: 'can', workMode: 0, netId: 3 });
    local.close();
    faults.gateway = failures;

    const failed = await workspace.saveProfile(await libraryReview(workspace));
    assert.ok(failed.lastFailure);
    if (failures === 2) {
      assert.equal(failed.phase, 'recovery-required');
      const restarted = createNativeWorkspace(options);
      faults.gateway = 1;
      const restored = await restarted.restore({ revision: (await restarted.review()).revision, authorityConfirmed: true });
      assert.equal(restored.phase, 'ready');
    } else {
      assert.equal(failed.phase, 'ready');
    }
    assert.ok(calls.includes(30300));
    assert.equal(calls.some(act => [1108, 1103, 30500].includes(act)), false);
    assert.deepEqual(hardware.profiles, previous);
    assert.equal(hardware.activeProfileId, 'profile_5');
  }
});

test('full-library Save recovery preserves the observed active profile', async t => {
  for (const failures of [1, 2]) {
    const { workspace, options, hardware, original, faults, calls } = await fixture(t);
    const { revision } = await workspace.review();
    await workspace.edit('rename', { revision, id: 1, name: 'Updated Home' });
    faults.profiles = failures;
    const failed = await workspace.saveProfile(await libraryReview(workspace));
    assert.ok(failed.lastFailure);
    if (failures === 2) {
      assert.equal(failed.phase, 'recovery-required');
      const restarted = createNativeWorkspace(options);
      const restored = await restarted.restore({ revision: (await restarted.review()).revision, authorityConfirmed: true });
      assert.equal(restored.phase, 'ready');
    } else {
      assert.equal(failed.phase, 'ready');
    }
    assert.ok(calls.includes(1108));
    assert.deepEqual(hardware.profiles, original);
    assert.equal(hardware.activeProfileId, 'profile_5');
    assert.equal(calls.includes(30500), false);
  }
});
