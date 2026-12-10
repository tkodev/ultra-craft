import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { eq, sql } from 'drizzle-orm';

import { openDatabase, type DatabaseOptions } from './database';
import { importLegacyFiles } from './import-legacy';
import { createRepository } from './repository';
import { deviceCredentials, hardwareLeases, operations, preferences, providerConnections, stateFiles } from './schema';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const pgTestUrl = process.env.REDESIGN_TEST_DATABASE_URL;
const ownerId = 'fixture-owner';
const statePath = 'native-workspace-aaaaaaaaaaaaaaaa/state.json';
const key = randomBytes(32).toString('base64');

for (const mode of ['local', 'hosted'] as const) {
  test(`${mode}: migrations, owner scope, encrypted credentials and state survive reopening`,
    { skip: mode === 'hosted' && !pgTestUrl }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'ultra-craft-db-test-'));
    const options: DatabaseOptions = mode === 'local'
      ? { mode, directory: join(root, 'database') }
      : { mode, url: pgTestUrl! };
    let handle = await openDatabase(options);
    t.after(async () => {
      await handle.close();
      await rm(root, { recursive: true, force: true });
    });
    await handle.migrate();
    await handle.migrate();
    const workspaceId = randomUUID();
    if (mode === 'local') {
      await assert.rejects(openDatabase(options), /Another process owns this PGlite directory/);
    } else {
      await handle.acquireWorkspaceOwnership(workspaceId);
      const otherHandle = await openDatabase(options);
      try {
        await assert.rejects(otherHandle.acquireWorkspaceOwnership(workspaceId), /Another server owns this workspace/);
      } finally {
        await otherHandle.close();
      }
    }
    const identity = { workspaceId, ownerId, encryptionKey: key };
    let repo = createRepository(handle.db, identity);
    await repo.initialize();
    assert.deepEqual(await repo.getPreferences(), { theme: 'dark' });
    const [defaultPreference] = await handle.db.insert(preferences).values({ workspaceId })
      .returning({ theme: preferences.theme });
    assert.deepEqual(defaultPreference, { theme: 'dark' });
    await repo.updatePreferences({ theme: 'system' });
    assert.deepEqual(await repo.getPreferences(), { theme: 'system' });
    await repo.updatePreferences({ theme: 'light' });
    const recovery = { phase: 'applying', version: 1, baselineHash: hash('original'), applied: 'baseline' };
    await repo.writeState(statePath, recovery);
    const savedDevice = { token: 'fixture-pairing-secret', clientId: 'fixture-client', serialNo: 'fixture-serial', host: '192.0.2.10' };
    await repo.writeState('corebar-auth.json', savedDevice);
    await repo.writeState('corebar-device.json', { host: '192.0.2.11' });
    const savedConnections = { beszel: { name: 'Fixture server', url: 'https://fixture.invalid', token: 'fixture-beszel-secret' } };
    await repo.writeState('connections.json', savedConnections);
    assert.deepEqual(await repo.readState('connections.json', { includeLegacyConnections: false }), {});
    const truenas = { name: 'NAS', url: 'wss://fixture.invalid', key: 'fixture-truenas-secret' };
    await repo.writeState('connections.json', { truenas });
    const temperaturePublisher = { url: 'https://fixture.invalid', token: 'fixture-temperature-secret' };
    await repo.writeState('beszel-temperature.json', temperaturePublisher);

    const paired = await handle.db.select().from(deviceCredentials).where(eq(deviceCredentials.workspaceId, workspaceId));
    const providers = await handle.db.select().from(providerConnections).where(eq(providerConnections.workspaceId, workspaceId));
    const state = await handle.db.select().from(stateFiles).where(eq(stateFiles.workspaceId, workspaceId));
    const raw = JSON.stringify([paired, providers, state]);
    assert.doesNotMatch(raw, /fixture-pairing-secret|fixture-beszel-secret|fixture-temperature-secret|fixture-truenas-secret/);
    assert.match(raw, /Fixture server/);

    await handle.close();
    handle = await openDatabase(options);
    repo = createRepository(handle.db, identity);
    await repo.initialize();
    assert.deepEqual(await repo.getPreferences(), { theme: 'light' });
    assert.equal(JSON.stringify(await repo.readState(statePath)), JSON.stringify(recovery));
    assert.deepEqual(await repo.readState('corebar-device.json'), { host: '192.0.2.11' });
    assert.deepEqual(await repo.readState('corebar-auth.json'), savedDevice);
    assert.deepEqual(await repo.readState('connections.json'), { ...savedConnections, truenas });
    assert.deepEqual(await repo.readState('connections.json', { includeLegacyConnections: false }), { truenas });
    assert.deepEqual(await repo.readState('beszel-temperature.json'), temperaturePublisher);

    const wrongKey = createRepository(handle.db, { ...identity, encryptionKey: randomBytes(32).toString('base64') });
    await wrongKey.initialize();
    await assert.rejects(wrongKey.readState('corebar-auth.json'), /Could not decrypt stored credentials/);
    await assert.rejects(wrongKey.readState('beszel-temperature.json'), /Could not decrypt stored credentials/);
    const stranger = createRepository(handle.db, { ...identity, ownerId: 'stranger' });
    await assert.rejects(stranger.initialize(), /owner does not match/);
    await assert.rejects(stranger.readState('corebar-auth.json'), /Initialize/);
    const other = createRepository(handle.db, { ...identity, workspaceId: randomUUID() });
    await other.initialize();
    assert.equal(await other.readState('corebar-auth.json'), undefined);
    assert.equal(await other.readState('beszel-temperature.json'), undefined);
    await assert.rejects(() => repo.updatePreferences({ theme: 'unsupported' } as never), /Unsupported/);
  });

  test(`${mode}: hardware operations reject overlap and require recovery after uncertainty`,
    { skip: mode === 'hosted' && !pgTestUrl }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'ultra-craft-lease-test-'));
    const handle = await openDatabase(mode === 'local'
      ? { mode, directory: join(root, 'database') }
      : { mode, url: pgTestUrl! });
    t.after(async () => {
      await handle.close();
      await rm(root, { recursive: true, force: true });
    });
    await handle.migrate();
    const workspaceId = randomUUID();
    const repo = createRepository(handle.db, { workspaceId, ownerId, encryptionKey: key });
    await repo.initialize();

    let signalStarted: (() => void) | undefined;
    let finish: (() => void) | undefined;
    const started = new Promise<void>(resolve => { signalStarted = resolve; });
    const release = new Promise<void>(resolve => { finish = resolve; });
    const initial = repo.withHardwareOperation('corebar', 'workspace/deploy', async () => {
      signalStarted?.();
      await release;
      return { phase: 'recovery-required' };
    }, { isUncertain: result => result.phase === 'recovery-required' });
    await started;
    try {
      await assert.rejects(repo.withHardwareOperation('corebar', 'device/pair', async () => true),
        { reason: 'busy' });
    } finally {
      finish?.();
    }
    assert.deepEqual(await initial, { phase: 'recovery-required' });
    await assert.rejects(repo.withHardwareOperation('corebar', 'device/pair', async () => true),
      { reason: 'recovery-required' });
    await repo.withHardwareOperation('corebar', 'workspace/restore', async () => ({ phase: 'ready' }), { recovery: true });
    await repo.withHardwareOperation('corebar', 'device/pair', async () => true);

    const records = await handle.db.select().from(operations).where(eq(operations.workspaceId, workspaceId));
    assert.deepEqual(Object.fromEntries(records.map(({ kind, state }) => [kind, state])), {
      'workspace/deploy': 'uncertain', 'workspace/restore': 'finished', 'device/pair': 'finished',
    });

    const interruptedId = randomUUID();
    await handle.db.insert(operations).values({
      id: interruptedId, workspaceId, target: 'corebar', kind: 'settings/screensaver', state: 'running',
    });
    await handle.db.insert(hardwareLeases).values({
      workspaceId, target: 'corebar', operationId: interruptedId, expiresAt: sql`now() - interval '1 minute'`,
    });
    const restarted = createRepository(handle.db, { workspaceId, ownerId, encryptionKey: key });
    await restarted.initialize();
    await assert.rejects(restarted.withHardwareOperation('corebar', 'device/pair', async () => true),
      { reason: 'recovery-required' });
    await restarted.withHardwareOperation('corebar', 'settings/restore-screensaver', async () => true, { recovery: true });
    const [interrupted] = await handle.db.select().from(operations).where(eq(operations.id, interruptedId));
    assert.equal(interrupted?.state, 'uncertain');
  });
}

