import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm, readFile, writeFile, stat, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupNativeProject, verifyNativeBackup, restoreNativeBackup } from './native-backup.ts';
import { renameNativeProfile, summarizeNativeProject } from './native-project.ts';

async function fixture(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-backup-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = join(directory, 'source.umpf');
  const db = new DatabaseSync(source);
  db.exec(`CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,"columns" TEXT,data TEXT,sort_id INTEGER);
    CREATE TABLE file_store(owner_id INTEGER,file_name TEXT,data BLOB);
    CREATE TABLE property_store(property_name TEXT,property_value TEXT);
    CREATE TABLE future_vendor_data(value BLOB);`);
  const insert = db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)');
  insert.run(1, 'profile', 'true', JSON.stringify({ name: 'Baseline', preferred: true }), '{}', 0);
  insert.run(2, 'host', null, JSON.stringify({ token: 'private-token' }), '{}', 0);
  insert.run(3, 'profileCbWidget', '1', '{}', JSON.stringify({ deploymentData: { id: 'device-widget', type: 'SENSE_CUBE', param: { uid: '4' } } }), 0);
  insert.run(4, 'module', null, '{}', JSON.stringify({ profiles: { profile_1: { unknown: 'keep' } } }), 0);
  db.prepare('INSERT INTO file_store VALUES(?,?,?)').run(3, 'widget_icon', Buffer.from([0, 1, 255, 23]));
  db.exec("INSERT INTO property_store VALUES('unknown','preserved'); INSERT INTO future_vendor_data VALUES(X'abcdef');");
  db.close();
  return { directory, source, backup: join(directory, 'backup'), restored: join(directory, 'restored.umpf') };
}

test('native backup restores exact bytes, attachments, bindings and unknown tables after a disposable edit', async t => {
  const { directory, source, backup, restored } = await fixture(t);
  const original = await readFile(source);
  const manifest = await backupNativeProject(source, backup);
  assert.equal(manifest.inventory.attachmentCount, 1);
  assert.deepEqual(manifest.inventory.widgetTypes, ['SENSE_CUBE']);
  assert.equal(manifest.inventory.tables.includes('future_vendor_data'), true);
  assert.equal(manifest.deviceRestoreVerified, false);
  assert.equal(JSON.stringify(manifest).includes('private-token'), false);
  await restoreNativeBackup(backup, restored);
  renameNativeProfile(restored, 1, 'Disposable edit');
  assert.equal(summarizeNativeProject(restored).profiles[0].name, 'Disposable edit');
  const recovered = join(directory, 'recovered.umpf');
  await restoreNativeBackup(backup, recovered);
  assert.deepEqual(await readFile(recovered), original);
  assert.deepEqual(await readFile(source), original);
  assert.equal(summarizeNativeProject(recovered).profiles[0].name, 'Baseline');
  assert.equal((await stat(backup)).mode & 0o777, 0o700);
  for (const file of [recovered, join(backup, 'baseline.umpf'), join(backup, 'manifest.json')]) {
    assert.equal((await stat(file)).mode & 0o777, 0o600);
  }
});

test('backup and restore never replace existing destinations or alter source files', async t => {
  const { source, backup, restored } = await fixture(t);
  await backupNativeProject(source, backup);
  const bytes = await readFile(join(backup, 'baseline.umpf'));
  await assert.rejects(backupNativeProject(source, backup), { code: 'EEXIST' });
  assert.deepEqual(await readFile(join(backup, 'baseline.umpf')), bytes);
  await writeFile(restored, 'keep me');
  await assert.rejects(restoreNativeBackup(backup, restored), { code: 'EEXIST' });
  assert.equal(await readFile(restored, 'utf8'), 'keep me');
  await assert.rejects(restoreNativeBackup(backup, source), { code: 'EEXIST' });
  assert.deepEqual(await readFile(source), bytes);
});

test('damaged or incomplete backups cannot produce a restored file', async t => {
  const { source, backup, restored } = await fixture(t);
  await backupNativeProject(source, backup);
  const path = join(backup, 'baseline.umpf');
  const damaged = await readFile(path); damaged[damaged.length - 1] ^= 1;
  await writeFile(path, damaged);
  await assert.rejects(verifyNativeBackup(backup), /checksum/);
  await assert.rejects(restoreNativeBackup(backup, restored), /checksum/);
  await assert.rejects(stat(restored), { code: 'ENOENT' });
  await rm(join(backup, 'manifest.json'));
  await assert.rejects(restoreNativeBackup(backup, restored), { code: 'ENOENT' });
});

test('nonempty SQLite sidecars and invalid databases are rejected before backup or restore', async t => {
  const { source, backup, restored } = await fixture(t);
  for (const suffix of ['-wal', '-journal']) {
    await writeFile(`${source}${suffix}`, 'active data');
    await assert.rejects(backupNativeProject(source, backup), /Close the project/);
    await assert.rejects(stat(backup), { code: 'ENOENT' });
    await rm(`${source}${suffix}`);
  }
  await backupNativeProject(source, backup);
  await writeFile(`${restored}-wal`, 'uncheckpointed data');
  await assert.rejects(restoreNativeBackup(backup, restored), /Close the project/);
  await assert.rejects(stat(restored), { code: 'ENOENT' });
  await writeFile(source, 'not sqlite');
  await assert.rejects(backupNativeProject(source, `${backup}-invalid`));
  await assert.rejects(stat(`${backup}-invalid`), { code: 'ENOENT' });
  await mkdir(`${backup}-existing`);
  await assert.rejects(verifyNativeBackup(`${backup}-existing`), { code: 'ENOENT' });
});
