import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createStateStore } from './state-store.mjs';

test('database mode preserves the legacy file until an explicit import', async t => {
  const root = await mkdtemp(join(tmpdir(), 'ultra-craft-state-store-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const values = new Map();
  const stateStore = createStateStore({
    root,
    repository: {
      readState: async key => values.get(key),
      writeState: async (key, value) => values.set(key, value),
    },
  });
  const path = join(root, 'corebar-device.json');
  const legacy = { host: '192.0.2.10' };
  await writeFile(path, JSON.stringify(legacy));
  await assert.rejects(stateStore.readJson(path), { code: 'LEGACY_STATE_REQUIRES_IMPORT' });
  await assert.rejects(stateStore.writeJson(path, { host: '192.0.2.11' }), { code: 'LEGACY_STATE_REQUIRES_IMPORT' });

  values.set('corebar-device.json', legacy);
  await stateStore.writeJson(path, { host: '192.0.2.11' });
  assert.deepEqual(await stateStore.readJson(path), { host: '192.0.2.11' });
  assert.equal(await readFile(path, 'utf8'), JSON.stringify(legacy));
  await assert.rejects(stateStore.readJson(join(root, '..', 'other.json')), /outside|inside/);
});
