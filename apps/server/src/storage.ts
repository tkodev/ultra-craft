import { randomBytes, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, mkdir, open, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { localOwnerId, readOwner, workspaceId } from '@ultra-craft/auth';
import { createRepository, openDatabase } from '@ultra-craft/database';
import { stateEncryptionKey, type ServerConfig } from './config';

async function localKey(directory: string, name: string) {
  const file = resolve(directory, name);
  const readKey = async () => {
    const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const info = await handle.stat();
      if (!info.isFile() || (info.mode & 0o077) !== 0 || info.size > 256) throw new Error(`${name} must be a private regular file`);
      return stateEncryptionKey((await handle.readFile('utf8')).trim(), name);
    } finally {
      await handle.close();
    }
  };
  try {
    return await readKey();
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error;
  }

  const key = randomBytes(32).toString('base64');
  const temporary = `${file}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(`${key}\n`);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await link(temporary, file);
    return key;
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') throw error;
    return readKey();
  } finally {
    await unlink(temporary);
  }
}

/** Reads the configured auth secret or creates the private local secret once. */
export function authenticationSecret(config: ServerConfig) {
  return config.mode === 'docker' ? config.authSecret : localKey(config.dataDirectory, 'application-auth.key');
}

/** Opens and migrates the database while excluding other workspace owners. */
export async function openServerDatabase(config: ServerConfig) {
  await mkdir(config.dataDirectory, { recursive: true, mode: 0o700 });
  const database = await openDatabase(config.mode === 'docker'
    ? { mode: 'hosted', url: config.databaseUrl }
    : { mode: 'local', directory: resolve(config.dataDirectory, 'application-db') });

  try {
    await database.migrate();
    await database.acquireWorkspaceOwnership(workspaceId);
    return database;
  } catch (error) {
    await database.close();
    throw error;
  }
}

/** Opens the workspace while holding its exclusive database ownership. */
export async function openWorkspaceStorage(config: ServerConfig) {
  const database = await openServerDatabase(config);
  try {
    const owner = config.mode === 'docker' ? await readOwner(database.db) : { id: localOwnerId };
    if (!owner) throw new Error('Provision the owner with the server owner bootstrap command');
    const repository = createRepository(database.db, {
      workspaceId, ownerId: owner.id, encryptionKey: config.stateKey ?? await localKey(config.dataDirectory, 'application-state.key'),
    });
    await repository.initialize();
    return { database, repository, owner };
  } catch (error) {
    await database.close();
    throw error;
  }
}
