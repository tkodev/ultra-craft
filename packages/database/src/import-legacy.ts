import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { chmod, copyFile, lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rename, rm } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import { type ImportEntry, type Repository } from './repository';
import { isLegacyBundlePath, isManagedStatePath } from './state-paths';

const rootDirectory = /^(?:configurations|store|native-workspace-[a-f0-9]{16}|hardware-settings-[a-f0-9]{16})$/;
const sha256Pattern = /^[a-f0-9]{64}$/;
const maxJsonBytes = 8 * 1024 * 1024;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
type DataObject = Record<string, unknown>;
type SourceFile = { path: string; source: string; sha256: string; bytes: number };
type Manifest = { version: 1; files: Omit<SourceFile, 'source'>[] };

function object(value: unknown): DataObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid legacy state record');
  return value as DataObject;
}

function inside(directory: string, path: string) {
  const result = relative(directory, path);
  return !isAbsolute(result) && result !== '..' && !result.startsWith(`..${sep}`);
}

async function digestFile(path: string) {
  const info = await lstat(path);
  if (!info.isFile()) throw new Error('Expected a regular legacy file');
  const checksum = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(path)) {
    checksum.update(chunk);
    bytes += chunk.length;
  }
  if (bytes !== info.size) throw new Error('Legacy file changed while reading');
  return { sha256: checksum.digest('hex'), bytes };
}

async function findFiles(root: string, directory = ''): Promise<SourceFile[]> {
  const files: SourceFile[] = [];
  for (const entry of await readdir(join(root, directory), { withFileTypes: true })) {
    const path = directory ? `${directory}/${entry.name}` : entry.name;
    if (isManagedStatePath(path) || isLegacyBundlePath(path)) {
      if (!entry.isFile()) throw new Error('Legacy state must use regular files');
      const source = join(root, path);
      files.push({ path, source, ...await digestFile(source) });
    } else if (entry.isDirectory() && (directory || rootDirectory.test(entry.name))) {
      files.push(...await findFiles(root, path));
    }
  }
  return files;
}

async function syncFile(path: string) {
  const file = await open(path, 'r');
  try { await file.sync(); } finally { await file.close(); }
}

