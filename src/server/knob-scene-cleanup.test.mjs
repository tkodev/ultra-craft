import test from 'node:test';
import assert from 'node:assert/strict';
import {knobCleanupProfiles} from './knob-scene-cleanup.mjs';
import {senseCubeCleanupProfiles} from './sense-scene-cleanup.mjs';

const knob = {productId: 268435458, serialNo: 'fixture-knob', config: {button: {keyCode: 0,
  singleClick: {actions: [{type: 'CHANGE_PROFILE', values: [{id: '1', value: 'profile_2'}]}]}}}};
const profile = modules => ({id: 'profile_1', default: true, widget: [{type: 'TIME'}], module: modules});
test('last Knob button removal emits an empty key before the canonical request, retaining rotations', () => {
  const before = [profile([knob])], next = [profile([{...knob, config: {clockwise: {id: 'local:bright', type: 'LOCAL_BRIGHT'}}}])];
  const unchanged = structuredClone(next), result = knobCleanupProfiles(before, next);
  assert.deepEqual(result[0].module[0].config, {clockwise: {id: 'local:bright', type: 'LOCAL_BRIGHT'}, button: {keyCode: 0}});
  assert.deepEqual(next, unchanged);
  const removed = knobCleanupProfiles(before, [profile([])]);
  assert.deepEqual(removed[0].module[0], {...knob, config: {button: {keyCode: 0}}});
});
test('canonical remaining button already clears missing gestures; unchanged opaque imports are preserved', () => {
  assert.equal(knobCleanupProfiles([profile([knob])], [profile([{...knob, config: {button: {keyCode: 0, doubleClick: {actions: [{type: 'DELAY'}]}}}}])]), null);
  const unknown = [profile([{...knob, config: {opaque: true, button: {keyCode: 99}}}])];
  assert.equal(knobCleanupProfiles(unknown, unknown), null);
  assert.throws(() => knobCleanupProfiles(unknown, [profile([])]));
});
test('mixed Sense and Knob deletion composes one empty cleanup profile with exactly one default', () => {
  const sense = {productId: 268435460, serialNo: 'fixture-sense', config: [{mode: 0, actions: [{type: 'DELAY'}]}]};
  const unrelated = {productId: 268435457, serialNo: 'fixture-dot', config: [{keyCode: 2, singleClick: {actions: [{type: 'DELAY'}]}}]};
  const before = [profile([knob, sense, unrelated])], next = [{id: 'profile_2', default: true, widget: [], module: []}];
  for (const order of [[senseCubeCleanupProfiles, knobCleanupProfiles], [knobCleanupProfiles, senseCubeCleanupProfiles]]) {
    let combined = next;
    for (const cleanup of order) combined = cleanup(before, combined) ?? combined;
    assert.equal(combined.filter(profile => profile.default).length, 1);
    const deleted = combined.find(profile => profile.id === 'profile_1');
    assert.deepEqual(deleted.widget, []);
    assert.equal(deleted.module.length, 2);
    assert.deepEqual(deleted.module.find(module => module.productId === 268435458).config, {button: {keyCode: 0}});
    assert.deepEqual(deleted.module.find(module => module.productId === 268435460).config, [{mode: 0, actions: [], name: '', icon: '', show: false}]);
  }
  // Recovery reverses the source/candidate snapshots and needs the same cleanup.
  assert.ok(knobCleanupProfiles([profile([knob])], next));
});
