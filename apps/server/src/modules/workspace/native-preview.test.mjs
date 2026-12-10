import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { previewNativeProfiles } from '@ultra-craft/corebar/native-project';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'ultra-preview-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, 'source.umpf');
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE json_store(id INTEGER PRIMARY KEY,type TEXT,k1 TEXT,"columns" TEXT,data TEXT,sort_id INTEGER)');
  const put = (id, type, k1, columns, data, order) => db.prepare('INSERT INTO json_store VALUES(?,?,?,?,?,?)')
    .run(id, type, k1, JSON.stringify(columns), JSON.stringify(data), order);
  put(8, 'profile', 'true', { name: 'First', icon: '', preferred: true, showName: false }, { moduleConfigList: ['not-the-payload'] }, 0);
  put(2, 'profile', 'false', { name: 'Second', icon: '', preferred: false, showName: true }, {}, 1);
  put(9, 'profileCbWidget', '8', { uid: 'editor-id' }, { deploymentData: { id: 'device-id', type: 'SENSE_CUBE', param: { uid: '5', unknown: 42 } } }, 1);
  put(10, 'profileCbWidget', '8', {}, { deploymentData: { id: 'clock', type: 'TIME' } }, 0);
  put(5, 'module', null, { sn: 'private-module', productId: 268435460 }, { profiles: {
    profile_8: { deployConfig: [{ action: { target: 'profile_2' } }] }, profile_2: { deployConfig: [] },
  } }, 0);
  put(6, 'host', null, { token: 'private-host-token' }, {}, 0);
  db.close();
  return path;
}

test('native preview preserves deployment IDs, parameters, module bindings and explicit order without writing the project', async t => {
  const path = await fixture(t); const original = await readFile(path);
  const report = previewNativeProfiles(path);
  assert.equal(report.deploymentReady, false); assert.equal(report.restorableBackup, false);
  assert.equal(report.request.act, 1108);
  assert.deepEqual(report.request.data.map(profile => profile.id), ['profile_8', 'profile_2']);
  const first = report.request.data[0];
  assert.equal(first.default, true); assert.equal(first.iconScale, 100);
  assert.deepEqual(first.widget.map(widget => widget.id), ['clock', 'device-id']);
  assert.deepEqual(first.widget[1].param, { uid: '5', unknown: 42 });
  assert.deepEqual(first.module, [{ productId: 268435460, serialNo: 'private-module', config: [{ action: { target: 'profile_2' } }] }]);
  assert.deepEqual(report.request.data[1].module, []);
  assert.equal(JSON.stringify(report).includes('private-host-token'), false);
  assert.equal(JSON.stringify(report).includes('not-the-payload'), false);
  assert.deepEqual(await readFile(path), original);
});

test('native preview flags ambiguous order and refuses orphan widgets or missing profile fields', async t => {
  const path = await fixture(t);
  const edit = sql => { const db = new DatabaseSync(path); db.exec(sql); db.close(); };
  edit('UPDATE json_store SET sort_id=0 WHERE id=9');
  const ambiguous = previewNativeProfiles(path);
  assert.equal(ambiguous.warnings.length, 1);
  assert.equal(ambiguous.deploymentReady, false);
  edit("UPDATE json_store SET sort_id=1,k1='99' WHERE id=9");
  assert.throws(() => previewNativeProfiles(path), /relationships/);
  edit("UPDATE json_store SET k1='8' WHERE id=9; UPDATE json_store SET \"columns\"='{}' WHERE id=8");
  assert.throws(() => previewNativeProfiles(path), /attributes/);
});
