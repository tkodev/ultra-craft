import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { open, stat, mkdir, writeFile, readFile, rm, mkdtemp, link, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { summarizeNativeProject } from './native-project.ts';
import { checkSidecars, readClosedNativeFile } from './native-file.ts';
import { isRecord } from './record.ts';

const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

async function inspectBytes(bytes: Uint8Array) {
  const temporary = await mkdtemp(join(tmpdir(), 'ultra-backup-'));
  const path = join(temporary, 'project.umpf');
  try {
    await writeFile(path, bytes, { flag: 'wx', mode: 0o600 });
    const summary = summarizeNativeProject(path);
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      db.exec('PRAGMA trusted_schema=OFF');
      if (db.prepare('PRAGMA integrity_check').all().some(row => row.integrity_check !== 'ok')
          || db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Native database integrity check failed');
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row => row.name as string);
      const records = db.prepare('SELECT type,count(*) AS count FROM json_store GROUP BY type ORDER BY type').all();
      const attachments = tables.includes('file_store') ? db.prepare('SELECT count(*) AS count FROM file_store').get()?.count : 0;
      if (typeof attachments !== 'number') throw new Error('Invalid native attachment count');
      return { profileCount: summary.profiles.length, moduleCount: summary.moduleCount,
        widgetTypes: [...new Set(summary.profiles.flatMap(profile => profile.widgets.map(widget => widget.nativeType)))].sort(),
        attachmentCount: attachments, tables, records };
    } finally { db.close(); }
  } finally { await rm(temporary, { recursive: true, force: true }); }
}

async function durableWrite(path: string, bytes: string | Uint8Array) {
  const file = await open(path, 'wx', 0o600);
  try { await file.writeFile(bytes); await file.sync(); }
  finally { await file.close(); }
}

export async function backupNativeProject(source: string, directory: string) {
  const bytes = await readClosedNativeFile(source);
  const inventory = await inspectBytes(bytes);
  const manifest = {
    format: 'ultra-craft-native-backup', version: 1, createdAt: new Date().toISOString(),
    sha256: digest(bytes), bytes: bytes.length, inventory,
    scope: 'native-project-file', deviceRestoreVerified: false,
    containsCredentials: true,
    limitations: ['Exact project file only; not a snapshot of current device state.',
      'External files, installed apps, runtime settings, and pairing are not independently backed up.',
      'Keep private: existing project credentials and plugin secrets are preserved.'],
  };
  await mkdir(directory, { mode: 0o700 });
  try {
    await durableWrite(join(directory, 'baseline.umpf'), bytes);
    // Writing the manifest last makes an interrupted backup fail verification.
    await durableWrite(join(directory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    await verifyNativeBackup(directory);
    return manifest;
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

async function readBackup(directory: string) {
  const manifestPath = join(directory, 'manifest.json');
  if ((await stat(manifestPath)).size > 1024 * 1024) throw new Error('Invalid backup manifest');
  const manifest: unknown = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (!isRecord(manifest) || manifest.format !== 'ultra-craft-native-backup' || manifest.version !== 1
      || typeof manifest.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.sha256)
      || typeof manifest.bytes !== 'number' || !Number.isSafeInteger(manifest.bytes)) throw new Error('Invalid backup manifest');
  const bytes = await readClosedNativeFile(join(directory, 'baseline.umpf'));
  if (bytes.length !== manifest.bytes || digest(bytes) !== manifest.sha256) throw new Error('Backup checksum mismatch');
  const inventory = await inspectBytes(bytes);
  return { bytes, manifest: { ...manifest, format: manifest.format, version: manifest.version, sha256: manifest.sha256, bytes: manifest.bytes,
    inventory, scope: 'native-project-file', deviceRestoreVerified: false } };
}

export async function verifyNativeBackup(directory: string) {
  return (await readBackup(directory)).manifest;
}

export async function restoreNativeBackup(directory: string, destination: string) {
  const { bytes, manifest } = await readBackup(directory);
  await checkSidecars(destination);
  const temporary = `${destination}.${randomUUID()}.restore`;
  try {
    await durableWrite(temporary, bytes);
    if (digest(await readClosedNativeFile(temporary)) !== manifest.sha256) throw new Error('Restored file verification failed');
    await checkSidecars(destination);
    // Publish verified bytes atomically without replacing an existing project.
    await link(temporary, destination);
    return { sha256: manifest.sha256, bytes: bytes.length, deviceRestoreVerified: false };
  } finally { await unlink(temporary).catch(() => {}); }
}
