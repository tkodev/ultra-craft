import test from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'node:http';
import { createSource, startTrueNAS } from './connectors.mjs';
import { createApp } from '../../app.ts';
import { readConfig } from '../../config.mjs';

class FakeSocket extends EventTarget {
  static instances = [];
  sent = [];
  constructor(url) { super(); this.url = url; FakeSocket.instances.push(this); }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  close() { this.dispatchEvent(new Event('close')); }
  receive(data) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) })); }
}

test('TrueNAS authenticates, subscribes, receives telemetry, and stops cleanly', () => {
  const source = createSource('truenas', 'NAS', true, 15000);
  const stop = startTrueNAS(source, { url: 'wss://example/api/current', key: 'private-key', sensor: '' }, { WebSocketClass: FakeSocket });
  try {
    const socket = FakeSocket.instances.at(-1);
    socket.dispatchEvent(new Event('open'));
    assert.deepEqual(socket.sent[0], { jsonrpc: '2.0', id: 1, method: 'auth.login_with_api_key', params: ['private-key'] });
    socket.receive({ id: 1, result: true });
    assert.equal(socket.sent[1].method, 'core.subscribe');
    assert.deepEqual(socket.sent[1].params, ['reporting.realtime:{"interval":2}']);
    socket.receive({ id: 2, result: 'subscription' });
    socket.receive({ method: 'collection_update', params: { collection: 'disk.query', fields: {} } });
    assert.equal(source.observedAt, null);
    socket.receive({ method: 'collection_update', params: { collection: 'reporting.realtime', fields: { cpu: { cpu: { usage: 20, temp: 48 } }, memory: { physical_memory_total: 100, physical_memory_available: 25 } } } });
    assert.equal(source.metrics.cpu, 20); assert.equal(source.metrics.ram, 75);
    assert.equal(source.metrics.temperature, 48); assert.ok(source.observedAt);
    socket.receive({ method: 'notify_unsubscribed', params: {} });
    assert.equal(source.error, 'TrueNAS ended the telemetry subscription.');
  } finally { stop(); }
});
test('TrueNAS does not subscribe after denied authentication or leak upstream errors', () => {
  const source = createSource('truenas', 'NAS', true, 15000);
  const stop = startTrueNAS(source, { url: 'wss://example/api/current', key: 'secret' }, { WebSocketClass: FakeSocket });
  try {
    const socket = FakeSocket.instances.at(-1); socket.dispatchEvent(new Event('open'));
    socket.receive({ id: 1, error: { message: 'secret' } });
    assert.equal(socket.sent.length, 1); assert.ok(!source.error.includes('secret'));
  } finally { stop(); }
});

test('configuration rejects insecure TrueNAS authentication', () => {
  assert.throws(() => readConfig({ TRUENAS_URL: 'ws://nas/api/current' }));
  assert.throws(() => readConfig({ TRUENAS_URL: 'wss://user:password@nas/api/current' }));
});

test('local server serves the metrics API, rejects retired web routes and blocks hostile hosts', async t => {
  const app = createApp(readConfig({ PORT: '0' }));
  await app.listen({port:0,host:'127.0.0.1'}); t.after(() => app.close());
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const retiredPaths = [
    '/', '/automation', '/widget', '/experiments', '/store', '/marketplace',
    '/configuration', '/settings', '/device', '/app.mjs', '/constants/copy.mjs', '/styles.css',
  ];
  for (const path of retiredPaths) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
  const response = await fetch(`${base}/api/metrics`);
  const body = await response.json(); assert.deepEqual(body.sources.map(source => source.status), ['unconfigured']);
  assert.equal((await fetch(`${base}/.env`)).status, 404);
  const hostileStatus = await new Promise((resolve, reject) => { get(`${base}/api/metrics`, { headers: { Host: 'attacker.example' } }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject); });
  assert.equal(hostileStatus, 403);
  assert.equal((await fetch(base, { method: 'POST' })).status, 405);
});
