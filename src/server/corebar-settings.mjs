import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

// The shipped firmware converts enum seconds to whole minutes, then clamps to 20–100s.
export const SCREEN_SAVER_DELAYS = Object.freeze([
  ['TIME_30S', '30 seconds', 20], ['TIME_1MIN', '1 minute', 20],
  ['TIME_2MIN', '2 minutes', 40], ['TIME_3MIN', '3 minutes', 60],
  ['TIME_4MIN', '4 minutes', 80], ['TIME_5MIN', '5 minutes', 100],
  ['NEVER', 'Never (firmware currently treats this as 100 seconds)', 100],
].map(([value, label, firmwareIdleSeconds]) => Object.freeze({ value, label, firmwareIdleSeconds })));
const delayValues = new Set(SCREEN_SAVER_DELAYS.map(option => option.value));
const refreshRequired = 'change-profile-on-device';
const timingNote = 'Delay labels are firmware enum names. Decompiled firmware uses the listed effective seconds; hardware timing is unverified. Disable the screensaver with its enable switch.';
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const revisionOf = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));

function validate(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)
    || typeof config.featureEnabled !== 'boolean' || !delayValues.has(config.lockTime)
    || !Number.isSafeInteger(config.ver) || config.ver < 0
    || ['uri', 'packageName'].some(key => config[key] != null && typeof config[key] !== 'string')) {
    throw new Error('CoreBAR screensaver settings are unavailable or unsupported');
  }
  return config;
}

function settings(config) {
  return { featureEnabled: config.featureEnabled, lockTime: config.lockTime };
}

