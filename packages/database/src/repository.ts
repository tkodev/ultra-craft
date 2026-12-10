import { randomUUID } from 'node:crypto';
import { and, eq, like, sql } from 'drizzle-orm';

import { type Database } from './database';
import { createEncryption } from './encryption';
import {
  configurations, devices, deviceCredentials, hardwareLeases, legacyImports, operations, preferences,
  providerConnections, stateFiles, workspaces,
} from './schema';
import { isManagedStatePath } from './state-paths';

type DataObject = Record<string, unknown>;
const isObject = (value: unknown): value is DataObject => value !== null && typeof value === 'object' && !Array.isArray(value);
const identity = /^[a-zA-Z0-9_-]{1,100}$/;
const operationName = /^[a-zA-Z0-9_/-]{1,128}$/;
const connectionFields = ['url', 'name', 'sensor', 'systemId'];
const kinds = ['truenas', 'beszel'] as const;

export type Preferences = { theme: 'system' | 'dark' | 'light' };
export type RepositoryOptions = { workspaceId: string; ownerId: string; encryptionKey: string };
export type ImportEntry = { path: string; value: unknown };
export type OperationOptions<T> = {
  recovery?: boolean;
  isUncertain?: (result: T, context: { reconciling: boolean }) => boolean;
};

export class LeaseError extends Error {
  constructor(readonly reason: 'busy' | 'recovery-required') {
    super(reason === 'busy' ? 'A device operation is in progress' : 'An earlier device operation needs reconciliation');
    this.name = 'LeaseError';
  }
}