async function ensureBackup(backupDirectory: string, digest: string, files: SourceFile[], manifest: Manifest) {
  const folder = join(backupDirectory, digest);
  await mkdir(backupDirectory, { recursive: true, mode: 0o700 });
  function matches(actual: { sha256: string; bytes: number }, expected: SourceFile) {
    return actual.sha256 === expected.sha256 && actual.bytes === expected.bytes;
  }
  async function verify() {
    const saved = await readFile(join(folder, 'manifest.json'), 'utf8');
    if (hash(saved) !== digest) throw new Error('Legacy backup manifest verification failed');
    for (const file of files) {
      if (!matches(await digestFile(join(folder, 'files', file.path)), file)) {
        throw new Error('Legacy backup checksum verification failed');
      }
    }
  }
  try {
    await verify();
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
    const stage = await mkdtemp(join(backupDirectory, '.import-'));
    try {
      for (const file of files) {
        const target = join(stage, 'files', file.path);
        await mkdir(dirname(target), { recursive: true, mode: 0o700 });
        await copyFile(file.source, target);
        await chmod(target, 0o600);
        if (!matches(await digestFile(target), file)) throw new Error('Legacy file changed during backup');
        await syncFile(target);
      }
      const marker = join(stage, 'manifest.json');
      const handle = await open(marker, 'wx', 0o600);
      try {
        await handle.writeFile(JSON.stringify(manifest));
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(stage, folder);
      await syncFile(backupDirectory);
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  }
  await verify();
  return folder;
}

function snapshotReference(value: unknown) {
  if (typeof value !== 'string' || !/^(?:baseline|(?:snapshot|automation)-[a-f0-9-]{36})$/.test(value)) {
    throw new Error('Invalid legacy snapshot reference');
  }
  return value;
}

async function verifyReferences(entries: ImportEntry[], files: SourceFile[], folder: string, root: string) {
  const paths = new Map(files.map(file => [file.path, file]));
  const sources = new Set(files.map(file => file.source));

  async function snapshot(directory: string, expected?: unknown) {
    const bundle = paths.get(`${directory}/baseline.umpf`);
    const version = paths.get(`${directory}/manifest.json`);
    if (!bundle || !version) throw new Error('A legacy snapshot references a missing native bundle');
    const { sha256 } = object(JSON.parse(await readFile(join(folder, 'files', version.path), 'utf8')));
    if (sha256 !== bundle.sha256 || (expected !== undefined && (!sha256Pattern.test(String(expected)) || sha256 !== expected))) {
      throw new Error('A legacy snapshot checksum does not match its native bundle');
    }
  }

  for (const { path, value } of entries) {
    const state = object(value);
    if (path === 'configurations/selection.json') {
      if (state.version !== 1 || !Array.isArray(state.records)
        || !state.records.some(record => object(record).id === state.active)) {
        throw new Error('Invalid legacy configuration selection');
      }
      for (const record of state.records) {
        const { source } = object(record);
        if (typeof source !== 'string' || !isAbsolute(source)
          || !sources.has(await realpath(source).catch(() => ''))) {
          throw new Error('Back up every configuration source before importing state');
        }
      }
    }
    if (path.endsWith('/state.json')) {
      const directory = dirname(path);
      await snapshot(`${directory}/baseline`, state.baselineHash);
      await snapshot(`${directory}/${snapshotReference(state.applied)}`);
      if (state.candidate) await snapshot(`${directory}/${snapshotReference(state.candidate)}`);
      if (state.vivoDeployment) {
        const { before, candidate } = object(state.vivoDeployment);
        await snapshot(`${directory}/${snapshotReference(before)}`);
        await snapshot(`${directory}/${snapshotReference(candidate)}`);
      }
      for (const ref of [state.assetApplied, state.assetCandidate]) {
        if (ref == null) continue;
        if (typeof ref !== 'string' || !/^[a-f0-9-]{36}$/.test(ref)
          || !paths.has(`${directory}/owned-assets/${ref}/manifest.json`)
          || !paths.has(`${directory}/owned-assets/${ref}/archive.zip`)
          || !paths.has(`${directory}/owned-assets/${ref}/status.json`)) {
          throw new Error('A legacy workspace references a missing owned asset journal');
        }
      }
      if (state.beszelFrame && !paths.has(`${directory}/beszel-frame.zip`)) {
        throw new Error('A legacy workspace references a missing display frame');
      }
      if (state.beszelFramePending && !paths.has(`${directory}/beszel-frame-pending.zip`)) {
        throw new Error('A legacy workspace references a missing pending display frame');
      }
    }
    if (path.endsWith('/automation-state.json')) {
      for (const reference of [state.baseline, state.applied, ...(state.candidate ? [state.candidate] : [])]) {
        const { name, hash } = object(reference);
        await snapshot(`${dirname(path)}/${snapshotReference(name)}`, hash);
      }
    }
    if (path.endsWith('/screensaver-state.json')) {
      for (const reference of [state.baseline, state.previous]) {
        if (!reference) continue;
        const file = object(reference).file;
        if (typeof file !== 'string' || !/^screensaver-[a-f0-9-]{36}\.json$/.test(file)
          || !paths.has(`${dirname(path)}/${file}`)) {
          throw new Error('A legacy screensaver backup is missing');
        }
      }
    }
  }

  for (const file of files) {
    if (!inside(root, file.source) && !file.path.startsWith('sources/')) {
      throw new Error('Legacy file reference escaped the data directory');
    }
  }
}

export interface LegacyImportOptions {
  repository: Repository;
  sourceDirectory: string;
  backupDirectory: string;
  sourceFiles?: string[];
  id?: string;
}

/** Backs up the stopped bridge and imports its mutable state in one transaction. */
export async function importLegacyFiles({
  repository, sourceDirectory, backupDirectory, sourceFiles = [], id = 'legacy-v1',
}: LegacyImportOptions) {
  const root = await realpath(sourceDirectory);
  const backup = resolve(backupDirectory);
  if (inside(root, backup)) throw new Error('Store the legacy backup outside the bridge data directory');
  const files = await findFiles(root);
  for (const candidate of sourceFiles) {
    const absolute = resolve(candidate);
    const source = await realpath(absolute);
    if (!(await lstat(absolute)).isFile() || !source.endsWith('.umpf')) throw new Error('Specify a regular .umpf configuration source');
    if (files.some(file => file.source === source)) continue;
    const path = `sources/${hash(source)}/${basename(source)}`;
    files.push({ path, source, ...await digestFile(source) });
  }
  files.sort((left, right) => left.path.localeCompare(right.path, 'en'));
  const manifest: Manifest = { version: 1, files: files.map(({ path, sha256, bytes }) => ({ path, sha256, bytes })) };
  const digest = hash(JSON.stringify(manifest));
  const folder = await ensureBackup(backup, digest, files, manifest);
  const entries: ImportEntry[] = [];
  for (const file of files) {
    if (!isManagedStatePath(file.path)) continue;
    if (file.bytes > maxJsonBytes) throw new Error('Legacy state file exceeds the size limit');
    const value: unknown = JSON.parse(await readFile(join(folder, 'files', file.path), 'utf8'));
    entries.push({ path: file.path, value });
  }
  await verifyReferences(entries, files, folder, root);
  const imported = await repository.importLegacyState(id, digest, manifest, entries);
  return { imported, digest, folder, records: entries.length, files: files.length };
}
