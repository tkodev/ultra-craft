import test from 'node:test';
import assert from 'node:assert/strict';
import { createMacMetricsRuntime } from './mac-metrics-runtime.mjs';

test('Mac metrics require a local macOS server and reject unsupported sources', async () => {
  const metrics = createMacMetricsRuntime({
    device: {}, workspace: {}, macMetricsAvailable: false,
    createRuntime: () => assert.fail('Metrics cannot run on this server'),
  });
  await assert.rejects(metrics.start(), /local macOS/);
  await assert.rejects(metrics.start({ source: 'other' }), /supported metrics source/);
  assert.deepEqual(await metrics.stop(), { enabled: false, working: false });
});

test('stopping Mac metrics waits for an in-progress start', async () => {
  const events = [];
  const started = Promise.withResolvers();
  const proceed = Promise.withResolvers();
  let enabled = false;
  let allowedTypes;
  const status = () => ({ enabled, working: false });
  const metrics = createMacMetricsRuntime({
    device: {},
    workspace: { deviceIdentity: async () => 'fixture', allowedMetricTypes: async () => ['CPU', 'NETWORK'] },
    createRuntime: options => {
      allowedTypes = options.allowedTypes;
      return {
        status,
        async start() {
          events.push('starting');
          started.resolve();
          await proceed.promise;
          enabled = true;
          events.push('started');
          return status();
        },
        stop() {
          enabled = false;
          events.push('stopped');
        },
        close() { enabled = false; },
      };
    },
  });
  const start = metrics.start();
  await started.promise;
  const stop = metrics.stop();
  assert.deepEqual(events, ['starting']);
  proceed.resolve();
  assert.equal((await start).enabled, true);
  assert.equal((await stop).enabled, false);
  assert.deepEqual(events, ['starting', 'started', 'stopped']);
  assert.deepEqual(await allowedTypes(), ['CPU', 'NETWORK']);
  await metrics.close();
  await assert.rejects(metrics.start(), /closed/);
});
