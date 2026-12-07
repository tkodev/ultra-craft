import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';

const productId = 268435460;
const terminal = new Set(['applied', 'restored', 'rolled-back']);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function sensitivity(value) {
  if (!Number.isInteger(value) || value < 0 || value > 100) throw new Error('Tap sensitivity must be an integer from 0 to 100');
  return value;
}
function serial(value) {
  if (typeof value !== 'string' || !value || value.length > 128 || /^0+$/.test(value)) throw new Error('Invalid module identity');
  return value;
}
const address = target => ({ serialNo: target.moduleSerialNo, deviceId: 15, propertyId: 1 });
const revision = (target, value) => digest([target.corebarSerialNo, target.moduleSerialNo, 15, 1, value]);
const publicBackup = record => ({ backupId: record.id, moduleId: record.moduleId, before: record.before,
  value: record.value, createdAt: record.createdAt, state: terminal.has(record.state) ? record.state : 'uncertain' });

// This setting lives on the module. Native project exports do not back it up.
export function createSenseCubeSettings({ device, directory, resolveModule }) {
  let active = false;
  async function exclusive(operation) {
    if (active) throw new Error('Sense Cube operation in progress');
    active = true;
    try { return await operation(); } finally { active = false; }
  }
  async function targetFor({ moduleId, serialNo }) {
    if (!Number.isSafeInteger(moduleId) || moduleId < 0) throw new Error('Invalid module');
    const module = await resolveModule(moduleId);
    if (!module || module.productId !== productId) throw new Error('Unsupported module');
    return { moduleId, corebarSerialNo: serial(serialNo), moduleSerialNo: serial(module.serialNo) };
  }
  async function online(session, target) {
    const { data } = await session.request(30730, [target.moduleSerialNo]);
    const matches = Array.isArray(data) && data.filter(item => item?.serialNo === target.moduleSerialNo);
    if (!matches || matches.length !== 1 || matches[0].online !== true) throw new Error('Sense Cube is offline or missing');
  }
  function matching(data, target) {
    if (!data || data.serialNo !== target.moduleSerialNo || data.deviceId !== 15 || data.propertyId !== 1 || 'error' in data) {
      throw new Error('Invalid Sense Cube property response');
    }
  }
  async function readIn(session, target) {
    await online(session, target);
    const { data } = await session.request(30200, address(target));
    matching(data, target);
    return sensitivity(data.result);
  }
  async function read(target) {
    return device.withSession(session => readIn(session, target), { serialNo: target.corebarSerialNo });
  }
  async function write(session, target, value) {
    await online(session, target);
    const { data } = await session.request(30201, { ...address(target), value: sensitivity(value) });
    // LineOS 1.0.9 QLinkProduct.writeDeviceProperty calls onSuccess(propertyId,
    // propertyId). Accept that bounded acknowledgement quirk only for writes.
    // Completion still requires a fresh read with the exact device/property IDs.
    if (!data || data.serialNo !== target.moduleSerialNo || ![15, 1].includes(data.deviceId)
        || data.propertyId !== 1 || 'error' in data) throw new Error('Invalid Sense Cube write response');
  }
  async function save(record) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const path = join(directory, `${record.id}.json`), temporary = `${path}.${randomUUID()}.tmp`;
    const file = await open(temporary, 'wx', 0o600);
    try {
      await file.writeFile(JSON.stringify({ record, sha256: digest(record) }));
      await file.sync();
    } finally { await file.close(); }
    try {
      await rename(temporary, path);
      const folder = await open(directory, 'r');
      try { await folder.sync(); } finally { await folder.close(); }
    } finally { await unlink(temporary).catch(() => {}); }
  }
  async function load(id) {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid sensitivity backup');
    const bytes = await readFile(join(directory, `${id}.json`));
    if (bytes.length > 10000) throw new Error('Invalid sensitivity backup');
    const { record, sha256 } = JSON.parse(bytes);
    if (!record || record.id !== id || record.format !== 'ultra-craft-sense-sensitivity' || record.version !== 1
        || digest(record) !== sha256 || !Number.isSafeInteger(record.moduleId)
        || !['prepared', 'applying', 'restoring', 'applied', 'restored', 'rolled-back', 'uncertain'].includes(record.state)) {
      throw new Error('Invalid sensitivity backup');
    }
    serial(record.corebarSerialNo); serial(record.moduleSerialNo);
    sensitivity(record.before); sensitivity(record.value);
    return record;
  }
  async function records() {
    let files;
    try { files = await readdir(directory); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    return Promise.all(files.filter(name => /^[a-f0-9-]{36}\.json$/.test(name)).map(name => load(name.slice(0, -5))));
  }
  async function restoreRecord(record, state = 'restored') {
    record.state = 'restoring'; await save(record);
    await device.withSession(async session => {
      const current = await readIn(session, record);
      if (current === record.before) return;
      if (current !== record.value) throw new Error('Sense Cube changed since the saved edit; restore stopped');
      await write(session, record, record.before);
    }, { serialNo: record.corebarSerialNo });
    if (await read(record) !== record.before) throw new Error('Sense Cube restore could not be verified');
    record.state = state; await save(record);
    return publicBackup(record);
  }
  return {
    inspect(input) {
      return exclusive(async () => {
        const target = await targetFor(input), value = await read(target);
        return { moduleId: target.moduleId, value, revision: revision(target, value), observedAt: new Date().toISOString() };
      });
    },
    listBackups: async () => (await records()).map(publicBackup).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    apply(input) {
      return exclusive(async () => {
        sensitivity(input.value);
        if (typeof input.expectedRevision !== 'string' || !/^[a-f0-9]{64}$/.test(input.expectedRevision)) throw new Error('Read Sense Cube settings before applying');
        const target = await targetFor(input);
        if ((await records()).some(record => record.corebarSerialNo === target.corebarSerialNo
            && record.moduleSerialNo === target.moduleSerialNo && !terminal.has(record.state))) {
          throw new Error('Recover the previous Sense Cube edit before applying another');
        }
        let record, sent = false;
        try {
          await device.withSession(async session => {
            const before = await readIn(session, target);
            if (revision(target, before) !== input.expectedRevision) throw new Error('Sense Cube changed; read its settings again');
            if (before === input.value) throw new Error('Sense Cube already has this sensitivity');
            record = { format: 'ultra-craft-sense-sensitivity', version: 1, id: randomUUID(), ...target,
              before, value: input.value, createdAt: new Date().toISOString(), state: 'prepared' };
            await save(record);
            // Check again after the durable backup, immediately before sending the edit.
            if (await readIn(session, target) !== before) throw new Error('Sense Cube changed; read its settings again');
            record.state = 'applying'; await save(record);
            sent = true; await write(session, target, input.value);
          }, { serialNo: target.corebarSerialNo });
          if (await read(target) !== input.value) throw new Error('Sense Cube sensitivity could not be verified');
          record.state = 'applied'; await save(record);
          return { ...publicBackup(record), revision: revision(target, input.value) };
        } catch (error) {
          if (!record) throw error;
          if (!sent) {
            record.state = 'rolled-back'; await save(record);
            throw error;
          }
          try { return await restoreRecord(record, 'rolled-back'); }
          catch {
            record.state = 'uncertain'; await save(record);
            return publicBackup(record);
          }
        }
      });
    },
    restore({ backupId }) {
      return exclusive(async () => {
        const record = await load(backupId);
        try { return await restoreRecord(record); }
        catch {
          record.state = 'uncertain'; await save(record);
          return publicBackup(record);
        }
      });
    },
  };
}
