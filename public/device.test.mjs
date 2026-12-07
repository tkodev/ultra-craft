import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { mountDevice } from './device.mjs';
import { copy } from './constants/copy.mjs';

test('device form preserves unsaved input and offers pairing again after authentication failure', async t => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  t.after(() => { globalThis.document = oldDocument; globalThis.fetch = oldFetch; });
  const window = new Window(); globalThis.document = window.document;
  const calls = [];
  let current = { configured: true, host: '192.0.2.1', paired: true, state: 'unchecked' };
  globalThis.fetch = async (url, options) => {
    calls.push({ url, input: options?.body && JSON.parse(options.body) });
    if (url.endsWith('/address')) current = { ...current, host: JSON.parse(options.body).host, state: 'unchecked' };
    if (url.endsWith('/check')) current = { ...current, state: 'authentication-failed' };
    if (url.endsWith('/pair')) current = { ...current, state: 'authenticated' };
    return new Response(JSON.stringify(current));
  };
  const root = window.document.createElement('section'); window.document.body.append(root);
  const controller = mountDevice(root); await controller.ready;
  assert.match(root.textContent, /could not authenticate/);
  const buttons = () => [...root.querySelectorAll('button')];
  assert.ok(buttons().find(button => button.textContent === copy.pairAgain));
  const input = root.querySelector('input'); input.value = '192.0.2.2'; input.dispatchEvent(new window.Event('input'));
  await controller.refreshStatus(); assert.equal(input.value, '192.0.2.2');
  assert.equal(buttons().find(button => button.textContent === copy.checkDevice).disabled, true);
  root.querySelector('form').dispatchEvent(new window.Event('submit', { cancelable: true }));
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(calls.some(call => call.url.endsWith('/address') && call.input.host === '192.0.2.2'));
  buttons().find(button => button.textContent === copy.pairAgain).click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(root.textContent, /Authentication verified at the last check/);
  assert.equal(buttons().find(button => button.textContent === copy.readCatalog), undefined);
});
