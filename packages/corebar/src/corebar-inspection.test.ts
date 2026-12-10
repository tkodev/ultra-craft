import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectCorebar } from './corebar-inspection.ts';
import type { CorebarSession } from './corebar-session.ts';

const saved = { host: '192.0.2.1', serialNo: 'private-serial', token: 'private-token' };
function fixture(request: CorebarSession['request'], authenticate: CorebarSession['authenticate'] = async () => {}) {
  let closed = false;
  return {
    get closed() { return closed; },
    discover: async () => ({ serialNo: saved.serialNo, advertisedTcpPort: 7431, version: 'fixture' }),
    connect: async () => ({ request, authenticate, close: () => { closed = true; } }),
  };
}

test('inspection authenticates then sends only known reads and excludes private fields', async () => {
  const calls: [number, unknown][] = []; let authenticated = false;
  const deps = fixture(async (act, data) => {
    assert.equal(authenticated, true); calls.push([act, data]);
    if (act === 30710) return { data: [{ label: 'Default', value: 'private-id', token: 'private-token' }] };
    if (act === 30730) return { data: [{ online: true, serialNo: 'private-serial' }] };
    return { data: [{ appName: 'Example', application: 'com.example.app', versionName: '1.0',
      config: true, allowProfile: true, sessionToken: 'private-session', icon: 'http://private-url' }] };
  }, async token => { assert.equal(token, saved.token); authenticated = true; });
  const report = await inspectCorebar(saved, deps);
  assert.deepEqual(calls, [[30710, null], [30730, []], [30740, { type: 'APP_LIST', value: 'ALL' }]]);
  assert.equal(report.authenticated, true);
  assert.equal(report.restorableBackup, false);
  assert.equal(report.deploymentReady, false);
  assert.deepEqual(report.modules, [{ online: true }]);
  assert.equal(JSON.stringify(report).includes('private-'), false);
  assert.deepEqual(report.errors, []);
  assert.equal(deps.closed, true);
});

test('identity mismatch and rejected authentication prevent inventory reads', async () => {
  let connected = false;
  await assert.rejects(inspectCorebar(saved, {
    discover: async () => ({ serialNo: 'other', advertisedTcpPort: 7431, version: 'fixture' }),
    connect: async () => { connected = true; throw new Error('Unexpected connection'); },
  }), /identity changed/);
  assert.equal(connected, false);
  let requested = false;
  const deps = fixture(async () => { requested = true; return {}; }, async () => { throw Error('Rejected'); });
  await assert.rejects(inspectCorebar(saved, deps), /Rejected/);
  assert.equal(requested, false);
  assert.equal(deps.closed, true);
});

test('failed and malformed reads remain unavailable, preserve other sections, and hide error details', async () => {
  const deps = fixture(async act => {
    if (act === 30710) throw Error('private-token');
    if (act === 30730) return { data: [{ online: 'false' }] };
    return { data: [] };
  });
  const report = await inspectCorebar(saved, deps);
  assert.equal(report.profiles, null);
  assert.equal(report.modules, null);
  assert.deepEqual(report.apps, []);
  assert.deepEqual(report.errors.map(error => error.section), ['profiles', 'modules']);
  assert.equal(JSON.stringify(report).includes('private-token'), false);
  assert.equal(deps.closed, true);
});
