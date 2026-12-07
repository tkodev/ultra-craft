import { element as el } from './widgets.mjs';
import { copy } from './constants/copy.mjs';

export function mountDevice(root, { onCatalog, onChange = () => {} } = {}) {
  let state = {}, busy = false, dirty = false, failure = '', revision = 0;
  const heading = el('h2', '', copy.corebar);
  const form = el('form');
  const label = el('label', 'field', copy.deviceAddress);
  const address = el('input'); address.name = 'host'; address.required = true; address.maxLength = 15;
  address.placeholder = '192.168.1.100'; address.autocomplete = 'off'; label.append(address);
  const save = el('button', '', copy.saveAddress); save.type = 'submit';
  form.append(label, save);
  const status = el('p', 'hint'); status.setAttribute('role', 'status');
  const detail = el('p', 'hint');
  const error = el('p', 'error'); error.setAttribute('role', 'alert');
  const check = el('button', '', copy.checkDevice); check.type = 'button';
  const pair = el('button', '', copy.pair); pair.type = 'button';
  const catalog = el('button', '', copy.readCatalog); catalog.type = 'button';
  root.append(heading, form, status, detail, error, check, pair);if(onCatalog)root.append(catalog);

  function render() {
    if (!dirty) address.value = state.host ?? '';
    address.disabled = busy; save.disabled = busy;
    check.disabled = busy || dirty || !state.configured;
    pair.disabled = busy || dirty || !state.configured;
    pair.textContent = state.paired ? copy.pairAgain : copy.pair;
    catalog.disabled = busy || dirty || state.state !== 'authenticated';
    status.textContent = busy ? copy.deviceWorking : copy.deviceStates[state.state] ?? copy.deviceStates.unchecked;
    detail.textContent = [state.paired ? copy.savedPairing : copy.noSavedPairing,
      state.checkedAt ? `${copy.deviceLastChecked} ${new Date(state.checkedAt).toLocaleTimeString()}` : '',
      state.version ?? ''].filter(Boolean).join(' · ');
    error.textContent = failure;
  }
  async function request(path, input) {
    const response = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input ?? {}), signal: AbortSignal.timeout(40000),
    });
    if (!response.ok) throw new Error();
    return response.json();
  }
  async function perform(path, input) {
    if (busy) return;
    busy = true; revision++; failure = ''; render();
    if (path.endsWith('/pair')) status.textContent = copy.pairing;
    try {
      state = await request(path, input);
      if (path.endsWith('/address')) { dirty = false; state = await request('/api/device/check'); }
      onChange(state);
    } catch { failure = path.endsWith('/pair') ? copy.pairFailed : copy.deviceRequestFailed; state = { ...state, state: 'unchecked' }; }
    finally { busy = false; render(); }
  }
  address.addEventListener('input', () => { dirty = true; render(); });
  form.addEventListener('submit', event => { event.preventDefault(); perform('/api/device/address', { host: address.value.trim() }); });
  check.addEventListener('click', () => perform('/api/device/check'));
  pair.addEventListener('click', () => perform('/api/device/pair'));
  catalog.addEventListener('click', () => onCatalog?.());
  async function refreshStatus() {
    if (busy) return;
    const requestedRevision = revision;
    try {
      const response = await fetch('/api/device/status', { signal: AbortSignal.timeout(3000) });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!busy && revision === requestedRevision) { state = result; failure = ''; render(); }
    } catch { if (!busy && revision === requestedRevision) { state = { ...state, state: 'unchecked' }; failure = copy.deviceBridgeFailed; render(); } }
  }
  render();
  const ready = refreshStatus().then(() => { if (state.configured && !dirty) return perform('/api/device/check'); });
  return { refreshStatus, ready };
}