/** Opens repositories for the workspace's sole owner. */
export function createRepository(db: Database, { workspaceId, ownerId, encryptionKey }: RepositoryOptions) {
  if (!identity.test(workspaceId) || !identity.test(ownerId)) throw new Error('Invalid workspace identity');
  const crypto = createEncryption(encryptionKey);
  let initialized = false;
  const assertOwner = () => {
    if (!initialized) throw new Error('Initialize the workspace repository first');
  };
  const scope = (path: string) => JSON.stringify([workspaceId, path]);
  const deviceId = 'corebar';
  const deviceWhere = and(eq(devices.workspaceId, workspaceId), eq(devices.id, deviceId));

  function assertPath(path: string) {
    if (!isManagedStatePath(path)) throw new Error('Unsupported bridge state file');
  }

  async function readState(path: string, { includeLegacyConnections = true } = {}): Promise<unknown> {
    assertOwner();
    assertPath(path);
    if (path === 'corebar-device.json') {
      const [device] = await db.select({ host: devices.host }).from(devices).where(deviceWhere);
      return device?.host ? { host: device.host } : undefined;
    }
    if (path === 'corebar-auth.json') {
      const [row] = await db.select({ ciphertext: deviceCredentials.ciphertext }).from(deviceCredentials)
        .where(and(eq(deviceCredentials.workspaceId, workspaceId), eq(deviceCredentials.deviceId, deviceId)));
      return row ? crypto.open(row.ciphertext, scope(path)) : undefined;
    }
    if (path === 'connections.json') {
      const rows = await db.select().from(providerConnections).where(and(
        eq(providerConnections.workspaceId, workspaceId),
        includeLegacyConnections ? undefined : eq(providerConnections.kind, 'truenas'),
      ));
      if (!rows.length) {
        const [marker] = await db.select({ path: stateFiles.path }).from(stateFiles)
          .where(and(eq(stateFiles.workspaceId, workspaceId), eq(stateFiles.path, path)));
        return marker ? {} : undefined;
      }
      return Object.fromEntries(rows.map(({ kind, settings, ciphertext }) => {
        const credential = crypto.open(ciphertext, scope(`${path}/${kind}`));
        return [kind, { ...(isObject(settings) ? settings : {}), [kind === 'truenas' ? 'key' : 'token']: credential }];
      }));
    }
    const [row] = await db.select({ content: stateFiles.content }).from(stateFiles)
      .where(and(eq(stateFiles.workspaceId, workspaceId), eq(stateFiles.path, path)));
    if (!row) return undefined;
    const value: unknown = JSON.parse(row.content);
    if (path === 'beszel-temperature.json') {
      if (!isObject(value) || typeof value.ciphertext !== 'string') throw new Error('Invalid saved temperature publisher settings');
      return crypto.open(value.ciphertext, scope(path));
    }
    return value;
  }

  async function writeStateIn(tx: Database, path: string, value: unknown) {
    assertPath(path);
    if (!isObject(value)) throw new Error('Bridge state must be a JSON object');
    if (path === 'beszel-temperature.json') {
      return saveFile(tx, path, { ciphertext: crypto.seal(value, scope(path)) });
    }
    if (path === 'corebar-device.json') {
      const { host } = value;
      if (typeof host !== 'string' || !host) throw new Error('Invalid saved device address');
      await tx.insert(devices).values({ workspaceId, id: deviceId, host }).onConflictDoUpdate({
        target: [devices.workspaceId, devices.id],
        set: { host, updatedAt: sql`now()` },
      });
      return;
    }
    if (path === 'corebar-auth.json') {
      const { serialNo, clientId, token } = value;
      if (typeof serialNo !== 'string' || !serialNo || typeof clientId !== 'string' || typeof token !== 'string' || !token) {
        throw new Error('Invalid saved device credentials');
      }
      await tx.insert(devices).values({ workspaceId, id: deviceId, serialNo }).onConflictDoUpdate({
        target: [devices.workspaceId, devices.id],
        set: { serialNo, updatedAt: sql`now()` },
      });
      const ciphertext = crypto.seal(value, scope(path));
      await tx.insert(deviceCredentials).values({ workspaceId, deviceId, ciphertext }).onConflictDoUpdate({
        target: [deviceCredentials.workspaceId, deviceCredentials.deviceId],
        set: { ciphertext, updatedAt: sql`now()` },
      });
      return;
    }
    if (path === 'connections.json') {
      for (const kind of kinds) {
        const connection = value[kind];
        if (connection === undefined) continue;
        if (!isObject(connection)) throw new Error('Invalid provider connection');
        const credential = connection[kind === 'truenas' ? 'key' : 'token'] ?? '';
        if (typeof credential !== 'string') throw new Error('Invalid provider credential');
        const settings = Object.fromEntries(connectionFields.flatMap(field => {
          const fieldValue = connection[field];
          if (fieldValue === undefined) return [];
          if (typeof fieldValue !== 'string') throw new Error('Invalid provider connection setting');
          return [[field, fieldValue]];
        }));
        const ciphertext = crypto.seal(credential, scope(`${path}/${kind}`));
        await tx.insert(providerConnections).values({ workspaceId, kind, settings, ciphertext }).onConflictDoUpdate({
          target: [providerConnections.workspaceId, providerConnections.kind],
          set: { settings, ciphertext, updatedAt: sql`now()` },
        });
      }
      await saveFile(tx, path, {});
      return;
    }
    if (path === 'configurations/selection.json') {
      const { active, revision, records } = value;
      if (typeof revision !== 'string' || !Array.isArray(records)) throw new Error('Invalid configuration selection');
      await tx.delete(configurations).where(eq(configurations.workspaceId, workspaceId));
      for (const record of records) {
        if (!isObject(record) || typeof record.id !== 'string' || typeof record.label !== 'string' || typeof record.source !== 'string') {
          throw new Error('Invalid configuration record');
        }
        await tx.insert(configurations).values({
          workspaceId, id: record.id, label: record.label, sourcePath: record.source,
          active: active === record.id, selectionRevision: revision,
        });
      }
    }
    await saveFile(tx, path, value);
  }

  async function saveFile(tx: Database, path: string, value: DataObject) {
    const content = JSON.stringify(value);
    await tx.insert(stateFiles).values({ workspaceId, path, content }).onConflictDoUpdate({
      target: [stateFiles.workspaceId, stateFiles.path],
      set: { content, revision: sql`${stateFiles.revision} + 1`, updatedAt: sql`now()` },
    });
  }

  async function lockWorkspace(tx: Database) {
    const [row] = await tx.select({ ownerId: workspaces.ownerId }).from(workspaces)
      .where(eq(workspaces.id, workspaceId)).for('update');
    if (row?.ownerId !== ownerId) throw new Error('Workspace owner does not match');
  }

  return {
    async initialize() {
      await db.transaction(async tx => {
        await tx.insert(workspaces).values({ id: workspaceId, ownerId }).onConflictDoNothing();
        await lockWorkspace(tx);
      });
      initialized = true;
    },
    readState,
    async listStateKeys(directory: string) {
      assertOwner();
      if (!/^hardware-settings-[a-f0-9]{16}\/sense$/.test(directory)) throw new Error('Unsupported bridge state directory');
      const rows = await db.select({ path: stateFiles.path }).from(stateFiles)
        .where(and(eq(stateFiles.workspaceId, workspaceId), like(stateFiles.path, `${directory}/%`)));
      return rows.map(({ path }) => path.slice(directory.length + 1));
    },
    async writeState(path: string, value: unknown) {
      assertOwner();
      await db.transaction(async tx => {
        await lockWorkspace(tx);
        await writeStateIn(tx, path, value);
      });
    },
    async getPreferences(): Promise<Preferences> {
      assertOwner();
      const [saved] = await db.select({ theme: preferences.theme }).from(preferences)
        .where(eq(preferences.workspaceId, workspaceId));
      return { theme: saved?.theme === 'system' || saved?.theme === 'light' ? saved.theme : 'dark' };
    },
    async updatePreferences(value: Preferences): Promise<Preferences> {
      assertOwner();
      if (!isObject(value) || !['system', 'dark', 'light'].includes(value.theme)) {
        throw new Error('Unsupported workspace theme');
      }
      await db.insert(preferences).values({ workspaceId, theme: value.theme }).onConflictDoUpdate({
        target: preferences.workspaceId,
        set: { theme: value.theme, updatedAt: sql`now()` },
      });
      return { theme: value.theme };
    },
    async importLegacyState(id: string, sha256: string, manifest: unknown, entries: ImportEntry[]) {
      assertOwner();
      if (!identity.test(id) || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error('Invalid legacy import identity');
      return db.transaction(async tx => {
        await lockWorkspace(tx);
        const [previous] = await tx.select({ sha256: legacyImports.sha256 }).from(legacyImports)
          .where(and(eq(legacyImports.workspaceId, workspaceId), eq(legacyImports.id, id)));
        if (previous) {
          if (previous.sha256 !== sha256) throw new Error('The legacy import identifier already refers to different files');
          return false;
        }
        const [state] = await tx.select({ path: stateFiles.path }).from(stateFiles).where(eq(stateFiles.workspaceId, workspaceId)).limit(1);
        const [provider] = await tx.select({ kind: providerConnections.kind }).from(providerConnections)
          .where(eq(providerConnections.workspaceId, workspaceId)).limit(1);
        const [device] = await tx.select({ id: devices.id }).from(devices).where(eq(devices.workspaceId, workspaceId)).limit(1);
        if (state || provider || device) throw new Error('Legacy files can only be imported into an unused workspace');
        for (const entry of entries) await writeStateIn(tx, entry.path, entry.value);
        await tx.insert(legacyImports).values({ workspaceId, id, sha256, manifest });
        return true;
      });
    },
    async withHardwareOperation<T>(target: string, kind: string, task: () => Promise<T>, options: OperationOptions<T> = {}): Promise<T> {
      assertOwner();
      if (!identity.test(target) || !operationName.test(kind)) throw new Error('Invalid hardware operation');
      const operationId = randomUUID();
      const leaseWhere = and(eq(hardwareLeases.workspaceId, workspaceId), eq(hardwareLeases.target, target));
      const ownedLease = and(leaseWhere, eq(hardwareLeases.operationId, operationId));
      const expiresAt = () => sql<Date>`now() + interval '15 minutes'`;
      let reconciling = false;
      await db.transaction(async tx => {
        await lockWorkspace(tx);
        const [lease] = await tx.select({
          operationId: hardwareLeases.operationId,
          active: sql<boolean>`${hardwareLeases.expiresAt} > now()`,
        }).from(hardwareLeases).where(leaseWhere);
        if (lease?.active) throw new LeaseError('busy');
        if (lease && !options.recovery) throw new LeaseError('recovery-required');
        if (lease) {
          reconciling = true;
          await tx.update(operations).set({ state: 'uncertain', finishedAt: sql`coalesce(${operations.finishedAt}, now())` })
            .where(eq(operations.id, lease.operationId));
          await tx.delete(hardwareLeases).where(leaseWhere);
        }
        await tx.insert(operations).values({ id: operationId, workspaceId, target, kind, state: 'running' });
        await tx.insert(hardwareLeases).values({ workspaceId, target, operationId, expiresAt: expiresAt() });
      });

      let pulse = Promise.resolve();
      const heartbeat = setInterval(() => {
        pulse = pulse.then(async () => {
          await db.update(hardwareLeases).set({ expiresAt: expiresAt() }).where(ownedLease);
        }).catch(() => {});
      }, 30_000).unref();
      let state: 'finished' | 'uncertain' = 'uncertain';
      try {
        const result = await task();
        if (!options.isUncertain?.(result, { reconciling })) state = 'finished';
        return result;
      } finally {
        clearInterval(heartbeat);
        await pulse;
        await db.transaction(async tx => {
          await lockWorkspace(tx);
          await tx.update(operations).set({ state, finishedAt: sql`now()` })
            .where(and(eq(operations.id, operationId), eq(operations.state, 'running')));
          if (state === 'finished') await tx.delete(hardwareLeases).where(ownedLease);
          else await tx.update(hardwareLeases).set({ expiresAt: sql`now()` }).where(ownedLease);
        });
      }
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
