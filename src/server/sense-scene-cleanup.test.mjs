import test from 'node:test';
import assert from 'node:assert/strict';
import {senseCubeCleanupProfiles} from './sense-scene-cleanup.mjs';

const tap = mode => ({mode, actions: [{type: 'CHANGE_PROFILE', values: [{id: '1', value: 'profile_2'}]}], name: 'Tap', show: true, icon: ''});
const profile = scenes => ({id: 'profile_1', widget: [{type: 'TIME'}], module: scenes === null ? [] : [{productId: 268435460, serialNo: 'fixture-sense', config: scenes}]});

test('omitted Sense tap modes are overwritten with empty scenes before canonical deployment', () => {
  const before = [profile([tap(0), tap(1)])], next = [profile([tap(1)])];
  const result = senseCubeCleanupProfiles(before, next);
  assert.deepEqual(result[0].module[0].config, [tap(1), {mode: 0, actions: [], name: '', icon: '', show: false}]);
  assert.deepEqual(next, [profile([tap(1)])]);
  assert.deepEqual(before, [profile([tap(0), tap(1)])]);
});

test('removing the final binding retains module identity only for the cleanup stage', () => {
  const result = senseCubeCleanupProfiles([profile([tap(0)])], [profile(null)]);
  assert.deepEqual(result, [profile([{mode: 0, actions: [], name: '', icon: '', show: false}])]);
  const replacement = {id: 'profile_2', default: true, module: [], widget: []};
  const deleted = senseCubeCleanupProfiles([{...profile([tap(0)]), default: true}], [replacement]);
  assert.deepEqual(deleted, [replacement, {...profile([{mode: 0, actions: [], name: '', icon: '', show: false}]), default: false, widget: []}]);
  assert.equal(deleted.filter(profile => profile.default).length, 1);
});

test('unmodified and replaced scenes need no cleanup, including unknown unchanged imports', () => {
  const before = [profile([tap(0)])], next = structuredClone(before);
  next[0].module[0].config[0].actions[0].values[0].value = 'profile_3';
  assert.equal(senseCubeCleanupProfiles(before, next), null);
  const unknown = [profile({opaque: true})];
  assert.equal(senseCubeCleanupProfiles(unknown, unknown), null);
  assert.throws(() => senseCubeCleanupProfiles(unknown, [profile(null)]));
  assert.throws(() => senseCubeCleanupProfiles([profile([tap(99)])], [profile(null)]));
  assert.throws(() => senseCubeCleanupProfiles([profile([tap(0), tap(0)])], [profile(null)]));
});