test('backs up legacy state and native references before an idempotent import', async t => {
  const root = await mkdtemp(join(tmpdir(), 'ultra-craft-import-test-'));
  const handle = await openDatabase({ mode: 'local', directory: join(root, 'database') });
  t.after(async () => {
    await handle.close();
    await rm(root, { recursive: true, force: true });
  });
  await handle.migrate();
  const repo = createRepository(handle.db, { workspaceId: 'fixture', ownerId, encryptionKey: key });
  await repo.initialize();

  const legacy = join(root, 'legacy');
  const dataDirectory = dirname(statePath);
  const original = join(root, 'original.umpf');
  const bundle = 'fixture-native-bundle';
  const recovery = { version: 1, phase: 'applying', baselineHash: hash(bundle), applied: 'baseline' };
  const selection = { version: 1, revision: 'reviewed', active: 'initial', records: [{ id: 'initial', label: 'Fixture project', source: original }] };
  await mkdir(join(legacy, dataDirectory, 'baseline'), { recursive: true });
  await mkdir(join(legacy, 'configurations'));
  await writeFile(original, bundle);
  await writeFile(join(legacy, dataDirectory, 'baseline/baseline.umpf'), bundle);
  const manifestFile = join(legacy, dataDirectory, 'baseline/manifest.json');
  await writeFile(manifestFile, JSON.stringify({ sha256: hash('different') }));
  await writeFile(join(legacy, statePath), JSON.stringify(recovery));
  await writeFile(join(legacy, 'configurations/selection.json'), JSON.stringify(selection));
  const temperature = { url: 'https://fixture.invalid', token: 'temperature-import-fixture' };
  await writeFile(join(legacy, 'beszel-temperature.json'), JSON.stringify(temperature), { mode: 0o600 });

  const options = { repository: repo, sourceDirectory: legacy, backupDirectory: join(root, 'backups'), sourceFiles: [original] };
  await assert.rejects(importLegacyFiles(options), /checksum does not match/);
  assert.equal(await repo.readState(statePath), undefined);
  await writeFile(manifestFile, JSON.stringify({ sha256: hash(bundle) }));

  const imported = await importLegacyFiles(options);
  assert.equal(imported.imported, true);
  assert.equal(imported.records, 3);
  assert.equal(imported.files, 6);
  assert.deepEqual(await repo.readState(statePath), recovery);
  assert.deepEqual(await repo.readState('configurations/selection.json'), selection);
  assert.deepEqual(await repo.readState('beszel-temperature.json'), temperature);
  const rows = await handle.db.select().from(stateFiles).where(eq(stateFiles.workspaceId, 'fixture'));
  assert.doesNotMatch(JSON.stringify(rows), /temperature-import-fixture/);
  assert.equal(await readFile(join(imported.folder, 'files/beszel-temperature.json'), 'utf8'), JSON.stringify(temperature));
  assert.equal(await readFile(join(imported.folder, 'files', statePath), 'utf8'), JSON.stringify(recovery));
  assert.equal(await readFile(join(legacy, statePath), 'utf8'), JSON.stringify(recovery));
  assert.equal((await importLegacyFiles(options)).imported, false);

  await writeFile(join(legacy, statePath), JSON.stringify({ ...recovery, phase: 'ready' }));
  await assert.rejects(importLegacyFiles(options), /already refers to different files/);
  assert.deepEqual(await repo.readState(statePath), recovery);
});