// This edits the stored BASE_SET object only. Changing to another profile on CoreBAR
// reloads the runtime controller; selecting its current profile does not.
export function createCorebarSettings({ device, directory, serialNo }) {
  if (!device?.withSession || !directory || typeof serialNo !== 'string' || !serialNo) {
    throw new Error('CoreBAR settings require a device, backup directory and serial number');
  }
  const statePath = join(directory, 'screensaver-state.json');
  let state, initializing, busy = false;

  async function persist(path, value, immutable = false) {
    const temporary = immutable ? path : `${path}.${randomUUID()}.tmp`;
    let handle;
    try {
      handle = await open(temporary, 'wx', 0o600);
      await handle.writeFile(JSON.stringify(value));
      await handle.sync();
      await handle.close(); handle = null;
      if (!immutable) await rename(temporary, path);
      const folder = await open(directory, 'r');
      try { await folder.sync(); } finally { await folder.close(); }
    } finally {
      await handle?.close();
      if (!immutable) await unlink(temporary).catch(() => {});
    }
  }
  async function save(next) {
    await persist(statePath, next);
    state = next;
  }
  function snapshotPath(reference) {
    if (!/^screensaver-[a-f0-9-]{36}\.json$/.test(reference?.file) || !/^[a-f0-9]{64}$/.test(reference?.revision)) {
      throw new Error('Invalid screensaver recovery reference');
    }
    return join(directory, reference.file);
  }
  async function snapshot(config) {
    const reference = { file: `screensaver-${randomUUID()}.json`, revision: revisionOf(config) };
    await persist(snapshotPath(reference), { serialNo, config }, true);
    return reference;
  }
  async function readSnapshot(reference) {
    const saved = JSON.parse(await readFile(snapshotPath(reference), 'utf8'));
    if (saved.serialNo !== serialNo || revisionOf(validate(saved.config)) !== reference.revision) {
      throw new Error('Screensaver recovery backup changed');
    }
    return saved.config;
  }
  async function ensure() {
    initializing ??= (async () => {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      try { state = JSON.parse(await readFile(statePath, 'utf8')); }
      catch (error) {
        if (error.code !== 'ENOENT') throw new Error('Cannot read screensaver recovery state');
        await save({ version: 1, serialNo, phase: 'ready', previous: null, baseline: null, lastResult: null });
      }
      if (state.version !== 1 || state.serialNo !== serialNo || !['ready', 'applying', 'recovery-required'].includes(state.phase)) {
        throw new Error('Unsupported screensaver recovery state');
      }
      if (state.baseline) await readSnapshot(state.baseline);
      if (state.previous) await readSnapshot(state.previous);
      if (state.phase !== 'ready' && !state.previous) throw new Error('Screensaver recovery backup is missing');
      if (state.phase === 'applying') {
        await save({ ...state, phase: 'recovery-required', lastResult: 'The last settings write was interrupted. Review and restore the saved settings before another change.' });
      }
    })().catch(error => { initializing = null; throw error; });
    await initializing;
  }
  async function exclusive(task) {
    if (busy) throw new Error('CoreBAR settings operation in progress');
    busy = true;
    try {
      await ensure();
      if (state.baseline) await readSnapshot(state.baseline);
      if (state.previous) await readSnapshot(state.previous);
      return await task();
    }
    finally { busy = false; }
  }
  async function read(session) {
    const reply = await session.request(30740, { type: 'BASE_SET', value: null });
    if (reply.code !== 200) throw new Error('CoreBAR rejected the screensaver read');
    return clone(validate(reply.data));
  }
  const withSession = task => device.withSession(task, { serialNo });
  async function writeVerified(session, config) {
    const reply = await session.request(30741, { type: 'BASE_SET', value: clone(config) });
    if (reply.code !== 200) throw new Error('CoreBAR rejected the screensaver write');
    if (revisionOf(await read(session)) !== revisionOf(config)) throw new Error('Screensaver readback did not match the saved settings');
  }
  async function verifyAfterReconnect(config) {
    if (revisionOf(await withSession(read)) !== revisionOf(config)) {
      throw new Error('Screensaver settings changed after reconnecting');
    }
  }
  async function view(config = null, reason = null) {
    return {
      available: Boolean(config), settings: config ? settings(config) : null,
      mediaConfigured: Boolean(config && (config.ver < 2 ? config.uri : config.packageName)),
      revision: config ? revisionOf(config) : null, reason,
      phase: state.phase, lastResult: state.lastResult, recoveryAvailable: Boolean(state.previous),
      restoreSettings: state.previous ? settings(await readSnapshot(state.previous)) : null,
      delayOptions: SCREEN_SAVER_DELAYS, timingNote, refreshRequired,
    };
  }
  function assertRevision(config, revision) {
    if (typeof revision !== 'string' || revision !== revisionOf(config)) {
      throw new Error('CoreBAR settings changed. Read and review the current settings first');
    }
  }
  async function rollback(previous, cause) {
    try {
      await withSession(session => writeVerified(session, previous));
      await verifyAfterReconnect(previous);
    } catch {
      await save({ ...state, phase: 'recovery-required', lastResult: 'The settings write and rollback could not be verified. Restore the saved settings before another change.' });
      throw new Error(state.lastResult, { cause });
    }
    await save({ ...state, phase: 'ready', lastResult: 'The settings write failed. Previous stored settings were restored and verified. Change to another profile on CoreBAR to reload them.' });
    throw new Error(state.lastResult, { cause });
  }

  return {
    review: () => exclusive(async () => {
      let config;
      try { config = await withSession(read); }
      catch (error) { return view(null, error.message); }
      return view(config);
    }),
    apply: input => exclusive(async () => {
      if (state.phase !== 'ready') throw new Error('Restore the saved screensaver settings before another change');
      if (typeof input?.featureEnabled !== 'boolean' || !delayValues.has(input?.lockTime)
        || Object.keys(input).some(key => !['revision', 'featureEnabled', 'lockTime'].includes(key))) {
        throw new Error('Choose a supported screensaver enable state and delay');
      }
      let previous, candidate, writeStarted = false;
      try {
        await withSession(async session => {
          previous = await read(session);
          assertRevision(previous, input.revision);
          candidate = { ...previous, featureEnabled: input.featureEnabled, lockTime: input.lockTime };
          if (revisionOf(candidate) === revisionOf(previous)) return;
          const backup = await snapshot(previous);
          await save({ ...state, baseline: state.baseline || backup, previous: backup, phase: 'applying', lastResult: null });
          writeStarted = true;
          await writeVerified(session, candidate);
        });
        await verifyAfterReconnect(candidate);
      } catch (error) {
        if (writeStarted) return rollback(previous, error);
        throw error;
      }
      await save({ ...state, phase: 'ready', lastResult: 'Stored screensaver settings verified. Change to another profile on CoreBAR to reload them; physical behavior still needs checking.' });
      return view(candidate);
    }),
    restore: input => exclusive(async () => {
      if (!state.previous) throw new Error('No saved screensaver settings to restore');
      const previous = await readSnapshot(state.previous);
      let writeStarted = false;
      try {
        await withSession(async session => {
          assertRevision(await read(session), input?.revision);
          await save({ ...state, phase: 'applying', lastResult: null });
          writeStarted = true;
          await writeVerified(session, previous);
        });
        await verifyAfterReconnect(previous);
      } catch (error) {
        if (!writeStarted) throw error;
        await save({ ...state, phase: 'recovery-required', lastResult: 'Screensaver restore could not be verified. Review the current settings and retry restore.' });
        throw new Error(state.lastResult, { cause: error });
      }
      await save({ ...state, phase: 'ready', lastResult: 'Previous stored screensaver settings restored and verified. Change to another profile on CoreBAR to reload them; physical behavior still needs checking.' });
      return view(previous);
    }),
  };
}
