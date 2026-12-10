import { randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, rename, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

/** The file-backed state contract used by the legacy entry point. */
export const fileStateStore = {
  async readJson(path, { maxBytes } = {}) {
    if (maxBytes) {
      const info = await lstat(path);
      if (!info.isFile() || info.size > maxBytes) {
        throw Object.assign(new Error('State file cannot be read within the size limit'), { code: 'STATE_TOO_LARGE' });
      }
    }
    return JSON.parse(await readFile(path, 'utf8'));
  },
  async listJson(directory) {
    try { return await readdir(directory); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  },
  async writeJson(path, value) {
    const directory = dirname(path);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      const file = await open(temporary, 'wx', 0o600);
      try {
        await file.writeFile(JSON.stringify(value));
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, path);
      const folder = await open(directory, 'r');
      try { await folder.sync(); } finally { await folder.close(); }
    } finally {
      await unlink(temporary).catch(() => {});
    }
  },
};

/** Replaces a service's mutable JSON files with workspace-scoped database rows. */
export function createStateStore({ root, repository }) {
  const directory = resolve(root);
  function statePath(path) {
    const key = relative(directory, resolve(path));
    if (!key || isAbsolute(key) || key === '..' || key.startsWith(`..${sep}`)) {
      throw new Error('State file must be inside the private data directory');
    }
    return key.split(sep).join('/');
  }
  async function rejectUnmigrated(path) {
    try { await lstat(path); } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    throw Object.assign(new Error('Import existing bridge state before starting database mode'), {
      code: 'LEGACY_STATE_REQUIRES_IMPORT',
    });
  }
  return {
    async readJson(path, { maxBytes } = {}) {
      const value = await repository.readState(statePath(path), { includeLegacyConnections: false });
      if (value !== undefined) {
        if (maxBytes && Buffer.byteLength(JSON.stringify(value)) > maxBytes) {
          throw Object.assign(new Error('State file exceeds the size limit'), { code: 'STATE_TOO_LARGE' });
        }
        return value;
      }
      await rejectUnmigrated(path);
      throw Object.assign(new Error('Bridge state does not exist'), { code: 'ENOENT' });
    },
    async listJson(path) {
      const [names, persisted] = await Promise.all([
        fileStateStore.listJson(path), repository.listStateKeys(statePath(path)),
      ]);
      return [...new Set([...names, ...persisted])];
    },
    async writeJson(path, value) {
      const key = statePath(path);
      if (await repository.readState(key, { includeLegacyConnections: false }) === undefined) await rejectUnmigrated(path);
      await repository.writeState(key, value);
    },
  };
}
