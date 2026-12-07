import { readFile, mkdir, writeFile, rename, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isIP } from 'node:net';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { discoverCorebar } from './corebar.mjs';
import { connectCorebar } from './corebar-session.mjs';
import { refreshCorebarProfiles } from './corebar-profile-refresh.mjs';

export function createCorebarManager(initialHost, {
  stateFile = fileURLToPath(new URL('../../artifacts/corebar-auth.json', import.meta.url)),
  settingsFile = join(dirname(stateFile), 'corebar-device.json'),
  discover = discoverCorebar, connect = connectCorebar, now = Date.now, refreshProfiles = refreshCorebarProfiles,
} = {}) {
  let host = initialHost || '', initialized, active = null, observation = null;
  async function load() {
    try {
      const state = JSON.parse(await readFile(stateFile, 'utf8'));
      if (typeof state.clientId !== 'string' || typeof state.serialNo !== 'string' || !state.serialNo
          || typeof state.token !== 'string' || !state.token) throw new Error();
      return state;
    } catch (error) { if (error.code === 'ENOENT') return null; throw new Error('Cannot read saved CoreBAR pairing'); }
  }
  async function init() {
    initialized ??= (async () => {
      try {
        const settings = JSON.parse(await readFile(settingsFile, 'utf8'));
        if (isIP(settings.host) !== 4) throw new Error();
        host = settings.host;
      } catch (error) { if (error.code !== 'ENOENT') throw new Error('Cannot read saved CoreBAR address'); }
      if (!host) host = (await load())?.host || '';
    })().catch(error => { initialized = null; throw error; });
    await initialized;
  }
  async function save(file, state) {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
      await rename(temporary, file);
    } catch { await unlink(temporary).catch(() => {}); throw new Error('Cannot save CoreBAR settings locally'); }
  }
  function run(kind, operation) {
    if (active) return active.kind === kind ? active.promise : Promise.reject(new Error('CoreBAR operation in progress'));
    const promise = Promise.resolve().then(init).then(operation).finally(() => { active = null; });
    active = { kind, promise };
    return promise;
  }
  function record(state, device) {
    observation = { state, checkedAt: new Date(now()).toISOString(), version: device?.version ?? null };
  }
  async function status() {
    await init();
    const saved = await load();
    const fresh = observation && now() - Date.parse(observation.checkedAt) < 30000;
    return { configured: Boolean(host), host, paired: Boolean(saved), pairing: active?.kind === 'pair',
      state: !host ? 'unconfigured' : fresh ? observation.state : 'unchecked',
      checkedAt: observation?.checkedAt ?? null, version: observation?.version ?? null };
  }
  async function find() {
    if (!host) throw new Error('Configure a CoreBAR address first');
    try { return await discover(host); }
    catch (error) { record('unreachable'); throw error; }
  }
  async function authenticatedSession(device, saved) {
    if (device.serialNo !== saved.serialNo) {
      record('identity-changed', device);
      throw new Error('CoreBAR identity changed; pair the intended device again');
    }
    let session;
    try { session = await connect(host, { port: device.advertisedTcpPort }); }
    catch (error) { record('connection-failed', device); throw error; }
    try { await session.authenticate(saved.token); record('authenticated', device); return session; }
    catch (error) { record('authentication-failed', device); session.close(); throw error; }
  }
  return {
    status,
    async savedIdentity() { await init(); return (await load())?.serialNo ?? null; },
    async openEvents({serialNo} = {}) {
      if (active) throw new Error('CoreBAR operation in progress');
      return run('events', async () => {
        const saved = await load();
        if (!saved) throw new Error('Pair CoreBAR first');
        if(serialNo&&saved.serialNo!==serialNo)throw new Error('Project belongs to a different CoreBAR');
        return authenticatedSession(await find(), saved);
      });
    },
    async withSession(operation, { serialNo } = {}) {
      if (active) throw new Error('CoreBAR operation in progress');
      return run('workspace', async () => {
        const saved = await load();
        if (!saved) throw new Error('Pair CoreBAR first');
        if (serialNo && saved.serialNo !== serialNo) throw new Error('Project belongs to a different CoreBAR');
        const session = await authenticatedSession(await find(), saved);
        try { return await operation(session, { host, refreshProfiles: options => refreshProfiles(host,options) }); }
        finally { session.close(); }
      });
    },
    setHost(value) {
      if (isIP(value) !== 4) return Promise.reject(new Error('Enter an IPv4 address'));
      // Never coalesce different address updates.
      if (active) return Promise.reject(new Error('CoreBAR operation in progress'));
      return run('address', async () => {
        await save(settingsFile, { host: value }); host = value; observation = null;
        return status();
      });
    },
    discover() {
      return run('discover', async () => {
        const device = await find(); record('discovered', device);
        const { serialNo, ...publicDevice } = device;
        return { device: publicDevice, paired: false };
      });
    },
    check() {
      return run('check', async () => {
        if (!host) return status();
        const saved = await load();
        try {
          const device = await find();
          if (!saved) record('unpaired', device);
          else { const session = await authenticatedSession(device, saved); session.close(); }
        } catch { /* The public observation describes the failed stage without private errors. */ }
        return status();
      });
    },
    async catalog(parent = null) {
      if (parent !== null && (typeof parent !== 'string' || parent.length > 512)) throw new Error('Invalid catalog category');
      // Different categories must not share a result.
      if (active) throw new Error('CoreBAR operation in progress');
      return run('catalog', async () => {
        const saved = await load();
        if (!saved) throw new Error('Pair CoreBAR first');
        const device = await find();
        const session = await authenticatedSession(device, saved);
        try {
          const result = await session.request(1002, parent);
          if (!Array.isArray(result.data) || result.data.length > 2000) throw new Error('Invalid native widget catalog');
          return result.data.filter(item => item && typeof item.id === 'string' && item.id.length <= 512).map(item => ({
            id: item.id, name: typeof item.name === 'string' ? item.name.slice(0, 200) : item.id,
            type: typeof item.type === 'string' ? item.type.slice(0, 100) : null, leaf: item.last === true,
          }));
        } finally { session.close(); }
      });
    },
    pair() {
      return run('pair', async () => {
        observation = null;
        const device = await find();
        const saved = await load();
        const session = await connect(host, { port: device.advertisedTcpPort });
        try {
          const clientId = saved?.serialNo === device.serialNo ? saved.clientId : randomUUID();
          const token = await session.pair(clientId, 'Ultra Craft');
          await save(stateFile, { host, serialNo: device.serialNo, clientId, token });
          record('authenticated', device);
          return { ...(await status()), pairing: false };
        } catch (error) { observation = null; throw error; }
        finally { session.close(); }
      });
    },
  };
}
