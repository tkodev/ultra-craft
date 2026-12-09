import test from 'node:test';
import assert from 'node:assert/strict';
import { createBeszelA2uiCard, createBeszelA2uiUpdate, beszelA2uiData } from './beszel-a2ui.mjs';

const input = { name: 'Arcturus', systemId: 'host1', sensor: 'cpu', now: 2000,
  sample: { systemId: 'host1', sensor: 'cpu', status: 'live', observedAt: 1000, staleAfterMs: 90000,
    cpu: 0, ram: 42, disk: 11, temperature: 0 } };

test('native card has a connected component tree and four resolvable metric bindings', () => {
  const card = createBeszelA2uiCard(input);
  assert.equal(card.width, 261);
  const [create, components, data] = card.ui;
  assert.ok(card.ui.every(message => message.version === 'v0.9.1'));
  assert.equal(create.createSurface.surfaceId, components.updateComponents.surfaceId);
  assert.equal(create.createSurface.surfaceId, data.updateDataModel.surfaceId);
  const byId = new Map(components.updateComponents.components.map(component => [component.id, component]));
  assert.equal(byId.size, components.updateComponents.components.length);
  const visited = new Set();
  function visit(id) {
    assert.ok(!visited.has(id), `Duplicate or cyclic component: ${id}`);
    visited.add(id);
    const component = byId.get(id);
    assert.ok(component, `Missing component: ${id}`);
    if (component.text?.path) assert.ok(Object.hasOwn(data.updateDataModel.value, component.text.path.slice(1)));
    if (component.child) visit(component.child);
    component.children?.forEach(visit);
  }
  visit('root');
  assert.equal(visited.size, byId.size);
  assert.deepEqual(['cpu', 'memory', 'disk', 'temperature'].map(field => data.updateDataModel.value[field]), ['0%', '42%', '11%', '0°C']);
});

test('updates target the supplied host instance and reject a different host layout', () => {
  const card = createBeszelA2uiCard(input);
  const update = createBeszelA2uiUpdate({ ...input, layoutId: card.layoutId, instanceId: 'host-assigned-instance' });
  assert.equal(update.incremental, false);
  assert.equal(JSON.parse(update.dataModel).updateDataModel.surfaceId, 'host-assigned-instance');
  assert.throws(() => createBeszelA2uiUpdate({ ...input, systemId: 'host2', layoutId: card.layoutId, instanceId: 'host-assigned-instance' }), /does not match/);
  assert.throws(() => createBeszelA2uiUpdate({ ...input, layoutId: card.layoutId }), /instance/);
  assert.notEqual(createBeszelA2uiCard({ ...input, systemId: 'host2' }).layoutId, card.layoutId);
});

test('native data hides stale and wrong-host readings and preserves unavailable pool values', () => {
  for (const patch of [{ observedAt: -100000 }, { systemId: 'other' }, { sensor: 'other' }, { status: 'unavailable' }]) {
    const data = beszelA2uiData({ ...input, sample: { ...input.sample, ...patch } });
    assert.equal(data.status, 'UNAVAILABLE');
    assert.deepEqual([data.cpu, data.memory, data.disk, data.temperature], ['—', '—', '—', '—']);
  }
  assert.equal(beszelA2uiData({ ...input, stopped: true }).status, 'PAUSED');
  const pool = beszelA2uiData({ ...input, sample: { ...input.sample, zfsPools: { corehdd: null } } });
  assert.equal(pool.diskLabel, 'COREHDD');
  assert.equal(pool.disk, '—');
  assert.equal(pool.status, 'PARTIAL');
});
