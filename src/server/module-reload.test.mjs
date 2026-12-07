import test from 'node:test';
import assert from 'node:assert/strict';
import {moduleBindingsChanged} from './module-reload.mjs';

const module = (serialNo = 'test-dot') => ({productId: 268435457, serialNo, config: []});
const profile = (id = 'profile_1', modules = [module()]) => ({id, name: 'Profile', default: true, widget: [], module: modules});

test('module refresh ignores profile labels, widgets, defaults and inventory ordering', () => {
  const before = [profile('profile_1', [module('a'), module('b')]), profile('profile_2')];
  const after = structuredClone(before).reverse();
  after[1].module.reverse();
  after[1].name = 'Renamed';
  after[1].widget = [{id: 'clock', type: 'TIME'}];
  after[1].default = false;
  after.push(profile('empty', []));
  assert.equal(moduleBindingsChanged(before, after), false);
});

test('new, removed and changed bindings require refresh even on the same profile', () => {
  const before = [profile()];
  const after = structuredClone(before);
  after[0].module[0].config = [{keyCode: 1, doubleClick: {actions: [{type: 'CHANGE_PROFILE', values: [{id: '1', value: 'profile_2'}]}]}}];
  assert.equal(moduleBindingsChanged(before, after), true);
  assert.equal(moduleBindingsChanged(after, before), true);
  assert.equal(moduleBindingsChanged(before, [profile('profile_1', [])]), true);
  assert.equal(moduleBindingsChanged(before, [profile('profile_2')]), true);
  assert.equal(moduleBindingsChanged(before, [profile('profile_1', [module('replacement')])]), true);
  assert.deepEqual(before, [profile()]);
});

test('unknown module configuration changes are detected without interpreting them', () => {
  const before = [profile()];
  const after = structuredClone(before);
  after[0].module[0].extension = {newField: true};
  assert.equal(moduleBindingsChanged(before, after), true);
});

test('invalid or ambiguous inventories do not silently compare equal', () => {
  for (const invalid of [null, [{}], [profile(), profile()], [profile('profile_1', [module(), module()])], [profile('profile_1', [{}])]]) {
    assert.throws(() => moduleBindingsChanged([], invalid));
    assert.throws(() => moduleBindingsChanged(invalid, []));
  }
});
