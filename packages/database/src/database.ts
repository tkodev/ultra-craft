import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { type PgDatabase, type PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as makePGliteDrizzle } from 'drizzle-orm/pglite';
import { migrate as migratePGlite } from 'drizzle-orm/pglite/migrator';
import { drizzle as makePostgresDrizzle } from 'drizzle-orm/node-postgres';
import { migrate as migratePostgres } from 'drizzle-orm/node-postgres/migrator';
import { Pool, type PoolClient } from 'pg';
import { lock } from 'proper-lockfile';

import * as schema from './schema';

const migrationsFolder = fileURLToPath(new URL('../drizzle/', import.meta.url));

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
export type DatabaseOptions = { mode: 'local'; directory: string } | { mode: 'hosted'; url: string };

/** A private database connection and its deployment lifecycle. */
export interface DatabaseHandle {
  db: Database;
  migrate(): Promise<void>;
  acquireWorkspaceOwnership(workspaceId: string): Promise<void>;
  close(): Promise<void>;
}

export async function openDatabase(options: DatabaseOptions): Promise<DatabaseHandle> {
  if (options.mode === 'local') {
    await mkdir(options.directory, { recursive: true, mode: 0o700 });
    const release = await lock(options.directory, { stale: 30_000, retries: 0 }).catch(error => {
      if (error.code !== 'ELOCKED') throw error;
      throw new Error('Another process owns this PGlite directory');
    });
    let client;
    try {
      client = new PGlite(options.directory);
      await client.waitReady;
    } catch (error) {
      await client?.close().catch(() => {});
      await release();
      throw error;
    }
    const db = makePGliteDrizzle(client, { schema });
    let closing: Promise<void> | undefined;
    return {
      db,
      migrate: () => migratePGlite(db, { migrationsFolder }),
      acquireWorkspaceOwnership: async () => {},
      close: () => closing ??= client.close().finally(release),
    };
  }

  const pool = new Pool({ connectionString: options.url, connectionTimeoutMillis: 10_000 });
  const db = makePostgresDrizzle(pool, { schema });
  const locks = new Map<string, PoolClient>();
  return {
    db,
    async migrate() {
      const client = await pool.connect();
      try {
        await client.query("SELECT pg_advisory_lock(hashtext('ultra-craft-migrations'))");
        await migratePostgres(makePostgresDrizzle(client, { schema }), { migrationsFolder });
      } finally {
        client.release(true);
      }
    },
    async acquireWorkspaceOwnership(workspaceId) {
      if (locks.has(workspaceId)) return;
      const client = await pool.connect();
      try {
        const result = await client.query<{ available: boolean }>(
          "SELECT pg_try_advisory_lock(hashtext('ultra-craft-workspace'), hashtext($1)) AS available",
          [workspaceId],
        );
        if (!result.rows[0]?.available) throw new Error('Another server owns this workspace');
        locks.set(workspaceId, client);
      } catch (error) {
        client.release(true);
        throw error;
      }
    },
    async close() {
      for (const client of locks.values()) client.release(true);
      locks.clear();
      await pool.end();
    },
  };
}
