import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createConnections, loadSavedConnections } from './connections.mjs';
import { readConfig } from '../../config.mjs';

test('TrueNAS settings keep credentials private and preserve retired connection records', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-connect-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const stateFile = join(directory, 'connections.json');
  const legacy = { url: 'obsolete', token: 'legacy-credential', systemId: 'host1' };
  await writeFile(stateFile, JSON.stringify({ beszel: legacy }), { mode: 0o600 });

  const config = await loadSavedConnections(readConfig({}), stateFile);
  const connections = createConnections(config, {
    stateFile,
    WebSocketClass: class extends EventTarget { close() {} },
  });
  t.after(() => connections.close());

  const publicSettings = await connections.update({ url: 'wss://nas.example.com/api/current', key: 'secret' });
  assert.deepEqual(publicSettings, {
    truenas: { url: 'wss://nas.example.com/api/current', name: 'TrueNAS', sensor: '', hasCredential: true },
  });
  await assert.rejects(connections.update({ url: 'file:///etc/passwd' }));
  assert.deepEqual(connections.settings(), publicSettings);
  const saved = JSON.parse(await readFile(stateFile, 'utf8'));
  assert.deepEqual(saved.beszel, legacy);
  assert.equal(saved.truenas.key, 'secret');
  assert.equal((await stat(stateFile)).mode & 0o777, 0o600);
  const restored = await loadSavedConnections(readConfig({}), stateFile);
  assert.deepEqual(restored.truenas, saved.truenas);
  assert.equal(connections.metrics()[0].status, 'waiting');
});
