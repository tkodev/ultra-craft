import test from 'node:test';
import assert from 'node:assert/strict';
import { truenasMetrics, snapshot } from './metrics.ts';

test('TrueNAS computes RAM from physical availability and selects the hottest CPU core', () => {
  const fields = {
    cpu: { cpu: { usage: 0, temp: null }, cpu0: { usage: 0, temp: 43 }, cpu1: { usage: 0, temp: 51 } },
    memory: { physical_memory_total: 1000, physical_memory_available: 750 },
  };
  const metric = truenasMetrics(fields);
  assert.equal(metric.cpu, 0);
  assert.equal(metric.ram, 25);
  assert.equal(metric.temperature, 51);
  assert.equal(truenasMetrics(fields, 'cpu0').temperature, 43);
  assert.equal(truenasMetrics(fields, 'missing').temperature, null);
});

test('missing, invalid and out-of-range values remain unavailable', () => {
  const empty = { cpu: null, ram: null, temperature: null, sensors: {} };
  assert.deepEqual(truenasMetrics({}), empty);
  assert.deepEqual(truenasMetrics({
    cpu: { cpu: { usage: 101, temp: '40' } },
    memory: { physical_memory_total: 0, physical_memory_available: 0 },
  }), empty);
});

test('freshness uses observation time', () => {
  const source = {
    id: 'truenas', kind: 'truenas', name: 'TrueNAS', configured: true, error: null,
    staleAfterMs: 15000, observedAt: 1000, metrics: truenasMetrics({}),
  };
  assert.equal(snapshot(source, 16001).status, 'stale');
  assert.equal(snapshot(source, 2000).status, 'live');
  assert.equal(snapshot({ ...source, error: 'Disconnected' }, 2000).status, 'error');
  assert.equal(snapshot({ ...source, observedAt: 100000 }, 2000).status, 'stale');
});
